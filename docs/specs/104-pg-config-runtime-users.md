# PostgreSQL Web Engine: separate config/runtime users, ssl=true and tuning starting points

Issue: #104 · Status: Implemented · Release: unreleased

## Summary
Align the PostgreSQL setup of the Web Engine with HCL's recommendations for DX Compose on PostgreSQL: separate config
and runtime users, `ssl=true` in the JDBC URLs (from CF240) and HCL's tuning starting points in the CloudNativePG
Cluster.

## Current behaviour
One login user, `dxuser`, owns `dx_core` and is the config, runtime and DBA user of `dx_dbdomain.properties`
(`src/engine/core.js`). JDBC URLs end in `?sslmode=verify-full` (`src/corporate-ca.js`). The Cluster has
`max_connections` 500, `max_prepared_transactions` 500, `shared_buffers` 512MB and no memory limit.

## Specification
- `lab-bbdd/secrets.yaml`: `dx-pg-dxconfig` (user `dxconfig`) and `dx-pg-dxruntime` (user `dxruntime`) instead of
  `dx-pg-dxuser`; with OpenBao, `pg-dxconfig` and `pg-dxruntime`.
- `lab-bbdd/cluster-dx-pg.yaml`: initdb owner `dxconfig` (secret `dx-pg-dxconfig`); managed role `dxruntime` (login,
  `inRoles` the three runtime roles, secret `dx-pg-dxruntime`); memory request 2Gi / limit 4Gi; parameters
  `shared_buffers` 1GB, `effective_cache_size` 3GB, `work_mem` 64MB, `maintenance_work_mem` 512MB, `max_connections`
  3000, `max_prepared_transactions` 100, `wal_level` replica, `autovacuum` on, `checkpoint_completion_target` 0.9 (the
  other parameters, such as `timezone`, and the SSL rules stay).
- `lab-bbdd/dx_dbdomain.properties`: `DbUser` and `DBA.DbUser` = `dxconfig`, `DbRuntimeUser` = `dxruntime`; with
  OpenBao the runtime password is `pg-dxruntime` and the config and DBA passwords `pg-dxconfig`.
- `setup-postgres-dx.sql`: creates `dxruntime` if missing, the six roles, the schemas owned by `dxconfig`, and per
  schema `ALTER DEFAULT PRIVILEGES FOR ROLE dxconfig` (tables SELECT/INSERT/UPDATE/DELETE, sequences SELECT/USAGE) to
  the runtime role of the domain; `dxconfig` in the six roles, `dxruntime` in the three runtime roles.
- JDBC SSL parameter: `ssl=true` when the Web Engine is CF240 or later (`WEB_ENGINE_CF` in `src/pg-users.js`, kept in
  step with the webengine image of `src/mirror.js`), `sslmode=verify-full` with CF239 (its image does not read
  `ssl=true`).

## Acceptance criteria
- [ ] A new installation with the Web Engine on PostgreSQL transfers from Derby and runs with `dxruntime` connections
  only, over SSL.
- [ ] `dxruntime` cannot create tables; `dxconfig` owns the ~465 tables.
- [ ] With OpenBao, the runtime password comes from `pg-dxruntime` and the others from `pg-dxconfig`.

## Out of scope
Existing installations (they keep `dxuser`). Moving the installer to CF240.

## Plan
Output layer `src/pg-users.js` after `src/corporate-ca.js` in `src/bundle.js`; `src/cicd.js` (OpenBao entries,
cleanup); `src/script.js` (summary); `PG_SQL_B64` in `src/engine/core.js`. The golden test already differs in the
PostgreSQL files since #102; this change does not add new differing files.

## Test plan
Unit tests (`test/engine.test.mjs`, `test/cicd.test.mjs`). The SQL was run on an empty PostgreSQL 18 (runtime user can
insert into a table created by the config user, cannot create tables). The same users, grants, parameters and
`ssl=true` were applied to four CF240 portals on our cluster.
