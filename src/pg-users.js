// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// PostgreSQL of the Web Engine as HCL recommends it (output layer, like src/corporate-ca.js; the frozen engine keeps
// the files of the labs for the golden test):
//   - two login users instead of one: dxconfig, the config user (owner of dx_core and of the six schemas, DDL and the
//     Derby transfer, also the DBA user of the Web Engine properties) and dxruntime, the runtime user of the
//     datasources (data only, no DDL). Each one has its own Secret: dx-pg-dxconfig and dx-pg-dxruntime.
//   - the tuning starting points of HCL in the CloudNativePG Cluster: memory limit 4Gi, shared_buffers 25% of it,
//     effective_cache_size 75%, work_mem 64MB, maintenance_work_mem 512MB, max_connections 3000,
//     max_prepared_transactions 100 (XA), wal_level replica, autovacuum on, checkpoint_completion_target 0.9.
// The schemas, roles and grants are in setup-postgres-dx.sql (src/engine/core.js, PG_SQL_B64); the JDBC URLs with
// ?ssl=true come from src/corporate-ca.js. Same method used on running portals: see docs/specs.

export const PG_CONFIG_USER = "dxconfig", PG_RUNTIME_USER = "dxruntime";
export const PG_TUNING = {shared_buffers: "1GB", effective_cache_size: "3GB", work_mem: "64MB", maintenance_work_mem: "512MB",
  max_connections: "3000", max_prepared_transactions: "100", wal_level: "replica", autovacuum: "on", checkpoint_completion_target: "0.9"};
export const PG_MEMORY = {request: "2Gi", limit: "4Gi"};

const DIR = "lab-bbdd";

// The CF of the Web Engine the folder installs: keep it in step with the webengine image of src/mirror.js (HCL_IMAGES;
// a unit test checks it). From CF240 the Web Engine reads "?ssl=true" in a DbUrl and builds the SSL settings of the
// datasource (sslMode=verify-ca, the CAs of customTruststoreSecrets); CF239 does not (checked in its image), so CF239
// keeps sslmode=verify-full.
export const WEB_ENGINE_CF = 239;
export const pgSslParam = () => WEB_ENGINE_CF >= 240 ? "ssl=true" : "sslmode=verify-full";

// The two users in dx_dbdomain.properties: config (and DBA) = dxconfig, runtime = dxruntime. The passwords keep the
// value the engine wrote (the lab password, or the OpenBao reference that src/cicd.js puts in later).
export const pgUsersProperties = t => t
  .replace(/^(\w+)\.(DbUser|DBA\.DbUser)=.*$/gm, `$1.$2=${PG_CONFIG_USER}`)
  .replace(/^(\w+)\.DbRuntimeUser=.*$/gm, `$1.DbRuntimeUser=${PG_RUNTIME_USER}`);

// dx-pg-dxuser -> dx-pg-dxconfig + dx-pg-dxruntime (same password value: the lab password, or OpenBao in src/cicd.js)
const pgUsersSecrets = t => t.replace(/---\n(apiVersion: v1\nkind: Secret\nmetadata:\n  name: )dx-pg-dxuser\n([\s\S]*?)  username: '?dxuser'?\n(  password: [^\n]*\n)/,
  (m, head, mid, pw) => `---\n${head}dx-pg-dxconfig\n${mid}  username: '${PG_CONFIG_USER}'\n${pw}---\n${head}dx-pg-dxruntime\n${mid}  username: '${PG_RUNTIME_USER}'\n${pw}`);

const pgUsersCluster = t => {
  let x = t.replace(/^(\s*owner: )dxuser\b.*$/m, `$1${PG_CONFIG_USER}               # config user: owner of dx_core and of its six schemas`)
    .replace(/^(\s*secret:\n\s*name: )dx-pg-dxuser$/m, "$1dx-pg-dxconfig");
  // dxruntime: created by setup-postgres-dx.sql (it needs it for the grants), password managed by CNPG
  x = x.replace(/^(  managed:\n    roles:\n)/m, m => `${m}      # Runtime user of the Web Engine datasources (data only, no DDL); setup-postgres-dx.sql gives it the runtime roles
      - name: ${PG_RUNTIME_USER}
        ensure: present
        login: true
        # CNPG keeps the memberships it manages in step with this list: without it, it would revoke them
        inRoles: [wp_base_runtime_users, wp_jcr_runtime_users, wp_pzn_runtime_users]
        passwordSecret:
          name: dx-pg-dxruntime
`);
  if (!/^  managed:/m.test(x)) x = x.replace(/\s*$/, `\n\n  # Login users managed by CNPG (password in a basic-auth secret)
  managed:
    roles:
      # Runtime user of the Web Engine datasources (data only, no DDL); setup-postgres-dx.sql gives it the runtime roles
      - name: ${PG_RUNTIME_USER}
        ensure: present
        login: true
        # CNPG keeps the memberships it manages in step with this list: without it, it would revoke them
        inRoles: [wp_base_runtime_users, wp_jcr_runtime_users, wp_pzn_runtime_users]
        passwordSecret:
          name: dx-pg-dxruntime
`);
  // Tuning starting points: replace the parameters the engine set and add the missing ones (timezone and the SSL rules stay)
  x = x.replace(/^(    parameters:\n)((?:      .*\n)*)/m, (m, head, body) => {
    const keep = body.split("\n").filter(l => l && !/^\s*#/.test(l) && !Object.keys(PG_TUNING).some(k => new RegExp(`^\\s*${k}:`).test(l)));
    return head + "      # Starting points recommended by HCL for the Web Engine (tune them for your workload): shared_buffers 25% and\n" +
      "      # effective_cache_size 75% of the memory limit below; max_prepared_transactions > 0 is required (XA transactions)\n" +
      Object.entries(PG_TUNING).map(([k, v]) => `      ${k}: "${v}"\n`).join("") + keep.map(l => l + "\n").join("");
  });
  if (!/^  resources:/m.test(x)) x = x.replace(/^(  storage:[ \t]*\n)/m, `  # Memory of PostgreSQL: the tuning above is a share of the limit
  resources:
    requests:
      memory: ${PG_MEMORY.request}
    limits:
      memory: ${PG_MEMORY.limit}
$1`);
  return x;
};

export function pgUsersFiles(files){
  const out = {...files};
  const set = (p, fn) => { if (out[p]) out[p] = {...out[p], text: fn(out[p].text)}; };
  set(`${DIR}/secrets.yaml`, pgUsersSecrets);
  set(`${DIR}/cluster-dx-pg.yaml`, pgUsersCluster);
  set(`${DIR}/dx_dbdomain.properties`, pgUsersProperties);
  return out;
}
