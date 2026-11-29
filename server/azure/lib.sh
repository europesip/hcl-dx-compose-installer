# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Shared helpers of the Azure scripts of the DX Installer Wizard.
# The scripts run in the installer pod (the web page starts them and shows their output) or on your own machine
# with the Azure CLI (az). Everything they create goes into ONE resource group that already exists
# (RESOURCE_GROUP), so the identity that runs them only needs the Contributor role on that group.
#
# Sign-in, in this order:
#   AZURE_CLIENT_ID + AZURE_CLIENT_SECRET + AZURE_TENANT_ID   a service principal (az login --service-principal,
#                                                            in a private AZURE_CONFIG_DIR when the page runs it)
#   nothing                                                  the Azure CLI login you already have (az login)
# AZURE_SUBSCRIPTION_ID chooses the subscription (otherwise the default one of the login).
#
# Output protocol read by the web page (plain text for a person reading the terminal too):
#   ::step:: <text>      a new phase starts (the page moves its progress bar)
#   ::result:: <json>    the final result (kubeconfig path, host name, storage classes...)
set -Eeuo pipefail

: "${NAME:=dx-compose-poc}"
: "${RESOURCE_GROUP:=}"
: "${LOCATION:=}"
: "${OUT:=$PWD/azure-$NAME}"
export AZURE_CORE_ONLY_SHOW_ERRORS=true AZURE_CORE_COLLECT_TELEMETRY=false AZURE_CORE_NO_COLOR=true AZURE_CORE_DISPLAY_REGION_IDENTIFIED=false
TAG_KEY=dx-installer
mkdir -p "$OUT"

step(){ echo "::step:: $*"; }
log(){ echo "  $*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
need(){ for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "missing tool: $c"; done; }
# az in the resource group of the environment, plain text output
az_(){ az "$@" ${AZURE_SUBSCRIPTION_ID:+--subscription "$AZURE_SUBSCRIPTION_ID"} --only-show-errors; }
tsv(){ az_ "$@" -o tsv; }

check_name(){
  [[ "$NAME" =~ ^[a-z][a-z0-9-]{1,30}[a-z0-9]$ ]] || die "NAME must be 3-32 lower case letters, digits and hyphens: $NAME"
  [[ "$RESOURCE_GROUP" =~ ^[-A-Za-z0-9._()]{1,89}[-A-Za-z0-9_()]$ ]] || die "RESOURCE_GROUP is empty or invalid: the resource group that will hold the environment (it must exist)"
}

whoami_azure(){
  step "Checking the Azure sign-in and the resource group"
  if [ -n "${AZURE_CLIENT_ID:-}" ]; then
    [ -n "${AZURE_TENANT_ID:-}" ] || die "AZURE_TENANT_ID is empty (the tenant of the service principal)"
    az login --service-principal --username "$AZURE_CLIENT_ID" --password "${AZURE_CLIENT_SECRET:?AZURE_CLIENT_SECRET is empty}" \
      --tenant "$AZURE_TENANT_ID" --allow-no-subscriptions --only-show-errors -o none || die "the service principal could not sign in"
  fi
  local acc sub id who; acc=$(tsv account show --query '[name,id,user.name]') || die "not signed in to Azure: run az login, or give a service principal"
  { IFS= read -r sub; IFS= read -r id; IFS= read -r who; } < <(tr '\t' '\n' <<<"$acc")
  # the subscription id is not a secret, but it is shortened in the log (screenshots, screen sharing)
  log "subscription: $sub (${id:0:4}…${id: -4}) · identity: $who"
  local loc; loc=$(tsv group show -n "$RESOURCE_GROUP" --query location) \
    || die "the resource group $RESOURCE_GROUP does not exist or this identity cannot read it (it needs the Contributor role on it)"
  [ -n "$LOCATION" ] || LOCATION=$loc
  log "resource group: $RESOURCE_GROUP · location: $LOCATION"
}

# Ids of the resources of RESOURCE_GROUP tagged dx-installer=NAME (optionally of one type, e.g. Microsoft.Compute/disks).
# (az resource list cannot filter by group and tag at the same time.)
tagged(){ tsv resource list -g "$RESOURCE_GROUP" ${1:+--resource-type "$1"} --query "[?tags.\"$TAG_KEY\"=='$NAME'].id"; }
