; SPDX-License-Identifier: AGPL-3.0-only
; Copyright (c) 2026 EUROPESIP
; DX Installer Wizard, by EUROPESIP: the Windows installer of the desktop app (issue #61), like DX Transfer Studio.
; Per-user: no administrator rights, installs into %LOCALAPPDATA%\Programs\DX Installer Wizard, Start menu shortcut,
; an entry in "Installed apps" and an uninstaller. The app data (%APPDATA%\dx-installer-wizard) and the tools it put
; in WSL (~/.dx-installer-wizard in the distribution) are not touched, so installing over an older version keeps them.
; The in-app update (desktop/update.go) runs it as "setup.exe /S /RELAUNCH": silent, into the folder of the current
; installation (InstallDirRegKey), and it starts the new version at the end.
; A running copy of the app from the installation folder keeps its .exe locked (issue #85): before copying, the setup
; and the uninstaller find it (the .exe cannot be opened for writing), ask to close it (silent: they first wait for the
; app, which ends itself right after it starts the update, then close it) and close it with close-app.ps1: the window
; is asked to close, ended after a few seconds.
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
!include "LogicLib.nsh"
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

LangString AppRunning ${LANG_ENGLISH} "${APP} is open and has to be closed to continue.$\r$\n$\r$\nClick OK to close it now (your answers in the app are kept), or Cancel to stop. A cloud job still running in the app is stopped half-way."
LangString AppRunning ${LANG_SPANISH} "${APP} está abierto y hay que cerrarlo para continuar.$\r$\n$\r$\nPulsa Aceptar para cerrarlo ahora (tus respuestas en la aplicación se conservan) o Cancelar para salir. Un trabajo en la nube que siga en curso en la aplicación se detiene a medias."
LangString AppStillRunning ${LANG_ENGLISH} "${APP} could not be closed. Close it yourself (File > Quit) and click Retry, or Cancel to stop."
LangString AppStillRunning ${LANG_SPANISH} "No se ha podido cerrar ${APP}. Ciérralo tú (Archivo > Salir) y pulsa Reintentar, o Cancelar para salir."
LangString AppClosing ${LANG_ENGLISH} "Closing ${APP}..."
LangString AppClosing ${LANG_SPANISH} "Cerrando ${APP}..."

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductName" "${APP}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "CompanyName" "Europe SIP Communications, S.L."
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileDescription" "${APP} installer"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "LegalCopyright" "Europe SIP Communications, S.L. (EUROPESIP), AGPL-3.0-only"

; The functions that close a running app, for the setup ("") and the uninstaller ("un."). They use $R5-$R9.
!macro CloseAppFunctions UN
; AppLocked: $R9 = 1 when $INSTDIR\dx-installer-wizard.exe exists and cannot be opened for writing (it is running)
Function ${UN}AppLocked
  StrCpy $R9 0
  IfFileExists "$INSTDIR\${EXENAME}" 0 done
  ClearErrors
  FileOpen $R8 "$INSTDIR\${EXENAME}" a
  IfErrors 0 free
  StrCpy $R9 1
  Goto done
  free:
  FileClose $R8
  done:
FunctionEnd

; WaitUnlocked: up to $R7 half-seconds until the .exe is released ($R9 as AppLocked)
Function ${UN}WaitUnlocked
  loop:
  Call ${UN}AppLocked
  StrCmp $R9 0 done
  IntCmp $R7 0 done done
  IntOp $R7 $R7 - 1
  Sleep 500
  Goto loop
  done:
FunctionEnd

; CloseRunningApp: nothing when the app is not running; otherwise ask (interactive) or wait for it (silent: the in-app
; update, the app ends itself), close it, and stop with a clear message when it still runs
Function ${UN}CloseRunningApp
  Call ${UN}AppLocked
  StrCmp $R9 0 done
  ${If} ${Silent}
    StrCpy $R7 30
    Call ${UN}WaitUnlocked
    StrCmp $R9 0 done
  ${Else}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(AppRunning)" IDOK close
    Abort "$(AppRunning)"
  ${EndIf}
  close:
  DetailPrint "$(AppClosing)"
  InitPluginsDir
  File "/oname=$PLUGINSDIR\close-app.ps1" "${__FILEDIR__}/close-app.ps1"
  System::Call 'kernel32::SetEnvironmentVariable(t "DXI_CLOSE_DIR", t "$INSTDIR") i'
  System::Call 'kernel32::SetEnvironmentVariable(t "DXI_CLOSE_PS", t "$PLUGINSDIR\close-app.ps1") i'
  ; the 64-bit PowerShell (this setup is 32-bit); the script is read as a script block (no execution policy)
  StrCpy $R6 "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
  IfFileExists "$R6" +2
  StrCpy $R6 "powershell.exe"
  nsExec::Exec `"$R6" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "& ([ScriptBlock]::Create([IO.File]::ReadAllText($$env:DXI_CLOSE_PS))) -Grace 10"`
  Pop $R5
  DetailPrint "close-app.ps1: $R5"
  StrCpy $R7 10
  Call ${UN}WaitUnlocked
  StrCmp $R9 0 done
  MessageBox MB_RETRYCANCEL|MB_ICONSTOP "$(AppStillRunning)" /SD IDCANCEL IDRETRY close
  Abort "$(AppStillRunning)"
  done:
FunctionEnd
!macroend
!insertmacro CloseAppFunctions ""
!insertmacro CloseAppFunctions "un."

Section "Install"
  ; a running copy from this folder keeps its .exe locked: close it first (only the copy installed here, #85)
  Call CloseRunningApp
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
  Call un.CloseRunningApp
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
