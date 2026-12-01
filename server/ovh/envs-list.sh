#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Lists the environments the DX Installer Wizard created in the Public Cloud project (read-only, every region): the
# instances and the MKS clusters named dx-installer-<name>, so they can be deleted days later (#96).
# One line per environment for the web page:  ::env:: {"kind": "ovh-instance"|"mks", "name": ..., "region": ..., ...}
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need python3
whoami_ovh
step "Looking for the environments of the DX Installer Wizard in the project"
out=$(o -q "[{'kind': 'ovh-instance', 'name': i['name'][13:], 'region': i['region'], 'created': i.get('created', ''), 'status': i['status'], 'publicIp': ([a['ip'] for a in i.get('ipAddresses', []) if a['version'] == 4 and a['type'] == 'public'] + [''])[0]} for i in x if i['name'].startswith('dx-installer-')]" GET '$P/instance')
for k in $(o -q x GET '$P/kube'); do
  out+=$'\n'$(o -q "[{'kind': 'mks', 'name': x['name'][13:], 'region': x['region'], 'created': x.get('createdAt', ''), 'status': x['status']}] if x['name'].startswith('dx-installer-') else []" GET "\$P/kube/$k")
done
n=0
while IFS= read -r l; do [ -n "$l" ] || continue; n=$((n+1)); echo "::env:: $l"; log "$l"; done <<<"$out"
log "$n environment(s) found"
