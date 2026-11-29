#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# sign-windows.sh <file>... : Authenticode-signs Windows binaries (the .exe and the NSIS installer) with Azure
# Artifact Signing, through jsign (https://ebourg.github.io/jsign/). The certificate is issued to
# "Europe SIP Communications, S.L." (certificate profile europesip-publictrust of the account europesip-signing).
# Same script as DX Transfer Studio. The Azure credentials (a service principal with the "Artifact Signing Certificate
# Profile Signer" role) come from the GitHub Actions secrets AZURE_TENANT_ID, AZURE_CLIENT_ID and AZURE_CLIENT_SECRET,
# passed only to the tag builds (environment "signing"). Without them (branches, pull requests, forks, or before the
# secrets exist) the script skips signing and exits 0.
set -eu

if [ -z "${AZURE_CLIENT_SECRET:-}" ] || [ -z "${AZURE_CLIENT_ID:-}" ] || [ -z "${AZURE_TENANT_ID:-}" ]; then
  echo "sign-windows: no Azure credentials in this pipeline, signing skipped"
  exit 0
fi

JSIGN_VERSION=7.6
JSIGN_SHA256=6cf58aa080e7ff82656f320cff8d4a3bff30408df8766806dcba3740dd839fa5
ENDPOINT=${ARTIFACT_SIGNING_ENDPOINT:-weu.codesigning.azure.net}
ACCOUNT=${ARTIFACT_SIGNING_ACCOUNT:-europesip-signing}
PROFILE=${ARTIFACT_SIGNING_PROFILE:-europesip-publictrust}
TSA=${ARTIFACT_SIGNING_TSA:-http://timestamp.acs.microsoft.com}

if ! command -v java >/dev/null || ! command -v curl >/dev/null || ! command -v jq >/dev/null; then
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq default-jre-headless curl ca-certificates jq >/dev/null
fi
JAR=/tmp/jsign-$JSIGN_VERSION.jar
[ -f "$JAR" ] || curl -fsSL -o "$JAR" "https://repo1.maven.org/maven2/net/jsign/jsign/$JSIGN_VERSION/jsign-$JSIGN_VERSION.jar"
echo "$JSIGN_SHA256  $JAR" | sha256sum -c -

# Access token for Artifact Signing (client credentials flow); passed to jsign through an environment variable
ARTIFACT_SIGNING_TOKEN=$(curl -fsS -X POST "https://login.microsoftonline.com/$AZURE_TENANT_ID/oauth2/v2.0/token" \
  --data-urlencode grant_type=client_credentials --data-urlencode "client_id=$AZURE_CLIENT_ID" \
  --data-urlencode "client_secret=$AZURE_CLIENT_SECRET" --data-urlencode "scope=https://codesigning.azure.net/.default" \
  | jq -r .access_token)
[ -n "$ARTIFACT_SIGNING_TOKEN" ] && [ "$ARTIFACT_SIGNING_TOKEN" != null ] || { echo "sign-windows: could not get an Azure token" >&2; exit 1; }
export ARTIFACT_SIGNING_TOKEN

for f in "$@"; do
  java -jar "$JAR" --storetype TRUSTEDSIGNING --keystore "$ENDPOINT" --storepass env:ARTIFACT_SIGNING_TOKEN \
    --alias "$ACCOUNT/$PROFILE" --tsaurl "$TSA" --tsmode RFC3161 --alg SHA-256 "$f"
  echo "sign-windows: signed $f"
done
