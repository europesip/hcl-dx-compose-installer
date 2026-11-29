<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Desktop app: the python3-venv prerequisite of the Azure CLI in WSL

Issue: #76 · Status: Implemented · Release: 2.17.0

## Summary
In the default Ubuntu 24.04 of WSL there is no `python3-venv`, so the desktop app cannot install the Azure CLI without
`sudo`. The Azure screen explains it and opens a WSL terminal with the one command to run, then retries.

## Current behaviour
`desktop/wsl/setup-tools.sh` installs the Azure CLI in a Python venv only when `python3-venv` exists, otherwise prints
a WARNING in the log of the WSL panel; the Azure check then fails with "az: command not found".

## Specification
- `GET /api/desktop/azure/prereq`: runs a one-line check in the chosen distribution (PATH plus
  `~/.dx-installer-wizard/tools/bin`) and answers `{checked, ready, az, venv, python3, apt, distro, command, problem}`.
  `ready` = `az` found. Without `az` and without venv: `problem`, and `command` = `sudo apt-get install -y python3-venv`
  when `apt-get` exists.
- `POST /api/desktop/azure/prereq/terminal`: opens a WSL terminal (Windows: `cmd /c start`, `wsl.exe --cd ~ --exec bash
  -c`) running a fixed command: a short explanation, the install command (retried after `apt-get update` only if it
  fails), "Done", and an open shell. No user input reaches the command; the sudo password is typed by the user in that
  terminal only.
- Azure screen (desktop app, WSL ready): card **The Azure CLI is missing in WSL** with the explanation, the command,
  **Open WSL terminal to run: …** and **Check again**. Check again with venv now present stops (if running or failed)
  and starts the cloud functions, which install the Azure CLI; the card polls every 10 s and disappears when `az`
  answers. Without `apt-get`: a generic instruction.
- `DXI_TEST_AZURE_PREREQ=no-venv` fakes the check in the tests (the terminal call flips it to ready).

## Acceptance criteria
- [x] Given no `az` and no venv, when the Azure screen opens in the app, then the card and the terminal button appear
  (e2e with the fake; real check on Windows 11 with Ubuntu-24.04: az=false venv=false apt=true)
- [x] The terminal command is fixed and crosses `cmd.exe start` and `wsl.exe` intact (tested on Windows 11)
- [x] Given venv present, Check again restarts the cloud functions, which install the Azure CLI
- [x] Go unit tests, desktop e2e; golden test unchanged

## Out of scope
Distributions without `apt-get` beyond the generic text; running anything with sudo from the app.
