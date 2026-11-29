#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Copies what the desktop app embeds into desktop/assets: the built page (npm run build, unless SKIP_UI_BUILD=1) and
# the server bundle for WSL (server/, src/zip.js, package.json and desktop/wsl/ as desktop/).
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd); d="$root/desktop"
[ "${SKIP_UI_BUILD:-}" = 1 ] || (cd "$root" && npm run build)
[ -f "$root/dist/index.html" ] || { echo "no dist/index.html: run npm run build" >&2; exit 1; }
rm -rf "$d/assets/ui" "$d/assets/backend"
cp -R "$root/dist" "$d/assets/ui"
mkdir -p "$d/assets/backend/src" "$d/assets/backend/desktop"
cp -R "$root/server" "$d/assets/backend/server"
cp "$root/src/zip.js" "$d/assets/backend/src/zip.js"
cp "$root/package.json" "$d/assets/backend/package.json"
cp "$d/wsl/"* "$d/assets/backend/desktop/"
echo "desktop/assets ready ($(du -sh "$d/assets" | cut -f1))"
