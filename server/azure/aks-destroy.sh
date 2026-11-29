#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Deletes the AKS cluster NAME of the resource group RESOURCE_GROUP and its node resource group (nodes, disks, file
# shares, load balancer and public IPs: AKS deletes it with the cluster), and anything else tagged dx-installer=NAME in
# RESOURCE_GROUP. The resource group itself and anything else in it are never touched.
#
#   NAME=dx-compose-aks RESOURCE_GROUP=rg-dx-tests ./aks-destroy.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need az
check_name
whoami_azure

NRG=$(tsv aks show -g "$RESOURCE_GROUP" -n "$NAME" --query nodeResourceGroup 2>/dev/null || true)
if [ -n "$NRG" ]; then
  step "Deleting the cluster $NAME and its node resource group $NRG (~5-30 min, Azure's own time)"
  az_ aks delete -g "$RESOURCE_GROUP" -n "$NAME" --yes -o none
  log "deleted the cluster $NAME"
else
  log "the AKS cluster $NAME does not exist in $RESOURCE_GROUP (cleaning what may be left)"
  NRG=${NODE_RESOURCE_GROUP:-$(echo "$RESOURCE_GROUP-$NAME-nodes" | cut -c1-80)}
fi

step "Checking that nothing is left"
for i in $(seq 1 30); do
  tsv group show -n "$NRG" --query id >/dev/null 2>&1 || break
  [ $((i % 6)) = 1 ] && log "the node resource group $NRG is still being deleted"; sleep 10
done
if tsv group show -n "$NRG" --query id >/dev/null 2>&1; then
  log "WARNING: the node resource group $NRG still exists: AKS deletes it by itself; check it in a few minutes (az group show -n $NRG)"
else
  log "the node resource group $NRG is gone"
fi
for id in $(tagged); do
  log "left: ${id##*/} (deleting)"; az_ resource delete --ids "$id" -o none || true
done
log "done"
echo "::result:: {\"type\":\"aks\",\"name\":\"$NAME\",\"deleted\":true}"
