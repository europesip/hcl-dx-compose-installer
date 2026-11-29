// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Headless mode (#23): the engine of the wizard without its web UI, for Node (a Backstage scaffolder action, a CI job,
// a script). It takes the answers of the wizard (the same keys as the form, src/state.js DEFAULTS) and returns exactly
// what the wizard downloads: the dx-install/ folder (install.sh or prepare.sh + demo.sh, RUNBOOK.md, values, secrets,
// BUILD-INFO.txt).
//
// The folder is still run by a person with real helm, following the RUNBOOK: HCL DX is never installed by Argo CD.
//
//   import {generateInstall, schema} from "hcl-dx-compose-installer/headless";
//   const r = generateInstall({answers: {preset: "all", DX_HOST: "dx.example.com", HCL_HARBOR_USER: "me@example.com"}});
//   r.check.err      // [] when the folder is valid
//   r.files          // files without any secret: safe to commit to Git (a merge request, for example)
//   r.secretFiles    // files that hold secrets: keep them out of Git (OpenBao, a password manager, the user's PC)
//   r.zip            // the whole folder, as the wizard downloads it
//
// Secrets: by default (secrets: "omit") the answers must not carry any credential (HCL Harbor CLI secret, API keys,
// passwords): the folder leaves them as commented placeholders in env.sh, to be filled in on the machine that runs it,
// and the passwords the folder needs anyway (wpsadmin, the demo users...) are generated at random for this call and
// only appear in secretFiles. With secrets: "include" the answers may carry them, as in the web wizard.
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
// BUILD-INFO.txt and the scripts name the installer version (src/support.js reads it when it is first loaded)
if (typeof globalThis.__APP_VERSION__ !== "string") globalThis.__APP_VERSION__ = pkg.version;
const {DEFAULTS, applyPreset, SECRET_KEYS} = await import("./state.js");
const {generate, zipBytes, secretValues} = await import("./bundle.js");

export const VERSION = pkg.version;
export const {SCHEMA_VERSION, FILE_KEYS, schema, validateAnswers} = await import("./answers.js");

const randomPassword = () => "Dx" + randomBytes(15).toString("base64url").replace(/[-_]/g, "x") + "9";
// Files that hold a secret: a known secret value, a password hash, or a private key
const SECRET_PATTERNS = [/\{SSHA\}[A-Za-z0-9+/=]{8,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];

/**
 * Generates the installation folder.
 * @param {object} o
 * @param {object} o.answers   the wizard answers (see schema()); preset is required
 * @param {"en"|"es"} [o.lang] language of the RUNBOOK and the messages
 * @param {"omit"|"include"} [o.secrets] "omit" (default): no credential in the answers, folder safe to split for Git
 * @returns {{ok: boolean, check: {err: string[], warn: string[]}, files: object, secretFiles: object, zip: Uint8Array|null,
 *            runbook: string, version: string, schemaVersion: number, generatedPasswords: string[]}}
 */
export function generateInstall({answers, lang = "en", secrets = "omit"} = {}){
  if (!["en", "es"].includes(lang)) throw new Error(`lang must be "en" or "es"`);
  if (!["omit", "include"].includes(secrets)) throw new Error(`secrets must be "omit" or "include"`);
  const errs = validateAnswers(answers, {secrets});
  const base = {version: VERSION, schemaVersion: SCHEMA_VERSION, files: {}, secretFiles: {}, zip: null, runbook: "", generatedPasswords: []};
  if (errs.length) return {...base, ok: false, check: {err: errs, warn: []}};

  const {schemaVersion, exported, cloud, encryptedSecrets, defaults, ...given} = answers;   // eslint-disable-line no-unused-vars
  let form = {...DEFAULTS, ...given};
  const generatedPasswords = [];
  if (secrets === "omit") {   // the folder needs these passwords anyway: random for this call, never the documented default
    form.LAB_PASSWORD = randomPassword(); generatedPasswords.push("LAB_PASSWORD");
    if (form.demoSame === false) { form.DEMO_PASSWORD = randomPassword(); generatedPasswords.push("DEMO_PASSWORD"); }
  }
  form = applyPreset(form, form.preset);   // as the wizard does: the preset, then the dependencies between options
  const r = generate(form, lang);
  if (encryptedSecrets) r.check.warn.push("encryptedSecrets ignored: the secrets of an exported configuration are only decrypted by the web page (import the file there); here they are left out as with any answers file");

  if (secrets === "include") {   // as the web wizard: the folder holds every value; secretFiles says which files have them
    const values = [...new Set([...secretValues(r.s), form.LAB_PASSWORD, form.DEMO_PASSWORD].filter(v => v && String(v).length >= 4))];
    const {files, secretFiles} = split(r.entries, values);
    return {...base, ok: r.check.err.length === 0, check: r.check, files, secretFiles, zip: zipBytes(r.entries), runbook: r.runbook, generatedPasswords};
  }
  // secrets: "omit": the scripts and the RUNBOOK read the generated values from secrets.env (kept out of Git)
  const vars = [[form.LAB_PASSWORD, "DX_LAB_PASSWORD"], [form.DEMO_PASSWORD, "DX_DEMO_PASSWORD"], [r.litellmKey, "LITELLM_MASTER_KEY"]]
    .filter(([v], i, a) => v && String(v).length >= 4 && a.findIndex(([w]) => w === v) === i);
  // credentials left out of the answers: the scripts read them from secrets.env too, where they are filled in
  const SCRIPT = /\/(install|prepare|demo|uninstall)\.sh$/, holes = [];
  for (const e of r.entries) if (SCRIPT.test(e.name) && typeof e.text === "string")
    for (const [ph, key] of e.text.matchAll(/PUT-YOUR-([A-Z-]+?)-HERE/g))
      if (!holes.some(([p]) => p === ph)) holes.push([ph, PLACEHOLDER_VARS[key] || key.replace(/-/g, "_")]);
  const entries = r.entries.map(e => {
    if (typeof e.text !== "string" || !(SCRIPT.test(e.name) || /\/RUNBOOK\.md$/.test(e.name))) return e;
    const subst = SCRIPT.test(e.name) ? [...vars, ...holes] : vars;   // the RUNBOOK keeps naming the placeholders
    let text = e.text.split("\n").map(line => subst.reduce((l, [v, name]) => shellSubst(l, v, name), line)).join("\n");
    const used = subst.filter(([, name]) => text.includes("$" + name) || text.includes("${" + name + "}"));
    if (used.length && e.name.endsWith(".sh")) text = scriptPrologue(text, used.map(([, n]) => n));
    if (e.name.endsWith("RUNBOOK.md")) text = text.replace(/^(# .*\n)/m, m => m + "\n" + RUNBOOK_NOTE[lang] + "\n");
    return {...e, text};
  });
  const now = new Date().toISOString().slice(0, 16).replace("T", " ");
  entries.push({name: "dx-install/secrets.env", mode: 0o100600, text: `# Secrets of this installation, generated by the DX Installer Wizard ${VERSION} (headless) on ${now} UTC.\n` +
    "# Keep this file OUT of Git (password manager, OpenBao...). The scripts read it from their own folder.\n" +
    vars.map(([v, name]) => `export ${name}='${v}'`).join("\n") + "\n" +
    (holes.length ? "# To fill in before running (the scripts stop while one of these placeholders is left):\n" + holes.map(([ph, name]) => `export ${name}='${ph}'`).join("\n") + "\n" : "")});
  const values = vars.map(([v]) => v);
  const {files, secretFiles} = split(entries, values);
  const left = Object.entries(files).filter(([, f]) => typeof f.text === "string" && values.some(v => f.text.includes(v))).map(([p]) => p);
  if (left.length) r.check.err.push("internal: secret values left in " + left.join(", "));
  const runbook = (entries.find(e => e.name.endsWith("/RUNBOOK.md")) || {}).text || r.runbook;
  return {...base, ok: r.check.err.length === 0, check: r.check, files, secretFiles, zip: zipBytes(entries), runbook, generatedPasswords};
}

// Which files hold a secret (a known value, a password hash, a private key): they go to secretFiles
function split(entries, values){
  const files = {}, secretFiles = {};
  for (const e of entries) {
    const path = e.name.replace(/^dx-install\//, ""), f = {text: e.text, mode: e.mode};
    const secret = path === "secrets.env" || (typeof e.text === "string" && (values.some(v => e.text.includes(v)) || SECRET_PATTERNS.some(re => re.test(e.text))));
    (secret ? secretFiles : files)[path] = f;
  }
  return {files, secretFiles};
}

// Replaces a literal value by a shell variable, keeping the quoting valid: inside '...' -> '"$VAR"', inside "..." ->
// ${VAR}, elsewhere -> "${VAR}"
export function shellSubst(line, value, name){
  let out = "", i = 0;
  for (let at = line.indexOf(value); at >= 0; at = line.indexOf(value, i)) {
    const before = line.slice(0, at);
    let sq = false, dq = false;
    for (let k = 0; k < before.length; k++) {
      const c = before[k];
      if (c === "\\" && !sq) { k++; continue; }
      if (c === "'" && !dq) sq = !sq; else if (c === '"' && !sq) dq = !dq;
    }
    out += line.slice(i, at) + (sq ? `'"\${${name}}"'` : dq ? `\${${name}}` : `"\${${name}}"`);
    i = at + value.length;
  }
  return out + line.slice(i);
}

function scriptPrologue(text, names){
  const code = "# Headless mode: the generated passwords are in secrets.env, next to this script (it is not in Git)\n" +
    'if [ -f "$(dirname "$0")/secrets.env" ]; then . "$(dirname "$0")/secrets.env"; else echo "secrets.env not found next to $0 (it is not in Git): ' +
    'copy it here before running" >&2; fi\n' + `: "\${${names[0]}:=}"` + names.slice(1).map(n => ` "\${${n}:=}"`).join("") + "\n";
  const m = text.match(/^set -[^\n]*\n/m);
  if (m) return text.slice(0, m.index + m[0].length) + code + text.slice(m.index + m[0].length);
  const nl = text.indexOf("\n");
  return text.slice(0, nl + 1) + code + text.slice(nl + 1);
}

const PLACEHOLDER_VARS = {"HCL-HARBOR-CLI-SECRET": "HCL_HARBOR_TOKEN", "HCL-ACCOUNT-EMAIL": "HCL_HARBOR_USER", "BEDROCK-API-KEY": "AWS_BEARER_TOKEN_BEDROCK"};

const RUNBOOK_NOTE = {
  en: "> 🔐 **Generated without secrets (headless mode).** The passwords of this installation are in `secrets.env`, which is not in Git: put it next to the scripts before running them, and run `source secrets.env` before copying a command of this RUNBOOK. The HCL Harbor CLI secret and the API keys are asked for when they are needed.",
  es: "> 🔐 **Generado sin secretos (modo headless).** Las contraseñas de esta instalación están en `secrets.env`, que no está en Git: ponlo junto a los scripts antes de ejecutarlos, y ejecuta `source secrets.env` antes de copiar un comando de este RUNBOOK. El secreto CLI de HCL Harbor y las claves de API se piden cuando hacen falta.",
};
