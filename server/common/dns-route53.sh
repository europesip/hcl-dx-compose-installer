#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# The DNS record of the DX host name in Amazon Route 53, for the automatic installation (#96): creates (or updates) it,
# or deletes it when the environment is deleted. The hosted zone is the public zone of the account whose name is the
# longest suffix of DX_HOST. Only that one record is ever touched.
#
#   ACTION=upsert|delete DX_HOST=dx.example.com RECORD_TYPE=A|CNAME RECORD_VALUE=203.0.113.10 \
#   AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... ./dns-route53.sh
# Prints, for the web page:  ::dns:: {"provider": "route53", "zoneId": ..., "name": ..., "type": ..., "value": ...}
set -Eeuo pipefail
: "${ACTION:=upsert}" "${DX_HOST:?}" "${RECORD_TYPE:=A}" "${RECORD_VALUE:?}"
export AWS_PAGER="" AWS_REGION="${AWS_REGION:-us-east-1}"
step(){ echo "::step:: $*"; }
log(){ echo "  $*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
[[ "$DX_HOST" =~ ^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$ ]] || die "invalid DX_HOST"
[[ "$RECORD_TYPE" =~ ^(A|CNAME)$ ]] || die "invalid RECORD_TYPE"
[[ "$RECORD_VALUE" =~ ^[a-z0-9.-]{1,253}$ ]] || die "invalid RECORD_VALUE"
[ "$ACTION" = upsert ] && step "DNS record $DX_HOST in Amazon Route 53" || step "Deleting the DNS record $DX_HOST in Amazon Route 53"
zones=$(aws route53 list-hosted-zones --query 'HostedZones[?Config.PrivateZone==`false`].[Id,Name]' --output text) \
  || die "the AWS credentials cannot list the Route 53 hosted zones (they need route53:ListHostedZones and route53:ChangeResourceRecordSets)"
ZONE=""; ZNAME=""
while IFS=$'\t' read -r id name; do
  name=${name%.}; [ -n "$name" ] || continue
  if [ "$DX_HOST" = "$name" ] || [[ "$DX_HOST" == *".$name" ]]; then
    [ ${#name} -gt ${#ZNAME} ] && { ZONE=${id##*/}; ZNAME=$name; }
  fi
done <<<"$zones"
[ -n "$ZONE" ] || die "no public Route 53 hosted zone of this account holds $DX_HOST"
log "hosted zone $ZNAME"
cur=$(aws route53 list-resource-record-sets --hosted-zone-id "$ZONE" --start-record-name "$DX_HOST." --max-items 1 \
  --query "ResourceRecordSets[?Name=='$DX_HOST.'] | [0].[Type,TTL,ResourceRecords[0].Value]" --output text)
if [ "$ACTION" = delete ]; then
  IFS=$'\t' read -r t ttl v <<<"$cur"
  if [ "$t" != "$RECORD_TYPE" ] || [ "${v%.}" != "$RECORD_VALUE" ]; then log "no record $DX_HOST $RECORD_TYPE $RECORD_VALUE (it was changed or deleted): nothing to delete"; exit 0; fi
  batch="{\"Changes\":[{\"Action\":\"DELETE\",\"ResourceRecordSet\":{\"Name\":\"$DX_HOST.\",\"Type\":\"$t\",\"TTL\":$ttl,\"ResourceRecords\":[{\"Value\":\"$v\"}]}}]}"
else
  batch="{\"Changes\":[{\"Action\":\"UPSERT\",\"ResourceRecordSet\":{\"Name\":\"$DX_HOST.\",\"Type\":\"$RECORD_TYPE\",\"TTL\":60,\"ResourceRecords\":[{\"Value\":\"$RECORD_VALUE\"}]}}]}"
fi
aws route53 change-resource-record-sets --hosted-zone-id "$ZONE" --change-batch "$batch" --query ChangeInfo.Status --output text >/dev/null \
  || die "Route 53 refused the change"
if [ "$ACTION" = delete ]; then log "deleted $DX_HOST $RECORD_TYPE $RECORD_VALUE"; exit 0; fi
log "$DX_HOST $RECORD_TYPE $RECORD_VALUE (TTL 60 s)"
echo "::dns:: {\"provider\": \"route53\", \"zoneId\": \"$ZONE\", \"zone\": \"$ZNAME\", \"name\": \"$DX_HOST\", \"type\": \"$RECORD_TYPE\", \"value\": \"$RECORD_VALUE\"}"
