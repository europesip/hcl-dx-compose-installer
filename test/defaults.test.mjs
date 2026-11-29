// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test) of #83: the default values of the Configuration dialog (src/defaults.js), where they are kept
// (browser storage, the keyring of the desktop app) and how they travel in the exported configuration (src/config-file.js).
import {test} from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS} from "../src/state.js";
import {cleanDefaults, splitDefaults, joinDefaults, mergeDefaults, fillPatch, cloudStart, checkDefaults, defaultsFromForm, cloudPatch,
  changesDefaults, countDefaults, loadDefaults, saveDefaults, emptyDefaults, DEFAULT_KEYS, LS_DEFAULTS, LS_DEFAULT_SECRETS} from "../src/defaults.js";
import {exportConfig, parseConfig, importConfig} from "../src/config-file.js";
import {generateInstall} from "../src/headless.js";

const SAMPLE = {answers: {HCL_HARBOR_USER: "someone@example.com", HCL_HARBOR_TOKEN: "cli-secret", DX_HOST: "dx.example.com", LAB_PASSWORD: "Pass-1234",
  LLM_PROVIDER: "bedrock", BEDROCK_API_KEY: "bedrock-key", demoSame: true, UNKNOWN: "x", SOPS_KEYS: ""},
  cloud: {aws: {region: "eu-central-1", name: "dx-compose-poc", accessKeyId: "AKIAEXAMPLE", secretAccessKey: "aws-secret"}, gcp: {projectId: "my-project-1"}}};

test("clean: only known keys, no empty values, no factory values", () => {
  const c = cleanDefaults(SAMPLE);
  assert.deepEqual(Object.keys(c.answers).sort(), ["BEDROCK_API_KEY", "DX_HOST", "HCL_HARBOR_TOKEN", "HCL_HARBOR_USER", "LAB_PASSWORD", "LLM_PROVIDER"]);
  assert.deepEqual(c.cloud.aws, {region: "eu-central-1", accessKeyId: "AKIAEXAMPLE", secretAccessKey: "aws-secret"});   // the factory name is dropped
  assert.ok(DEFAULT_KEYS.every(k => k in DEFAULTS), "every default is an answer of the headless mode");
});

test("split / join: the secrets apart, and back", () => {
  const {plain, secrets} = splitDefaults(SAMPLE);
  assert.equal(JSON.stringify(plain).includes("cli-secret"), false);
  assert.equal(JSON.stringify(plain).includes("AKIAEXAMPLE"), false);
  assert.deepEqual(secrets, {"answers.HCL_HARBOR_TOKEN": "cli-secret", "answers.LAB_PASSWORD": "Pass-1234", "answers.BEDROCK_API_KEY": "bedrock-key",
    "cloud.aws.accessKeyId": "AKIAEXAMPLE", "cloud.aws.secretAccessKey": "aws-secret"});
  assert.deepEqual(joinDefaults(plain, secrets), cleanDefaults(SAMPLE));
  // a secret of an unknown key, or a plain value in the secrets, is dropped
  assert.deepEqual(joinDefaults(emptyDefaults(), {"answers.DX_HOST": "x", "cloud.aws.region": "x", "answers.NOPE": "x"}), emptyDefaults());
});

test("fill: only the values that still have their factory value", () => {
  const form = {...DEFAULTS, HCL_HARBOR_USER: "typed@example.com"};
  const patch = fillPatch(form, SAMPLE);
  assert.equal(patch.HCL_HARBOR_USER, undefined, "what the user typed is never replaced");
  assert.equal(patch.HCL_HARBOR_TOKEN, "cli-secret");
  assert.equal(patch.LAB_PASSWORD, "Pass-1234");   // the documented default is a factory value
  assert.equal(patch.LLM_PROVIDER, "bedrock");
});

test("cloud screens: the saved setting unless it is the factory value, then the default", () => {
  assert.deepEqual(cloudStart("aws", {}, SAMPLE), {region: "eu-central-1", name: "dx-compose-poc", accessKeyId: "AKIAEXAMPLE", secretAccessKey: "aws-secret", sessionToken: ""});
  assert.equal(cloudStart("aws", {region: "eu-west-1"}, SAMPLE).region, "eu-central-1", "eu-west-1 is the factory region");
  assert.equal(cloudStart("aws", {region: "us-east-1"}, SAMPLE).region, "us-east-1");
  assert.equal(cloudStart("gcp", {}, SAMPLE).projectId, "my-project-1");
  assert.equal(cloudStart("ovh", {}, null).endpoint, "ovh-eu");
});

test("merge, Save as default and its changes", () => {
  const m = mergeDefaults(SAMPLE, {answers: {DX_HOST: "", HCL_HARBOR_USER: "new@example.com"}, cloud: {azure: {resourceGroup: "rg-dx"}}});
  assert.equal(m.answers.DX_HOST, undefined, "an empty value removes the default");
  assert.equal(m.answers.HCL_HARBOR_USER, "new@example.com");
  assert.equal(m.cloud.azure.resourceGroup, "rg-dx");
  assert.equal(m.answers.HCL_HARBOR_TOKEN, "cli-secret");
  const p = defaultsFromForm({...DEFAULTS, HCL_HARBOR_USER: "someone@example.com", HCL_HARBOR_TOKEN: "", DX_HOST: "dx.example.com"});
  assert.equal("HCL_HARBOR_TOKEN" in p.answers, false, "an empty field on the screen does not clear a default");
  assert.equal(changesDefaults(SAMPLE, {answers: {HCL_HARBOR_USER: "someone@example.com"}}), false);
  assert.equal(changesDefaults(SAMPLE, {answers: {HCL_HARBOR_USER: "other@example.com"}}), true);
  assert.deepEqual(cloudPatch("aws", {region: "eu-west-3", name: "dx-x", accessKeyId: "", secretAccessKey: "s", sessionToken: ""}), {cloud: {aws: {region: "eu-west-3", name: "dx-x", secretAccessKey: "s"}}});
  assert.deepEqual(countDefaults(SAMPLE), {plain: 5, secret: 5});
});

test("checks: the same rules as step 4 and the cloud screens", () => {
  assert.deepEqual(checkDefaults(SAMPLE), {});
  const e = checkDefaults({answers: {LLM_PROVIDER: "other", altRegistry: "yes", SOPS_KEYS: "AGE-SECRET-KEY-1QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ"},
    cloud: {aws: {region: "mars-1", name: "Bad Name"}, azure: {tenantId: "nope"}, ovh: {projectId: "x", applicationKey: "!"}, gcp: {projectId: "1", key: "{}"}}});
  assert.equal(e["answers.LLM_PROVIDER"], "type");
  assert.equal(e["answers.altRegistry"], "type");
  assert.equal(e["answers.SOPS_KEYS"], "sops-private");
  assert.equal(e["cloud.aws.region"], "region");
  assert.equal(e["cloud.aws.name"], "name");
  assert.equal(e["cloud.azure.tenantId"], "guid");
  assert.equal(e["cloud.ovh.projectId"], "ovh-project");
  assert.equal(e["cloud.ovh.applicationKey"], "ovh-key");
  assert.equal(e["cloud.gcp.projectId"], "gcp-project");
  assert.equal(e["cloud.gcp.key"], "gcp-key");
});

// a Storage in memory, as localStorage / sessionStorage of a browser
class MemStorage { constructor(){ this.m = new Map(); } getItem(k){ return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v){ this.m.set(k, String(v)); } removeItem(k){ this.m.delete(k); } }
const withStorage = async fn => {
  const ls = new MemStorage(), ss = new MemStorage();
  globalThis.localStorage = ls; globalThis.sessionStorage = ss;
  try { await fn(ls, ss); } finally { delete globalThis.localStorage; delete globalThis.sessionStorage; }
};

test("browser: the secrets only for the session, or on this device when asked", () => withStorage(async (ls, ss) => {
  let r = await saveDefaults(SAMPLE);
  assert.equal(r.store, "session");
  assert.equal(ls.getItem(LS_DEFAULTS).includes("cli-secret"), false);
  assert.equal(ls.getItem(LS_DEFAULT_SECRETS), null, "never in localStorage without the choice");
  assert.ok(ss.getItem(LS_DEFAULT_SECRETS).includes("cli-secret"));
  assert.deepEqual((await loadDefaults(null)).defaults, cleanDefaults(SAMPLE));
  r = await saveDefaults(SAMPLE, {remember: true});
  assert.equal(r.store, "device");
  assert.ok(ls.getItem(LS_DEFAULT_SECRETS).includes("cli-secret"));
  assert.equal(ss.getItem(LS_DEFAULT_SECRETS), null);
  assert.equal((await loadDefaults(null)).store, "device");
  await saveDefaults(emptyDefaults(), {remember: true});
  assert.equal(ls.getItem(LS_DEFAULT_SECRETS), null);
}));

test("desktop app: the secrets through the local API (the keyring), never in the browser storage", () => withStorage(async (ls, ss) => {
  const kept = {};
  const desktop = async (path, opts = {}) => {
    assert.equal(path, "/secrets");
    if (opts.method === "PUT") { Object.keys(kept).forEach(k => delete kept[k]); Object.assign(kept, opts.body.values); return {mode: "keyring", count: Object.keys(kept).length}; }
    return {mode: "keyring", values: {...kept}};
  };
  ss.setItem(LS_DEFAULT_SECRETS, JSON.stringify({"answers.HCL_HARBOR_TOKEN": "old"}));
  const r = await saveDefaults(SAMPLE, {desktop, remember: true});
  assert.equal(r.store, "keyring");
  assert.equal(kept["answers.HCL_HARBOR_TOKEN"], "cli-secret");
  assert.equal(ls.getItem(LS_DEFAULT_SECRETS), null); assert.equal(ss.getItem(LS_DEFAULT_SECRETS), null);
  assert.equal(ls.getItem(LS_DEFAULTS).includes("cli-secret"), false);
  const back = await loadDefaults(desktop);
  assert.equal(back.store, "keyring");
  assert.deepEqual(back.defaults, cleanDefaults(SAMPLE));
}));

test("export / import: the defaults in clear without secrets, their secrets only encrypted", async () => {
  const plainFile = await exportConfig({...DEFAULTS, preset: "custom", DX_HOST: "dx-demo.example.com"}, {defaults: SAMPLE});
  assert.deepEqual(plainFile.defaults, {answers: {HCL_HARBOR_USER: "someone@example.com", DX_HOST: "dx.example.com", LLM_PROVIDER: "bedrock"}, cloud: {aws: {region: "eu-central-1"}, gcp: {projectId: "my-project-1"}}});
  assert.equal(JSON.stringify(plainFile).includes("cli-secret"), false);
  assert.equal(JSON.stringify(plainFile).includes("AKIAEXAMPLE"), false);
  // the CLI ignores them
  const g = generateInstall({answers: plainFile});
  assert.equal(g.ok, true, g.check.err.join("; "));

  const enc = await exportConfig({...DEFAULTS, preset: "custom"}, {defaults: SAMPLE, includeSecrets: true, passphrase: "a long passphrase"});
  assert.equal(JSON.stringify(enc).includes("cli-secret"), false);
  const p = parseConfig(JSON.stringify(enc));
  assert.deepEqual(p.errors, []);
  const r = await importConfig(p.file, {passphrase: "a long passphrase", current: DEFAULTS, currentDefaults: {answers: {DX_HOST: "old.example.com"}}});
  assert.deepEqual(r.defaults, cleanDefaults(SAMPLE));
  const ch = Object.fromEntries(r.changes.filter(c => c.key.startsWith("defaults.")).map(c => [c.key, c]));
  assert.deepEqual(ch["defaults.answers.DX_HOST"], {key: "defaults.answers.DX_HOST", from: "old.example.com", to: "dx.example.com", secret: false});
  assert.equal(ch["defaults.answers.HCL_HARBOR_TOKEN"].to, "••••");
  // without the passphrase ("import without the secrets"): the plain defaults only
  const {encryptedSecrets, ...noSecrets} = enc;   // eslint-disable-line no-unused-vars
  assert.equal((await importConfig(noSecrets, {})).defaults.answers.HCL_HARBOR_TOKEN, undefined);
  assert.equal((await importConfig({schemaVersion: 1}, {})).defaults, null, "a file without defaults leaves them alone");
});

test("import: a secret default in clear, or an unknown one, is refused", () => {
  const errs = parseConfig(JSON.stringify({schemaVersion: 1, defaults: {answers: {HCL_HARBOR_TOKEN: "x", NOPE: "y", LLM_PROVIDER: "z"}, cloud: {aws: {secretAccessKey: "s"}, mars: {}}, other: {}}})).errors.join("\n");
  assert.match(errs, /defaults\.answers\.HCL_HARBOR_TOKEN is a secret/);
  assert.match(errs, /defaults\.answers\.NOPE is not a default value/);
  assert.match(errs, /LLM_PROVIDER must be one of/);
  assert.match(errs, /defaults\.cloud\.aws\.secretAccessKey is a secret/);
  assert.match(errs, /defaults\.cloud\.mars is not known/);
  assert.match(errs, /defaults\.other is not known/);
});
