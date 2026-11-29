<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Desktop app: the setup closes a running app; the native menu and dialogs follow the page language

Issue: #85 · Status: Implemented · Release: 2.17.2

## Summary
Two bugs found testing 2.17.1 on Windows 11: running the setup with the app open failed with *Error abriendo archivo
para escritura: ...\dx-installer-wizard.exe* (Abort / Retry / Ignore), and the menu bar and the native dialogs were
always in English, also with the page in Spanish.

## Current behaviour (before)
- `installer.nsi` ran `powershell Get-Process ... | Where-Object { $_.Path -like '$INSTDIR\*' }` before copying. The
  NSIS setup is 32-bit, so that is the 32-bit PowerShell, whose `Get-Process` cannot read `.Path` of the 64-bit app:
  nothing matched, nothing was closed, and the copy hit the locked `.exe`. It did not wait for the file either.
- The in-app update started `setup.exe /S /RELAUNCH`, waited 500 ms and quit; nothing made the setup wait for the end.
- `window_windows.go` built the menu bar and every native dialog with English strings.

## Specification
- **Setup and uninstaller** (`CloseRunningApp`, `un.CloseRunningApp`): the app is running when
  `$INSTDIR\dx-installer-wizard.exe` exists and cannot be opened for writing (exactly what the copy needs).
  - Interactive: a localised question (EN/ES, the language of the setup): *OK* closes it, *Cancel* stops the setup.
  - Silent (`/S`, the in-app update): first wait up to 15 s for the app, which ends itself right after it starts the
    setup.
  - Closing: `close-app.ps1` (shipped in the setup, run by the 64-bit PowerShell from `Sysnative`, read as a script
    block, the folder in `DXI_CLOSE_DIR`) finds the processes of that folder with `Win32_Process.ExecutablePath`, asks
    their window to close (the app stops its WSL server as with File › Quit) and ends them after 10 s.
  - Then up to 5 s for the file to be released; if it is still locked: *Retry / Cancel* (silent: cancel, the setup
    fails and the running app is left as it was).
- **In-app update** (`update.go`): verify → start the setup (`setupUpdateArgs` = `/S /RELAUNCH`) → `endForUpdate`:
  stop the WSL server (`backend.StopWait`, wsl.exe killed after 3 s) and quit the window; the process exits anyway
  after 10 s. If the setup cannot be started the app stays open with the error.
- **Language** (`i18n.go`): `uiLang` keeps `en`/`es` in `%APPDATA%\dx-installer-wizard\settings.json`; the default is
  the Windows display language (`GetUserPreferredUILanguages`). The page posts its choice to `POST /api/desktop/lang`
  (on load and on each change) and the window rebuilds its menu bar (`SetMenu`). `GET /api/desktop/info` returns
  `lang`; a page without a saved choice starts in it. Translated: File / View / Help and their items, About, Check for
  updates (all answers), the close-with-jobs question, the titles of *Save as* and *Choose a folder*; Help ›
  Documentation opens `docs/desktop.es.md` in Spanish.

## Tests
- Go: `TestUpdateSequence` (setup before quit, quit once, no quit when the setup does not start), `TestEndForUpdate`,
  `TestSetupUpdateArgs`, `TestNativeTexts` (every key in both languages, same format verbs),
  `TestUILangFollowsThePage` (API, saved file, next run).
- CI: `close-app.ps1` parsed with `pwsh`; `installer.nsi` compiled with `makensis`; the desktop e2e switches the page to
  ES and back and checks the app language and the start of a page without a saved choice.

## Acceptance
- [ ] Setup with the app open: asks, closes it, installs (no "Error abriendo archivo para escritura").
- [ ] Uninstaller with the app open: closes it, removes the files.
- [ ] Update 2.17.1 → 2.17.2 from the banner: installs and restarts the new version.
- [ ] Page in ES: menu bar and native dialogs in Spanish; EN: English; kept after a restart.
