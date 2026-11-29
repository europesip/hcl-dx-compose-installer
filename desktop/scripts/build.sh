#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Builds the desktop app (no cgo, cross-compiled from Linux like DX Transfer Studio):
#   desktop/dist/dx-installer-wizard-windows-amd64.exe  the app (Wails v3 window)
#   desktop/dist/dx-installer-wizard-linux-amd64         browser mode (development, tests)
# The version is the one of package.json (VERSION overrides it). With x86_64-w64-mingw32-windres the .exe gets its
# icon and version information (scripts/windows-resource.sh). Run scripts/prepare.sh first.
set -euo pipefail
d=$(cd "$(dirname "$0")/.." && pwd); cd "$d"
v=${VERSION:-$(node -p 'require("../package.json").version')}
commit=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
ld="-s -w -X main.Version=$v -X main.Commit=$commit -X main.BuildDate=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
mkdir -p dist
if command -v x86_64-w64-mingw32-windres >/dev/null; then scripts/windows-resource.sh "${v%%-*}"; else echo "no windres: the .exe is built without its icon resource"; fi
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "$ld -H windowsgui" -o dist/dx-installer-wizard-windows-amd64.exe .
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "$ld" -o dist/dx-installer-wizard-linux-amd64 .
ls -la dist
