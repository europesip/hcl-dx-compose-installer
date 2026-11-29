#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# DX Installer Wizard desktop app (#61): installs the tools of the cloud functions that the distribution does not have,
# in ~/.dx-installer-wizard/tools (no sudo), at the versions of the container image (Dockerfile) and checked against
# the SHA-256 of tools.lock. A tool already in the PATH at any version is used as it is, except Node.js (>= 20.19).
# The Azure CLI has no single-file download: it goes into a Python virtual environment (pip, azure-cli==<version>)
# when python3-venv is there; otherwise the script prints how to install it, and the Azure functions say so.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
base="$HOME/.dx-installer-wizard"; tools="$base/tools"; bin="$tools/bin"
mkdir -p "$bin" "$tools/dl"
export PATH="$bin:$PATH"
arch=$(uname -m)
missing_sys=()
for c in curl tar python3 ssh xz; do command -v "$c" >/dev/null || missing_sys+=("$c"); done
if [ ${#missing_sys[@]} -gt 0 ]; then
  echo "WARNING: missing in this distribution: ${missing_sys[*]}. Install them with your package manager, e.g.:"
  echo "  sudo apt-get install -y curl tar python3 openssh-client xz-utils"
fi
if [ "$arch" != x86_64 ]; then
  echo "WARNING: $arch: the pinned tools are for x86_64; the tools already in the PATH are used"
  exit 0
fi

fetch(){   # fetch <url> <sha256> <file>
  local url=$1 sum=$2 f=$3
  if [ -f "$f" ] && echo "$sum  $f" | sha256sum -c --status - 2>/dev/null; then return 0; fi
  curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 -o "$f.part" "$url"
  echo "$sum  $f.part" | sha256sum -c --status - || { echo "ERROR: checksum mismatch for $url" >&2; rm -f "$f.part"; return 1; }
  mv "$f.part" "$f"
}
node_ok(){ command -v node >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||(a===20&&b>=19)?0:1)'; }

while read -r -u 3 name version kind url sum member; do
  case "$name" in ''|'#'*) continue;; esac
  url=${url//\{v\}/$version}; member=${member//\{v\}/$version}
  dir="$tools/$name-$version"
  if [ "$name" = node ]; then node_ok && { echo "node $(node --version): ok"; continue; }
  elif [ -d "$dir" ] || command -v "$name" >/dev/null; then echo "$name: ok"; continue; fi
  echo "::step:: Installing $name $version"
  f="$tools/dl/$(basename "$url")"
  fetch "$url" "$sum" "$f"
  rm -rf "$dir.tmp"; mkdir -p "$dir.tmp"
  case "$kind" in
    bin) cp "$f" "$dir.tmp/$name"; chmod 755 "$dir.tmp/$name"; ln -sfn "$dir/$name" "$bin/$name";;
    tgz) tar -xzf "$f" -C "$dir.tmp" "$member"; mv "$dir.tmp/$member" "$dir.tmp/$name.bin" 2>/dev/null || true
         chmod 755 "$dir.tmp/$name.bin"; ln -sfn "$dir/$name.bin" "$bin/$name";;
    zip) python3 -c 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extract(sys.argv[2], sys.argv[3])' "$f" "$member" "$dir.tmp"
         mv "$dir.tmp/$member" "$dir.tmp/$name.bin"; chmod 755 "$dir.tmp/$name.bin"; ln -sfn "$dir/$name.bin" "$bin/$name";;
    awscli) src="$tools/dl/aws-src"; rm -rf "$src"
         python3 -c 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$f" "$src"
         chmod -R u+x "$src/aws"; rm -rf "$dir"; "$src/aws/install" -i "$dir/aws-cli" -b "$dir/bin" >/dev/null; rm -rf "$src" "$dir.tmp"
         ln -sfn "$dir/aws-cli/v2/current/bin/aws" "$bin/aws";;
    txz) tar -xJf "$f" -C "$dir.tmp" --strip-components=1
         for x in node npm npx; do ln -sfn "$dir/bin/$x" "$bin/$x"; done;;
    gcloud) tar -xzf "$f" -C "$dir.tmp"   # the Google Cloud CLI with its own Python, plus gke-gcloud-auth-plugin (GKE)
         CLOUDSDK_CONFIG="$tools/dl/gcloud-config" "$dir.tmp/google-cloud-sdk/bin/gcloud" components install gke-gcloud-auth-plugin --quiet >/dev/null 2>&1 \
           || echo "WARNING: gke-gcloud-auth-plugin could not be installed; the GKE functions will not work"
         rm -rf "$tools/dl/gcloud-config" "$dir.tmp/google-cloud-sdk/.install/.backup"
         for x in gcloud gke-gcloud-auth-plugin; do ln -sfn "$dir/google-cloud-sdk/bin/$x" "$bin/$x"; done;;
    *) echo "unknown kind $kind" >&2; exit 1;;
  esac
  [ "$kind" = awscli ] || { rm -rf "$dir"; mv "$dir.tmp" "$dir"; }
  rm -f "$f"; echo "$name $version: installed"
done 3< "$here/tools.lock"

# Azure CLI
azv=$(sed -n 's/^# azure-cli //p' "$here/tools.lock")
if command -v az >/dev/null; then echo "az: ok"
elif python3 -c 'import ensurepip, venv' 2>/dev/null; then
  echo "::step:: Installing the Azure CLI $azv (Python virtual environment, a few minutes)"
  python3 -m venv "$tools/azure-cli-$azv" && "$tools/azure-cli-$azv/bin/pip" install -q --disable-pip-version-check "azure-cli==$azv" \
    && ln -sfn "$tools/azure-cli-$azv/bin/az" "$bin/az" && echo "az $azv: installed" \
    || echo "WARNING: the Azure CLI could not be installed; the Azure functions will not work"
else
  echo "WARNING: no Azure CLI and no python3-venv: the Azure CLI cannot be installed without sudo. Run once:"
  echo "  sudo apt-get install -y python3-venv   (the Azure screen of the app opens a WSL terminal for it; then Check again)"
fi
echo "::step:: Tools ready"
