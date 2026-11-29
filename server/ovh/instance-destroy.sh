#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Deletes everything instance-create.sh created for NAME in the Public Cloud project OVH_PROJECT_ID: the instance
# dx-installer-NAME (its disk goes with it), its security group and its SSH key, all found by that exact name, and a
# temporary OpenStack user an interrupted run may have left. Nothing else in the project is ever touched.
#
#   NAME=dx-compose-poc OVH_PROJECT_ID=<project id> REGION=DE1 ./instance-destroy.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need curl python3
check_name
whoami_ovh

step "Deleting the instance $RES"
ids=$(instances_named "$RES")
if [ -n "$ids" ]; then
  for id in $ids; do o DELETE "\$P/instance/$id" >/dev/null; log "deleting the instance $RES ($id)"; done
  for i in $(seq 1 60); do [ -z "$(instances_named "$RES")" ] && break; sleep 5; done
  [ -z "$(instances_named "$RES")" ] || die "the instance $RES is still there after 5 minutes: run this script again"
  log "deleted the instance $RES (its disk goes with it)"
else
  log "no instance named $RES in $REGION"
fi

step "Security group, SSH key and temporary users"
os_user_start
for sg in $(o -q "[g['id'] for g in x['security_groups'] if g['name'] == '$RES']" --os network GET "/v2.0/security-groups?name=$RES"); do
  # the port of the deleted instance may take a few seconds to go away
  for i in $(seq 1 12); do o_ --os network DELETE "/v2.0/security-groups/$sg" >/dev/null 2>&1 && { log "deleted the security group $RES"; break; }; sleep 10; done
done
for k in $(o -q "[k['id'] for k in x if k['name'] == '$RES']" GET '$P/sshkey'); do o DELETE "\$P/sshkey/$k" >/dev/null && log "deleted the SSH key $RES"; done

step "Checking that nothing is left"
left=""
[ -z "$(instances_named "$RES")" ] || left="$left instance"
[ -z "$(o -q "[g['id'] for g in x['security_groups'] if g['name'] == '$RES']" --os network GET "/v2.0/security-groups?name=$RES")" ] || left="$left security-group"
[ -z "$(o -q "[k['id'] for k in x if k['name'] == '$RES']" GET '$P/sshkey')" ] || left="$left ssh-key"
os_user_end
[ -z "$(o -q "[u['id'] for u in x if u.get('description') == '$RES' and u['status'] != 'deleting']" GET '$P/user')" ] || left="$left openstack-user"
[ -z "$left" ] || die "still in the project, named $RES:$left (run this script again)"
log "done: nothing named $RES is left in the project"
echo "::result:: {\"type\":\"ovh-instance\",\"name\":\"$NAME\",\"deleted\":true}"
