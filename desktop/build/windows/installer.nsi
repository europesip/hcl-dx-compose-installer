; SPDX-License-Identifier: AGPL-3.0-only
; Copyright (c) 2026 EUROPESIP
; DX Installer Wizard, by EUROPESIP: the Windows installer of the desktop app (issue #61), like DX Transfer Studio.
; Per-user: no administrator rights, installs into %LOCALAPPDATA%\Programs\DX Installer Wizard, Start menu shortcut,
; an entry in "Installed apps" and an uninstaller. The app data (%APPDATA%\dx-installer-wizard) and the tools it put
; in WSL (~/.dx-installer-wizard in the distribution) are not touched, so installing over an older version keeps them.
; The in-app update (desktop/update.go) runs it as "setup.exe /S /RELAUNCH": silent, into the folder of the current
; installation (InstallDirRegKey), and it starts the new version at the end.
;   makensis -DVERSION=2.17.0 -DEXE=desktop/dist/dx-installer-wizard-windows-amd64.exe -DOUT=desktop/dist/dx-installer-wizard-setup-windows-amd64.exe desktop/build/windows/installer.nsi
Unicode true
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!define APP "DX Installer Wizard"
!define EXENAME "dx-installer-wizard.exe"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\DXInstallerWizard"

Name "${APP}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\EUROPESIP\DX Installer Wizard" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "DX Installer Wizard ${VERSION}, by EUROPESIP"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!define MUI_ICON "${__FILEDIR__}/../icons/icon.ico"
!define MUI_UNICON "${__FILEDIR__}/../icons/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${__FILEDIR__}/LICENSE-AGPL-3.0.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Spanish"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductName" "${APP}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "CompanyName" "Europe SIP Communications, S.L."
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileDescription" "${APP} installer"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "LegalCopyright" "Europe SIP Communications, S.L. (EUROPESIP), AGPL-3.0-only"

!macro CloseApp
  nsExec::Exec `powershell -NoProfile -NonInteractive -Command "Get-Process dx-installer-wizard -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '$INSTDIR\*' } | ForEach-Object { $$_.CloseMainWindow() | Out-Null; Start-Sleep 2; $$_ | Stop-Process -Force -ErrorAction SilentlyContinue }"`
  Sleep 800
!macroend

Section "Install"
  ; a running copy from this folder keeps its .exe locked: close it first. Only the copy installed here.
  !insertmacro CloseApp
  SetOutPath "$INSTDIR"
  File "/oname=${EXENAME}" "${EXE}"
  File "/oname=dx-installer-wizard.ico" "${__FILEDIR__}/../icons/icon.ico"
  File "/oname=LICENSE.txt" "${__FILEDIR__}/LICENSE-AGPL-3.0.txt"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "Software\EUROPESIP\DX Installer Wizard" "InstallDir" "$INSTDIR"
  CreateShortCut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\dx-installer-wizard.ico" 0
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "Europe SIP Communications, S.L."
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\dx-installer-wizard.ico"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "URLInfoAbout" "https://github.com/europesip/hcl-dx-compose-installer"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNINST}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
SectionEnd

; /RELAUNCH (only with /S, from the in-app update): start the new version when the silent installation ends
Function .onInstSuccess
  IfSilent 0 relaunchDone
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RELAUNCH" $R1
  IfErrors relaunchDone
  Exec '"$INSTDIR\${EXENAME}"'
  relaunchDone:
FunctionEnd

Section "Uninstall"
  !insertmacro CloseApp
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete "$INSTDIR\${EXENAME}"
  Delete "$INSTDIR\dx-installer-wizard.ico"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
  DeleteRegKey HKCU "Software\EUROPESIP\DX Installer Wizard"
  ; %APPDATA%\dx-installer-wizard and ~/.dx-installer-wizard in WSL are kept (see docs/desktop.md to remove them)
SectionEnd
