// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test) of the Google Cloud targets (#65): estimates, the scripts, the sign-in helpers and the
// headless answers.
import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync, spawnSync} from "node:child_process";
import {readdirSync, readFileSync, statSync, mkdtempSync, writeFileSync, chmodSync} from "node:fs";
import {tmpdir} from "node:os";
import {GCP_KINDS, GCP_TYPES, GCP_REGIONS, estimateGcp} from "../src/gcp.js";
import {validateAnswers} from "../src/headless.js";

const DIR = new URL("../server/gcp/", import.meta.url).pathname;
const read = n => readFileSync(DIR + n, "utf8");

test("estimates: the defaults exist, the VM is cheaper than GKE and the totals add up", () => {
  for (const [k, v] of Object.entries(GCP_KINDS)) { assert.ok(GCP_TYPES[v.defaults.instanceType], k); assert.ok(GCP_REGIONS[v.defaults.region], k); }
  const vm = estimateGcp("gcp-vm", GCP_KINDS["gcp-vm"].defaults), gke = estimateGcp("gke", GCP_KINDS.gke.defaults);
  assert.ok(vm.hour > 0.5 && vm.hour < gke.hour);
  for (const e of [vm, gke]) {
    assert.equal(+e.hour.toFixed(6), +e.lines.reduce((a, [, v]) => a + v, 0).toFixed(6));
    assert.equal(+e.month.toFixed(6), +(e.hour * 730).toFixed(6));
  }
  assert.ok(estimateGcp("gke", {instanceType: "n2-standard-8", nodes: 4}).hour > gke.hour);
  // n2-standard-16 = 16 vCPU + 64 GB at the Madrid rates
  assert.deepEqual(GCP_TYPES["n2-standard-16"].slice(0, 2), [16, 64]);
  assert.ok(Math.abs(GCP_TYPES["n2-standard-16"][2] - 0.8234) < 0.001);
});

test("scripts: valid bash, SPDX header, executable, name, project and sign-in checked first", () => {
  const names = readdirSync(DIR).filter(f => f.endsWith(".sh")).sort();
  assert.deepEqual(names, ["envs-list.sh", "gke-create.sh", "gke-destroy.sh", "lib.sh", "vm-create.sh", "vm-destroy.sh", "vm-userdata.sh"]);
  for (const n of names) {
    const text = read(n);
    execFileSync("bash", ["-n", DIR + n]);
    assert.match(text, /SPDX-License-Identifier: AGPL-3.0-only/, n);
    const exec = (statSync(DIR + n).mode & 0o111) !== 0;
    assert.equal(exec, !["lib.sh", "vm-userdata.sh"].includes(n), `${n} executable bit`);
    if (/-(create|destroy)\.sh$/.test(n)) assert.match(text, /check_name\s*\n\s*whoami_gcp/, `${n} checks the name and the sign-in first`);
  }
});

test("scripts: everything is named dx-installer-NAME (labelled where possible), destroy selects only by exact name, label or our network", () => {
  assert.match(read("lib.sh"), /RES="dx-installer-\$NAME"/);
  const vm = read("vm-create.sh"), gke = read("gke-create.sh");
  // every create of the VM script uses $RES (or "$RES-..."), and the VM carries the label
  for (const cmd of vm.match(/gm compute [a-z-]+ create [^\n]*/g)) assert.match(cmd, /create "\$RES(-[a-z-]+)?"/, cmd);
  assert.match(vm, /--labels "\$LABEL=\$NAME"/);
  assert.match(vm, /disks add-labels "\$RES"/);
  assert.match(vm, /--no-service-account --no-scopes/);
  assert.match(gke, /clusters create "\$RES"[^]*--labels "\$LABEL=\$NAME"/);
  assert.match(gke, /labels: "\$LABEL=\$NAME"/, "the disks of the RWO StorageClass carry the label");
  // the firewall rules of the VM: SSH and the API only from the allowed CIDRs
  assert.match(vm, /--rules tcp:22,tcp:6443 \\\n\s+--source-ranges "\$ALLOWED_CIDR"/);
  // destroy filters: exact name, label, our network, or the recorded load balancer name / IP; never a loose prefix
  for (const n of ["vm-destroy.sh", "gke-destroy.sh", "lib.sh"]) {
    for (const f of read(n).match(/--filter="[^"]*"/g) || []) {
      const conds = f.slice(10, -1).split(/ OR | AND /);
      for (const c of conds) assert.match(c, /^(name=\$(RES|LBN)|labels\.\$LABEL=\$NAME|network~\/networks\/\$RES\\\$|IPAddress=\$LBIP|name~\^gke-\$RES-|name~\^\$RES\(-\|\\\$\)|region:\$REGION|status=UP|\$f)$/, `${n}: ${c}`);
    }
  }
  // the project of the tests never appears in the code
  for (const n of readdirSync(DIR)) assert.doesNotMatch(read(n), /dx-installer-tests/, n);
});

test("lib.sh: a failed listing stops the script, even inside $(...), so nothing is reported as deleted by mistake", () => {
  const d = mkdtempSync(tmpdir() + "/gcp-lib-");
  writeFileSync(d + "/gcloud", "#!/bin/sh\necho 'ERROR: simulated outage' >&2\nexit 1\n"); chmodSync(d + "/gcloud", 0o755);
  const env = {PATH: `${d}:${process.env.PATH}`, OUT: d + "/out", GCP_PROJECT: "my-project-1"};
  const script = `. "${DIR}lib.sh"; left=""; [ -z "$(names compute instances list)" ] || left=x; echo "REACHED $left"`;
  const r = spawnSync("bash", ["-c", script], {env, encoding: "utf8"});
  assert.doesNotMatch(r.stdout, /REACHED/);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /the Google Cloud call failed/);
  // gm shows the error of a change that fails, and lets the caller decide
  const soft = spawnSync("bash", ["-c", `. "${DIR}lib.sh"; gm compute networks delete x || echo TOLERATED`], {env, encoding: "utf8"});
  assert.match(soft.stdout, /TOLERATED/);
  assert.match(soft.stderr, /simulated outage/);
});

test("lib.sh: a pasted key is activated in a private gcloud configuration and its file is deleted at once", () => {
  const d = mkdtempSync(tmpdir() + "/gcp-key-");
  // a fake gcloud that records where the key was and whether it still exists afterwards
  writeFileSync(d + "/gcloud", `#!/bin/bash
case "$*" in
  "auth activate-service-account --key-file "*) kf=$4; [ -f "$kf" ] && echo "KEYFILE $kf $(stat -c %a "$kf")" >> "${d}/calls"; exit 0;;
  "config get-value account") echo sa@my-project-1.iam.gserviceaccount.com;;
  "projects describe"*) printf 'P\\t123456\\tACTIVE\\n';;
  "compute regions describe"*) echo europe-southwest1;;
  "compute zones list"*) echo europe-southwest1-b;;
esac
`); chmodSync(d + "/gcloud", 0o755);
  const env = {PATH: `${d}:${process.env.PATH}`, OUT: d + "/out", GCP_PROJECT: "my-project-1", GCP_SA_KEY: '{"type":"service_account","private_key":"SECRET-VALUE"}'};
  const r = spawnSync("bash", ["-c", `. "${DIR}lib.sh"; check_name; whoami_gcp; echo "CFG $CLOUDSDK_CONFIG ZONE $ZONE"; ls -A "$CLOUDSDK_CONFIG"`], {env, encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr);
  const calls = readFileSync(d + "/calls", "utf8");
  assert.match(calls, /KEYFILE \S+\/\.sa-key\.json 600/);
  assert.doesNotMatch(r.stdout, /\.sa-key\.json/, "the key file is deleted after the activation");
  assert.doesNotMatch(r.stdout + r.stderr, /SECRET-VALUE/);
  assert.match(r.stdout, /ZONE europe-southwest1-b/);
  assert.match(r.stdout, /number 12…56/);
});

test("lib.sh: gcloud never writes into your own kubeconfig (it adds GKE credentials and switches the current context)", () => {
  const d = mkdtempSync(tmpdir() + "/gcp-kc-");
  const r = spawnSync("bash", ["-c", `. "${DIR}lib.sh"; echo "KC=$KUBECONFIG"`], {env: {PATH: process.env.PATH, OUT: d, KUBECONFIG: "/home/someone/.kube/config"}, encoding: "utf8"});
  assert.match(r.stdout, new RegExp(`KC=${d}/\\.kubeconfig\\.gcloud`));
  for (const n of readdirSync(DIR)) assert.doesNotMatch(read(n), /\.kube\/config"?\s*$|>\s*~\/\.kube/m, n);
});

test("check_name: invalid names, projects, regions and zones are refused", () => {
  const run = env => spawnSync("bash", ["-c", `. "${DIR}lib.sh"; check_name && echo OK`], {env: {PATH: process.env.PATH, OUT: tmpdir() + "/gcp-cn", ...env}, encoding: "utf8"});
  assert.match(run({NAME: "dx-poc", GCP_PROJECT: "my-project-1"}).stdout, /OK/);
  assert.match(run({NAME: "Dx", GCP_PROJECT: "my-project-1"}).stderr, /NAME must be/);
  assert.match(run({NAME: "dx-poc", GCP_PROJECT: "My Project"}).stderr, /GCP_PROJECT is empty or invalid/);
  assert.match(run({NAME: "dx-poc", GCP_PROJECT: "my-project-1", REGION: "eu-west-1;x"}).stderr, /invalid REGION/);
  assert.match(run({NAME: "dx-poc", GCP_PROJECT: "my-project-1", ZONE: "us-east1-b"}).stderr, /invalid ZONE/);
});

test("headless: the environment answers accept Google Cloud", () => {
  assert.equal(validateAnswers({schemaVersion: 1, preset: "custom", envSource: "gcp", gcpKind: "gke"}).length, 0);
  assert.ok(validateAnswers({schemaVersion: 1, preset: "custom", envSource: "gcp", gcpKind: "aks"}).some(e => e.startsWith("gcpKind")));
});
