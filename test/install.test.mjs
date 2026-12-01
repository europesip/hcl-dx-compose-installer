// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test) of the automatic DX installation after a cloud environment (#96, server/install.mjs): the
// zip of the page, the step progress read from install.sh, the retry from a failed step, the masking of secrets, the
// folder deleted at the end, the DNS check of an own host name after the installation, and the scripts it runs
// (Let's Encrypt, environment listing).
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {zipBytes} from "../src/zip.js";
import {unzip, createInstalls} from "../server/install.mjs";

const SERVER = new URL("../server/", import.meta.url).pathname;

// a fake install.sh with the same progress lines as the real one (src/engine/core.js); FAIL_AT makes one step fail once
const FAKE = `#!/usr/bin/env bash
FROM=""; while [ $# -gt 0 ]; do case "$1" in --from) FROM=$2; shift ;; esac; shift; done
C=$'\\033[1;36m'; G=$'\\033[1;32m'; N=$'\\033[0m'
IDS=(1-1 1-2 1-3); on=0; [ -z "$FROM" ] && on=1
for i in 0 1 2; do id=\${IDS[$i]}; [ "$id" = "$FROM" ] && on=1; [ $on = 1 ] || continue
  echo "\${C}━━━ [$((i+1))/3] 1 · DX base · $id · Step $id\${N}  (+0 min)"
  echo "secret is TOPSECRET-123"
  if [ "$id" = 1-2 ] && [ ! -f .failed-once ]; then touch .failed-once; echo boom; exit 3; fi
  echo "\${G}✔ $id\${N} (1s)"
done
echo "KUBECONFIG=$KUBECONFIG"
`;

function setup(){
  const WORK = mkdtempSync(join(tmpdir(), "dxi-install-"));
  mkdirSync(join(WORK, "out", "demo"), {recursive: true});
  writeFileSync(join(WORK, "out", "demo", "kubeconfig"), "apiVersion: v1\n");
  const jobs = new Map([["env-1", {id: "env-1", action: "create", name: "demo", status: "done", ip: "203.0.113.10", result: {publicIp: "203.0.113.10"}}]]);
  const inst = createInstalls({WORK, HERE: SERVER, jobs, baseEnv: () => ({PATH: process.env.PATH, LANG: "C.UTF-8"})});
  return {WORK, jobs, inst};
}
// a tiny request/response pair for the route() of the module
function call(inst, method, path, body){
  return new Promise(ok => {
    const req = {method, [Symbol.asyncIterator]: async function* (){ if (body) yield Buffer.from(JSON.stringify(body)); }, on(){}};
    const res = {writeHead(){}, write(){}, end(){}};
    const send = (r, code, b) => ok({code, body: b});
    const readJson = async (rq, limit = 1e9) => { let s = ""; for await (const c of rq) s += c; if (s.length > limit) throw new Error("body too large"); return s ? JSON.parse(s) : {}; };
    inst.route(req, res, path, {send, readJson});
  });
}
const until = async (f, ms = 15000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout"); await new Promise(r => setTimeout(r, 50)); } };
const zipOf = text => Buffer.from(zipBytes([{name: "dx-install/install.sh", text, mode: 0o100755}, {name: "dx-install/RUNBOOK.md", text: "# x\n"}])).toString("base64");
const STEPS = [{id: "1-1", stage: "1 · DX base", title: "Step 1-1"}, {id: "1-2", stage: "1 · DX base", title: "Step 1-2"}, {id: "1-3", stage: "1 · DX base", title: "Step 1-3"}];

test("unzip reads the zip of the page with its file modes", () => {
  const files = unzip(zipBytes([{name: "a/x.sh", text: "echo hi", mode: 0o100755}, {name: "a/b.txt", text: "ñ"}]));
  assert.deepEqual(files.map(f => [f.name, f.mode]), [["a/x.sh", 0o755], ["a/b.txt", 0o644]]);
  assert.equal(new TextDecoder().decode(files[1].data), "ñ");
  assert.throws(() => unzip(new Uint8Array(30)), /not a zip/);
});

test("install: steps, failure, retry from the failed step, masked secrets, folder deleted at the end", async () => {
  const {WORK, inst} = setup();
  let r = await call(inst, "POST", "/api/installs", {env: "env-1", host: "dx-demo.203.0.113.10.nip.io", hostMode: "auto", zip: zipOf(FAKE), steps: STEPS, mask: ["TOPSECRET-123"]});
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const j = inst.installs.get(r.body.id);
  await until(() => j.status !== "running");
  assert.equal(j.status, "failed");
  assert.deepEqual(j.steps.map(s => s.state), ["done", "failed", "pending"]);
  assert.match(j.error, /1-2/);
  assert.ok(j.lines.some(l => l.includes("secret is ********")) && !j.lines.some(l => l.includes("TOPSECRET")));
  assert.ok(!j.lines.some(l => /\x1b\[/.test(l)), "no colour codes in the log");
  assert.ok(existsSync(join(j.dir, "dx-install", "install.sh")), "kept for the retry");
  r = await call(inst, "POST", `/api/installs/${j.id}/retry`, {from: "1-2"});
  assert.equal(r.code, 200);
  await until(() => j.status !== "running");
  assert.equal(j.status, "done", j.lines.join("\n"));
  assert.deepEqual(j.steps.map(s => s.state), ["done", "done", "done"]);
  assert.equal(j.url, "https://dx-demo.203.0.113.10.nip.io/wps/portal");
  assert.ok(j.lines.some(l => l === `KUBECONFIG=${join(WORK, "out", "demo", "kubeconfig")}`));
  assert.ok(!existsSync(j.dir), "the folder with the answers is deleted");
});

test("install: optional checks that do not run are marked skipped", async () => {
  const {inst} = setup();
  const steps = [{id: "1-1", stage: "1", title: "a"}, {id: "0-9", stage: "1", title: "check", opt: true}, {id: "1-2", stage: "1", title: "b"}, {id: "1-3", stage: "1", title: "c"}];
  const fake = FAKE.replace("1-2 ] && [ ! -f .failed-once ]", "nope ]");
  const r = await call(inst, "POST", "/api/installs", {env: "env-1", host: "dx-demo.203.0.113.10.nip.io", hostMode: "auto", zip: zipOf(fake), steps});
  const j = inst.installs.get(r.body.id);
  await until(() => j.status !== "running");
  assert.equal(j.status, "done");
  assert.deepEqual(j.steps.map(s => s.state), ["done", "skipped", "done", "done"]);
});

test("install: checks the request (environment, host, folder, Route 53 keys, e-mail)", async () => {
  const {inst} = setup();
  const base = {env: "env-1", host: "dx.example.com", hostMode: "own", zip: zipOf(FAKE), steps: STEPS};
  for (const [patch, re] of [[{env: "nope"}, /unknown environment/], [{host: "bad host"}, /invalid host/], [{zip: ""}, /folder is missing/],
                             [{letsencrypt: true, acmeEmail: "x"}, /e-mail/]]) {
    const r = await call(inst, "POST", "/api/installs", {...base, ...patch});
    assert.equal(r.code, 400); assert.match(r.body.error, re);
  }
  const zip = Buffer.from(zipBytes([{name: "../evil.sh", text: "x"}])).toString("base64");
  const r = await call(inst, "POST", "/api/installs", {...base, hostMode: "auto", zip});
  const j = inst.installs.get(r.body.id);
  await until(() => j.status !== "running");
  assert.equal(j.status, "failed"); assert.match(j.error, /bad path/);
});

test("install: an own name does not wait for the DNS to install; without a certificate it only warns", async () => {
  const {inst} = setup();
  const fake = FAKE.replace("1-2 ] && [ ! -f .failed-once ]", "nope ]");
  const r = await call(inst, "POST", "/api/installs", {env: "env-1", host: "dx-not-there.example.invalid", hostMode: "own", zip: zipOf(fake), steps: STEPS});
  const j = inst.installs.get(r.body.id);
  await until(() => j.status !== "running");
  assert.equal(j.status, "done", j.lines.join("\n"));
  assert.deepEqual(j.steps.map(s => s.state), ["done", "done", "done"]);
  assert.equal(j.dnsOk, false);
  assert.ok(j.lines.some(l => /does not resolve/.test(l)));
});

test("install: with Let's Encrypt it waits for the DNS after the installation, and Finish without certificate ends it", async () => {
  const {inst} = setup();
  const fake = FAKE.replace("1-2 ] && [ ! -f .failed-once ]", "nope ]");
  const r = await call(inst, "POST", "/api/installs", {env: "env-1", host: "dx-not-there.example.invalid", hostMode: "own", zip: zipOf(fake), steps: STEPS, letsencrypt: true, acmeEmail: "admin@example.com"});
  const j = inst.installs.get(r.body.id);
  await until(() => j.phase === "dns");
  assert.deepEqual(j.steps.map(s => s.state), ["done", "done", "done"], "installed before the DNS check");
  assert.ok(!existsSync(j.dir), "the folder with the answers is already deleted");
  await call(inst, "POST", `/api/installs/${j.id}/skip`);
  await until(() => j.status !== "running");
  assert.equal(j.status, "done"); assert.equal(j.tls, "self-signed");
});

test("scripts: valid bash, SPDX header, and the protocol lines the server reads", () => {
  for (const f of ["common/letsencrypt.sh", "gcp/envs-list.sh", "aws/envs-list.sh", "azure/envs-list.sh", "ovh/envs-list.sh"]) {
    const p = SERVER + f, t = readFileSync(p, "utf8");
    assert.equal(spawnSync("bash", ["-n", p]).status, 0, f);
    assert.match(t, /SPDX-License-Identifier: AGPL-3\.0-only/, f);
    if (f.endsWith("envs-list.sh")) assert.match(t, /::env:: /, f);
  }
  for (const f of ["gcp/vm-create.sh", "gcp/gke-create.sh", "aws/ec2-create.sh", "aws/eks-create.sh", "azure/vm-create.sh", "azure/aks-create.sh", "ovh/instance-create.sh", "ovh/mks-create.sh"])
    assert.match(readFileSync(SERVER + f, "utf8"), /echo "::ip:: \$IP"/, f);
});

