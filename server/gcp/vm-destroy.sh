#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Deletes everything vm-create.sh created for NAME in the project GCP_PROJECT: the virtual machine dx-installer-NAME and
# its disk, any other VM or disk labelled dx-installer=NAME, the static external IP, the firewall rules, the subnet and
# the VPC network dx-installer-NAME, then checks that nothing is left. Anything else in the project is never touched.
#
#   NAME=dx-compose-poc GCP_PROJECT=my-project REGION=europe-southwest1 ./vm-destroy.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need gcloud
check_name
whoami_gcp
# name,zone of the VMs / disks named dx-installer-NAME or labelled dx-installer=NAME (any zone)
vms(){ gl compute instances list --filter="name=$RES OR labels.$LABEL=$NAME" --format='csv[no-heading](name,zone.basename())'; }
disks(){ gl compute disks list --filter="name=$RES OR labels.$LABEL=$NAME" --format='csv[no-heading](name,zone.basename())'; }
addresses(){ gl compute addresses list --filter="name=$RES OR labels.$LABEL=$NAME" --format='csv[no-heading](name,region.basename())'; }

step "Deleting the virtual machine $RES"
v=$(vms)
if [ -n "$v" ]; then
  for x in $v; do gm compute instances delete "${x%,*}" --zone "${x#*,}" --delete-disks all && log "deleted ${x%,*} (its disk goes with it)"; done
else
  log "no virtual machine found"
fi

step "Disks, external IP, firewall rules and VPC network"
for x in $(disks); do
  for i in 1 2 3 4 5 6; do gm compute disks delete "${x%,*}" --zone "${x#*,}" 2>/dev/null && { log "deleted the disk ${x%,*}"; break; }; sleep 10; done
done
for x in $(addresses); do gm compute addresses delete "${x%,*}" --region "${x#*,}" && log "deleted the external IP ${x%,*}"; done
drop_network

step "Checking that nothing is left"
left=""
[ -z "$(vms)" ] || left="$left instances"
[ -z "$(disks)" ] || left="$left disks"
[ -z "$(addresses)" ] || left="$left addresses"
[ -z "$(names compute firewall-rules list --filter="name~^$RES(-|\$) OR network~/networks/$RES\$")" ] || left="$left firewall-rules"
[ -z "$(names compute networks list --filter="name=$RES")" ] || left="$left network"
[ -z "$left" ] || die "still in $GCP_PROJECT, named $RES or labelled $LABEL=$NAME:$left (run this script again)"
log "done: nothing named $RES or labelled $LABEL=$NAME is left in $GCP_PROJECT"
echo "::result:: {\"type\":\"gcp-vm\",\"name\":\"$NAME\",\"deleted\":true}"
