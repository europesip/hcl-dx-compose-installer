#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Creates ONE OVHcloud Public Cloud instance with k3s, Longhorn and the StorageClasses dx-deploy-rwo / dx-deploy-rwx,
# ready for the HCL DX Compose installation (the OVHcloud counterpart of ../aws/ec2-create.sh and ../azure/vm-create.sh).
# Everything goes into the Public Cloud project OVH_PROJECT_ID and is named dx-installer-NAME, so instance-destroy.sh
# finds it (and only it).
#
#   NAME=dx-compose-poc OVH_PROJECT_ID=<project id> REGION=DE1 ./instance-create.sh
#
# Variables: NAME, OVH_PROJECT_ID, REGION (DE1), FLAVOR (b3-64: 16 vCPU, 64 GB, 400 GB NVMe disk), ALLOWED_CIDR
# (comma-separated CIDRs that can use SSH and the Kubernetes API; the public IP of the machine that runs this script is
# always added), OUT (folder for the SSH key and the kubeconfig) and the credentials of lib.sh.
# It creates: the instance (public network Ext-Net, Ubuntu 24.04), an SSH key and a security group (22 and 6443 only
# from ALLOWED_CIDR, 80 and 443 from everyone), all named dx-installer-NAME. The security group is made with a
# temporary OpenStack user of the project (the OVHcloud API has none), deleted when the script ends.
# It costs money while it exists: delete it with instance-destroy.sh when you finish.
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
: "${FLAVOR:=${INSTANCE_TYPE:-b3-64}}"
: "${K3S_VERSION:=v1.35.5+k3s1}"
: "${HELM_VERSION:=v4.3.1}"
: "${LONGHORN_VERSION:=1.12.1}"
: "${IMAGE_NAME:=Ubuntu 24.04}"
[[ "$FLAVOR" =~ ^[a-z][a-z0-9]*-[0-9]+$ ]] || die "invalid FLAVOR: $FLAVOR"
need ssh ssh-keygen curl python3
check_name
whoami_ovh
allowed_cidrs

step "Checking that $RES does not exist yet"
[ -z "$(instances_named "$RES")" ] || die "an instance named $RES already exists in $REGION: delete it first (instance-destroy.sh) or use another NAME"
[ -z "$(o -q "[k['id'] for k in x if k['name'] == '$RES']" GET '$P/sshkey')" ] || die "an SSH key named $RES already exists in the project: delete it first (instance-destroy.sh) or use another NAME"
FLAVOR_ID=$(o -q "[f['id'] for f in x if f['name'] == '$FLAVOR' and f['osType'] == 'linux' and f['available']][:1]" GET "\$P/flavor?region=$REGION")
[ -n "$FLAVOR_ID" ] || die "the flavor $FLAVOR is not available in $REGION"
IMAGE_ID=$(o -q "[i['id'] for i in x if i['name'] == '$IMAGE_NAME'][:1]" GET "\$P/image?osType=linux&region=$REGION")
[ -n "$IMAGE_ID" ] || die "the image $IMAGE_NAME is not available in $REGION"
log "flavor $FLAVOR · image $IMAGE_NAME"

step "Security group: SSH and the Kubernetes API from $ALLOWED_CIDR, HTTP and HTTPS from everyone"
os_user_start
[ -z "$(o -q "[g['id'] for g in x['security_groups']]" --os network GET "/v2.0/security-groups?name=$RES")" ] \
  || die "a security group named $RES already exists in $REGION: delete it first (instance-destroy.sh) or use another NAME"
SG=$(o -q 'x["security_group"]["id"]' --os network POST /v2.0/security-groups \
  "{\"security_group\":{\"name\":\"$RES\",\"description\":\"DX Installer Wizard: $NAME\"}}")
rule(){ o --os network POST /v2.0/security-group-rules "{\"security_group_rule\":{\"security_group_id\":\"$SG\",\"direction\":\"ingress\",\"ethertype\":\"IPv4\",\"protocol\":\"tcp\",\"port_range_min\":$1,\"port_range_max\":$1,\"remote_ip_prefix\":\"$2\"}}" >/dev/null; }
for c in $CIDRS; do rule 22 "$c"; rule 6443 "$c"; done
rule 80 0.0.0.0/0; rule 443 0.0.0.0/0
o --os network POST /v2.0/security-group-rules "{\"security_group_rule\":{\"security_group_id\":\"$SG\",\"direction\":\"ingress\",\"ethertype\":\"IPv4\",\"protocol\":\"icmp\",\"remote_ip_prefix\":\"0.0.0.0/0\"}}" >/dev/null
log "security group $RES"

step "SSH key pair"
KEY="$OUT/$NAME.pem"
rm -f "$KEY" "$KEY.pub"
ssh-keygen -q -t ed25519 -N "" -C "$RES" -f "$KEY"
chmod 600 "$KEY"
KB=$(python3 -c 'import json,sys; print(json.dumps({"name": sys.argv[1], "publicKey": open(sys.argv[2]).read().strip(), "region": sys.argv[3]}))' "$RES" "$KEY.pub" "$REGION")
KEY_ID=$(o -q 'x["id"]' POST '$P/sshkey' "$KB")
log "private key: $KEY (public key $RES in the project)"

step "Creating the $FLAVOR instance (Ubuntu 24.04, public network)"
UD="$OUT/userdata.sh"
sed -e "s/__K3S_VERSION__/$K3S_VERSION/" -e "s/__HELM_VERSION__/$HELM_VERSION/" -e "s/__LONGHORN_VERSION__/$LONGHORN_VERSION/" "$DIR/instance-userdata.sh" > "$UD"
BODY=$(python3 -c 'import json,sys; n,f,i,r,k,u = sys.argv[1:]; print(json.dumps({"name": n, "flavorId": f, "imageId": i, "region": r, "sshKeyId": k, "userData": open(u).read(), "monthlyBilling": False}))' \
  "$RES" "$FLAVOR_ID" "$IMAGE_ID" "$REGION" "$KEY_ID" "$UD")
ID=$(o -q 'x["id"]' POST '$P/instance' "$BODY")
st=""
for i in $(seq 1 90); do
  st=$(o -q 'x["status"]' GET "\$P/instance/$ID")
  [ "$st" = ACTIVE ] && break
  [ "$st" = ERROR ] && die "the instance $RES is in ERROR (see the Control Panel): delete it with instance-destroy.sh"
  sleep 10
done
[ "$st" = ACTIVE ] || die "the instance $RES is not ACTIVE after 15 minutes (status $st)"
IP=$(o -q "[a['ip'] for a in x['ipAddresses'] if a['version'] == 4 and a['type'] == 'public'][:1]" GET "\$P/instance/$ID")
[[ "$IP" =~ ^[0-9.]+$ ]] || die "the instance has no public IPv4 address"
# the security group replaces the default one (which lets everything in) on the public port of the instance
PORTS=$(o -q "[p['id'] for p in x['ports']]" --os network GET "/v2.0/ports?device_id=$ID")
[ -n "$PORTS" ] || die "cannot find the network port of the instance"
for p in $PORTS; do o --os network PUT "/v2.0/ports/$p" "{\"port\":{\"security_groups\":[\"$SG\"]}}" >/dev/null; done
log "instance $RES, public IP $IP, security group $RES"
echo "::ip:: $IP"   # the page shows it at once (DNS record for the automatic DX installation, #96)
os_user_end

step "Installing k3s, Helm and Longhorn on the instance (~6 min)"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=10 -o LogLevel=ERROR "ubuntu@$IP")
for i in $(seq 1 60); do "${SSH[@]}" true 2>/dev/null && break; sleep 10; done
"${SSH[@]}" true || die "cannot reach the instance by SSH ($IP) from here"
seen=0
for i in $(seq 1 120); do
  n=$("${SSH[@]}" "sudo wc -l < /var/log/dx-installer-setup.log 2>/dev/null || echo 0")
  if [ "${n:-0}" -gt "$seen" ]; then "${SSH[@]}" "sudo sed -n '$((seen+1)),${n}p' /var/log/dx-installer-setup.log" | grep -E '^== |ERROR|error:' | sed 's/^/  /' || true; seen=$n; fi
  "${SSH[@]}" "test -f /var/lib/dx-installer/ready" && break
  if "${SSH[@]}" "cloud-init status 2>/dev/null | grep -q error"; then
    "${SSH[@]}" "sudo tail -30 /var/log/dx-installer-setup.log"; die "the instance setup failed (see the log above)"
  fi
  sleep 15
done
"${SSH[@]}" "test -f /var/lib/dx-installer/ready" || die "the instance setup did not finish in 30 minutes"

step "kubeconfig"
KC="$OUT/kubeconfig"
"${SSH[@]}" "sudo cat /etc/rancher/k3s/k3s.yaml" | sed -e "s#https://127.0.0.1:6443#https://$IP:6443#" -e "s/: default$/: $NAME/" > "$KC"
chmod 600 "$KC"
KUBECONFIG="$KC" kubectl get nodes 2>/dev/null | sed 's/^/  /' || log "(kubectl not found here: the kubeconfig is in $KC)"

HOST="dx-demo.$IP.nip.io"
cat > "$OUT/README.txt" <<EOT
HCL DX Compose PoC on an OVHcloud Public Cloud instance ($RES, region $REGION)
  instance       : $RES ($FLAVOR), public IP $IP
  kubeconfig     : export KUBECONFIG=$KC
  SSH            : ssh -i $KEY ubuntu@$IP   (kubectl and helm are installed on the instance)
  DX host name   : $HOST  (nip.io resolves it to $IP)
  Ingress class  : traefik  ·  StorageClasses: dx-deploy-rwo / dx-deploy-rwx (Longhorn)
It costs money while it exists. Delete everything with:
  NAME=$NAME OVH_PROJECT_ID=<project id> REGION=$REGION ./instance-destroy.sh
EOT
sed 's/^/  /' "$OUT/README.txt"
python3 - "$NAME" "$REGION" "$IP" "$HOST" "$KC" "$KEY" "$FLAVOR" <<'EOT'
import json, sys
n, r, ip, h, kc, key, t = sys.argv[1:]
print("::result:: " + json.dumps({"type": "ovh-instance", "name": n, "region": r, "publicIp": ip, "instanceType": t,
  "dxHost": h, "ingress": "traefik", "scRwo": "dx-deploy-rwo", "scRwx": "dx-deploy-rwx", "platform": "kubernetes",
  "kubeconfig": kc, "sshKey": key, "ssh": f"ssh -i {key.split('/')[-1]} ubuntu@{ip}"}))
EOT
