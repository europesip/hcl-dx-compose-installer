# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Shared helpers of the AWS scripts of the DX Installer Wizard.
# The scripts run in the installer pod (the web page starts them and shows their output) or on
# your own machine with the AWS CLI. The credentials always come from the standard AWS variables
# (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, optional AWS_SESSION_TOKEN) or your AWS profile.
#
# Output protocol read by the web page (plain text for a person reading the terminal too):
#   ::step:: <text>      a new phase starts (the page moves its progress bar)
#   ::result:: <json>    the final result (kubeconfig path, host name, storage classes...)
set -Eeuo pipefail

: "${NAME:=dx-compose-poc}"
: "${REGION:=${AWS_REGION:-${AWS_DEFAULT_REGION:-eu-west-1}}}"
: "${OUT:=$PWD/aws-$NAME}"
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
TAG_KEY=dx-installer
mkdir -p "$OUT"

step(){ echo "::step:: $*"; }
log(){ echo "  $*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
need(){ for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "missing tool: $c"; done; }
aws_(){ aws --region "$REGION" --output text "$@"; }
tags(){ echo "ResourceType=$1,Tags=[{Key=$TAG_KEY,Value=$NAME},{Key=Name,Value=$NAME}]"; }

check_name(){
  [[ "$NAME" =~ ^[a-z][a-z0-9-]{1,30}[a-z0-9]$ ]] || die "NAME must be 3-32 lower case letters, digits and hyphens: $NAME"
}

whoami_aws(){
  step "Checking the AWS credentials"
  local id; id=$(aws_ sts get-caller-identity --query '[Account,Arn]') || die "the AWS credentials are not valid"
  log "account and identity: $id"
  log "region: $REGION"
}

# Red Hat sign-in for ROSA (the ROSA CLI talks to OpenShift Cluster Manager), in this order:
#   RHCS_CLIENT_ID + RHCS_CLIENT_SECRET  a service account (console.redhat.com/iam/service-accounts), recommended
#   RHCS_TOKEN                           an offline token (console.redhat.com/openshift/token/rosa)
#   RH_DEVICE_CODE=1                     device code: shows a link and a code to approve in your browser
# Untested end to end (it needs a Red Hat account with ROSA enabled in the AWS account).
rh_login(){
  step "Signing in to Red Hat"
  if [ -n "${RHCS_CLIENT_ID:-}" ]; then
    rosa login --client-id "$RHCS_CLIENT_ID" --client-secret "${RHCS_CLIENT_SECRET:?RHCS_CLIENT_SECRET is empty}" 2>&1 | sed 's/^/  /'
  elif [ -n "${RHCS_TOKEN:-}" ]; then
    rosa login --token "$RHCS_TOKEN" 2>&1 | sed 's/^/  /'
  elif [ "${RH_DEVICE_CODE:-}" = 1 ]; then
    log "Open the link below, sign in with your Red Hat account and approve the code (it expires in a few minutes)"
    rosa login --use-device-code 2>&1 | while IFS= read -r l; do
      echo "  $l"
      u=$(grep -oE 'https://[^ "]+' <<<"$l" | head -1 || true); c=$(grep -oE '\b[A-Z0-9]{4}-[A-Z0-9]{4}\b' <<<"$l" | head -1 || true)
      if [ -n "$u" ]; then echo "::device-url:: $u"; fi
      if [ -n "$c" ]; then echo "::device-code:: $c"; fi
    done
  else
    die "no Red Hat credentials: set RHCS_CLIENT_ID/RHCS_CLIENT_SECRET, RHCS_TOKEN or RH_DEVICE_CODE=1"
  fi
  rosa whoami >/dev/null 2>&1 || die "the Red Hat sign-in failed"
}
