# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Closes the DX Installer Wizard that runs from the installation folder, so that the setup (or the uninstaller) can
# replace its .exe (installer.nsi, issue #85). Only the copies whose .exe is in that folder: a portable copy elsewhere
# is left alone. First the window is asked to close (the app then stops its WSL server, as with File > Quit); after
# -Grace seconds, what is still running is ended.
# installer.nsi runs it through the 64-bit PowerShell and reads it as a script block, so neither the bitness of the
# setup (Get-Process of a 32-bit PowerShell cannot read the path of a 64-bit process) nor the execution policy
# stop it. The folder comes in the environment (DXI_CLOSE_DIR), so no quoting of the path is needed.
param([string]$Dir = $env:DXI_CLOSE_DIR, [int]$Grace = 10)
$ErrorActionPreference = 'SilentlyContinue'
if (-not $Dir) { exit 2 }
$prefix = $Dir.TrimEnd('\') + '\'
$mine = { param($path) $path -and $path.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) }

# Win32_Process gives the path of every process, whatever the bitness of this PowerShell
$ids = @(Get-CimInstance Win32_Process -Filter "Name = 'dx-installer-wizard.exe'" |
  Where-Object { & $mine $_.ExecutablePath } | ForEach-Object { [int]$_.ProcessId })
if (-not $ids.Count) {
  $ids = @(Get-Process -Name dx-installer-wizard | Where-Object { & $mine $_.Path } | ForEach-Object { $_.Id })
}
if (-not $ids.Count) { exit 0 }

foreach ($id in $ids) {
  $p = Get-Process -Id $id
  if ($p) { [void]$p.CloseMainWindow() }
}
$end = (Get-Date).AddSeconds($Grace)
while ((Get-Date) -lt $end) {
  if (-not @($ids | Where-Object { Get-Process -Id $_ }).Count) { exit 0 }
  Start-Sleep -Milliseconds 250
}
foreach ($id in $ids) { Stop-Process -Id $id -Force }
exit 0
