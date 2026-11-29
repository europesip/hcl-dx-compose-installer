# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Shared helpers of the OVHcloud scripts of the DX Installer Wizard.
# The scripts run in the installer pod (the web page starts them and shows their output) or on your own machine.
# They only need python3 (ovh.py, next to them, signs the calls to the OVHcloud API with the standard library),
# curl, and ssh/ssh-keygen (instance) or kubectl/helm (MKS).
#
# Everything goes into ONE Public Cloud project (OVH_PROJECT_ID). OVHcloud has no resource groups or tags, so every
# resource the scripts create is NAMED dx-installer-<NAME>[-suffix], and the destroy scripts delete only what carries
# exactly those names: anything else in the project is never touched.
#
# Credentials (an API application and a consumer key, restricted to /cloud/project/<id>/* is enough), in this order:
#   OVH_APPLICATION_KEY + OVH_APPLICATION_SECRET + OVH_CONSUMER_KEY (+ OVH_ENDPOINT, default ovh-eu)
#   the file $OVH_CONF, ./ovh.conf or ~/.ovh.conf (the format of the official python-ovh client)
#
# Output protocol read by the web page (plain text for a person reading the terminal too):
#   ::step:: <text>      a new phase starts (the page moves its progress bar)
#   ::result:: <json>    the final result (kubeconfig path, host name, storage classes...)
set -Eeuo pipefail

: "${NAME:=dx-compose-poc}"
: "${OVH_PROJECT_ID:=}"
: "${REGION:=DE1}"
: "${OUT:=$PWD/ovh-$NAME}"
export OVH_PROJECT_ID REGION
RES="dx-installer-$NAME"           # the name (or prefix) of everything the scripts create
mkdir -p "$OUT"
OVH_PY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/ovh.py"

step(){ echo "::step:: $*"; }
log(){ echo "  $*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
need(){ for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "missing tool: $c"; done; }
# o [-q EXPR] METHOD PATH [JSON]: the OVHcloud API ($P is the project); o --os SERVICE ...: OpenStack (see ovh.py).
# A failed call stops the whole script, also inside $(...) (an empty answer must never be read as "nothing left");
# o_ is the same call for the places that expect it may fail (retries, deletes of what may be gone already).
trap 'exit 143' TERM INT
o(){ python3 "$OVH_PY" "$@" && return 0; local rc=$?; echo "ERROR: the OVHcloud API call failed: ${*:1:3}" >&2; kill -TERM $$; exit $rc; }
o_(){ python3 "$OVH_PY" "$@"; }

check_name(){
  [[ "$NAME" =~ ^[a-z][a-z0-9-]{1,30}[a-z0-9]$ ]] || die "NAME must be 3-32 lower case letters, digits and hyphens: $NAME"
  [[ "$OVH_PROJECT_ID" =~ ^[0-9a-f]{32}$ ]] || die "OVH_PROJECT_ID is empty or invalid: the id of the Public Cloud project (32 hexadecimal characters)"
  [[ "$REGION" =~ ^[A-Z][A-Z0-9-]{1,20}$ ]] || die "invalid REGION: $REGION (e.g. DE1, GRA11, SBG5)"
}

whoami_ovh(){
  step "Checking the OVHcloud credentials and the Public Cloud project"
  local p; p=$(o_ -q '[x.get("description") or "", x["status"]]' GET '$P') || die "the API credentials cannot read the project (check the keys, and that the consumer key allows /cloud/project/<id>/*)"
  local desc st; { IFS= read -r desc; IFS= read -r st; } <<<"$p"
  [ "$st" = ok ] || die "the project is not active (status $st)"
  # the project id is not a secret, but it is shortened in the log (screenshots, screen sharing)
  log "project: ${desc:-(no description)} (${OVH_PROJECT_ID:0:4}…${OVH_PROJECT_ID: -4})"
  o -q 'x' GET '$P/region' | grep -qx "$REGION" || die "the region $REGION is not enabled in this project (OVHcloud Control Panel › Public Cloud › Quota and regions)"
  log "region: $REGION · every resource is named $RES…"
}

# The public IP of the machine that runs the script, plus ALLOWED_CIDR (comma-separated): who may use SSH and the
# Kubernetes API. Sets CIDRS (one per line) and ALLOWED_CIDR.
allowed_cidrs(){
  local ip; ip=$(curl -s --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
  [[ "$ip" =~ ^[0-9.]+$ ]] || die "cannot find the public IP of this machine"
  MY_IP=$ip
  CIDRS=$(echo "${ALLOWED_CIDR:-},$ip/32" | tr ',' '\n' | sed '/^$/d' | sort -u)
  for c in $CIDRS; do [[ "$c" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]] || die "invalid CIDR: $c"; done
  ALLOWED_CIDR=$(echo $CIDRS | tr ' ' ',')
}

# A temporary OpenStack user of the project, only for what the OVHcloud API does not offer (security groups). Its
# description is the resource name, it gets an OpenStack token (OVH_OS_TOKEN, mode 600) and it is deleted when the
# script exits, whatever happens.
OS_USER=""
os_user_end(){
  [ -n "$OS_USER" ] || return 0
  o_ DELETE "\$P/user/$OS_USER" >/dev/null 2>&1 && log "temporary OpenStack user deleted" || log "WARNING: could not delete the temporary OpenStack user $OS_USER (description $RES): delete it in the Control Panel › Users & Roles"
  rm -f "${OVH_OS_TOKEN:-}"; OS_USER=""
}
os_user_start(){
  # users left by an interrupted run of the same environment (same description) go first
  for u in $(o -q "[u['id'] for u in x if u.get('description') == '$RES']" GET '$P/user'); do
    o_ DELETE "\$P/user/$u" >/dev/null 2>&1 && log "deleted a temporary OpenStack user left by an earlier run" || true
  done
  local r pw
  r=$(o -q '[x["id"], x["password"]]' POST '$P/user' "{\"description\":\"$RES\",\"roles\":[\"network_operator\",\"network_security_operator\"]}")
  { IFS= read -r OS_USER; IFS= read -r pw; } <<<"$r"
  trap os_user_end EXIT
  for i in $(seq 1 60); do [ "$(o -q 'x["status"]' GET "\$P/user/$OS_USER")" = ok ] && break; sleep 5; done
  export OVH_OS_TOKEN="$OUT/.os-token.json"
  for i in $(seq 1 12); do OVH_OS_PASSWORD="$pw" o_ token "$OS_USER" >/dev/null 2>&1 && break; sleep 10; done
  [ -s "$OVH_OS_TOKEN" ] || die "could not get an OpenStack token for the temporary user"
  log "temporary OpenStack user ready (network roles, deleted at the end)"
}

# Ids of the instances of the region named exactly $1
instances_named(){ o -q "[i['id'] for i in x if i['name'] == '$1']" GET "\$P/instance?region=$REGION"; }
# Id of the MKS cluster named $RES (GET /kube gives only ids)
# (a cluster that disappears between the two calls, HTTP 404, is skipped)
kube_named(){
  local ids k rc; ids=$(o -q x GET '$P/kube')
  for k in $ids; do
    o_ -q "x['id'] if x['name'] == '$RES' else None" GET "\$P/kube/$k" 2>/dev/null && continue
    rc=$?; [ "$rc" = 4 ] || o -q x GET "\$P/kube/$k" >/dev/null
  done
}
