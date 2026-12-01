// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test) of the Azure targets (#62, 2.15.0): estimates, the scripts and the headless answers.
import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readdirSync, readFileSync, statSync} from "node:fs";
import {AZURE_KINDS, AZ_SIZES, estimateAzure} from "../src/azure.js";
import {validateAnswers} from "../src/headless.js";

const DIR = new URL("../server/azure/", import.meta.url).pathname;

test("estimates: the defaults exist, the VM is cheaper than AKS and the totals add up", () => {
  for (const [k, v] of Object.entries(AZURE_KINDS)) assert.ok(AZ_SIZES[v.defaults.instanceType], k);
  const vm = estimateAzure("azure-vm", AZURE_KINDS["azure-vm"].defaults), aks = estimateAzure("aks", AZURE_KINDS.aks.defaults);
  assert.ok(vm.hour > 1 && vm.hour < aks.hour);
  for (const e of [vm, aks]) {
    assert.equal(+e.hour.toFixed(6), +e.lines.reduce((a, [, v]) => a + v, 0).toFixed(6));
    assert.equal(+e.month.toFixed(6), +(e.hour * 730).toFixed(6));
  }
  assert.ok(estimateAzure("aks", {instanceType: "Standard_D8s_v7", nodes: 4}).hour > aks.hour);
});

test("scripts: valid bash, SPDX header, executable, tag and resource group everywhere", () => {
  const names = readdirSync(DIR).filter(f => f.endsWith(".sh")).sort();
  assert.deepEqual(names, ["aks-create.sh", "aks-destroy.sh", "envs-list.sh", "lib.sh", "vm-create.sh", "vm-destroy.sh", "vm-userdata.sh"]);
  for (const n of names) {
    const text = readFileSync(DIR + n, "utf8");
    execFileSync("bash", ["-n", DIR + n]);
    assert.match(text, /SPDX-License-Identifier: AGPL-3.0-only/, n);
    const exec = (statSync(DIR + n).mode & 0o111) !== 0;
    assert.equal(exec, !["lib.sh", "vm-userdata.sh"].includes(n), `${n} executable bit`);
    if (/-(create|destroy)\.sh$/.test(n)) assert.match(text, /check_name\s*\n\s*whoami_azure/, `${n} checks the name and the sign-in first`);
  }
  // every resource the VM script creates carries the tag; nothing creates or deletes a resource group
  const vm = readFileSync(DIR + "vm-create.sh", "utf8");
  for (const cmd of vm.match(/az_ (network vnet|network nsg|network public-ip|network nic|vm) create[^\n]*(\n\s+[^\n]*)*/g)) assert.match(cmd, /--tags/, cmd.split("\n")[0]);
  for (const n of names) assert.doesNotMatch(readFileSync(DIR + n, "utf8"), /az_? group (create|delete)/, n);
});

test("headless: the environment answers accept Azure", () => {
  assert.equal(validateAnswers({schemaVersion: 1, preset: "custom", envSource: "azure", azureKind: "aks"}).length, 0);
  assert.ok(validateAnswers({schemaVersion: 1, preset: "custom", envSource: "azure", azureKind: "eks"}).some(e => e.startsWith("azureKind")));
});
