# Export and import the configuration

Issue: #66 · Status: Implemented · Release: 2.16.0

## Summary
The page keeps the answers only in the browser (localStorage): they are lost on another PC or browser and cannot be
shared. Add export and import of the configuration, in the answers format of the headless mode, without secrets by
default and with the secrets encrypted with a passphrase on request.

## Current behaviour
`src/App.jsx` stores the form in `dxi-form` (without `NO_STORE`: the secrets and `envConfirmed`); the cloud views keep
`dxi-aws`, `dxi-azure`, `dxi-ovh` (region, names, project / resource group, the created environment). The answers schema
and its checks were in `src/headless.js`, which uses Node modules.

## Specification
- `src/answers.js` (browser-safe): `schema()`, `validateAnswers()`, `SCHEMA_VERSION`, moved from `src/headless.js`
  (which re-exports them). Three non-answer keys are accepted and ignored by generate: `exported`, `cloud`,
  `encryptedSecrets` (objects); `encryptedSecrets` adds a warning in the CLI.
- `src/config-file.js`: `exportConfig`, `parseConfig`, `importConfig`, `encryptSecrets`, `decryptSecrets`, `diffConfig`.
  - Export: `schemaVersion`, `exported {by, at}`, every answer that differs from `DEFAULTS` (plus `preset` when set),
    never `envConfirmed` nor a secret (`SECRET_KEYS` + `TLS_KEY`); `cloud` with only aws {region, name}, azure
    {resourceGroup, name}, ovh {projectId, region, name}.
  - Secrets on request: `{answers, cloud}` (non-empty secret answers that differ from the default, and the cloud
    credentials typed in the session, kept in memory only) encrypted: PBKDF2-SHA256 600 000 iterations, 16-byte random
    salt, AES-256-GCM, 12-byte random IV, fixed AAD; envelope `{formatVersion: 1, kdf, cipher, data}` (base64).
    Passphrase of at least 10 characters.
  - Import: JSON object, `validateAnswers(..., {secrets: "include"})` (a missing `preset` is allowed in the page),
    cloud keys checked; passphrase only when `encryptedSecrets` is present; iteration count between 100 000 and
    10 000 000; a wrong passphrase or a modified file gives `wrong-passphrase`. The new form is the file over
    `DEFAULTS` (as the CLI), the secrets typed in the session stay unless the file brings them; a list of changes with
    secrets masked.
- UI: a *Configuration* button in the header opens a dialog (portal) with *Export* (checkbox for the secrets, disabled
  without WebCrypto, i.e. not HTTPS/localhost) and *Import* (drop zone and file picker, passphrase, *Import without
  the secrets*, summary, *Apply*). Applying writes the form, merges the cloud settings into their localStorage and
  hands the imported cloud credentials to the cloud view the next time it opens.

## Acceptance criteria
- [x] Round trip page → file → page, with and without secrets; wrong passphrase gives a clear error.
- [x] The exported file (without secrets) works with `dx-installer generate --answers`.
- [x] Unit tests, docs EN/ES, CHANGELOG.

## Out of scope
Import from OpenBao (separate issue). Decrypting `encryptedSecrets` in the CLI.

## Test plan
`test/config-file.test.mjs` (round trips, wrong passphrase, tampering, envelope checks, schema errors, CLI with the
exported file); `test/ui.e2e.mjs` exports without and with secrets, imports with a wrong and the right passphrase and
applies; `npm test`, `npm run build`, golden test, `helm lint`.
