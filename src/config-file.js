// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Export and import of the configuration (#66): the answers of the page in dx-installer-config.json, in the answers
// format of the headless mode (src/answers.js, docs/headless.md), so one file works in the page and in
// `dx-installer generate --answers`. Browser and Node (WebCrypto: globalThis.crypto.subtle).
//
//   {"schemaVersion": 1, "exported": {by, at}, "preset": "all", "DX_HOST": "...", ...   only the values that differ from the defaults
//    "cloud": {"aws": {region, name}, "azure": {resourceGroup, name}, "ovh": {projectId, region, name}, "gcp": {projectId, region, name}},
//    "defaults": {answers: {...}, cloud: {...}},                                         the default values (#83), without secrets
//    "encryptedSecrets": {formatVersion: 1, kdf: {...}, cipher: {...}, data}}           only when asked for
//
// Without secrets by default: safe to share and to commit. The secrets (HCL registry, AI keys, passwords, TLS key,
// cloud credentials) only on request, encrypted with a passphrase: PBKDF2-SHA256 (600 000 iterations, random salt)
// derives an AES-256-GCM key (random IV); never in plain text.
import {DEFAULTS, SECRET_KEYS, normalise} from "./state.js";
import {schema, validateAnswers, SCHEMA_VERSION, FILE_KEYS} from "./answers.js";
import {DEFAULT_KEYS, DEFAULT_SECRET_KEYS, CLOUD_DEFAULT_KEYS, CLOUD_DEFAULT_SECRET_KEYS, cleanDefaults, splitDefaults, joinDefaults, isSecretDefault} from "./defaults.js";

export const CONFIG_FILE_NAME = "dx-installer-config.json";
// The headless commands for an exported file (#89). Never with npx: the npm name dx-installer is not ours (the package
// is private), so it would run somebody else's code. The image runs the CLI with "node /app/bin/dx-installer.mjs" (its
// entrypoint is the Node one; --user so the files belong to you); from a clone no "npm install" is needed.
export const IMAGE = "ghcr.io/europesip/hcl-dx-compose-installer";
export function headlessCommands(version, file = CONFIG_FILE_NAME){
  const v = /^\d+\.\d+\.\d+$/.test(String(version || "")) ? version : "";
  const args = `generate --answers ${file} --out dx-install`;
  return {
    docker: `docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work \\\n  ${IMAGE}:${v || "latest"} \\\n  node /app/bin/dx-installer.mjs ${args}`,
    clone: `git clone --depth 1${v ? ` --branch v${v}` : ""} https://github.com/europesip/hcl-dx-compose-installer.git\nnode hcl-dx-compose-installer/bin/dx-installer.mjs ${args}`,
  };
}
export const FORMAT_VERSION = 1;                 // version of encryptedSecrets
export const PBKDF2_ITERATIONS = 600000;         // OWASP 2023 minimum for PBKDF2-HMAC-SHA256
const MIN_ITERATIONS = 100000, MAX_ITERATIONS = 10000000;   // what an imported file may ask for
const AAD = "dx-installer-config/encryptedSecrets/v1";       // binds the ciphertext to this format
const PASSPHRASE_MIN = 10;

// Answers that are secrets in an exported file: the secrets of the headless mode, plus the private key of the TLS
// certificate (a plain answer for the CLI, but never shared in clear)
export const EXPORT_SECRET_KEYS = [...SECRET_KEYS, "TLS_KEY"];
// The settings of the cloud views (their localStorage) that go in clear, and their credentials (only encrypted)
export const CLOUD_KEYS = {aws: ["region", "name"], azure: ["resourceGroup", "name"], ovh: ["projectId", "region", "name"], gcp: ["projectId", "region", "name"]};
export const CLOUD_SECRET_KEYS = {
  aws: ["accessKeyId", "secretAccessKey", "sessionToken", "rhAuth", "rhClientId", "rhClientSecret", "rhcsToken"],
  azure: ["mode", "tenantId", "clientId", "clientSecret", "subscriptionId"],
  ovh: ["mode", "endpoint", "applicationKey", "applicationSecret", "consumerKey"],
  gcp: ["mode", "key"],
};
// Mode fields are not secrets by themselves: a cloud is only exported when one of its real credentials is set
const CLOUD_MODE_KEYS = ["rhAuth", "mode", "endpoint"];

export class ConfigError extends Error {
  constructor(code, message){ super(message); this.code = code; }
}

const answerKeys = () => Object.keys(schema().properties).filter(k => k !== "schemaVersion" && !FILE_KEYS.includes(k));
const subtle = () => {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new ConfigError("no-crypto", "WebCrypto is not available: the page must be opened over HTTPS or on localhost to encrypt or decrypt secrets");
  return s;
};
/** True when this page can encrypt (WebCrypto needs a secure context: HTTPS or localhost). */
export const canEncrypt = () => !!(globalThis.crypto && globalThis.crypto.subtle);

const b64 = bytes => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const unb64 = str => { const s = atob(str); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o && typeof o[k] === "string" && o[k] !== "").map(k => [k, o[k]]));

async function deriveKey(passphrase, salt, iterations, usage){
  const s = subtle();
  const base = await s.importKey("raw", new TextEncoder().encode(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return s.deriveKey({name: "PBKDF2", hash: "SHA-256", salt, iterations}, base, {name: "AES-GCM", length: 256}, false, [usage]);
}

/** Encrypts an object with a passphrase: the encryptedSecrets envelope of the file. */
export async function encryptSecrets(payload, passphrase, {iterations = PBKDF2_ITERATIONS} = {}){
  if (typeof passphrase !== "string" || passphrase.length < PASSPHRASE_MIN) throw new ConfigError("weak-passphrase", `the passphrase needs at least ${PASSPHRASE_MIN} characters`);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations, "encrypt");
  const data = await subtle().encrypt({name: "AES-GCM", iv, additionalData: new TextEncoder().encode(AAD), tagLength: 128}, key, new TextEncoder().encode(JSON.stringify(payload)));
  return {formatVersion: FORMAT_VERSION, kdf: {name: "PBKDF2", hash: "SHA-256", iterations, salt: b64(salt)}, cipher: {name: "AES-GCM", iv: b64(iv)}, data: b64(new Uint8Array(data))};
}

/** Decrypts the encryptedSecrets envelope. A wrong passphrase (or a modified file) throws ConfigError "wrong-passphrase". */
export async function decryptSecrets(env, passphrase){
  if (!env || typeof env !== "object") throw new ConfigError("bad-envelope", "encryptedSecrets is not valid");
  if (env.formatVersion !== FORMAT_VERSION) throw new ConfigError("bad-envelope", `encryptedSecrets formatVersion ${env.formatVersion} is not supported (this installer reads ${FORMAT_VERSION})`);
  const {kdf = {}, cipher = {}} = env;
  if (kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256" || cipher.name !== "AES-GCM" || typeof env.data !== "string" || typeof kdf.salt !== "string" || typeof cipher.iv !== "string")
    throw new ConfigError("bad-envelope", "encryptedSecrets: unknown algorithm (expected PBKDF2 SHA-256 and AES-GCM)");
  if (!Number.isInteger(kdf.iterations) || kdf.iterations < MIN_ITERATIONS || kdf.iterations > MAX_ITERATIONS)
    throw new ConfigError("bad-envelope", `encryptedSecrets: the iteration count must be between ${MIN_ITERATIONS} and ${MAX_ITERATIONS}`);
  let salt, iv, data;
  try { salt = unb64(kdf.salt); iv = unb64(cipher.iv); data = unb64(env.data); }
  catch { throw new ConfigError("bad-envelope", "encryptedSecrets: invalid base64"); }
  if (salt.length < 16 || iv.length !== 12) throw new ConfigError("bad-envelope", "encryptedSecrets: invalid salt or IV");
  const key = await deriveKey(String(passphrase ?? ""), salt, kdf.iterations, "decrypt");
  let plain;
  try { plain = await subtle().decrypt({name: "AES-GCM", iv, additionalData: new TextEncoder().encode(AAD), tagLength: 128}, key, data); }
  catch { throw new ConfigError("wrong-passphrase", "wrong passphrase, or the file was modified"); }
  try { return JSON.parse(new TextDecoder().decode(plain)); }
  catch { throw new ConfigError("bad-envelope", "encryptedSecrets: the decrypted content is not valid"); }
}

/**
 * The configuration file, as an object (JSON.stringify it to save it).
 * @param {object} form          the answers of the page
 * @param {object} [o.cloud]     settings of the cloud views {aws, azure, ovh, gcp} (their localStorage); only CLOUD_KEYS go out
 * @param {object} [o.cloudSecrets] credentials typed in the cloud views {aws, azure, ovh, gcp}: only with includeSecrets
 * @param {object} [o.defaults]  the default values of the Configuration dialog (#83): in clear without their secrets,
 *                                their secrets only encrypted (with includeSecrets)
 * @param {boolean} [o.includeSecrets] add the secrets, encrypted with o.passphrase
 */
export async function exportConfig(form, {cloud = {}, cloudSecrets = {}, defaults = null, includeSecrets = false, passphrase = "", version = "", now = new Date()} = {}){
  const out = {schemaVersion: SCHEMA_VERSION, exported: {by: `DX Installer Wizard${version ? " " + version : ""}`, at: now.toISOString()}};
  for (const k of answerKeys()) {
    if (EXPORT_SECRET_KEYS.includes(k)) continue;
    const v = form[k];
    if (v === undefined || (v === DEFAULTS[k] && k !== "preset")) continue;
    if (k === "preset" && !v) continue;
    out[k] = v;
  }
  const c = {};
  for (const [name, keys] of Object.entries(CLOUD_KEYS)) { const v = pick(cloud[name], keys); if (Object.keys(v).length) c[name] = v; }
  if (Object.keys(c).length) out.cloud = c;
  const def = splitDefaults(defaults || {});
  { const d = {}, cl = Object.fromEntries(Object.entries(def.plain.cloud).filter(([, v]) => Object.keys(v).length));
    if (Object.keys(def.plain.answers).length) d.answers = def.plain.answers;
    if (Object.keys(cl).length) d.cloud = cl;
    if (Object.keys(d).length) out.defaults = d; }
  if (includeSecrets) {
    const answers = {};
    for (const k of EXPORT_SECRET_KEYS) if (typeof form[k] === "string" && form[k] !== "" && form[k] !== DEFAULTS[k]) answers[k] = form[k];
    const cs = {};
    for (const [name, keys] of Object.entries(CLOUD_SECRET_KEYS)) {
      const v = pick(cloudSecrets[name], keys);
      if (Object.keys(v).some(k => !CLOUD_MODE_KEYS.includes(k))) cs[name] = v;
    }
    const payload = {answers, cloud: cs};
    if (Object.keys(def.secrets).length) payload.defaults = def.secrets;
    out.encryptedSecrets = await encryptSecrets(payload, passphrase);
  }
  return out;
}

/** Reads the text of a file: {file, needsPassphrase, errors}. errors: the checks of the headless schema. */
export function parseConfig(text){
  let file;
  try { file = JSON.parse(text); } catch (e) { return {file: null, needsPassphrase: false, errors: [`not a JSON file: ${e.message}`]}; }
  if (!file || typeof file !== "object" || Array.isArray(file)) return {file: null, needsPassphrase: false, errors: ["the file must hold a JSON object"]};
  // secrets: "include" because an answers file written for the CLI with --secrets include is valid too; a missing
  // preset is fine in the page (the file may have been exported before choosing a deployment)
  const errors = validateAnswers(file, {secrets: "include"}).filter(e => !/^preset is required/.test(e));
  if (file.cloud) for (const [name, v] of Object.entries(file.cloud)) {
    if (!CLOUD_KEYS[name]) errors.push(`cloud.${name} is not known (aws, azure, ovh or gcp)`);
    else if (!v || typeof v !== "object") errors.push(`cloud.${name} must be an object`);
    else for (const [k, x] of Object.entries(v)) if (!CLOUD_KEYS[name].includes(k) || typeof x !== "string") errors.push(`cloud.${name}.${k} is not a known setting`);
  }
  if (file.defaults && typeof file.defaults === "object" && !Array.isArray(file.defaults)) {
    const {answers = {}, cloud = {}, ...rest} = file.defaults;
    for (const k of Object.keys(rest)) errors.push(`defaults.${k} is not known (answers or cloud)`);
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) errors.push("defaults.answers must be an object");
    else {
      for (const k of Object.keys(answers)) {
        if (!DEFAULT_KEYS.includes(k)) errors.push(`defaults.answers.${k} is not a default value`);
        else if (DEFAULT_SECRET_KEYS.includes(k)) errors.push(`defaults.answers.${k} is a secret: only inside encryptedSecrets`);
      }
      for (const e of validateAnswers({preset: "custom", ...Object.fromEntries(Object.entries(answers).filter(([k]) => DEFAULT_KEYS.includes(k)))}, {secrets: "include"})) errors.push(`defaults.answers: ${e}`);
    }
    if (!cloud || typeof cloud !== "object" || Array.isArray(cloud)) errors.push("defaults.cloud must be an object");
    else for (const [name, v] of Object.entries(cloud)) {
      if (!CLOUD_DEFAULT_KEYS[name]) errors.push(`defaults.cloud.${name} is not known (aws, azure, ovh or gcp)`);
      else if (!v || typeof v !== "object") errors.push(`defaults.cloud.${name} must be an object`);
      else for (const [k, x] of Object.entries(v)) {
        if (CLOUD_DEFAULT_SECRET_KEYS[name].includes(k)) errors.push(`defaults.cloud.${name}.${k} is a secret: only inside encryptedSecrets`);
        else if (!CLOUD_DEFAULT_KEYS[name].includes(k) || typeof x !== "string") errors.push(`defaults.cloud.${name}.${k} is not a known setting`);
      }
    }
  }
  return {file, needsPassphrase: !!file.encryptedSecrets, errors};
}

/**
 * The result of importing a parsed file: the new form (the file over the defaults, as the CLI reads it), the cloud
 * settings and credentials, and the list of changes. Decrypts encryptedSecrets with the passphrase when there is one.
 */
export async function importConfig(file, {passphrase, current = DEFAULTS, currentCloud = {}, currentDefaults = null} = {}){
  let secrets = {answers: {}, cloud: {}};
  if (file.encryptedSecrets) {
    if (!passphrase) throw new ConfigError("need-passphrase", "this file has encrypted secrets: type its passphrase");
    secrets = await decryptSecrets(file.encryptedSecrets, passphrase);
    const bad = Object.keys(secrets.answers || {}).filter(k => !EXPORT_SECRET_KEYS.includes(k));
    if (bad.length) throw new ConfigError("bad-envelope", `encryptedSecrets holds unknown keys: ${bad.join(", ")}`);
    const badDef = Object.keys(secrets.defaults || {}).filter(k => !isSecretDefault(k));
    if (badDef.length) throw new ConfigError("bad-envelope", `encryptedSecrets holds unknown default values: ${badDef.join(", ")}`);
  }
  const given = Object.fromEntries(Object.entries(file).filter(([k]) => k !== "schemaVersion" && !FILE_KEYS.includes(k)));
  // secrets already typed in this page stay unless the file brings them (a file without secrets does not erase them)
  const typed = Object.fromEntries(EXPORT_SECRET_KEYS.filter(k => current[k] !== undefined && current[k] !== DEFAULTS[k]).map(k => [k, current[k]]));
  const form = normalise({...DEFAULTS, ...given, ...typed, ...(secrets.answers || {}), envConfirmed: false});
  const cloud = {}, cloudSecrets = {};
  for (const name of Object.keys(CLOUD_KEYS)) {
    if (file.cloud && file.cloud[name]) cloud[name] = pick(file.cloud[name], CLOUD_KEYS[name]);
    if (secrets.cloud && secrets.cloud[name]) cloudSecrets[name] = pick(secrets.cloud[name], CLOUD_SECRET_KEYS[name]);
  }
  // the default values (#83): those of the file (and their secrets, when decrypted); null = the file has none
  const defaults = file.defaults || secrets.defaults ? joinDefaults(file.defaults || {}, secrets.defaults || {}) : null;
  const changes = diffConfig(current, form, currentCloud, cloud, cloudSecrets);
  if (defaults) changes.push(...diffDefaults(currentDefaults || {}, defaults));
  return {form, cloud, cloudSecrets, defaults, changes};
}

/** What the default values of a file change in the saved ones (the keys it brings): [{key, from, to, secret}]. */
export function diffDefaults(before, incoming){
  const b = cleanDefaults(before), n = cleanDefaults(incoming), out = [];
  const one = (path, was = "", to, secret) => { if (was !== to) out.push({key: `defaults.${path}`, from: secret ? (was ? "••••" : "") : was, to: secret ? "••••" : to, secret}); };
  for (const [k, v] of Object.entries(n.answers)) one(`answers.${k}`, b.answers[k], v, DEFAULT_SECRET_KEYS.includes(k));
  for (const [c, v] of Object.entries(n.cloud)) for (const [k, x] of Object.entries(v)) one(`cloud.${c}.${k}`, b.cloud[c][k], x, CLOUD_DEFAULT_SECRET_KEYS[c].includes(k));
  return out;
}

/** What changes: [{key, from, to, secret}]; secret values are never shown, only that they are set. */
export function diffConfig(before, after, beforeCloud = {}, cloud = {}, cloudSecrets = {}){
  const out = [];
  for (const k of answerKeys()) {
    const a = before[k] ?? DEFAULTS[k], b = after[k] ?? DEFAULTS[k];
    if (a === b) continue;
    const secret = EXPORT_SECRET_KEYS.includes(k);
    out.push({key: k, from: secret ? (a ? "••••" : "") : a, to: secret ? (b ? "••••" : "") : b, secret});
  }
  for (const [name, v] of Object.entries(cloud)) for (const [k, x] of Object.entries(v)) {
    const was = (beforeCloud[name] || {})[k] ?? "";
    if (was !== x) out.push({key: `cloud.${name}.${k}`, from: was, to: x, secret: false});
  }
  for (const [name, v] of Object.entries(cloudSecrets)) for (const k of Object.keys(v))
    if (!CLOUD_MODE_KEYS.includes(k)) out.push({key: `cloud.${name}.${k}`, from: "", to: "••••", secret: true});
  return out;
}

// Credentials typed in the cloud views, kept only in memory (never in storage): the export reads them, and an import
// hands them to the view when it opens
const live = {aws: null, azure: null, ovh: null, gcp: null}, pending = {aws: null, azure: null, ovh: null, gcp: null};
// the view calls it from an effect, after its first render: the imported credentials are then forgotten
export const setLiveCloudSecrets = (name, creds) => { live[name] = creds; pending[name] = null; };
export const liveCloudSecrets = () => ({...live});
export const setPendingCloudSecrets = all => { for (const k of Object.keys(pending)) { pending[k] = all[k] || null; if (all[k]) live[k] = {...(live[k] || {}), ...all[k]}; } };
/** The imported credentials of one cloud view (for its initial state; forgotten once the view reports its own). */
export const takePendingCloudSecrets = name => ({...(pending[name] || {})});
