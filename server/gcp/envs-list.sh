#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Lists the environments the DX Installer Wizard created in the project GCP_PROJECT (read-only): the virtual machines
# dx-installer-<name> and the GKE clusters labelled dx-installer=<name>, so they can be deleted days later (#96).
# One line per environment for the web page:  ::env:: {"kind": "gcp-vm"|"gke", "name": ..., "region": ..., ...}
#
#   GCP_PROJECT=my-project ./envs-list.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need gcloud
whoami_gcp
step "Looking for the environments of the DX Installer Wizard in $GCP_PROJECT"
n=0
while IFS=, read -r name zone created status ip; do
  [ -n "$name" ] || continue; n=$((n+1))
  echo "::env:: {\"kind\": \"gcp-vm\", \"name\": \"$name\", \"region\": \"${zone%-*}\", \"zone\": \"$zone\", \"created\": \"$created\", \"status\": \"$status\", \"publicIp\": \"$ip\"}"
  log "VM (k3s) $name · $zone · $status · created $created"
done < <(gl compute instances list --filter="name~^dx-installer- AND labels.$LABEL:*" \
  --format='csv[no-heading](labels.dx-installer,zone.basename(),creationTimestamp,status,networkInterfaces[0].accessConfigs[0].natIP)')
while IFS=, read -r name loc created status; do
  [ -n "$name" ] || continue; n=$((n+1))
  r=$loc; [[ "$loc" =~ -[a-z]$ ]] && r=${loc%-*}
  echo "::env:: {\"kind\": \"gke\", \"name\": \"$name\", \"region\": \"$r\", \"zone\": \"$loc\", \"created\": \"$created\", \"status\": \"$status\"}"
  log "GKE $name · $loc · $status · created $created"
done < <(gl container clusters list --filter="resourceLabels.$LABEL:*" --format='csv[no-heading](resourceLabels.dx-installer,location,createTime,status)')
log "$n environment(s) found"
