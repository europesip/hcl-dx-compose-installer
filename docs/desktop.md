<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Desktop app for Windows

**English** · [Español](desktop.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

**DX Installer Wizard, by EUROPESIP** as a Windows app (issue #61): a double click instead of `docker run`. It is the
same page and the same engine as the web installer, inside its own window.

![The desktop app at start: the same page as the web installer, nothing about WSL](images/desktop-start.png)

## What runs where

| Part | Where it runs | Needs |
|------|---------------|-------|
| The page and the generation of the installation (the `dx-install` folder, the zip, RUNBOOK.md, the Word script) | Inside the app | Nothing else (WebView2, part of Windows 10 and 11) |
| Creating an environment in AWS, Azure, OVHcloud or Google Cloud (the *In the cloud* screens) | The installer's own server and bash scripts, started on demand **inside the WSL 2 distribution** of Windows | WSL 2 with a Linux distribution (Ubuntu by default) |
| Running the installation (`install.sh`) | A WSL terminal opened by the app in the folder you saved | WSL 2, and a cluster reachable from it |

**WSL is needed only for the last two rows**, and the app asks for it only there (#82): it does not check WSL when it
starts, and nothing about WSL is shown while you generate the installation. The app **installs nothing in Windows by
itself**. When a step needs WSL and it is missing, that step shows the command to run (`wsl --install`, as
administrator, then restart Windows), a **Check again** button and the alternatives. Help › About shows a one-line
status of the cloud functions.

## Install

1. Download `dx-installer-wizard-setup-windows-amd64.exe` from the
   [releases](https://github.com/europesip/hcl-dx-compose-installer/releases) (or the portable
   `dx-installer-wizard-windows-amd64.exe`).
2. Run it. It installs for your user only, without administrator rights, into
   `%LOCALAPPDATA%\Programs\DX Installer Wizard`, with a Start menu shortcut and an entry in *Installed apps*.
   If the app is open, the setup (and the uninstaller) asks to close it, closes it and goes on (#85).

The menu bar and the native dialogs (*Save as*, *Help › Check for updates…*, *About*) follow the **EN / ES** choice of
the page; until you choose, the app uses the Windows display language.

> The release files are signed with Authenticode: Windows shows the publisher **Europe SIP Communications, S.L.**
> (right click › *Properties › Digital signatures*). A file without that signature does not come from EUROPESIP.

## Home, resume and default values

- The app always opens on **Home**. If a process was not finished, it asks: **Continue where I left off** (with the
  process, the step and the date) or **Go to Home**. Either way your answers are kept: Home shows an *Unfinished
  process* card to resume it later, and **Discard** (it asks first) starts a new one.
- **Home** is on every screen: the button in the header (and the logo), the breadcrumb above each screen, and
  *View › Home* (Alt+Home) in the menu bar. Going Home never loses your answers.
- **Configuration › Default values / Cloud**: the values you use every time (HCL registry, DX host, wpsadmin password,
  AI key, cloud credentials) fill step 4 and the cloud screens. The secrets are kept in the **Windows Credential
  Manager** of your user, never in a file (see [Default values](config-file.md#default-values)).

![On start: continue where you left off, or go to Home](images/resume-home.png)

## Generate the installation

Walk the page as in the web installer. On the **Download** page:

- Every download (the zip, RUNBOOK.md, the Word script, the cloud scripts, a kubeconfig) opens the Windows **Save as**
  dialog.
- **Save as a folder…** unpacks `dx-install/` into the folder you choose (never over an existing `dx-install`).
- **Run install.sh in WSL** (or `prepare.sh` for the webinar) opens a WSL terminal in that folder. Keep it open until
  the installation ends. WSL is checked when you click it: without WSL, the card shows how to install it and the
  alternative, copying `dx-install/` to a Linux machine that reaches your cluster and running `./install.sh` there.
  **Save as a folder…** and every download work without WSL.

![Run install.sh in WSL on a Windows without WSL: the instructions and the alternative](images/desktop-run-no-wsl.png)

## The cloud functions (WSL 2)

The cloud functions start **on demand**: open an *In the cloud* screen (AWS, Azure, OVHcloud or Google Cloud), type
the credentials and click **Check**. If they are not running yet, the app starts them first, with a short progress
message (and *Details* with the log), and then runs the check. There is no separate start button. They run in the
distribution the app uses: the default one when it is WSL 2, otherwise the first WSL 2 one (never Docker Desktop's
own). Starting them:

1. writes the server bundle (`server/`, its AWS, Azure, OVHcloud and Google Cloud scripts) and copies it into
   `~/.dx-installer-wizard/app/<version>` in the distribution;
2. installs the tools that are missing into `~/.dx-installer-wizard/tools` (no `sudo`): Node.js, kubectl, helm,
   eksctl, rosa, oc, the AWS CLI and the Google Cloud CLI (with `gke-gcloud-auth-plugin`), at the versions of the
   container image and checked against the SHA-256 in `desktop/wsl/tools.lock`. A tool already in the distribution's
   PATH is used as it is. The first time it downloads about 500 MB (about 1.8 GB on disk); then it starts in seconds;
3. starts the server on `127.0.0.1` with a random port and a token that only the app knows, and the *In the cloud*
   screens use it.

The **Azure CLI** has no single-file download: it goes into a Python virtual environment, which needs the package
`python3-venv`. **The default Ubuntu 24.04 of WSL does not have it**, and installing a package needs `sudo`, which the
app never uses. So, in the app, the **In the cloud: Azure** screen checks the distribution and, when neither `az` nor
`python3-venv` is there, shows **The Azure CLI is missing in WSL** with:

- **Open WSL terminal to run: sudo apt-get install -y python3-venv**: a WSL terminal opens and runs that fixed command
  (it refreshes the package list only if the first try fails). Type your Linux password there (the one you chose when
  you created your WSL user): the app never sees it.
- **Check again**: when `python3-venv` is there, the app (re)starts the cloud functions, which install the Azure CLI
  into `~/.dx-installer-wizard/tools` (a few minutes, follow it in the status of the cloud functions, *Details*); the card goes away when `az`
  answers.

When WSL is missing (not installed, no distribution, or WSL 1 only), the cloud screen says so as soon as it opens, with
the command, **Check again**, and the alternatives: generate the installation here and run it on a Linux machine, or use
the web installer in Docker on a machine with Docker (`docker run --rm -p 8080:8080
ghcr.io/europesip/hcl-dx-compose-installer`), which has the cloud functions built in.

![A cloud screen on a Windows without WSL](images/desktop-no-wsl.png)

On a distribution without `apt-get`, the card asks you to install the Python venv module (or the Azure CLI) with its
package manager. `python3`, `ssh`, `curl` and `tar` come with Ubuntu.

![The AWS screen: the cloud functions started by Check](images/desktop-cloud-running.png)

The server stops when you click **Stop** (next to *Cloud functions running* in a cloud screen) or close the app (the app keeps a heartbeat file; without it the server
stops within 30 seconds, even if the app was killed). Closing the app while an environment is being created or
deleted asks first: stopping half-way can leave resources in the cloud.

![The AWS check through the server in WSL, with test credentials](images/desktop-aws-check.png)

The credentials typed in the cloud screens go, as in the container image, only to the process of that check or job
(inside WSL), never to disk or to a log. The page itself is served by the app on `127.0.0.1` with a session key that
only its window has.

## Other ways to run it

The container image (Docker or Podman) stays the alternative for whoever prefers it, also on Windows:
`docker run --rm -p 8080:8080 ghcr.io/europesip/hcl-dx-compose-installer:<version>` (see
[Docker and Helm](deploy.md)). The comparison is in the README: *Ways to run the installer*.

## Data and removal

| What | Where |
|------|-------|
| The app | `%LOCALAPPDATA%\Programs\DX Installer Wizard` (uninstall from *Installed apps*) |
| Its log and the server bundle | `%APPDATA%\dx-installer-wizard` (*Help › Show the log file*) |
| Tools, server copy and job files (kubeconfig, keys of the environments you created) | `~/.dx-installer-wizard` in the WSL distribution |
| Your answers in the page and the default values that are not secrets | The app's WebView2 storage (the page origin `http://127.0.0.1:47861`) |
| The secret default values (CLI secret, passwords, AI keys, cloud credentials) | Windows Credential Manager, *Windows Credentials* `dx-installer-wizard:defaults…` (**Configuration › Clear all** removes them) |

Uninstalling keeps the data. To remove everything: uninstall, delete `%APPDATA%\dx-installer-wizard` and, in WSL,
`rm -rf ~/.dx-installer-wizard` (first delete the cloud environments you created: their files are there).

## Version and updates

The version is in the window title, the page footer and *Help › About*. Each release of the installer has the same
version for the image, the chart and the app.

**The app updates itself**, as DX Transfer Studio does:

1. A few seconds after it starts, and with **Help › Check for updates…**, it reads `update.json` of the latest release
   (`https://github.com/europesip/hcl-dx-compose-installer/releases/latest/download/update.json`). It sends nothing
   but the request for that file.
2. When there is a newer version, a banner at the top of the page says so: **Install and restart**, **Release notes**
   or **Later** (until the next start). *Help › Check for updates…* answers in a dialog too.
3. **Install and restart** downloads the file of your copy into `%APPDATA%\dx-installer-wizard\updates\<version>`
   and **checks it before running anything**: the size and the **SHA-256** written in `update.json`, and the
   **Authenticode signature**, which must be valid (trusted chain, not revoked, file unchanged) and issued to
   **Europe SIP Communications, S.L.** (the publisher is fixed in the app, never taken from the manifest). Any
   mismatch stops the update and the banner says why.
4. Then, for a copy installed with the setup, it runs the new setup silently over it (`/S /RELAUNCH`: same folder,
   same Start menu entry): the app ends right away (and stops its WSL server), the setup waits until it has ended,
   closing it after a few seconds if needed, and the new version starts by itself; for the portable `.exe`, it replaces the `.exe` (the
   old one is kept as `.exe.old` until the next start) and starts it.

Your data is kept: `%APPDATA%\dx-installer-wizard`, the answers of the page (same origin), and the tools in WSL. With
cloud jobs running the update waits (it says so) until they end. A development build (a version with `-`) does not
check; `DXI_UPDATE=off` turns the check off, and `DXI_UPDATE_URL` reads another manifest (tests or a mirror of the
releases; the signature is still required). Outside Windows the browser mode only shows the banner with the link
to the release.

The release pipeline writes `update.json` (`desktop/scripts/update-manifest.sh`) **after signing**, so its digests
are the ones of the signed files, and attaches it to the release of the tag with the setup, the portable `.exe` and
`SHA256SUMS`.

**Microsoft Store**: the Store needs a direct, versioned URL of the installer package, and the downloads of a GitHub
release redirect (302). So the same job also uploads the signed setup, the portable `.exe`, `update.json` and
`SHA256SUMS` of every tag to the generic package registry of the public GitLab project `opensource/dx-installer-wizard`
(repository secret `GITLAB_MIRROR_TOKEN`; without it the step only warns, as in forks), and checks that this URL
answers 200 without a redirect:

```text
https://gitlab.k3s.europesip.com/api/v4/projects/opensource%2Fdx-installer-wizard/packages/generic/dx-installer-wizard/<version>/dx-installer-wizard-setup-windows-amd64.exe
```

## Build it

```bash
npm ci
desktop/scripts/prepare.sh       # npm run build + copies the page and the server bundle into desktop/assets
cd desktop && scripts/build.sh   # dist/dx-installer-wizard-windows-amd64.exe and the Linux browser-mode binary
makensis -DVERSION=2.17.0 -DEXE=dist/dx-installer-wizard-windows-amd64.exe -DOUT=dist/dx-installer-wizard-setup-windows-amd64.exe "$PWD/build/windows/installer.nsi"
```

Go 1.26+ and Node.js 22+; no cgo (Wails v3), so the Windows build is cross-compiled from Linux, as in the CI job
`desktop` of `.github/workflows/build.yml`. Outside Windows the binary runs in browser mode (`--browser`), with the
cloud functions on the local bash: useful to develop. `test/desktop.e2e.mjs` tests that mode with test dialogs
(`DXI_TEST_SAVE_DIR`).

**Signature**: `desktop/scripts/sign-windows.sh` (jsign, Azure Artifact Signing, certificate profile
`europesip-publictrust`, the same as DX Transfer Studio) signs the `.exe` and the installer in tag builds when the
repository secrets `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET` exist; without them it skips.
