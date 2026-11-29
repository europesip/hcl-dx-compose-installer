<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Desktop app: in-app updates

Issue: #75 · Status: Implemented · Release: 2.17.0

## Summary
The desktop app (#61) finds a newer release, offers it in a banner and installs it after checking its SHA-256 and its
Authenticode signature by Europe SIP Communications, S.L., like DX Transfer Studio.

## Current behaviour
No updater in `desktop/`; users install the new setup by hand. The CI job `desktop` signs on tags but only attaches the
files when a release already exists; there is no `update.json`.

## Specification
- **Manifest** `update.json` (release asset): `schemaVersion` 1, `version`, `name`, `notes`, `releaseUrl`,
  `publishedAt`, `artifacts[]` with `url`, `filename`, `filetype` (`installer` | `binary`), `size`, `platform`, `arch`,
  `sha256` (hex) and the Wails fields `digestAlgo`/`digest` (base64), as DX Transfer Studio. Written by
  `desktop/scripts/update-manifest.sh` after signing.
- **Check**: `https://github.com/europesip/hcl-dx-compose-installer/releases/latest/download/update.json`, 8 s after
  start and from *Help › Check for updates…* (native dialog). Off for development builds (a version that is not
  `x.y.z`) and with `DXI_UPDATE=off`; `DXI_UPDATE_URL` overrides the URL. Only `https://` (or `http://127.0.0.1` for
  tests) artifact URLs and plain file names are accepted.
- **Banner** (page, desktop app only): version available / current, **Install and restart**, **Release notes**,
  **Later** (hides it until the next start); outside Windows only the link to the release.
- **Install** (`POST /api/desktop/update/install`): refused while cloud jobs run; downloads into
  `<data dir>/updates/<version>/`; checks the size and SHA-256 (and `digest`), then on Windows WinVerifyTrust
  (`WINTRUST_ACTION_GENERIC_VERIFY_V2`, revocation of the whole chain) and the simple name of the signer certificate of
  the embedded PKCS #7 (found by issuer and serial number) equal to the constant `Europe SIP Communications, S.L.`.
  Installed copy (`uninstall.exe` next to the exe): runs `setup.exe /S /RELAUNCH` (new NSIS `.onInstSuccess`), then
  quits. Portable copy: renames the running exe to `.exe.old`, copies the new one in place, starts it, quits; `.old` is
  removed at the next start.
- **CI** (tags): create the release when missing (`--verify-tag --latest`, notes = the CHANGELOG section of the
  version), then upload setup, portable exe, `update.json`, `SHA256SUMS` (`--clobber`).

## Acceptance criteria
- [x] Given a newer release, when the app starts, then the banner shows it; outside Windows only the release link
- [x] Given a file whose SHA-256 or signature/publisher does not match, then nothing is run and the banner says why
- [x] Go unit tests and the desktop e2e cover check, banner and refusals; the Authenticode check tested on Windows 11
  with a file signed by Europe SIP Communications, S.L. (passes), the same file changed, an unsigned file and a file
  of another publisher (refused)
- [x] The golden test still passes (the engine is not touched)

## Out of scope
Delta updates, installing without asking, macOS/Linux packages, Microsoft Store.

## Test plan
`go test ./...` (Linux) and `GOOS=windows go test -c` run on Windows with `DXI_TEST_SIGNED_FILE`; `test/desktop.e2e.mjs`
with `UPDATE_TEST=1` and a local manifest of version 99.0.0; after the first signed release, update an installed
2.17.0 to the next release (or point `DXI_UPDATE_URL` at a test manifest).
