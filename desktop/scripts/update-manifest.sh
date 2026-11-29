#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Writes desktop/dist/update.json: the update manifest of this release (schemaVersion 1, the same fields as the Wails
# manifest of DX Transfer Studio, plus the hex SHA-256), read by the in-app update of the desktop app (desktop/update.go)
# at start and from Help › Check for updates. Run it AFTER signing: the digests must be the ones of the signed files.
#   scripts/update-manifest.sh <version> [<base URL of the release files>]
# The default base URL is the download folder of the GitHub release of the tag v<version>.
set -euo pipefail
ver=${1:?version}; repo=https://github.com/europesip/hcl-dx-compose-installer
base=${2:-$repo/releases/download/v$ver}
cd "$(dirname "$0")/../dist"
art() { # file filetype platform arch
  local f=$1
  printf '    {"url": "%s/%s", "filename": "%s", "filetype": "%s", "size": %s, "platform": "%s", "arch": "%s", "sha256": "%s", "digestAlgo": "sha256", "digest": "%s"}' \
    "$base" "$f" "$f" "$2" "$(stat -c %s "$f")" "$3" "$4" "$(sha256sum "$f" | cut -d' ' -f1)" "$(openssl dgst -sha256 -binary "$f" | base64 -w0)"
}
{
  printf '{\n  "schemaVersion": 1,\n  "version": "%s",\n  "name": "DX Installer Wizard %s",\n' "$ver" "$ver"
  printf '  "notes": "See the release notes: %s/releases/tag/v%s",\n  "releaseUrl": "%s/releases/tag/v%s",\n' "$repo" "$ver" "$repo" "$ver"
  printf '  "publishedAt": "%s",\n  "artifacts": [\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  art dx-installer-wizard-setup-windows-amd64.exe installer windows amd64; printf ',\n'
  art dx-installer-wizard-windows-amd64.exe binary windows amd64
  printf '\n  ]\n}\n'
} > update.json
python3 -m json.tool update.json >/dev/null
cat update.json
