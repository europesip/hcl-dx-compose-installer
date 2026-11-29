# Default values in Configuración pre-fill step 4 and the cloud screens

Issue: #83 · Status: Implemented · Release: 2.18.0

## Summary
The values asked in step 4 *Details* (HCL registry user and CLI secret, own image registry, DX host, wpsadmin password
and demo users, AI provider and its key, SOPS) and the settings and credentials of the cloud screens (AWS, Azure,
OVHcloud, Google Cloud) can be set once in the **Configuration** dialog of the header, so those screens start already
filled in. The defaults travel with the export / import of #66.

## Current behaviour
`src/config-view.jsx` (dialog with Export / Import only), `src/App.jsx` (the form in localStorage `dxi-form` without
`NO_STORE`), the cloud views (`src/*-view.jsx`) keep region / names in `dxi-aws`, `dxi-azure`, `dxi-ovh`, `dxi-gcp` and
the credentials only in memory.

## Specification
- `src/defaults.js` (browser-safe): the defaults are `{answers, cloud}` with the keys of the headless answers
  (`DEFAULT_KEYS`: HCL_HARBOR_USER, HCL_HARBOR_TOKEN, altRegistry, REGISTRY, REGISTRY_USER, REGISTRY_PASSWORD,
  HCL_EMAIL, REGISTRY_SCOPE, REGISTRY_LAYOUT, DX_HOST, LAB_PASSWORD, demoSame, DEMO_PASSWORD, LLM_PROVIDER,
  OPENROUTER_API_KEY, BEDROCK_API_KEY, BEDROCK_REGION, ANTHROPIC_API_KEY, sops, SOPS_KEYS) and the cloud keys
  (aws region/name/accessKeyId/secretAccessKey/sessionToken; azure resourceGroup/name/tenantId/clientId/clientSecret/
  subscriptionId; ovh projectId/region/name/endpoint/applicationKey/applicationSecret/consumerKey; gcp projectId/
  region/name/key). Empty and factory values are dropped (`cleanDefaults`).
- Checks (`checkDefaults`): the answers schema (types, enums), SOPS (no private key, only public age keys), and the
  rules of the cloud screens (name, AWS / OVHcloud / Google Cloud regions, Azure GUIDs, OVHcloud keys and project,
  Google Cloud project and service account key). The cloud views import the same regular expressions.
- A default fills a value only while it has its factory value (`fillPatch`, `cloudStart`): on load, after saving
  defaults, and on *Discard*. What the user typed is never replaced.
- *Save as default* (step 4 and the credentials card of each cloud screen) appears when the screen differs from the
  defaults; it merges the non-empty values of the screen into the defaults. Nothing changes the defaults silently.
- Storage: values that are not secrets in localStorage `dxi-defaults`. Secrets:
  - desktop app: `GET` / `PUT /api/desktop/secrets` of the local API (session-key cookie, same origin), kept in the
    keyring of the system (Windows Credential Manager via `github.com/zalando/go-keyring`, as DX Transfer Studio), one
    JSON object split in pieces of 2000 bytes (`dx-installer-wizard:defaults` = number of pieces,
    `dx-installer-wizard:defaults.<n>`), at most 64 keys of 16 KiB; without a keyring (or `DXI_KEYRING=memory`) in
    memory for the run; never in a file or the browser storage;
  - browser: sessionStorage `dxi-defaults-secrets` (the tab) unless *Remember the secrets on this device* is ticked
    (localStorage, with a warning). Never in localStorage without that choice.
- Export / import (#66): `defaults` in clear with the non-secret defaults (`answers`, `cloud`), the secret defaults
  only inside `encryptedSecrets` (`defaults`: flat map `answers.KEY` / `cloud.<cloud>.<key>`). `defaults` is a file
  key of the answers schema (`FILE_KEYS`): the CLI ignores it. Import checks it (unknown keys, secrets in clear, enum
  values), lists the changes as `defaults.…` (secrets masked) and merges them into the saved defaults on *Apply*.
- The dialog: tabs *Default values*, *Cloud*, *Export*, *Import*; *Save the default values*, *Clear all* (asks once
  more). EN / ES.

## Acceptance criteria
- [x] Defaults set in the dialog fill step 4 and the cloud screens; typed values are not replaced.
- [x] Secrets: Windows Credential Manager in the desktop app; session only in a browser unless remembered.
- [x] Export / import carries the defaults (secrets only encrypted); importing pre-fills.
- [x] Unit tests, UI e2e, desktop e2e, Go tests, docs EN/ES, CHANGELOG.

## Out of scope
Defaults for the advanced settings (names, time zone, TLS), the directory and Oracle; ROSA credentials.

## Test plan
`test/defaults.test.mjs` (clean / split / join / fill / cloud start / checks / storage with fake Storage and a fake
desktop API / export and import); `desktop/secrets_test.go` (keyring pieces, stale pieces, memory fallback, the API
with and without the session key); `test/ui.e2e.mjs` 1c; `test/desktop.e2e.mjs` (secrets in the app, not in the
browser storage, the AWS screen starts with them); golden test unchanged.
