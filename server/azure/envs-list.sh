#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Lists the environments the DX Installer Wizard created in RESOURCE_GROUP (read-only): the virtual machines and the AKS
# clusters with the tag dx-installer=<name>, so they can be deleted days later (#96).
# One line per environment for the web page:  ::env:: {"kind": "azure-vm"|"aks", "name": ..., "region": ..., ...}
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need az
NAME=list check_name
whoami_azure
step "Looking for the environments of the DX Installer Wizard in $RESOURCE_GROUP"
n=0
while IFS=$'\t' read -r type name loc; do
  [ -n "$name" ] || continue; n=$((n+1))
  kind=azure-vm; [ "$type" = Microsoft.ContainerService/managedClusters ] && kind=aks
  echo "::env:: {\"kind\": \"$kind\", \"name\": \"$name\", \"region\": \"$loc\", \"resourceGroup\": \"$RESOURCE_GROUP\"}"
  log "$kind $name · $loc"
done < <(tsv resource list -g "$RESOURCE_GROUP" \
  --query "[?tags.\"$TAG_KEY\" && (type=='Microsoft.Compute/virtualMachines' || type=='Microsoft.ContainerService/managedClusters')].[type,tags.\"$TAG_KEY\",location]")
log "$n environment(s) found"
