// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Google Cloud options: machine types, regions, approximate prices and the time each one takes to create.
// Prices: on demand, Linux, europe-southwest1 (Madrid), EUR without VAT, November 2026 (Cloud Billing catalogue),
// without data transfer or sustained-use discounts. Other European regions cost about the same (Frankfurt, Paris and
// London a little more). They are an orientation only: the real amount is the one Google Cloud charges
// (cloud.google.com/products/calculator).

const N2 = [0.0335, 0.00449], E2 = [0.02312, 0.0031];   // EUR per vCPU-hour and per GB-hour of RAM
const at = ([c, r], cpu, mem) => +(cpu * c + mem * r).toFixed(4);
export const GCP_TYPES = {   // vCPU, GB, EUR/hour in europe-southwest1
  "e2-standard-8": [8, 32, at(E2, 8, 32)], "e2-standard-16": [16, 64, at(E2, 16, 64)],
  "n2-standard-8": [8, 32, at(N2, 8, 32)], "n2-standard-16": [16, 64, at(N2, 16, 64)], "n2-standard-32": [32, 128, at(N2, 32, 128)],
  "n2-highmem-8": [8, 64, at(N2, 8, 64)], "n2-highmem-16": [16, 128, at(N2, 16, 128)],
};
// European regions (the page offers only these; the scripts take any region)
export const GCP_REGIONS = {"europe-southwest1": "Madrid", "europe-west1": "Belgium", "europe-west3": "Frankfurt",
  "europe-west4": "Netherlands", "europe-west9": "Paris", "europe-west8": "Milan", "europe-north1": "Finland", "europe-west2": "London"};
const PD_GB = 0.10777 / 730;    // pd-balanced, per GB-hour (0.108 EUR per GB-month)
const IPV4 = 0.0043;            // external IPv4 address in use, per hour
const LB_RULE = 0.0216;         // network load balancer: forwarding rule, per hour
const GKE_FEE = 0.086;          // GKE cluster management fee per hour (the free tier credit covers one zonal cluster per billing account)

export const GCP_KINDS = {
  "gcp-vm": {defaults: {instanceType: "n2-standard-16", diskGb: 200, region: "europe-southwest1"}, minutes: 7, tested: true},
  gke: {defaults: {instanceType: "n2-standard-8", nodes: 2, region: "europe-southwest1"}, minutes: 10, tested: true},
};

export function estimateGcp(kind, p = {}){
  const d = GCP_KINDS[kind].defaults, ty = p.instanceType || d.instanceType, t = GCP_TYPES[ty] || GCP_TYPES[d.instanceType];
  let hour = 0; const lines = [];
  const add = (label, v) => { hour += v; lines.push([label, v]); };
  if (kind === "gcp-vm") {
    const gb = Number(p.diskGb || d.diskGb);
    add(`VM ${ty}`, t[2]);
    add(`Balanced persistent disk ${gb} GB`, gb * PD_GB);
    add("External IPv4", IPV4);
  } else {
    const n = Number(p.nodes || d.nodes);
    add("GKE cluster fee (zonal; free tier credit for one)", GKE_FEE);
    add(`Nodes ${n} × ${ty}`, n * t[2]);
    add("Load balancer + IPv4", LB_RULE + IPV4);
    add("Balanced disks (nodes 100 GB, NFS 150 GB)", (n * 100 + 150) * PD_GB);
  }
  return {hour, day: hour * 24, month: hour * 730, lines};
}
