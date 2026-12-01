#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Creates ONE Compute Engine virtual machine with k3s, Longhorn and the StorageClasses dx-deploy-rwo / dx-deploy-rwx,
# ready for the HCL DX Compose installation (the Google Cloud counterpart of ../aws/ec2-create.sh and
# ../azure/vm-create.sh). Everything goes into the project GCP_PROJECT, is named dx-installer-NAME and, where Google
# Cloud has labels (the VM, its disk and its address), carries the label dx-installer=NAME, so vm-destroy.sh finds it.
#
#   NAME=dx-compose-poc GCP_PROJECT=my-project REGION=europe-southwest1 ./vm-create.sh
#
# Variables: NAME, GCP_PROJECT, REGION (europe-southwest1, Madrid), ZONE (the first zone of the region that is up),
# MACHINE_TYPE (n2-standard-16: 16 vCPU, 64 GB), DISK_GB (200, pd-balanced), ALLOWED_CIDR (comma-separated CIDRs that
# can use SSH and the Kubernetes API; the public IP of the machine that runs this script is always added), SUBNET_CIDR
# (10.100.0.0/20), OUT (folder for the SSH key and the kubeconfig) and the sign-in variables of lib.sh.
# It creates: a VPC network and subnet, two firewall rules (22 and 6443 only from ALLOWED_CIDR, 80 and 443 from
# everyone), a static external IP and the VM (Ubuntu 24.04, no service account: it needs no Google Cloud API).
# It costs money while it exists: delete it with vm-destroy.sh when you finish.
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
: "${MACHINE_TYPE:=${INSTANCE_TYPE:-n2-standard-16}}"
: "${DISK_GB:=200}"
: "${DISK_TYPE:=pd-balanced}"
: "${K3S_VERSION:=v1.35.5+k3s1}"
: "${HELM_VERSION:=v4.3.1}"
: "${LONGHORN_VERSION:=1.12.1}"
: "${SUBNET_CIDR:=10.100.0.0/20}"   # never inside 10.42.0.0/16 or 10.43.0.0/16 (pods and services of k3s)
: "${IMAGE_FAMILY:=ubuntu-2404-lts-amd64}"
[[ "$MACHINE_TYPE" =~ ^[a-z][a-z0-9]{1,5}-[a-z]+-[0-9]{1,3}$ ]] || die "invalid MACHINE_TYPE: $MACHINE_TYPE"
[[ "$DISK_GB" =~ ^[1-9][0-9]{1,3}$ ]] || die "invalid DISK_GB: $DISK_GB"
need gcloud ssh ssh-keygen curl python3
check_name
whoami_gcp
allowed_cidrs
TAG="$RES"   # the network tag of the VM, the target of its firewall rules

step "Checking that $RES does not exist yet"
left="$(names compute instances list --filter="name=$RES OR labels.$LABEL=$NAME") $(names compute disks list --filter="name=$RES OR labels.$LABEL=$NAME") $(names compute addresses list --filter="name=$RES")"
[ -z "${left// /}" ] || die "there are already resources named $RES or labelled $LABEL=$NAME in $GCP_PROJECT ($(echo $left)): delete them first (vm-destroy.sh) or use another NAME"
g compute machine-types describe "$MACHINE_TYPE" --zone "$ZONE" --format='value(name)' >/dev/null 2>&1 || die "the machine type $MACHINE_TYPE does not exist in $ZONE"

step "Network: VPC network, firewall rules and static external IP"
make_network "$SUBNET_CIDR"
# shellcheck disable=SC2086
gm compute firewall-rules create "$RES-ssh-api" --network "$RES" --direction INGRESS --action ALLOW --rules tcp:22,tcp:6443 \
  --source-ranges "$ALLOWED_CIDR" --target-tags "$TAG" --description "DX Installer Wizard: $NAME (SSH and the Kubernetes API)" >/dev/null
gm compute firewall-rules create "$RES-web" --network "$RES" --direction INGRESS --action ALLOW --rules tcp:80,tcp:443,icmp \
  --source-ranges 0.0.0.0/0 --target-tags "$TAG" --description "DX Installer Wizard: $NAME (HTTP and HTTPS)" >/dev/null
gm compute addresses create "$RES" --region "$REGION" --network-tier PREMIUM --description "DX Installer Wizard: $NAME"
gm compute addresses update "$RES" --region "$REGION" --update-labels "$LABEL=$NAME" 2>/dev/null || true
IP=$(g compute addresses describe "$RES" --region "$REGION" --format='value(address)')
log "firewall rules $RES-ssh-api (from $ALLOWED_CIDR) and $RES-web · external IP $IP"
echo "::ip:: $IP"   # the page shows it at once (DNS record for the automatic DX installation, #96)

step "SSH key pair"
KEY="$OUT/$NAME.pem"
rm -f "$KEY" "$KEY.pub"
ssh-keygen -q -t ed25519 -N "" -C "$RES" -f "$KEY"
chmod 600 "$KEY"
log "private key: $KEY (only in the metadata of this VM)"

step "Creating the $MACHINE_TYPE virtual machine (Ubuntu 24.04, $DISK_GB GB $DISK_TYPE)"
UD="$OUT/userdata.sh"
sed -e "s/__K3S_VERSION__/$K3S_VERSION/" -e "s/__HELM_VERSION__/$HELM_VERSION/" -e "s/__LONGHORN_VERSION__/$LONGHORN_VERSION/" \
    -e "s/__PUBLIC_IP__/$IP/" "$DIR/vm-userdata.sh" > "$UD"
MD="$OUT/ssh-keys"; echo "dxadmin:$(cat "$KEY.pub")" > "$MD"
# no service account (the VM needs no Google Cloud API, and creating it needs no Service Account User role); the SSH key
# only in this VM (project-wide keys blocked, OS Login off for this VM)
gm compute instances create "$RES" --zone "$ZONE" --machine-type "$MACHINE_TYPE" \
  --image-family "$IMAGE_FAMILY" --image-project ubuntu-os-cloud --boot-disk-size "${DISK_GB}GB" --boot-disk-type "$DISK_TYPE" \
  --boot-disk-auto-delete --subnet "$RES" --address "$IP" --network-tier PREMIUM --tags "$TAG" --labels "$LABEL=$NAME" \
  --no-service-account --no-scopes --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring \
  --metadata block-project-ssh-keys=true,enable-oslogin=FALSE --metadata-from-file "startup-script=$UD,ssh-keys=$MD" >/dev/null
rm -f "$MD"
# The boot disk is created by the VM (same name): label it too, so vm-destroy.sh (and anyone) finds it by the label
gm compute disks add-labels "$RES" --zone "$ZONE" --labels "$LABEL=$NAME" 2>/dev/null || true
log "virtual machine $RES in $ZONE, external IP $IP"

step "Installing k3s, Helm and Longhorn on the virtual machine (~6 min)"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=10 -o LogLevel=ERROR "dxadmin@$IP")
for i in $(seq 1 60); do "${SSH[@]}" true 2>/dev/null && break; sleep 10; done
"${SSH[@]}" true || die "cannot reach the virtual machine by SSH ($IP) from here"
seen=0
for i in $(seq 1 120); do
  n=$("${SSH[@]}" "sudo wc -l < /var/log/dx-installer-setup.log 2>/dev/null || echo 0")
  if [ "${n:-0}" -gt "$seen" ]; then "${SSH[@]}" "sudo sed -n '$((seen+1)),${n}p' /var/log/dx-installer-setup.log" | grep -E '^== |ERROR|error:' | sed 's/^/  /' || true; seen=$n; fi
  "${SSH[@]}" "test -f /var/lib/dx-installer/ready" && break
  if "${SSH[@]}" "test -f /var/lib/dx-installer/failed"; then
    "${SSH[@]}" "sudo tail -30 /var/log/dx-installer-setup.log"; die "the virtual machine setup failed (see the log above)"
  fi
  sleep 15
done
"${SSH[@]}" "test -f /var/lib/dx-installer/ready" || die "the virtual machine setup did not finish in 30 minutes"

step "kubeconfig"
KC="$OUT/kubeconfig"
"${SSH[@]}" "sudo cat /etc/rancher/k3s/k3s.yaml" | sed -e "s#https://127.0.0.1:6443#https://$IP:6443#" -e "s/: default$/: $NAME/" > "$KC"
chmod 600 "$KC"
KUBECONFIG="$KC" kubectl get nodes 2>/dev/null | sed 's/^/  /' || log "(kubectl not found here: the kubeconfig is in $KC)"

HOST="dx-demo.$IP.nip.io"
cat > "$OUT/README.txt" <<EOT
HCL DX Compose PoC on a Compute Engine virtual machine ($RES, project $GCP_PROJECT, $ZONE)
  virtual machine: $RES ($MACHINE_TYPE), external IP $IP
  kubeconfig     : export KUBECONFIG=$KC
  SSH            : ssh -i $KEY dxadmin@$IP   (kubectl and helm are installed on the virtual machine)
  DX host name   : $HOST  (nip.io resolves it to $IP)
  Ingress class  : traefik  ·  StorageClasses: dx-deploy-rwo / dx-deploy-rwx (Longhorn)
It costs money while it exists. Delete everything with:
  NAME=$NAME GCP_PROJECT=$GCP_PROJECT REGION=$REGION ./vm-destroy.sh
EOT
sed 's/^/  /' "$OUT/README.txt"
python3 - "$NAME" "$REGION" "$ZONE" "$GCP_PROJECT" "$IP" "$HOST" "$KC" "$KEY" "$MACHINE_TYPE" <<'EOT'
import json, sys
n, r, z, p, ip, h, kc, key, t = sys.argv[1:]
print("::result:: " + json.dumps({"type": "gcp-vm", "name": n, "region": r, "zone": z, "project": p, "publicIp": ip, "instanceType": t,
  "dxHost": h, "ingress": "traefik", "scRwo": "dx-deploy-rwo", "scRwx": "dx-deploy-rwx", "platform": "kubernetes",
  "kubeconfig": kc, "sshKey": key, "ssh": f"ssh -i {key.split('/')[-1]} dxadmin@{ip}"}))
EOT
