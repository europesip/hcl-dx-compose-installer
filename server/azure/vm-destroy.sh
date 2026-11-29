#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Deletes everything vm-create.sh created for NAME in the resource group RESOURCE_GROUP (tag dx-installer=NAME): the
# virtual machine and its disk, the network interface, the public IP, the network security group and the virtual
# network. The resource group itself and anything else in it are never touched.
#
#   NAME=dx-compose-poc RESOURCE_GROUP=rg-dx-tests ./vm-destroy.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need az
check_name
whoami_azure

step "Deleting the virtual machine tagged $TAG_KEY=$NAME"
ids=$(tagged Microsoft.Compute/virtualMachines)
if [ -n "$ids" ]; then
  # shellcheck disable=SC2086
  az_ vm delete --ids $ids --yes -o none
  log "deleted $(basename $ids) (its OS disk and network interface go with it)"
else
  log "no virtual machine found"
fi

step "Network interface, public IP, virtual network and security group"
for type in Microsoft.Network/networkInterfaces Microsoft.Network/publicIPAddresses Microsoft.Network/virtualNetworks \
            Microsoft.Network/networkSecurityGroups Microsoft.Compute/disks; do
  for id in $(tagged "$type"); do
    for i in 1 2 3 4 5 6; do az_ resource delete --ids "$id" -o none 2>/dev/null && { log "deleted ${id##*/}"; break; }; sleep 10; done
  done
done

step "Checking that nothing is left"
for i in 1 2 3; do
  left=$(tagged)
  [ -z "$left" ] && break
  for id in $left; do log "left: ${id##*/} (deleting)"; az_ resource delete --ids "$id" -o none 2>/dev/null || true; done
  sleep 10
done
left=$(tagged)
[ -z "$left" ] || die "some resources tagged $TAG_KEY=$NAME are still in $RESOURCE_GROUP: $(echo $left)"
# The OS disk carries the tag only after vm-create.sh tags it: look for it by name too
if tsv disk show -g "$RESOURCE_GROUP" -n "$NAME-osdisk" --query id >/dev/null 2>&1; then
  az_ disk delete -g "$RESOURCE_GROUP" -n "$NAME-osdisk" --yes -o none && log "deleted $NAME-osdisk"
fi
log "done: nothing tagged $TAG_KEY=$NAME is left in $RESOURCE_GROUP"
echo "::result:: {\"type\":\"azure-vm\",\"name\":\"$NAME\",\"deleted\":true}"
