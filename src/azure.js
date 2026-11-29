// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Azure options: sizes, approximate prices and the time each one takes to create.
// Prices: pay as you go, Linux, West Europe, USD, November 2026 (Azure retail prices), without taxes or data transfer.
// They are an orientation only: the real amount is the one Azure charges (azure.microsoft.com/pricing/calculator).

export const AZ_SIZES = {      // vCPU, GiB, USD/hour in West Europe
  "Standard_D8s_v7": [8, 32, 0.66], "Standard_D16s_v7": [16, 64, 1.321], "Standard_D32s_v7": [32, 128, 2.642],
  "Standard_E8s_v7": [8, 64, 0.867], "Standard_E16s_v7": [16, 128, 1.734],
};
const PREMIUM_GB = 0.163 / 730;  // Premium SSD, per GB-hour (P15 256 GB ≈ 41.8 USD/month)
const IPV4 = 0.005;              // per Standard public IPv4 address and hour
const LB = 0.025;                // Standard load balancer, first 5 rules
const FILES_NFS = 100 * 0.16 / 730;   // one Premium NFS share (at least 100 GiB)

export const AZURE_KINDS = {
  "azure-vm": {defaults: {instanceType: "Standard_D16s_v7", diskGb: 200}, minutes: 8, tested: true},
  aks: {defaults: {instanceType: "Standard_D8s_v7", nodes: 2}, minutes: 10, tested: true},
};

export function estimateAzure(kind, p = {}){
  const d = AZURE_KINDS[kind].defaults, t = AZ_SIZES[p.instanceType] || AZ_SIZES[d.instanceType];
  let hour = 0; const lines = [];
  const add = (label, v) => { hour += v; lines.push([label, v]); };
  if (kind === "azure-vm") {
    const gb = Number(p.diskGb || d.diskGb);
    add(`VM ${p.instanceType || d.instanceType}`, t[2]);
    add(`Premium SSD ${gb} GB`, gb * PREMIUM_GB);
    add("Public IPv4", IPV4);
  } else {
    const n = Number(p.nodes || d.nodes);
    add("AKS control plane (free tier)", 0);
    add(`VM ${n} × ${p.instanceType || d.instanceType}`, n * t[2]);
    add("Load balancer + public IPs", LB + 2 * IPV4);
    add("Premium SSD (nodes + volumes)", (n * 128 + 60) * PREMIUM_GB);
    add("Azure Files NFS (one share)", FILES_NFS);
  }
  return {hour, day: hour * 24, month: hour * 730, lines};
}
