#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# DX Installer Wizard desktop app (#61): runs the server of the cloud functions (server/index.mjs) on
# 127.0.0.1:$PORT with the token $API_TOKEN (both from the app, through WSLENV). The app touches the file
# $DXI_HEARTBEAT every 5 seconds while it runs; when the file is older than 30 seconds (the app ended or was killed) or
# is gone (the app stopped the cloud functions), the server stops, and with it the jobs it runs.
set -uo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
base="$HOME/.dx-installer-wizard"
export PATH="$base/tools/bin:$PATH"
export HOST=127.0.0.1 WORK_DIR="$base/work" DIST_DIR="$app/no-page" NODE_ENV=production
: "${PORT:?}" "${API_TOKEN:?}" "${DXI_HEARTBEAT:?}"
export PORT API_TOKEN
node "$app/server/index.mjs" &
pid=$!
trap 'kill -TERM $pid 2>/dev/null; wait $pid' EXIT
while kill -0 "$pid" 2>/dev/null; do
  sleep 3
  t=$(stat -c %Y "$DXI_HEARTBEAT" 2>/dev/null) || { echo "the app stopped the cloud functions"; break; }
  [ $(( $(date +%s) - t )) -lt 30 ] || { echo "no heartbeat from the app for 30 s: stopping"; break; }
done
