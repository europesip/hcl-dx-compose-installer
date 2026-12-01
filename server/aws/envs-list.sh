#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Lists the environments the DX Installer Wizard created in REGION (read-only): the EC2 instances and the EKS clusters
# with the tag dx-installer=<name>, so they can be deleted days later (#96).
# One line per environment for the web page:  ::env:: {"kind": "ec2"|"eks", "name": ..., "region": ..., ...}
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need aws
whoami_aws
step "Looking for the environments of the DX Installer Wizard in $REGION"
n=0
while IFS=$'\t' read -r name created status ip; do
  [ -n "$name" ] && [ "$name" != None ] || continue; n=$((n+1)); [ "$ip" = None ] && ip=""
  echo "::env:: {\"kind\": \"ec2\", \"name\": \"$name\", \"region\": \"$REGION\", \"created\": \"$created\", \"status\": \"$status\", \"publicIp\": \"$ip\"}"
  log "EC2 $name · $status · created $created"
done < <(aws_ ec2 describe-instances --filters "Name=tag-key,Values=$TAG_KEY" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
  --query "Reservations[].Instances[].[Tags[?Key=='$TAG_KEY']|[0].Value,LaunchTime,State.Name,PublicIpAddress]")
for c in $(aws_ eks list-clusters --query 'clusters[]'); do
  info=$(aws_ eks describe-cluster --name "$c" --query "[cluster.tags.\"$TAG_KEY\",cluster.createdAt,cluster.status]") || continue
  IFS=$'\t' read -r name created status <<<"$info"
  [ -n "$name" ] && [ "$name" != None ] || continue; n=$((n+1))
  echo "::env:: {\"kind\": \"eks\", \"name\": \"$name\", \"region\": \"$REGION\", \"created\": \"$created\", \"status\": \"$status\"}"
  log "EKS $name · $status · created $created"
done
log "$n environment(s) found"
