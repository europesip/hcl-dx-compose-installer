// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test) of the OVHcloud targets (#64, 2.16.0): estimates, the scripts, the API client and the
// headless answers.
import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync, spawnSync} from "node:child_process";
import {readdirSync, readFileSync, statSync, mkdtempSync, copyFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {OVH_KINDS, OVH_FLAVORS, OVH_REGIONS, estimateOvh} from "../src/ovh.js";
import {validateAnswers} from "../src/headless.js";

const DIR = new URL("../server/ovh/", import.meta.url).pathname;

test("estimates: the defaults exist, the instance is cheaper than MKS and the totals add up", () => {
  for (const [k, v] of Object.entries(OVH_KINDS)) { assert.ok(OVH_FLAVORS[v.defaults.instanceType], k); assert.ok(OVH_REGIONS[v.defaults.region], k); }
  const inst = estimateOvh("ovh-instance", OVH_KINDS["ovh-instance"].defaults), mks = estimateOvh("mks", OVH_KINDS.mks.defaults);
  assert.ok(inst.hour > 0.3 && inst.hour < mks.hour);
  for (const e of [inst, mks]) {
    assert.equal(+e.hour.toFixed(6), +e.lines.reduce((a, [, v]) => a + v, 0).toFixed(6));
    assert.equal(+e.month.toFixed(6), +(e.hour * 730).toFixed(6));
  }
  assert.ok(estimateOvh("mks", {instanceType: "b3-32", nodes: 4}).hour > mks.hour);
});

test("scripts: valid bash, SPDX header, executable, names checked first", () => {
  const names = readdirSync(DIR).filter(f => /\.(sh|py)$/.test(f)).sort();
  assert.deepEqual(names, ["envs-list.sh", "instance-create.sh", "instance-destroy.sh", "instance-userdata.sh", "lib.sh", "mks-create.sh", "mks-destroy.sh", "ovh.py"]);
  for (const n of names) {
    const text = readFileSync(DIR + n, "utf8");
    if (n.endsWith(".sh")) execFileSync("bash", ["-n", DIR + n]);
    assert.match(text, /SPDX-License-Identifier: AGPL-3.0-only/, n);
    const exec = (statSync(DIR + n).mode & 0o111) !== 0;
    assert.equal(exec, !["lib.sh", "instance-userdata.sh"].includes(n), `${n} executable bit`);
    if (/-(create|destroy)\.sh$/.test(n)) assert.match(text, /check_name\s*\n\s*whoami_ovh/, `${n} checks the name and the credentials first`);
  }
});

test("scripts: everything created is named dx-installer-NAME, and destroy deletes only by exact name", () => {
  const lib = readFileSync(DIR + "lib.sh", "utf8");
  assert.match(lib, /RES="dx-installer-\$NAME"/);
  const inst = readFileSync(DIR + "instance-create.sh", "utf8"), mks = readFileSync(DIR + "mks-create.sh", "utf8");
  // every POST that creates something carries "name": "$RES" (or the description of the temporary user)
  for (const [n, body] of [["sshkey", /"name": sys.argv\[1\]/], ["instance", /json.dumps\(\{"name": n, "flavorId"/], ["security group", /\\"name\\":\\"\$RES\\"/]]) assert.match(inst, body, n);
  assert.match(lib, /\\"description\\":\\"\$RES\\"/);
  assert.match(mks, /"nodepool": \{"name": n,/);
  assert.match(mks, /"gateway": \{"name": n,/);
  // destroy scripts select by == on the exact name, by "$RES-" (the nodes of the node pool) or by the id of the cluster
  // named $RES (what the cluster itself creates), never by a looser prefix
  for (const n of ["instance-destroy.sh", "mks-destroy.sh"]) {
    const t = readFileSync(DIR + n, "utf8");
    if (n === "mks-destroy.sh") assert.match(t, /\[\[ -z "\$CID" \|\| "\$CID" =~ \^\[a-z0-9\]\{4,12\}\$ \]\]/, "the cluster id is checked before it is used in a name");
    for (const sel of t.match(/"\[\w+\['id'\] for [^"]*"/g) || []) assert.match(sel, /== '\$RES'|startswith\('(\$RES-|kube_service_\$\{CID\}_|ovh-managed-kubernetes-\$\{CID\}-)'\)/, `${n}: ${sel}`);
    assert.doesNotMatch(t, /DELETE "?\$P\/(instance|kube)"? *$/m, n);
  }
  // the production project of the tests never appears in the code
  for (const n of readdirSync(DIR)) assert.doesNotMatch(readFileSync(DIR + n, "utf8"), /[0-9a-f]{32}/, n);
});

test("ovh.py: no credentials, a clear error and exit code 1, the keys never printed", () => {
  const env = {PATH: process.env.PATH, HOME: "/nonexistent", OVH_PROJECT_ID: "0".repeat(32)};
  const r = spawnSync("python3", [DIR + "ovh.py", "GET", "$P"], {env, encoding: "utf8"});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no OVHcloud credentials/);
  const bad = spawnSync("python3", [DIR + "ovh.py", "GET", "$P"], {env: {...env, OVH_APPLICATION_KEY: "abcdefgh12345678", OVH_APPLICATION_SECRET: "secret-value", OVH_CONSUMER_KEY: "consumer-value", OVH_ENDPOINT: "nowhere"}, encoding: "utf8"});
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /unknown OVH_ENDPOINT/);
  assert.doesNotMatch(bad.stderr + bad.stdout, /secret-value|consumer-value/);
});

test("headless: the environment answers accept OVHcloud", () => {
  assert.equal(validateAnswers({schemaVersion: 1, preset: "custom", envSource: "ovh", ovhKind: "mks"}).length, 0);
  assert.ok(validateAnswers({schemaVersion: 1, preset: "custom", envSource: "ovh", ovhKind: "aks"}).some(e => e.startsWith("ovhKind")));
});

test("lib.sh: a failed API call stops the script, even inside $(...), so nothing is reported as deleted by mistake", () => {
  const d = mkdtempSync(tmpdir() + "/ovh-lib-");
  copyFileSync(DIR + "lib.sh", d + "/lib.sh");
  writeFileSync(d + "/ovh.py", "import sys\nsys.exit('ERROR: simulated outage')\n");
  const script = `. "${d}/lib.sh"; left=""; [ -z "$(o GET '$P/kube')" ] || left=x; echo "REACHED $left"`;
  const r = spawnSync("bash", ["-c", script], {env: {PATH: process.env.PATH, OUT: d + "/out", OVH_PROJECT_ID: "0".repeat(32)}, encoding: "utf8"});
  assert.doesNotMatch(r.stdout, /REACHED/);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /the OVHcloud API call failed/);
  // o_ is the tolerant variant: the caller decides
  const soft = spawnSync("bash", ["-c", `. "${d}/lib.sh"; o_ GET x 2>/dev/null || echo TOLERATED`], {env: {PATH: process.env.PATH, OUT: d + "/out"}, encoding: "utf8"});
  assert.match(soft.stdout, /TOLERATED/);
});
