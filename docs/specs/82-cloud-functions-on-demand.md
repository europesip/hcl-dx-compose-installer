<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Desktop app: the cloud functions (WSL) only when a step needs them

Issue: #82 · Status: Implemented · Release: 2.17.1

## Summary
In the desktop app (#61), a panel at the top of every page offered **Start the cloud functions** (WSL 2) right after
start-up. That is illogical at start: the user may not have WSL yet, or may plan to run the installation on a Linux
machine, and generating the installation needs no WSL at all. WSL is now checked, and the cloud functions started, only
in the steps that need them.

## Current behaviour (before)
- `src/App.jsx` rendered `DesktopPanel` above every view: status, *Start the cloud functions* / *Stop*, the WSL fix and
  the log. `GET /api/desktop/info` ran the WSL detection (`wsl.exe --list --verbose`) when the page loaded.
- The cloud screens replaced the form with `DesktopCloudCard` (another start button) until the server ran.
- *Run install.sh in WSL* answered the raw English problem of the detection when WSL was missing.

## Specification
- **Start-up**: the top of the page keeps only the update banner and the save notes (`DesktopNotes`).
  `GET /api/desktop/info` returns the backend state without detecting WSL (`backend.snap(false)`). Help › About adds one
  status line (`backend.aboutLine()`: not started / starting / running in <distro> / WSL 2 not available), no action.
- **Cloud screens** (AWS, Azure, OVHcloud, Google Cloud) in the app: the form is shown even when the cloud functions are
  not running (`lazy` = desktop app and `info.<cloud> === false`). `<CloudStatus>` checks WSL when the screen opens
  (`GET /api/desktop/backend`) and shows:
  - stopped: "When you click Check, the app starts the cloud functions in WSL 2 (…)";
  - preparing / starting: a spinner with the current step and *Details* (the log);
  - running: *Cloud functions running in <distro> (WSL 2)*, *Stop*, *Details*;
  - failed: the error and *Try again*;
  - WSL missing (`wsl.checked && !wsl.ready`): *This step needs WSL 2*, the command by code (`wsl --install`,
    `wsl --install -d Ubuntu-24.04`, `wsl --set-version <distro> 2`), *Check again* (`POST /wsl/check`) and the
    alternatives: generate the installation here and run it on a Linux machine, or the web installer in Docker.
- **Check** calls `ensureCloud()` first: it starts the cloud functions when they are not running (`POST /backend/start`),
  waits until `running` and then the screen runs its check through them. When WSL is missing or the start fails it
  throws an error marked `cloud` that the screen does not repeat (`<CloudStatus>` shows it). A change of state fires
  `dxi-cloud`, and the page reads `/api/info` again (the public IP, *Created an environment before*… turn on).
- **Download page**: *Save as a folder…* never needs WSL. *Run install.sh in WSL* checks WSL on the click; without it,
  the same instructions with the alternative "copy dx-install to a Linux machine that reaches your cluster and run
  ./install.sh there".
- **Azure** (#76): the python3-venv card stays in the Azure screen, under the status; its *Check again* restarts the
  cloud functions through `ensureCloud()`.
- The 503 of `/api/*` without the server says the cloud functions start when Check is clicked in a cloud screen.
- Tests: `DXI_TEST_WSL=no-wsl` fakes a Windows without WSL (`backend.detect`).

## Acceptance criteria
- [x] Given the app just started, then no cloud-functions/WSL card is shown and `/api/desktop/info` does not detect WSL
  (Go test `TestWSLOnDemand`, desktop e2e)
- [x] Given a cloud screen and WSL ready, when Check is clicked with the cloud functions stopped, then they start
  (progress shown) and the check runs through them (desktop e2e `START_CLOUD=1`: AWS check with test credentials)
- [x] Given no WSL, when a cloud screen opens, then the instructions, Check again and the alternatives are shown, and
  Check does not start anything; when Run install.sh in WSL is clicked, then the same instructions are shown (desktop
  e2e `NO_WSL_TEST=1`)
- [x] Given no WSL, then Save as a folder and the downloads still work (same e2e)
- [x] The Azure python3-venv card still works (desktop e2e `AZURE_PREREQ_TEST=1`)
- [x] Help › About shows the status line (Go test of `aboutLine`)
- [x] Texts in English and Spanish; docs/desktop(.es).md, README, CHANGELOG EN/ES
- [x] The golden test still passes (the engine output is unchanged)

## Out of scope
Installing WSL from the app (it still installs nothing in Windows by itself); the cloud scripts; the web installer and
the container image, where the cloud functions are always on.
