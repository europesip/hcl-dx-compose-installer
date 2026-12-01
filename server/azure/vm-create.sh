#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Creates ONE Azure virtual machine with k3s, Longhorn and the StorageClasses dx-deploy-rwo / dx-deploy-rwx,
# ready for the HCL DX Compose installation (the Azure counterpart of ../aws/ec2-create.sh). Everything goes into the
# resource group RESOURCE_GROUP (it must exist) and carries the tag dx-installer=NAME, so vm-destroy.sh finds it.
#
#   NAME=dx-compose-poc RESOURCE_GROUP=rg-dx-tests ./vm-create.sh
#
# Variables: NAME, RESOURCE_GROUP, LOCATION (the location of the resource group), VM_SIZE (Standard_D16s_v7),
# DISK_GB (200, Premium SSD), ALLOWED_CIDR (comma-separated CIDRs that can use SSH and the Kubernetes API; the public
# IP of the machine that runs this script is always added), VNET_CIDR (10.100.0.0/16), OUT (folder for the SSH key and
# the kubeconfig), AZURE_SUBSCRIPTION_ID and the service principal variables of lib.sh.
# It costs money while it exists: delete it with vm-destroy.sh when you finish.
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
: "${VM_SIZE:=${INSTANCE_TYPE:-Standard_D16s_v7}}"
: "${DISK_GB:=200}"
: "${K3S_VERSION:=v1.35.5+k3s1}"
: "${HELM_VERSION:=v4.3.1}"
: "${LONGHORN_VERSION:=1.12.1}"
: "${VNET_CIDR:=10.100.0.0/16}"   # never inside 10.42.0.0/16 or 10.43.0.0/16 (pods and services of k3s)
: "${IMAGE:=Canonical:ubuntu-24_04-lts:server:latest}"
[[ "$VNET_CIDR" =~ ^10\.4[23]\. ]] && die "VNET_CIDR $VNET_CIDR overlaps the pod (10.42.0.0/16) or service (10.43.0.0/16) network of k3s"
[[ "$VM_SIZE" =~ ^Standard_[A-Za-z0-9_]+$ ]] || die "invalid VM_SIZE: $VM_SIZE"
need az ssh ssh-keygen curl python3
check_name
whoami_azure
TAGS=("$TAG_KEY=$NAME")

# SSH and the Kubernetes API: the CIDRs in ALLOWED_CIDR (comma-separated, e.g. your PC) plus the public IP of the
# machine that runs this script, which needs SSH to finish the setup and read the kubeconfig.
ip=$(curl -s --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
[[ "$ip" =~ ^[0-9.]+$ ]] || die "cannot find the public IP of this machine"
CIDRS=$(echo "${ALLOWED_CIDR:-},$ip/32" | tr ',' '\n' | sed '/^$/d' | sort -u)
for c in $CIDRS; do [[ "$c" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]] || die "invalid CIDR: $c"; done
ALLOWED_CIDR=$(echo $CIDRS | tr ' ' ',')

step "Checking that $NAME does not exist yet"
existing=$(tagged)
[ -z "$existing" ] || die "there are already resources tagged $TAG_KEY=$NAME in $RESOURCE_GROUP ($(echo "$existing" | sed 's#.*/##' | tr '\n' ' ')): delete them first (vm-destroy.sh) or use another NAME"

step "Network: virtual network, network security group and public IP"
az_ network vnet create -g "$RESOURCE_GROUP" -l "$LOCATION" -n "$NAME-vnet" --address-prefixes "$VNET_CIDR" \
  --subnet-name default --subnet-prefixes "${VNET_CIDR%.*/*}.0/24" --tags "${TAGS[@]}" -o none
az_ network nsg create -g "$RESOURCE_GROUP" -l "$LOCATION" -n "$NAME-nsg" --tags "${TAGS[@]}" -o none
# shellcheck disable=SC2086
az_ network nsg rule create -g "$RESOURCE_GROUP" --nsg-name "$NAME-nsg" -n ssh-api --priority 100 --access Allow --protocol Tcp \
  --direction Inbound --source-address-prefixes $CIDRS --destination-port-ranges 22 6443 -o none
az_ network nsg rule create -g "$RESOURCE_GROUP" --nsg-name "$NAME-nsg" -n http-https --priority 110 --access Allow --protocol Tcp \
  --direction Inbound --source-address-prefixes Internet --destination-port-ranges 80 443 -o none
az_ network vnet subnet update -g "$RESOURCE_GROUP" --vnet-name "$NAME-vnet" -n default --network-security-group "$NAME-nsg" -o none
az_ network public-ip create -g "$RESOURCE_GROUP" -l "$LOCATION" -n "$NAME-ip" --sku Standard --allocation-method Static --version IPv4 --tags "${TAGS[@]}" -o none
IP=$(tsv network public-ip show -g "$RESOURCE_GROUP" -n "$NAME-ip" --query ipAddress)
az_ network nic create -g "$RESOURCE_GROUP" -l "$LOCATION" -n "$NAME-nic" --vnet-name "$NAME-vnet" --subnet default \
  --public-ip-address "$NAME-ip" --tags "${TAGS[@]}" -o none
log "virtual network $NAME-vnet ($VNET_CIDR) · NSG $NAME-nsg (SSH and API from $ALLOWED_CIDR) · public IP $IP"
echo "::ip:: $IP"   # the page shows it at once (DNS record for the automatic DX installation, #96)

step "SSH key pair"
KEY="$OUT/$NAME.pem"
rm -f "$KEY" "$KEY.pub"
ssh-keygen -q -t ed25519 -N "" -C "dx-installer-$NAME" -f "$KEY"
chmod 600 "$KEY"
log "private key: $KEY"

step "Creating the $VM_SIZE virtual machine (Ubuntu 24.04, $DISK_GB GB Premium SSD)"
UD="$OUT/userdata.sh"
sed -e "s/__K3S_VERSION__/$K3S_VERSION/" -e "s/__HELM_VERSION__/$HELM_VERSION/" -e "s/__LONGHORN_VERSION__/$LONGHORN_VERSION/" \
    -e "s/__PUBLIC_IP__/$IP/" "$DIR/vm-userdata.sh" > "$UD"
az_ vm create -g "$RESOURCE_GROUP" -l "$LOCATION" -n "$NAME" --image "$IMAGE" --size "$VM_SIZE" \
  --nics "$NAME-nic" --admin-username azureuser --ssh-key-values "$KEY.pub" \
  --os-disk-name "$NAME-osdisk" --os-disk-size-gb "$DISK_GB" --storage-sku Premium_LRS \
  --os-disk-delete-option Delete --nic-delete-option Delete \
  --custom-data "$UD" --tags "${TAGS[@]}" -o none
# The OS disk is created by the VM: tag it too, so vm-destroy.sh (and anyone) finds it by the tag
az_ disk update -g "$RESOURCE_GROUP" -n "$NAME-osdisk" --set "tags.$TAG_KEY=$NAME" -o none || true
log "virtual machine $NAME, public IP $IP"

step "Installing k3s, Helm and Longhorn on the virtual machine (~6 min)"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=10 -o LogLevel=ERROR "azureuser@$IP")
for i in $(seq 1 60); do "${SSH[@]}" true 2>/dev/null && break; sleep 10; done
"${SSH[@]}" true || die "cannot reach the virtual machine by SSH ($IP) from here"
seen=0
for i in $(seq 1 120); do
  n=$("${SSH[@]}" "sudo wc -l < /var/log/dx-installer-setup.log 2>/dev/null || echo 0")
  if [ "${n:-0}" -gt "$seen" ]; then "${SSH[@]}" "sudo sed -n '$((seen+1)),${n}p' /var/log/dx-installer-setup.log" | grep -E '^== |ERROR|error:' | sed 's/^/  /' || true; seen=$n; fi
  "${SSH[@]}" "test -f /var/lib/dx-installer/ready" && break
  if "${SSH[@]}" "cloud-init status 2>/dev/null | grep -q error"; then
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
HCL DX Compose PoC on an Azure virtual machine ($NAME, resource group $RESOURCE_GROUP, $LOCATION)
  virtual machine: $NAME ($VM_SIZE), public IP $IP
  kubeconfig     : export KUBECONFIG=$KC
  SSH            : ssh -i $KEY azureuser@$IP   (kubectl and helm are installed on the virtual machine)
  DX host name   : $HOST  (nip.io resolves it to $IP)
  Ingress class  : traefik  ·  StorageClasses: dx-deploy-rwo / dx-deploy-rwx (Longhorn)
It costs money while it exists. Delete everything with:
  NAME=$NAME RESOURCE_GROUP=$RESOURCE_GROUP ./vm-destroy.sh
EOT
sed 's/^/  /' "$OUT/README.txt"
python3 - "$NAME" "$LOCATION" "$RESOURCE_GROUP" "$IP" "$HOST" "$KC" "$KEY" "$VM_SIZE" <<'EOT'
import json, sys
n, loc, rg, ip, h, kc, key, t = sys.argv[1:]
print("::result:: " + json.dumps({"type": "azure-vm", "name": n, "region": loc, "resourceGroup": rg, "publicIp": ip, "instanceType": t,
  "dxHost": h, "ingress": "traefik", "scRwo": "dx-deploy-rwo", "scRwx": "dx-deploy-rwx", "platform": "kubernetes",
  "kubeconfig": kc, "sshKey": key, "ssh": f"ssh -i {key.split('/')[-1]} azureuser@{ip}"}))
EOT
