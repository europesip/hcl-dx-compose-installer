#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Creates an Azure Kubernetes Service (AKS) cluster ready for the HCL DX Compose installation (the Azure counterpart
# of ../aws/eks-create.sh):
#   - NODES x NODE_TYPE nodes (free control plane tier, Azure CNI overlay, managed virtual network);
#   - Azure Disk CSI  -> StorageClass dx-deploy-rwo (Premium SSD, ReadWriteOnce);
#   - Azure Files CSI -> StorageClass dx-deploy-rwx (Premium NFS shares, ReadWriteMany, DAM binaries);
#   - Traefik behind a public Azure load balancer (IngressClass traefik);
#   - the Kubernetes API only reachable from ALLOWED_CIDR and the public IP of the machine that runs this script;
#   - a kubeconfig of its own (it does not need the Azure CLI to use it).
# The cluster goes into RESOURCE_GROUP (it must exist); AKS keeps its nodes, disks, file shares and load balancer in
# the node resource group NODE_RESOURCE_GROUP, which AKS creates and deletes with the cluster. Everything carries the
# tag dx-installer=NAME.
#
#   NAME=dx-compose-aks RESOURCE_GROUP=rg-dx-tests ./aks-create.sh
#
# It costs money while it exists (nodes, disks, file shares, load balancer, public IPs): delete it with aks-destroy.sh.
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
: "${NODE_TYPE:=${INSTANCE_TYPE:-Standard_D8s_v7}}"
: "${NODES:=2}"
: "${NODE_DISK_GB:=128}"
: "${K8S_VERSION:=}"                     # empty: the default version of AKS in the location
: "${NODE_RESOURCE_GROUP:=$(echo "$RESOURCE_GROUP-$NAME-nodes" | cut -c1-80)}"
: "${TRAEFIK_VERSION:=42.4.3}"           # Traefik chart (Traefik v3.7.20), the same as install.sh (src/ingress.js)
[[ "$NODE_TYPE" =~ ^Standard_[A-Za-z0-9_]+$ ]] || die "invalid NODE_TYPE: $NODE_TYPE"
[[ "$NODES" =~ ^[1-9][0-9]?$ ]] || die "invalid NODES: $NODES"
need az kubectl helm curl python3
check_name
whoami_azure
TAGS=("$TAG_KEY=$NAME")

ip=$(curl -s --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
[[ "$ip" =~ ^[0-9.]+$ ]] || die "cannot find the public IP of this machine"
CIDRS=$(echo "${ALLOWED_CIDR:-},$ip/32" | tr ',' '\n' | sed '/^$/d' | sort -u)
for c in $CIDRS; do [[ "$c" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]] || die "invalid CIDR: $c"; done
ALLOWED_CIDR=$(echo $CIDRS | tr ' ' ',')

step "Checking that the cluster $NAME does not exist yet"
RESUME=""
if owner=$(tsv aks show -g "$RESOURCE_GROUP" -n "$NAME" --query "tags.\"$TAG_KEY\"" 2>/dev/null); then
  # A cluster made by this script whose setup stopped half way (e.g. a network error): run the rest of the setup again
  [ "$owner" = "$NAME" ] || die "the AKS cluster $NAME already exists in $RESOURCE_GROUP: delete it first (aks-destroy.sh) or use another NAME"
  RESUME=1; log "the cluster $NAME (tag $TAG_KEY=$NAME) already exists: finishing its setup"
elif tsv group show -n "$NODE_RESOURCE_GROUP" --query id >/dev/null 2>&1; then die "the node resource group $NODE_RESOURCE_GROUP already exists: choose another NAME or NODE_RESOURCE_GROUP"; fi

step "Creating the AKS cluster ($NODES x $NODE_TYPE, ~5-10 min)"
log "node resource group: $NODE_RESOURCE_GROUP · Kubernetes API allowed from $ALLOWED_CIDR"
[ -n "$RESUME" ] || az_ aks create -g "$RESOURCE_GROUP" -n "$NAME" -l "$LOCATION" --node-resource-group "$NODE_RESOURCE_GROUP" \
  ${K8S_VERSION:+--kubernetes-version "$K8S_VERSION"} --tier free \
  --node-count "$NODES" --node-vm-size "$NODE_TYPE" --node-osdisk-type Managed --node-osdisk-size "$NODE_DISK_GB" \
  --nodepool-name workers --nodepool-labels app=dx-installer --nodepool-tags "${TAGS[@]}" \
  --network-plugin azure --network-plugin-mode overlay --load-balancer-sku standard \
  --api-server-authorized-ip-ranges "$ALLOWED_CIDR" \
  --enable-managed-identity --no-ssh-key --tags "${TAGS[@]}" -o none
if [ -n "$RESUME" ]; then az_ aks update -g "$RESOURCE_GROUP" -n "$NAME" --api-server-authorized-ip-ranges "$ALLOWED_CIDR" -o none; fi
log "cluster $NAME ready"

step "kubeconfig"
KC="$OUT/kubeconfig"
rm -f "$KC"
# The admin credentials of the cluster (a client certificate): kubectl uses them without the Azure CLI
az_ aks get-credentials -g "$RESOURCE_GROUP" -n "$NAME" --admin --file "$KC" --context "$NAME" -o none
chmod 600 "$KC"
export KUBECONFIG="$KC"
kubectl get nodes | sed 's/^/  /'

step "StorageClasses dx-deploy-rwo (Azure Disk) and dx-deploy-rwx (Azure Files NFS)"
kubectl apply -f - <<EOT
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: {name: dx-deploy-rwo, labels: {app: dx-installer}}
provisioner: disk.csi.azure.com
parameters: {skuName: Premium_LRS, tags: "$TAG_KEY=$NAME"}
reclaimPolicy: Delete
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
---
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: {name: dx-deploy-rwx, labels: {app: dx-installer}}
provisioner: file.csi.azure.com
# NFS shares of a Premium file storage account that the driver creates in the node resource group (only reachable
# from the virtual network of the cluster); POSIX permissions, as EFS on EKS. Each share is at least 100 GiB.
parameters: {protocol: nfs, skuName: Premium_LRS, tags: "$TAG_KEY=$NAME"}
mountOptions: [nconnect=4, noresvport, actimeo=30]
reclaimPolicy: Delete
allowVolumeExpansion: true
volumeBindingMode: Immediate
EOT

step "RWO and RWX test volumes"
kubectl apply -f - <<'EOT'
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: rwx-test, namespace: default}
spec: {accessModes: [ReadWriteMany], storageClassName: dx-deploy-rwx, resources: {requests: {storage: 100Gi}}}
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: rwo-test, namespace: default}
spec: {accessModes: [ReadWriteOnce], storageClassName: dx-deploy-rwo, resources: {requests: {storage: 1Gi}}}
---
apiVersion: v1
kind: Pod
metadata: {name: sc-writer, namespace: default}
spec:
  securityContext: {runAsUser: 1000, runAsGroup: 1001, fsGroup: 1001}
  containers: [{name: c, image: busybox:1.37, command: [sh, -c, "echo ok > /x/t && echo ok > /o/t && sleep 3600"], volumeMounts: [{name: x, mountPath: /x}, {name: o, mountPath: /o}]}]
  volumes: [{name: x, persistentVolumeClaim: {claimName: rwx-test}}, {name: o, persistentVolumeClaim: {claimName: rwo-test}}]
---
apiVersion: v1
kind: Pod
metadata: {name: sc-reader, namespace: default}
spec:
  securityContext: {runAsUser: 1000, runAsGroup: 1001}
  containers: [{name: c, image: busybox:1.37, command: [sh, -c, "until [ -f /x/t ]; do sleep 2; done; cat /x/t; sleep 3600"], volumeMounts: [{name: x, mountPath: /x}]}]
  volumes: [{name: x, persistentVolumeClaim: {claimName: rwx-test}}]
EOT
kubectl wait pod/sc-writer pod/sc-reader --for=condition=Ready --timeout=600s
sleep 3
kubectl exec sc-writer -- sh -c 'cat /x/t /o/t' | sed 's/^/  /'
kubectl logs sc-reader | grep -q ok && log "the RWX volume is shared by two pods"
kubectl delete pod sc-writer sc-reader --wait=true
kubectl delete pvc rwx-test rwo-test --wait=true

step "Traefik behind a public Azure load balancer (IngressClass traefik)"
helm repo add traefik https://traefik.github.io/charts >/dev/null 2>&1 || true
helm repo update traefik >/dev/null
# 10 minute timeouts for large DAM uploads, as the Traefik of the VM and of install.sh. TCP health probes: an HTTP
# probe on / would get a 404 from Traefik and take the nodes out of the load balancer.
helm upgrade --install traefik traefik/traefik --version "$TRAEFIK_VERSION" -n traefik --create-namespace \
  --set ingressClass.enabled=true --set ingressClass.name=traefik --set ingressClass.isDefaultClass=false \
  --set providers.kubernetesIngress.publishedService.enabled=true \
  --set ports.web.transport.respondingTimeouts.readTimeout=600s --set ports.websecure.transport.respondingTimeouts.readTimeout=600s \
  --set service.annotations."service\.beta\.kubernetes\.io/port_80_health-probe_protocol"=Tcp \
  --set service.annotations."service\.beta\.kubernetes\.io/port_443_health-probe_protocol"=Tcp \
  --set service.annotations."service\.beta\.kubernetes\.io/azure-pip-tags"="$TAG_KEY=$NAME" \
  --wait --timeout 10m 2>&1 | tail -3 | sed 's/^/  /'
IP=""
for i in $(seq 1 60); do
  IP=$(kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  [ -n "$IP" ] && break; sleep 10
done
[ -n "$IP" ] || die "the load balancer has no public IP after 10 minutes"
code=""
for i in $(seq 1 30); do code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://$IP/" || true); [ "$code" = 404 ] && break; sleep 10; done
log "load balancer public IP $IP (Traefik answers HTTP ${code:-nothing} on /, as expected without routes)"
echo "::ip:: $IP"   # the page shows it at once (DNS record for the automatic DX installation, #96)

HOST="dx-demo.$IP.nip.io"
cat > "$OUT/README.txt" <<EOT
HCL DX Compose on Azure Kubernetes Service ($NAME, resource group $RESOURCE_GROUP, $LOCATION)
  nodes          : $NODES x $NODE_TYPE (node resource group $NODE_RESOURCE_GROUP)
  kubeconfig     : export KUBECONFIG=$KC   (Kubernetes API allowed from $ALLOWED_CIDR)
  DX host name   : $HOST  (nip.io resolves it to the load balancer IP $IP;
                   for a stable name, create a DNS A record to $IP)
  Ingress class  : traefik  ·  StorageClasses: dx-deploy-rwo (Azure Disk) / dx-deploy-rwx (Azure Files NFS)
It costs money while it exists. Delete everything with:
  NAME=$NAME RESOURCE_GROUP=$RESOURCE_GROUP ./aks-destroy.sh
EOT
sed 's/^/  /' "$OUT/README.txt"
python3 - "$NAME" "$LOCATION" "$RESOURCE_GROUP" "$NODE_RESOURCE_GROUP" "$HOST" "$KC" "$IP" "$NODE_TYPE" "$NODES" <<'EOT'
import json, sys
n, loc, rg, nrg, h, kc, ip, t, c = sys.argv[1:]
print("::result:: " + json.dumps({"type": "aks", "name": n, "region": loc, "resourceGroup": rg, "nodeResourceGroup": nrg, "dxHost": h,
  "ingress": "traefik", "loadBalancer": ip, "nodes": f"{c} x {t}", "scRwo": "dx-deploy-rwo", "scRwx": "dx-deploy-rwx",
  "platform": "kubernetes", "kubeconfig": kc}))
EOT
