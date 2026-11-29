// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// OVHcloud options: flavors, approximate prices and the time each one takes to create.
// Prices: Public Cloud, hourly billing, EUR without VAT, November 2026 (OVHcloud public catalogue, ovhSubsidiary=FR),
// without data transfer (included by OVHcloud in the European regions). They are an orientation only: the real amount
// is the one OVHcloud charges (ovhcloud.com/en/public-cloud/prices).

export const OVH_FLAVORS = {   // vCPU, GB of RAM, EUR/hour (the instance price includes its local NVMe disk and public IPv4)
  "b3-16": [4, 16, 0.1023], "b3-32": [8, 32, 0.2046], "b3-64": [16, 64, 0.4092], "b3-128": [32, 128, 0.819],
};
// Regions in the EU with Public Cloud instances, MKS and the Public Cloud Load Balancer (the page offers only these)
export const OVH_REGIONS = {DE1: "Frankfurt", GRA9: "Gravelines", GRA11: "Gravelines", SBG5: "Strasbourg", WAW1: "Warsaw",
  "EU-WEST-PAR": "Paris (3-AZ)", "EU-SOUTH-MIL": "Milan (3-AZ)"};
const BLOCK_GB = 0.000119;      // high-speed block storage (Cinder), per GB-hour
const LB_S = 0.0083;            // Public Cloud Load Balancer (Octavia), size S
const FIP = 0.0027;             // floating IP of the load balancer
const GATEWAY_S = 0.0028;       // Public Cloud Gateway, size S

export const OVH_KINDS = {
  "ovh-instance": {defaults: {instanceType: "b3-64", region: "DE1"}, minutes: 7, tested: true},
  mks: {defaults: {instanceType: "b3-32", nodes: 2, region: "DE1"}, minutes: 12, tested: true},
};

export function estimateOvh(kind, p = {}){
  const d = OVH_KINDS[kind].defaults, f = p.instanceType || d.instanceType, t = OVH_FLAVORS[f] || OVH_FLAVORS[d.instanceType];
  let hour = 0; const lines = [];
  const add = (label, v) => { hour += v; lines.push([label, v]); };
  if (kind === "ovh-instance") {
    add(`Instance ${f} (disk and IPv4 included)`, t[2]);
  } else {
    const n = Number(p.nodes || d.nodes);
    add("MKS control plane (free plan)", 0);
    add(`Nodes ${n} × ${f}`, n * t[2]);
    add("Load balancer S + floating IP", LB_S + FIP);
    add("Gateway S (private network)", GATEWAY_S);
    add("Block storage (NFS 200 GB + volumes)", 260 * BLOCK_GB);
  }
  return {hour, day: hour * 24, month: hour * 730, lines};
}
