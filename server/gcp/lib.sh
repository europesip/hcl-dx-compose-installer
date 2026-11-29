# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Shared helpers of the Google Cloud scripts of the DX Installer Wizard.
# The scripts run in the installer pod (the web page starts them and shows their output) or on your own machine
# with the Google Cloud CLI (gcloud; GKE also needs its gke-gcloud-auth-plugin).
#
# Everything goes into ONE Google Cloud project that already exists (GCP_PROJECT), with billing and the Compute Engine
# API (and, for GKE, the Kubernetes Engine API) enabled. Every resource the scripts create is NAMED
# dx-installer-<NAME>[-suffix] and, where Google Cloud supports labels, carries the label dx-installer=<NAME>; the
# destroy scripts delete only what carries exactly those names or that label: anything else in the project is never
# touched. The identity only needs roles on that project (Compute Admin; Kubernetes Engine Admin and Service Account
# User for GKE).
#
# Sign-in, in this order:
#   GCP_SA_KEY       the JSON key of a service account (its content), activated in a private gcloud configuration
#   GCP_KEY_FILE     the same, from a file
#   nothing          the gcloud login you already have (gcloud auth login), or CLOUDSDK_CONFIG's
# A key never changes your own gcloud configuration: it is activated in a temporary CLOUDSDK_CONFIG (or the one the
# installer server gives each job), and the key file the scripts write there is deleted at once.
#
# Output protocol read by the web page (plain text for a person reading the terminal too):
#   ::step:: <text>      a new phase starts (the page moves its progress bar)
#   ::result:: <json>    the final result (kubeconfig path, host name, storage classes...)
set -Eeuo pipefail

: "${NAME:=dx-compose-poc}"
: "${GCP_PROJECT:=${CLOUDSDK_CORE_PROJECT:-}}"
: "${REGION:=europe-southwest1}"
: "${ZONE:=}"
: "${OUT:=$PWD/gcp-$NAME}"
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_DISABLE_USAGE_REPORTING=true CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK=true
LABEL=dx-installer
RES="dx-installer-$NAME"           # the name (or prefix) of everything the scripts create
mkdir -p "$OUT"
# gcloud writes cluster credentials into $KUBECONFIG (by default ~/.kube/config, and it switches its current context):
# the scripts point it to a private file of the environment, so your own kubeconfig is never touched
GCLOUD_KC="$OUT/.kubeconfig.gcloud"
export KUBECONFIG="$GCLOUD_KC"

step(){ echo "::step:: $*"; }
log(){ echo "  $*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
need(){ for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "missing tool: $c"; done; }
# gcloud in the project of the environment, without prompts or warnings; gm for the calls that change something: its
# progress messages are shown only when it fails
g(){ gcloud "$@" --project "$GCP_PROJECT" --quiet --verbosity=error; }
gm(){ local o; o=$(g "$@" 2>&1) && return 0; local rc=$?; echo "$o" | grep -v '^$' | tail -5 >&2; return $rc; }
# gl: a listing; a failed call stops the whole script, also inside $(...) (an empty answer must never be read as
# "nothing left"). names: the names of a listing, one per line, nothing when there is none.
trap 'exit 143' TERM INT
gl(){ g "$@" && return 0; local rc=$?; echo "ERROR: the Google Cloud call failed: gcloud ${*:1:4}" >&2; kill -TERM $$; exit $rc; }
names(){ gl "$@" --format='value(name)'; }

check_name(){
  [[ "$NAME" =~ ^[a-z][a-z0-9-]{1,30}[a-z0-9]$ ]] || die "NAME must be 3-32 lower case letters, digits and hyphens: $NAME"
  [[ "$GCP_PROJECT" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || die "GCP_PROJECT is empty or invalid: the id of the Google Cloud project (e.g. my-project-123456)"
  [[ "$REGION" =~ ^[a-z]+-[a-z]+[0-9]{1,2}$ ]] || die "invalid REGION: $REGION (e.g. europe-southwest1, europe-west1)"
  [[ -z "$ZONE" || "$ZONE" =~ ^$REGION-[a-z]$ ]] || die "invalid ZONE: $ZONE (a zone of $REGION, e.g. $REGION-a)"
}

whoami_gcp(){
  step "Checking the Google Cloud sign-in and the project"
  if [ -n "${GCP_SA_KEY:-}" ] || [ -n "${GCP_KEY_FILE:-}" ]; then
    if [ -z "${CLOUDSDK_CONFIG:-}" ]; then
      CLOUDSDK_CONFIG=$(mktemp -d); export CLOUDSDK_CONFIG
      trap 'rm -rf "$CLOUDSDK_CONFIG"' EXIT
    fi
    local kf="${GCP_KEY_FILE:-}"
    if [ -n "${GCP_SA_KEY:-}" ]; then kf="$CLOUDSDK_CONFIG/.sa-key.json"; ( umask 077; printf '%s' "$GCP_SA_KEY" > "$kf" ); fi
    local ok=1; gcloud auth activate-service-account --key-file "$kf" --quiet >/dev/null 2>&1 || ok=""
    if [ -n "${GCP_SA_KEY:-}" ]; then rm -f "$kf"; fi
    [ -n "$ok" ] || die "the service account key could not sign in (is it a JSON key of a service account, and is it still valid?)"
  fi
  local who; who=$(gcloud config get-value account 2>/dev/null) || true
  [ -n "$who" ] || die "not signed in to Google Cloud: run gcloud auth login, or give a service account key (GCP_KEY_FILE)"
  local p; p=$(g projects describe "$GCP_PROJECT" --format='value(name,projectNumber,lifecycleState)' 2>/dev/null) \
    || die "the project $GCP_PROJECT does not exist or $who cannot read it (it needs roles on that project)"
  local pname pnum st; IFS=$'\t' read -r pname pnum st <<<"$p"
  [ "$st" = ACTIVE ] || die "the project $GCP_PROJECT is not active ($st)"
  # the project number is not a secret, but it is shortened in the log (screenshots, screen sharing)
  log "project: $pname ($GCP_PROJECT, number ${pnum:0:2}…${pnum: -2}) · identity: $who"
  g compute regions describe "$REGION" --format='value(name)' >/dev/null 2>&1 \
    || die "the Compute Engine API is not enabled in $GCP_PROJECT, or the region $REGION does not exist (gcloud services enable compute.googleapis.com)"
  if [ -z "$ZONE" ]; then
    ZONE=$(g compute zones list --filter="region:$REGION AND status=UP" --format='value(name)' | sort | head -1)
    [ -n "$ZONE" ] || die "no zone of $REGION is up"
  fi
  log "region: $REGION · zone: $ZONE · every resource is named $RES… (label $LABEL=$NAME)"
}

# The public IP of the machine that runs the script, plus ALLOWED_CIDR (comma-separated): who may use SSH and the
# Kubernetes API. Sets MY_IP, CIDRS (one per line) and ALLOWED_CIDR.
allowed_cidrs(){
  MY_IP=$(curl -s --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
  [[ "$MY_IP" =~ ^[0-9.]+$ ]] || die "cannot find the public IP of this machine"
  CIDRS=$(echo "${ALLOWED_CIDR:-},$MY_IP/32" | tr ',' '\n' | sed '/^$/d' | sort -u)
  local c; for c in $CIDRS; do [[ "$c" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]] || die "invalid CIDR: $c"; done
  ALLOWED_CIDR=$(echo $CIDRS | tr ' ' ',')
}

# The VPC network dx-installer-NAME with one subnet in REGION (10.100.0.0/20 by default): the environment never uses
# the default network, and destroy can delete every firewall rule of this network, made by the scripts or by GKE.
make_network(){
  local cidr=$1
  [[ "$cidr" =~ ^10\.4[23]\. ]] && die "SUBNET_CIDR $cidr overlaps the pod (10.42.0.0/16) or service (10.43.0.0/16) network of k3s"
  if [ -z "$(names compute networks list --filter="name=$RES")" ]; then
    gm compute networks create "$RES" --subnet-mode custom --description "DX Installer Wizard: $NAME"
  fi
  if [ -z "$(names compute networks subnets list --filter="name=$RES AND region:$REGION")" ]; then
    gm compute networks subnets create "$RES" --network "$RES" --region "$REGION" --range "$cidr" --description "DX Installer Wizard: $NAME"
  fi
  log "VPC network $RES, subnet $cidr in $REGION"
}

# Deletes the firewall rules, the subnets and the VPC network dx-installer-NAME (everything in it is ours)
drop_network(){
  local f s
  for f in $(names compute firewall-rules list --filter="network~/networks/$RES\$"); do gm compute firewall-rules delete "$f" && log "deleted the firewall rule $f"; done
  for s in $(gl compute networks subnets list --filter="network~/networks/$RES\$" --format='csv[no-heading](name,region.basename())'); do
    for i in 1 2 3 4 5 6; do gm compute networks subnets delete "${s%,*}" --region "${s#*,}" 2>/dev/null && { log "deleted the subnet ${s%,*}"; break; }; sleep 10; done
  done
  if [ -n "$(names compute networks list --filter="name=$RES")" ]; then
    for i in $(seq 1 12); do gm compute networks delete "$RES" 2>/dev/null && { log "deleted the VPC network $RES"; break; }; sleep 10; done
  fi
}
