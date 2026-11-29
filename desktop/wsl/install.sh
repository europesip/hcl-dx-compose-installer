#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# DX Installer Wizard desktop app (#61): prepares the WSL 2 distribution for the cloud functions.
#   install.sh <bundle folder, e.g. /mnt/c/Users/me/AppData/Roaming/dx-installer-wizard/backend/2.16.0> <version>
# Copies the server bundle into ~/.dx-installer-wizard/app/<version> (the Linux file system: faster and with Linux
# permissions), keeps only the two newest versions, then installs the missing pinned tools (setup-tools.sh).
# Installs nothing outside ~/.dx-installer-wizard and never uses sudo.
set -euo pipefail
src=${1:?bundle folder}; v=${2:?version}
case "$v" in *[!A-Za-z0-9._-]*) echo "invalid version: $v" >&2; exit 2;; esac
base="$HOME/.dx-installer-wizard"; app="$base/app/$v"
echo "::step:: Copying the server bundle into $app"
mkdir -p "$base/app" "$base/work"
rm -rf "$app.tmp"; cp -R "$src" "$app.tmp"
find "$app.tmp" -type d -exec chmod 755 {} +; find "$app.tmp" -type f -exec chmod 644 {} +
find "$app.tmp" -type f -name '*.sh' -exec chmod 755 {} +
rm -rf "$app"; mv "$app.tmp" "$app"
# older versions: keep the newest two
ls -1t "$base/app" | tail -n +3 | while read -r old; do [ -n "$old" ] && rm -rf "${base:?}/app/$old"; done
bash "$app/desktop/setup-tools.sh"
echo "::app-dir:: $app"
