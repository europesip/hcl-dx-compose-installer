#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Writes desktop/rsrc_windows_amd64.syso: the icon and the version information of the Windows .exe (Explorer, taskbar,
# "Properties"), compiled with the MinGW windres (binutils-mingw-w64-x86-64), as in DX Transfer Studio.
#   scripts/windows-resource.sh <version x.y.z>
set -euo pipefail
d=$(cd "$(dirname "$0")/.." && pwd)
v=$1; c=${v//./,}
rc=$(mktemp --suffix .rc); pp=$(mktemp)
cat > "$rc" <<RC
1 ICON "$d/build/icons/icon.ico"
1 VERSIONINFO
FILEVERSION $c,0
PRODUCTVERSION $c,0
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "CompanyName", "Europe SIP Communications, S.L."
      VALUE "FileDescription", "DX Installer Wizard, by EUROPESIP"
      VALUE "FileVersion", "$v"
      VALUE "ProductName", "DX Installer Wizard"
      VALUE "ProductVersion", "$v"
      VALUE "LegalCopyright", "Europe SIP Communications, S.L. (EUROPESIP), AGPL-3.0-only"
      VALUE "OriginalFilename", "dx-installer-wizard.exe"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x409, 1200
  END
END
RC
# the .rc has no preprocessor directives: a "preprocessor" that only prints the file avoids installing a C compiler
printf '#!/bin/sh\nfor a; do f=$a; done\ncat "$f"\n' > "$pp" && chmod +x "$pp"
x86_64-w64-mingw32-windres --preprocessor="$pp" "$rc" -O coff -o "$d/rsrc_windows_amd64.syso"
rm -f "$rc" "$pp"
