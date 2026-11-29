// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test) of #66: export and import of the configuration (src/config-file.js), in the answers format of
// the headless mode, with the secrets encrypted with a passphrase.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {validateAnswers, generateInstall} from "../src/headless.js";

// loaded after headless.js (it sets the installer version first)
const {DEFAULTS, normalise, applyPreset} = await import("../src/state.js");
const C = await import("../src/config-file.js");

const ROOT = path.resolve(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/dx-installer.mjs");
const PASS = "correct horse battery staple";
const SECRETS = {HCL_HARBOR_TOKEN: "harbor-cli-secret-123", OPENROUTER_API_KEY: "sk-or-v1-abcdef", LAB_PASSWORD: "Lab-Passw0rd!", TLS_KEY: "-----BEGIN PRIVATE KEY-----\nMIIEv\n-----END PRIVATE KEY-----"};
const FORM = applyPreset({...DEFAULTS, envSource: "aws", awsKind: "eks", DX_HOST: "dx.example.com", HCL_HARBOR_USER: "someone@example.com",
  DX_NS: "dx-test", dxcLicense: true, DX_TIMEZONE: "UTC", envConfirmed: true, ...SECRETS}, "all");
const CLOUD = {aws: {region: "eu-central-1", name: "dx-poc-1", env: {name: "dx-poc-1", publicIp: "203.0.113.10"}, jobId: "j-1"},
  azure: {resourceGroup: "rg-dx", name: "dx-az"}, ovh: {projectId: "0123456789abcdef", region: "GRA11", name: "dx-ovh"}};
const CLOUD_SECRETS = {aws: {accessKeyId: "AKIAEXAMPLEEXAMPLE12", secretAccessKey: "aws-secret-key-value", sessionToken: "", rhAuth: "sa", rhClientId: "", rhClientSecret: "", rhcsToken: ""},
  azure: {mode: "sp", tenantId: "", clientId: "", clientSecret: "", subscriptionId: ""},   // nothing typed: not exported
  ovh: {mode: "keys", endpoint: "ovh-eu", applicationKey: "ovh-app-key", applicationSecret: "ovh-app-secret", consumerKey: "ovh-consumer-key"}};
const allSecretValues = [...Object.values(SECRETS), "AKIAEXAMPLEEXAMPLE12", "aws-secret-key-value", "ovh-app-key", "ovh-app-secret", "ovh-consumer-key"];

test("export without secrets: no secret, only what differs from the defaults, cloud settings without credentials", async () => {
  const f = await C.exportConfig(FORM, {cloud: CLOUD, cloudSecrets: CLOUD_SECRETS, version: "2.16.0"});
  const text = JSON.stringify(f);
  for (const v of allSecretValues) assert.ok(!text.includes(v), `secret value in the file: ${v}`);
  for (const k of C.EXPORT_SECRET_KEYS) assert.equal(f[k], undefined, k);
  assert.equal(f.encryptedSecrets, undefined);
  assert.equal(f.schemaVersion, 1);
  assert.equal(f.exported.by, "DX Installer Wizard 2.16.0");
  assert.equal(f.preset, "all"); assert.equal(f.DX_HOST, "dx.example.com"); assert.equal(f.awsKind, "eks");
  assert.equal(f.SC_RWO, undefined, "defaults are left out");
  assert.equal(f.envConfirmed, undefined, "state of the pages is not an answer");
  assert.deepEqual(f.cloud, {aws: {region: "eu-central-1", name: "dx-poc-1"}, azure: {resourceGroup: "rg-dx", name: "dx-az"}, ovh: {projectId: "0123456789abcdef", region: "GRA11", name: "dx-ovh"}});
  assert.deepEqual(validateAnswers(f), [], "valid for the headless mode with secrets omit");
});

test("round trip page -> file -> page without secrets", async () => {
  const f = JSON.parse(JSON.stringify(await C.exportConfig(FORM, {cloud: CLOUD})));
  const p = C.parseConfig(JSON.stringify(f));
  assert.deepEqual(p.errors, []); assert.equal(p.needsPassphrase, false);
  const r = await C.importConfig(p.file, {current: DEFAULTS});
  const {envConfirmed, ...expected} = normalise({...FORM, ...Object.fromEntries(C.EXPORT_SECRET_KEYS.map(k => [k, DEFAULTS[k]]))});   // eslint-disable-line no-unused-vars
  for (const [k, v] of Object.entries(expected)) assert.deepEqual(r.form[k], v, k);
  assert.equal(r.form.envConfirmed, false);
  assert.deepEqual(r.cloud.aws, {region: "eu-central-1", name: "dx-poc-1"});
  assert.deepEqual(r.cloudSecrets, {});
  assert.ok(r.changes.some(c => c.key === "DX_HOST" && c.from === "" && c.to === "dx.example.com"));
  assert.ok(r.changes.some(c => c.key === "cloud.aws.region" && c.to === "eu-central-1"));
});

test("round trip with secrets: encrypted (PBKDF2-SHA256 600 000 + AES-GCM), never in plain text, restored with the passphrase", async () => {
  const f = await C.exportConfig(FORM, {cloud: CLOUD, cloudSecrets: CLOUD_SECRETS, includeSecrets: true, passphrase: PASS});
  const text = JSON.stringify(f);
  for (const v of allSecretValues) assert.ok(!text.includes(v), `secret value in plain text: ${v}`);
  const e = f.encryptedSecrets;
  assert.equal(e.formatVersion, 1);
  assert.deepEqual([e.kdf.name, e.kdf.hash, e.cipher.name], ["PBKDF2", "SHA-256", "AES-GCM"]);
  assert.ok(e.kdf.iterations >= 600000);
  assert.equal(Buffer.from(e.kdf.salt, "base64").length, 16); assert.equal(Buffer.from(e.cipher.iv, "base64").length, 12);
  const f2 = await C.exportConfig(FORM, {includeSecrets: true, passphrase: PASS});
  assert.notEqual(f2.encryptedSecrets.kdf.salt, e.kdf.salt, "random salt"); assert.notEqual(f2.encryptedSecrets.cipher.iv, e.cipher.iv, "random IV");

  const p = C.parseConfig(text);
  assert.deepEqual(p.errors, []); assert.equal(p.needsPassphrase, true);
  await assert.rejects(C.importConfig(p.file, {}), err => err.code === "need-passphrase");
  const r = await C.importConfig(p.file, {passphrase: PASS, current: DEFAULTS});
  for (const [k, v] of Object.entries(SECRETS)) assert.equal(r.form[k], v, k);
  assert.deepEqual(r.cloudSecrets.aws, {accessKeyId: "AKIAEXAMPLEEXAMPLE12", secretAccessKey: "aws-secret-key-value", rhAuth: "sa"});
  assert.equal(r.cloudSecrets.azure, undefined, "a cloud without credentials is not exported");
  assert.deepEqual(r.cloudSecrets.ovh, {mode: "keys", endpoint: "ovh-eu", applicationKey: "ovh-app-key", applicationSecret: "ovh-app-secret", consumerKey: "ovh-consumer-key"});
  const shown = JSON.stringify(r.changes);
  for (const v of allSecretValues) assert.ok(!shown.includes(v), `secret value in the summary: ${v}`);
  assert.ok(r.changes.some(c => c.key === "HCL_HARBOR_TOKEN" && c.secret && c.to === "••••"));
  assert.ok(r.changes.some(c => c.key === "cloud.ovh.applicationSecret" && c.secret));
});

test("wrong passphrase, or a modified file: a clear error", async () => {
  const f = await C.exportConfig(FORM, {includeSecrets: true, passphrase: PASS});
  await assert.rejects(C.importConfig(f, {passphrase: "not the right passphrase"}), err => err instanceof C.ConfigError && err.code === "wrong-passphrase" && /wrong passphrase/.test(err.message));
  const data = Buffer.from(f.encryptedSecrets.data, "base64"); data[0] ^= 1;
  const tampered = {...f, encryptedSecrets: {...f.encryptedSecrets, data: data.toString("base64")}};
  await assert.rejects(C.decryptSecrets(tampered.encryptedSecrets, PASS), err => err.code === "wrong-passphrase");
});

test("the envelope is checked: version, algorithms, iteration count", async () => {
  const {encryptedSecrets: e} = await C.exportConfig(FORM, {includeSecrets: true, passphrase: PASS});
  await assert.rejects(C.decryptSecrets({...e, formatVersion: 2}, PASS), /formatVersion 2 is not supported/);
  await assert.rejects(C.decryptSecrets({...e, cipher: {...e.cipher, name: "AES-CBC"}}, PASS), /unknown algorithm/);
  await assert.rejects(C.decryptSecrets({...e, kdf: {...e.kdf, iterations: 1000}}, PASS), /iteration count/);
  await assert.rejects(C.decryptSecrets({...e, kdf: {...e.kdf, iterations: 1e9}}, PASS), /iteration count/);
  await assert.rejects(C.exportConfig(FORM, {includeSecrets: true, passphrase: "short"}), err => err.code === "weak-passphrase");
});

test("import: validated with the answers schema", () => {
  assert.match(C.parseConfig("{not json").errors[0], /not a JSON file/);
  assert.match(C.parseConfig("[]").errors[0], /JSON object/);
  const bad = C.parseConfig(JSON.stringify({schemaVersion: 1, preset: "everything", DX_HSOT: "x", lab3: "yes", cloud: {ibm: {}, aws: {region: "eu-west-1", accessKeyId: "AKIA"}}}));
  const all = bad.errors.join("\n");
  assert.match(all, /preset must be one of/); assert.match(all, /unknown answer: DX_HSOT/); assert.match(all, /lab3 must be true or false/);
  assert.match(all, /cloud\.ibm is not known/); assert.match(all, /cloud\.aws\.accessKeyId is not a known setting/);
  assert.match(C.parseConfig(JSON.stringify({schemaVersion: 2, preset: "all"})).errors.join(), /schemaVersion 2 is not supported/);
  assert.deepEqual(C.parseConfig(JSON.stringify({schemaVersion: 1, DX_HOST: "dx.example.com"})).errors, [], "no preset yet is fine in the page");
  // an answers file of the headless mode, written for --secrets include, imports too
  assert.deepEqual(C.parseConfig(JSON.stringify({preset: "basic", LAB_PASSWORD: "x-Passw0rd"})).errors, []);
});

test("import: the secrets typed in this session stay when the file has none", async () => {
  const f = await C.exportConfig(FORM, {});
  const current = {...DEFAULTS, HCL_HARBOR_TOKEN: "typed-token", DX_HOST: "old.example.com"};
  const r = await C.importConfig(f, {current});
  assert.equal(r.form.HCL_HARBOR_TOKEN, "typed-token");
  assert.equal(r.form.DX_HOST, "dx.example.com");
  assert.ok(!r.changes.some(c => c.key === "HCL_HARBOR_TOKEN"));
  assert.ok(r.changes.some(c => c.key === "DX_HOST" && c.from === "old.example.com"));
});

test("the exported file (without secrets) works with dx-installer generate --answers", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dxi-cfg-"));
  try {
    const file = path.join(dir, C.CONFIG_FILE_NAME);
    fs.writeFileSync(file, JSON.stringify(await C.exportConfig(FORM, {cloud: CLOUD}), null, 2));
    const r = spawnSync(process.execPath, [CLI, "generate", "--answers", file, "--out", path.join(dir, "dx-install")], {encoding: "utf8"});
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(dir, "dx-install/install.sh")));
    assert.ok(fs.existsSync(path.join(dir, "dx-install/secrets.env")), "secrets omit: generated passwords in secrets.env");
    assert.match(fs.readFileSync(path.join(dir, "dx-install/RUNBOOK.md"), "utf8"), /dx\.example\.com/);
    // with encrypted secrets: the CLI leaves them out, with a warning
    fs.writeFileSync(file, JSON.stringify(await C.exportConfig(FORM, {includeSecrets: true, passphrase: PASS})));
    const r2 = spawnSync(process.execPath, [CLI, "generate", "--answers", file, "--zip", path.join(dir, "x.zip")], {encoding: "utf8"});
    assert.equal(r2.status, 0, r2.stderr);
    assert.match(r2.stderr, /encryptedSecrets ignored/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test("library: the file keys are not answers for generateInstall", async () => {
  const f = await C.exportConfig(FORM, {cloud: CLOUD});
  const r = generateInstall({answers: f});
  assert.equal(r.ok, true, r.check.err.join("\n"));
  assert.ok(!r.check.warn.some(w => /encryptedSecrets/.test(w)));
  assert.deepEqual(validateAnswers({preset: "all", cloud: "aws"}), ["cloud must be an object"]);
});

// #89: npx with the name dx-installer would run whatever someone publishes on npm under that free name (ours is private)
test("no npx command for the CLI in the UI, the docs or the READMEs", () => {
  const needle = ["npx", "dx-installer"].join(" ");
  const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
  const walk = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const files = [...walk(path.join(root, "src")), ...walk(path.join(root, "docs")), ...fs.readdirSync(root).filter(f => /^README/i.test(f)).map(f => path.join(root, f))]
    .filter(f => /\.(m?js|jsx|md|json|ya?ml|html|txt)$/.test(f));
  assert.ok(files.length > 20);
  const hits = files.filter(f => fs.readFileSync(f, "utf8").includes(needle));
  assert.deepEqual(hits.map(f => path.relative(root, f)), []);
});

test("headlessCommands: the image and a clone, pinned to the version of the page", async () => {
  const {headlessCommands} = await import("../src/config-file.js");
  const c = headlessCommands("2.18.1");
  assert.match(c.docker, /^docker run --rm --user "\$\(id -u\):\$\(id -g\)" -v "\$PWD:\/work" -w \/work/);
  assert.match(c.docker, /ghcr\.io\/europesip\/hcl-dx-compose-installer:2\.18\.1 /);
  assert.match(c.docker, /node \/app\/bin\/dx-installer\.mjs generate --answers dx-installer-config\.json --out dx-install$/);
  assert.match(c.clone, /--branch v2\.18\.1 /);
  assert.match(c.clone, /\nnode hcl-dx-compose-installer\/bin\/dx-installer\.mjs generate --answers dx-installer-config\.json --out dx-install$/);
  const dev = headlessCommands("dev");
  assert.match(dev.docker, /:latest /); assert.doesNotMatch(dev.clone, /--branch/);
  assert.ok(!c.docker.includes("npx") && !c.clone.includes("npx"));
});
