// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Default values (#83): the values asked in step 4 (Details) and the settings and credentials of the cloud screens,
// set once in the Configuration dialog, so that those screens start already filled in. The same keys as the answers
// of the headless mode (src/answers.js) and the cloud settings of the export (src/config-file.js), so defaults are
// answers.
//
//   {answers: {HCL_HARBOR_USER, HCL_HARBOR_TOKEN, DX_HOST, LAB_PASSWORD, LLM_PROVIDER, OPENROUTER_API_KEY, ...},
//    cloud: {aws: {region, name, accessKeyId, secretAccessKey, ...}, azure: {...}, ovh: {...}, gcp: {...}}}
//
// Where they are kept:
//   - the values that are not secrets: localStorage dxi-defaults (in the desktop app too: the storage of its window);
//   - the secrets: in the desktop app, the keyring of the system (Windows Credential Manager, through the local API
//     of the app, desktop/secrets.go); in a browser, only for this session (sessionStorage) unless the user ticks
//     "Remember on this device" (then localStorage, with a warning). Never in localStorage without that choice.
// A default fills a value only while it still has its factory value: what the user typed is never overwritten.
import {DEFAULTS, SECRET_KEYS} from "./state.js";
import {validateAnswers} from "./answers.js";
import {parseSopsKeys} from "./sops.js";
import {REGIONS} from "./aws.js";
import {OVH_REGIONS} from "./ovh.js";
import {GCP_REGIONS} from "./gcp.js";

// Step 4 (Details): registry, DX access, AI provider, SOPS
export const DEFAULT_KEYS = ["HCL_HARBOR_USER", "HCL_HARBOR_TOKEN", "altRegistry", "REGISTRY", "REGISTRY_USER", "REGISTRY_PASSWORD", "HCL_EMAIL",
  "REGISTRY_SCOPE", "REGISTRY_LAYOUT", "DX_HOST", "LAB_PASSWORD", "demoSame", "DEMO_PASSWORD",
  "LLM_PROVIDER", "OPENROUTER_API_KEY", "BEDROCK_API_KEY", "BEDROCK_REGION", "ANTHROPIC_API_KEY", "sops", "SOPS_KEYS"];
export const DEFAULT_SECRET_KEYS = DEFAULT_KEYS.filter(k => SECRET_KEYS.includes(k));
// The cloud screens: their settings (as the export, CLOUD_KEYS of src/config-file.js) and their credentials
export const CLOUD_DEFAULT_KEYS = {aws: ["region", "name"], azure: ["resourceGroup", "name"], ovh: ["projectId", "region", "name"], gcp: ["projectId", "region", "name"]};
export const CLOUD_DEFAULT_SECRET_KEYS = {aws: ["accessKeyId", "secretAccessKey", "sessionToken"], azure: ["tenantId", "clientId", "clientSecret", "subscriptionId"],
  ovh: ["endpoint", "applicationKey", "applicationSecret", "consumerKey"], gcp: ["key"]};
// What the cloud screens start with when nothing is saved
export const CLOUD_FACTORY = {aws: {region: "eu-west-1", name: "dx-compose-poc", accessKeyId: "", secretAccessKey: "", sessionToken: ""},
  azure: {resourceGroup: "", name: "dx-compose-poc", tenantId: "", clientId: "", clientSecret: "", subscriptionId: ""},
  ovh: {projectId: "", region: "DE1", name: "dx-compose-poc", endpoint: "ovh-eu", applicationKey: "", applicationSecret: "", consumerKey: ""},
  gcp: {projectId: "", region: "europe-southwest1", name: "dx-compose-poc", key: ""}};
export const CLOUDS = Object.keys(CLOUD_DEFAULT_KEYS);

// The checks of the cloud screens (shared with src/*-view.jsx)
export const NAME_RE = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
export const GUID_RE = /^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;
export const OVH_KEY_RE = /^[A-Za-z0-9]{8,64}$/, OVH_PROJECT_RE = /^[0-9a-f]{32}$/;
export const GCP_PROJECT_RE = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
export const OVH_ENDPOINTS = ["ovh-eu", "ovh-ca", "ovh-us"];
/** The e-mail of a Google Cloud service account JSON key ("" when the text is not one). */
export const keyEmail = text => { try { const k = JSON.parse(text); return k && k.type === "service_account" && k.private_key ? String(k.client_email || "") : ""; } catch { return ""; } };

export const emptyDefaults = () => ({answers: {}, cloud: {aws: {}, azure: {}, ovh: {}, gcp: {}}});
const isStr = v => typeof v === "string";

/** Only the known keys, without empty strings and without the values that equal the factory value (they change nothing). */
export function cleanDefaults(d){
  const out = emptyDefaults();
  const a = (d && d.answers) || {};
  for (const k of DEFAULT_KEYS) {
    const v = a[k];
    if (typeof DEFAULTS[k] === "boolean" ? typeof v !== "boolean" : !isStr(v) || v === "") continue;
    if (v === DEFAULTS[k]) continue;
    out.answers[k] = v;
  }
  for (const c of CLOUDS) {
    const src = (d && d.cloud && d.cloud[c]) || {};
    for (const k of [...CLOUD_DEFAULT_KEYS[c], ...CLOUD_DEFAULT_SECRET_KEYS[c]])
      if (isStr(src[k]) && src[k] !== "" && src[k] !== CLOUD_FACTORY[c][k]) out.cloud[c][k] = src[k];
  }
  return out;
}

export const isSecretDefault = path => {
  const [scope, a, b] = path.split(".");
  return scope === "answers" ? DEFAULT_SECRET_KEYS.includes(a) : scope === "cloud" && !!CLOUD_DEFAULT_SECRET_KEYS[a] && CLOUD_DEFAULT_SECRET_KEYS[a].includes(b);
};

/** {plain, secrets}: plain = the defaults without the secrets; secrets = a flat map "answers.KEY" / "cloud.aws.key". */
export function splitDefaults(d){
  const c = cleanDefaults(d), plain = emptyDefaults(), secrets = {};
  for (const [k, v] of Object.entries(c.answers)) if (DEFAULT_SECRET_KEYS.includes(k)) secrets[`answers.${k}`] = v; else plain.answers[k] = v;
  for (const cl of CLOUDS) for (const [k, v] of Object.entries(c.cloud[cl])) {
    if (CLOUD_DEFAULT_SECRET_KEYS[cl].includes(k)) secrets[`cloud.${cl}.${k}`] = v; else plain.cloud[cl][k] = v;
  }
  return {plain, secrets};
}

/** The reverse of splitDefaults (unknown entries are dropped). */
export function joinDefaults(plain, secrets = {}){
  const d = cleanDefaults(plain);
  const out = {answers: {...d.answers}, cloud: Object.fromEntries(CLOUDS.map(c => [c, {...d.cloud[c]}]))};
  for (const [path, v] of Object.entries(secrets || {})) {
    if (!isStr(v) || !isSecretDefault(path)) continue;
    const [scope, a, b] = path.split(".");
    if (scope === "answers") out.answers[a] = v; else out.cloud[a][b] = v;
  }
  return cleanDefaults(out);
}

/** Merges defaults: what `patch` brings replaces what `base` has (a key set to "" in patch removes it). */
export function mergeDefaults(base, patch){
  const b = cleanDefaults(base), out = {answers: {...b.answers}, cloud: Object.fromEntries(CLOUDS.map(c => [c, {...b.cloud[c]}]))};
  for (const [k, v] of Object.entries((patch && patch.answers) || {})) if (DEFAULT_KEYS.includes(k)) out.answers[k] = v;
  for (const c of CLOUDS) for (const [k, v] of Object.entries((patch && patch.cloud && patch.cloud[c]) || {})) out.cloud[c][k] = v;
  return cleanDefaults(out);
}

/** The keys of the form that the defaults fill: those that still have their factory value. Returns the patch. */
export function fillPatch(form, d){
  const patch = {};
  for (const [k, v] of Object.entries(cleanDefaults(d).answers)) {
    const cur = form[k];
    if (cur === undefined || cur === DEFAULTS[k]) patch[k] = v;
  }
  return patch;
}

/** The starting values of a cloud screen: its saved setting, unless it is the factory value; then the default. */
export function cloudStart(name, saved = {}, d){
  const def = cleanDefaults(d).cloud[name], f = CLOUD_FACTORY[name], out = {};
  for (const k of CLOUD_DEFAULT_KEYS[name]) out[k] = isStr(saved[k]) && saved[k] !== "" && saved[k] !== f[k] ? saved[k] : def[k] ?? f[k];
  for (const k of CLOUD_DEFAULT_SECRET_KEYS[name]) out[k] = def[k] ?? f[k];
  return out;
}

/** The defaults that the values of step 4 would set ("Save as default"): only non-empty values. */
export function defaultsFromForm(form){
  const answers = {};
  for (const k of DEFAULT_KEYS) {
    const v = form[k];
    if (typeof DEFAULTS[k] === "boolean" ? typeof v === "boolean" : isStr(v) && v.trim() !== "") answers[k] = v;
  }
  return {answers};
}
/** True when saving `patch` would change the defaults. */
export const changesDefaults = (d, patch) => JSON.stringify(mergeDefaults(d, patch)) !== JSON.stringify(cleanDefaults(d));

/**
 * The checks of the defaults, as in step 4 and the cloud screens: {path: code}. Codes: type (a wrong type or value),
 * sops-private (a private age key), sops-bad (a line that is not a public key), name, guid, ovh-key, ovh-project,
 * gcp-project, gcp-key, region.
 */
export function checkDefaults(d){
  const errs = {}, c = d || emptyDefaults(), a = c.answers || {};
  const known = Object.fromEntries(Object.entries(a).filter(([k]) => DEFAULT_KEYS.includes(k)));
  for (const e of validateAnswers({preset: "custom", ...known}, {secrets: "include"})) {
    const k = DEFAULT_KEYS.find(x => e.startsWith(x + " "));
    if (k) errs[`answers.${k}`] = "type";
  }
  if (a.SOPS_KEYS) { const s = parseSopsKeys(a.SOPS_KEYS); if (s.privateKey) errs["answers.SOPS_KEYS"] = "sops-private"; else if (s.bad.length) errs["answers.SOPS_KEYS"] = "sops-bad"; }
  const cl = c.cloud || {}, has = (n, k) => cl[n] && isStr(cl[n][k]) && cl[n][k] !== "";
  for (const n of CLOUDS) if (has(n, "name") && !NAME_RE.test(cl[n].name)) errs[`cloud.${n}.name`] = "name";
  if (has("aws", "region") && !REGIONS.includes(cl.aws.region)) errs["cloud.aws.region"] = "region";
  for (const k of ["tenantId", "clientId", "subscriptionId"]) if (has("azure", k) && !GUID_RE.test(cl.azure[k])) errs[`cloud.azure.${k}`] = "guid";
  for (const k of ["applicationKey", "applicationSecret", "consumerKey"]) if (has("ovh", k) && !OVH_KEY_RE.test(cl.ovh[k])) errs[`cloud.ovh.${k}`] = "ovh-key";
  if (has("ovh", "projectId") && !OVH_PROJECT_RE.test(cl.ovh.projectId)) errs["cloud.ovh.projectId"] = "ovh-project";
  if (has("ovh", "region") && !(cl.ovh.region in OVH_REGIONS)) errs["cloud.ovh.region"] = "region";
  if (has("ovh", "endpoint") && !OVH_ENDPOINTS.includes(cl.ovh.endpoint)) errs["cloud.ovh.endpoint"] = "region";
  if (has("gcp", "projectId") && !GCP_PROJECT_RE.test(cl.gcp.projectId)) errs["cloud.gcp.projectId"] = "gcp-project";
  if (has("gcp", "region") && !(cl.gcp.region in GCP_REGIONS)) errs["cloud.gcp.region"] = "region";
  if (has("gcp", "key") && !keyEmail(cl.gcp.key)) errs["cloud.gcp.key"] = "gcp-key";
  return errs;
}

/** How many values are set (secrets apart), for the summary of the dialog. */
export function countDefaults(d){
  const c = cleanDefaults(d);
  let plain = 0, secret = 0;
  for (const k of Object.keys(c.answers)) DEFAULT_SECRET_KEYS.includes(k) ? secret++ : plain++;
  for (const n of CLOUDS) for (const k of Object.keys(c.cloud[n])) CLOUD_DEFAULT_SECRET_KEYS[n].includes(k) ? secret++ : plain++;
  return {plain, secret};
}

// ---------------------------------------------------------------------------------------------
// Storage (browser only)
export const LS_DEFAULTS = "dxi-defaults", LS_DEFAULT_SECRETS = "dxi-defaults-secrets";
const read = (st, k) => { try { const v = st && st.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };
const write = (st, k, v) => { try { if (v == null) st.removeItem(k); else st.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } };
const ls = () => { try { return globalThis.localStorage; } catch { return null; } };
const ss = () => { try { return globalThis.sessionStorage; } catch { return null; } };

/**
 * Reads the defaults. `desktop`: the call to the local API of the app (desktopCall of src/desktop.js) or null in a
 * browser. Returns {defaults, store} with store: keyring | memory (the desktop app) · device | session (a browser).
 */
export async function loadDefaults(desktop){
  const plain = read(ls(), LS_DEFAULTS) || emptyDefaults();
  if (desktop) {
    try {
      const r = await desktop("/secrets");
      return {defaults: joinDefaults(plain, r.values || {}), store: r.mode === "keyring" ? "keyring" : "memory"};
    } catch { /* an app without /secrets: as a browser */ }
  }
  const dev = read(ls(), LS_DEFAULT_SECRETS);
  if (dev) return {defaults: joinDefaults(plain, dev), store: "device"};
  return {defaults: joinDefaults(plain, read(ss(), LS_DEFAULT_SECRETS) || {}), store: "session"};
}

/** Saves the defaults (they replace the saved ones). `remember`: in a browser, keep the secrets on this device. */
export async function saveDefaults(d, {desktop = null, remember = false} = {}){
  const {plain, secrets} = splitDefaults(d);
  write(ls(), LS_DEFAULTS, plain);
  if (desktop) {
    try {
      const r = await desktop("/secrets", {method: "PUT", body: {values: secrets}});
      write(ls(), LS_DEFAULT_SECRETS, null); write(ss(), LS_DEFAULT_SECRETS, null);
      return {defaults: joinDefaults(plain, secrets), store: r.mode === "keyring" ? "keyring" : "memory"};
    } catch (e) { if (!/not found|HTTP 404/.test(String(e && e.message))) throw e; }
  }
  const empty = !Object.keys(secrets).length;
  if (remember) { write(ls(), LS_DEFAULT_SECRETS, empty ? null : secrets); write(ss(), LS_DEFAULT_SECRETS, null); }
  else { write(ss(), LS_DEFAULT_SECRETS, empty ? null : secrets); write(ls(), LS_DEFAULT_SECRETS, null); }
  return {defaults: joinDefaults(plain, secrets), store: remember ? "device" : "session"};
}

/** The defaults that the values of a cloud screen would set ("Save as default"): only non-empty values. */
export function cloudPatch(name, values){
  const v = {};
  for (const k of [...CLOUD_DEFAULT_KEYS[name], ...CLOUD_DEFAULT_SECRET_KEYS[name]]) if (isStr(values[k]) && values[k].trim() !== "") v[k] = values[k];
  return {cloud: {[name]: v}};
}
