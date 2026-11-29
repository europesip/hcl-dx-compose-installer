<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Desktop app for Windows (DX Installer Wizard, by EUROPESIP)

Issue: #61 · Status: Implemented (PR) · Release: next

## Summary
A Windows user starts the installer with a double click, like DX Transfer Studio. Agreed design (29-nov-2026, latest
comment of #61): the page and the generation of the `dx-install` folder run natively in a Wails app; creating cloud
infrastructure and running `install.sh` use the WSL 2 distribution of Windows; Docker/Podman stays an alternative.

## Current behaviour
The installer runs as a container image (`docker run`, `server/index.mjs` serves `dist/` and `/api`) or as a Helm
chart; the headless CLI (`bin/dx-installer.mjs`) has no page. On Windows the user needs Docker Desktop or Podman.

## Specification
- `desktop/` (Go, Wails v3, no cgo): the built page (`dist/`) is embedded and served by the app on `127.0.0.1`
  (port 47861 when free, so the page keeps its answers between runs) with a random session key passed to the window
  once (`/?k=` → HttpOnly SameSite=Strict cookie); other origins are refused.
- `/api/desktop/*`: info, WSL check, start/stop of the cloud functions, native *Save as* (`/save`), *Save as a folder*
  (`/save-folder`: unzip into the chosen folder, refuse an existing top folder and paths that leave it), open a link
  in the default browser, show a file in the Explorer, open a WSL terminal running `install.sh`/`prepare.sh`/`demo.sh`.
- In the page (only when `/api/desktop/info` answers; since 2.17.1 the WSL panel is gone and the cloud functions start
  on demand, see [#82](82-cloud-functions-on-demand.md)): the WSL panel under the header (status, *Start the cloud
  functions*, *Stop*, log, `wsl --install` instructions when WSL or a WSL 2 distribution is missing), downloads and
  external links handled by the app, *Save as a folder* and *Run install.sh in WSL* on the download page, and in the
  cloud screens a card to start the cloud functions instead of the "download the scripts" note.
- Cloud functions: the app writes the server bundle (`server/`, `src/zip.js`, `package.json`, `desktop/wsl/`), runs
  `desktop/wsl/install.sh` in the distribution (copy into `~/.dx-installer-wizard/app/<version>`, keep two versions,
  `setup-tools.sh`: missing tools at the image versions with the SHA-256 of `tools.lock`, no `sudo`; Azure CLI through
  `python3-venv` when present) and `start.sh` (node `server/index.mjs` with `HOST=127.0.0.1`, a random port and
  `API_TOKEN`). The app proxies `/api/*` to it (streaming the job events). A heartbeat file stops the server when the
  app is gone. Closing the window with a running cloud job asks first.
- `server/index.mjs`: optional `HOST` and `API_TOKEN`; without them the image and the chart behave as before.
- Packaging: Windows `.exe` with icon and version resource, NSIS per-user installer (AGPL-3.0-only licence page),
  CI job `desktop`; Authenticode signature (jsign + Azure Artifact Signing) only on tags with the `AZURE_*` secrets.

## Acceptance criteria
- [x] Given Windows with WSL 2, when the app opens, then the page shows and the panel names the distribution.
- [x] Given no WSL, then the panel shows `wsl --install` and *Check again*, and nothing is installed.
- [x] When *Start the cloud functions* is clicked, then the server runs in WSL and the AWS/Azure/OVHcloud checks answer
  through it (a clean error with test credentials).
- [x] On the download page, *Save as a folder* creates `<folder>/dx-install/` with `install.sh`, and downloads go
  through *Save as*.
- [x] The golden test and the unit tests stay green; the image and the chart are unchanged without the new variables.

## Out of scope
In-app updates (`update.json`, follow-up), the Microsoft Store submission (after a signed release is tested), macOS
and Linux windows (browser mode only), running the engine natively without WSL for the cloud scripts.

## Test plan
`go test` (WSL list parsing, distribution choice, unzip safety, session key and origin), `test/desktop.e2e.mjs`
(browser mode with test dialogs, CI), and a manual run of the Windows `.exe` on a PC with WSL 2 (Ubuntu 24.04).
