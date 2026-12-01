#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Creates an OVHcloud Managed Kubernetes Service (MKS) cluster ready for the HCL DX Compose installation (the OVHcloud
# counterpart of ../aws/eks-create.sh and ../azure/aks-create.sh):
#   - a private network (vRack) with a subnet and a small gateway, so that the load balancer gets a public IP;
#   - the cluster (free plan) with one node pool of NODES x FLAVOR;
#   - Cinder CSI -> StorageClass dx-deploy-rwo (high-speed block storage, ReadWriteOnce);
#   - an NFS server inside the cluster on a Cinder volume (nfs-ganesha provisioner) -> StorageClass dx-deploy-rwx
#     (ReadWriteMany, DAM binaries);
#   - Traefik behind a public OVHcloud load balancer (Octavia, IngressClass traefik);
#   - the Kubernetes API only reachable from ALLOWED_CIDR and the public IP of the machine that runs this script;
#   - a kubeconfig of its own.
# Everything is named dx-installer-NAME (the node pool too, so its nodes are dx-installer-NAME-node-...), so
# mks-destroy.sh finds it (and only it). What the cluster itself creates carries the cluster's own id instead: the load
# balancer (kube_service_<cluster>_...) and the Cinder volumes (ovh-managed-kubernetes-<cluster>-pvc-...).
#
#   NAME=dx-compose-mks OVH_PROJECT_ID=<project id> REGION=DE1 ./mks-create.sh
#
# It costs money while it exists (nodes, volumes, load balancer, gateway, public IP): delete it with mks-destroy.sh.
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
: "${FLAVOR:=${NODE_TYPE:-b3-32}}"
: "${NODES:=2}"
: "${K8S_VERSION:=1.35}"
: "${NET_CIDR:=10.100.0.0/24}"          # never inside 10.2.0.0/16 or 10.3.0.0/16 (pods and services of MKS)
: "${NFS_GB:=200}"                      # the Cinder volume behind the RWX StorageClass
: "${GATEWAY_MODEL:=s}"
: "${TRAEFIK_VERSION:=42.4.3}"          # Traefik chart (Traefik v3.7.20), the same as install.sh (src/ingress.js)
: "${NFS_PROVISIONER_VERSION:=1.8.0}"   # kubernetes-sigs nfs-ganesha-server-and-external-provisioner (nfs-provisioner v4.0.8)
[[ "$FLAVOR" =~ ^[a-z][a-z0-9]*-[0-9]+$ ]] || die "invalid FLAVOR: $FLAVOR"
[[ "$NODES" =~ ^[1-9][0-9]?$ ]] || die "invalid NODES: $NODES"
[[ "$K8S_VERSION" =~ ^1\.[0-9]{2}$ ]] || die "invalid K8S_VERSION: $K8S_VERSION"
[[ "$NET_CIDR" =~ ^10\.[23]\. ]] && die "NET_CIDR $NET_CIDR overlaps the pod (10.2.0.0/16) or service (10.3.0.0/16) network of MKS"
need kubectl helm curl python3
check_name
whoami_ovh
allowed_cidrs
R="\$P/region/$REGION"

step "Checking that the cluster $RES does not exist yet"
KUBE=$(kube_named)
RESUME=""
if [ -n "$KUBE" ]; then
  # A cluster made by this script whose setup stopped half way (e.g. a network error): run the rest of the setup again
  RESUME=1; log "the cluster $RES already exists: finishing its setup"
fi
FLAVOR_OK=$(o -q "[f['name'] for f in x if f['name'] == '$FLAVOR']" GET "\$P/capabilities/kube/flavors?region=$REGION")
[ -n "$FLAVOR_OK" ] || die "the flavor $FLAVOR is not available for MKS in $REGION"
o -q x GET '$P/capabilities/kube/regions' | grep -qx "$REGION" || die "MKS is not available in $REGION"

step "Private network $RES ($NET_CIDR) with a gateway"
NET=$(o -q "[n['id'] for n in x if n['name'] == '$RES'][:1]" GET "$R/network")
if [ -z "$NET" ]; then
  # a VLAN of the vRack that no private network of the project uses
  used=$(o -q "[n.get('vlanId') for n in x]" GET '$P/network/private' | tr '\n' ' ')
  VLAN=""; for v in $(shuf -i 1000-3999 -n 50); do [[ " $used " == *" $v "* ]] || { VLAN=$v; break; }; done
  BODY=$(python3 -c 'import json,sys; n,c,v,g = sys.argv[1:]; print(json.dumps({"name": n, "vlanId": int(v),
    "subnet": {"name": n, "cidr": c, "ipVersion": 4, "enableDhcp": True, "enableGatewayIp": True},
    "gateway": {"name": n, "model": g}}))' "$RES" "$NET_CIDR" "$VLAN" "$GATEWAY_MODEL")
  OP=$(o -q 'x["id"]' POST "$R/network" "$BODY")
  for i in $(seq 1 60); do
    st=$(o -q 'x["status"]' GET "\$P/operation/$OP"); [ "$st" = completed ] && break
    [ "$st" = error ] && die "the private network could not be created (operation $OP)"; sleep 5
  done
  NET=$(o -q "[n['id'] for n in x if n['name'] == '$RES'][:1]" GET "$R/network")
fi
[ -n "$NET" ] || die "the private network $RES was not created"
SUBNET=$(o -q "[s['id'] for s in x][:1]" GET "$R/network/$NET/subnet")
GW=$(o -q "[g['id'] for g in x if g['name'] == '$RES'][:1]" GET "$R/gateway")
[ -n "$SUBNET" ] && [ -n "$GW" ] || die "the private network $RES has no subnet or no gateway"
log "private network $RES · subnet $NET_CIDR · gateway $RES (model $GATEWAY_MODEL)"

step "Creating the MKS cluster ($NODES x $FLAVOR, Kubernetes $K8S_VERSION, ~10 min)"
if [ -z "$RESUME" ]; then
  BODY=$(python3 -c 'import json,sys; n,r,v,net,sub,f,c = sys.argv[1:]; print(json.dumps({"name": n, "region": r, "version": v, "plan": "free",
    "privateNetworkId": net, "nodesSubnetId": sub, "loadBalancersSubnetId": sub,
    "privateNetworkConfiguration": {"defaultVrackGateway": "", "privateNetworkRoutingAsDefault": False},
    "nodepool": {"name": n, "flavorName": f, "desiredNodes": int(c), "minNodes": int(c), "maxNodes": int(c), "autoscale": False, "antiAffinity": False}}))' \
    "$RES" "$REGION" "$K8S_VERSION" "$NET" "$SUBNET" "$FLAVOR" "$NODES")
  KUBE=$(o -q 'x["id"]' POST '$P/kube' "$BODY")
fi
wait_ready(){
  local st=""
  for i in $(seq 1 120); do
    st=$(o -q 'x["status"]' GET "\$P/kube/$KUBE")
    [ "$st" = READY ] && return 0
    [ "$st" = ERROR ] && die "the cluster $RES is in ERROR (see the Control Panel): delete it with mks-destroy.sh"
    [ $((i % 6)) = 0 ] && log "cluster status: $st"
    sleep 10
  done
  die "the cluster $RES is not READY after 20 minutes (status $st)"
}
wait_ready
for i in $(seq 1 90); do
  ready=$(o -q "len([n for n in x if n['status'] == 'READY'])" GET "\$P/kube/$KUBE/node")
  [ "$ready" -ge "$NODES" ] && [ "$(o -q "len([n for n in x if n['status'] != 'READY'])" GET "\$P/kube/$KUBE/nodepool")" = 0 ] && break
  [ $((i % 6)) = 0 ] && log "nodes ready: $ready of $NODES"; sleep 10
done
[ "${ready:-0}" -ge "$NODES" ] || die "the nodes of $RES are not ready after 15 minutes"
log "Kubernetes API allowed from $ALLOWED_CIDR"
IPS=$(echo "$CIDRS" | python3 -c 'import json,sys; print(json.dumps({"ips": sys.stdin.read().split()}))')
# the API refuses the change while the cluster or its node pool is still being updated: try again for a while
for i in $(seq 1 30); do o_ PUT "\$P/kube/$KUBE/ipRestrictions" "$IPS" >/dev/null 2>&1 && break; sleep 10; done
o PUT "\$P/kube/$KUBE/ipRestrictions" "$IPS" >/dev/null
sleep 10; wait_ready
log "cluster $RES ready"

step "kubeconfig"
KUBE_HOST=$(o -q 'x["url"]' GET "\$P/kube/$KUBE")
echo "${KUBE_HOST%%.*}" > "$OUT/.cluster-id"   # for mks-destroy.sh, should it run again after the cluster is gone
KC="$OUT/kubeconfig"
rm -f "$KC"
( umask 077; o -q 'x["content"]' POST "\$P/kube/$KUBE/kubeconfig" > "$KC" )
chmod 600 "$KC"
export KUBECONFIG="$KC"
for i in $(seq 1 30); do kubectl get nodes >/dev/null 2>&1 && break; sleep 10; done
kubectl wait node --all --for=condition=Ready --timeout=600s >/dev/null
kubectl get nodes | sed 's/^/  /'

step "StorageClasses dx-deploy-rwo (Cinder) and dx-deploy-rwx (NFS on a Cinder volume)"
kubectl apply -f - <<'EOT'
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: {name: dx-deploy-rwo, labels: {app: dx-installer}}
provisioner: cinder.csi.openstack.org
parameters: {type: high-speed, fsType: ext4}
reclaimPolicy: Delete
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
EOT
helm repo add nfs-ganesha https://kubernetes-sigs.github.io/nfs-ganesha-server-and-external-provisioner/ >/dev/null 2>&1 || true
helm repo update nfs-ganesha >/dev/null
# One NFS server (NFSv4.1) whose data lives on a Cinder volume of NFS_GB; every RWX volume is a folder of it.
helm upgrade --install dx-nfs nfs-ganesha/nfs-server-provisioner --version "$NFS_PROVISIONER_VERSION" -n dx-nfs --create-namespace \
  --set persistence.enabled=true --set persistence.storageClass=dx-deploy-rwo --set persistence.size="${NFS_GB}Gi" \
  --set storageClass.name=dx-deploy-rwx --set storageClass.defaultClass=false --set storageClass.reclaimPolicy=Delete \
  --set storageClass.allowVolumeExpansion=true --set 'storageClass.mountOptions={vers=4.1,hard,timeo=600,retrans=2}' \
  --set resources.requests.cpu=100m --set resources.requests.memory=256Mi \
  --wait --timeout 10m 2>&1 | sed -n -E 's/^(NAME|STATUS): /  \1: /p'

step "RWO and RWX test volumes"
kubectl delete pod sc-writer sc-reader --ignore-not-found --wait=true >/dev/null
kubectl delete pvc rwx-test rwo-test --ignore-not-found --wait=true >/dev/null
kubectl apply -f - <<'EOT'
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: rwx-test, namespace: default}
spec: {accessModes: [ReadWriteMany], storageClassName: dx-deploy-rwx, resources: {requests: {storage: 1Gi}}}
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
# a new NFS server keeps a grace period of about 90 s after it starts, in which the first writes wait
for i in $(seq 1 36); do kubectl exec sc-writer -- sh -c 'test -s /x/t && test -s /o/t' 2>/dev/null && break; sleep 5; done
kubectl exec sc-writer -- sh -c 'cat /x/t /o/t' | sed 's/^/  /'
for i in $(seq 1 12); do kubectl logs sc-reader 2>/dev/null | grep -q ok && break; sleep 5; done
kubectl logs sc-reader | grep -q ok && log "the RWX volume is shared by two pods"
kubectl delete pod sc-writer sc-reader --wait=true
kubectl delete pvc rwx-test rwo-test --wait=true

step "Traefik behind a public OVHcloud load balancer (IngressClass traefik)"
helm repo add traefik https://traefik.github.io/charts >/dev/null 2>&1 || true
helm repo update traefik >/dev/null
# 10 minute timeouts for large DAM uploads, as the Traefik of the instance and of install.sh. The load balancer is an
# OVHcloud Public Cloud Load Balancer (Octavia, size S) with a floating IP; MKS names it kube_service_<cluster>_traefik_traefik
# (<cluster> is the first label of the cluster's API host name), and so does mks-destroy.sh find it.
helm upgrade --install traefik traefik/traefik --version "$TRAEFIK_VERSION" -n traefik --create-namespace \
  --set ingressClass.enabled=true --set ingressClass.name=traefik --set ingressClass.isDefaultClass=false \
  --set providers.kubernetesIngress.publishedService.enabled=true \
  --set ports.web.transport.respondingTimeouts.readTimeout=600s --set ports.websecure.transport.respondingTimeouts.readTimeout=600s \
  --set service.annotations."loadbalancer\.ovhcloud\.com/flavor"=small \
  --wait --timeout 15m 2>&1 | tail -3 | sed 's/^/  /'
IP=""
for i in $(seq 1 60); do
  IP=$(kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  [ -n "$IP" ] && break; sleep 10
done
[ -n "$IP" ] || die "the load balancer has no public IP after 10 minutes"
code=""
for i in $(seq 1 30); do code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://$IP/" || true); [ "$code" = 404 ] && break; sleep 10; done
log "load balancer kube_service_${KUBE_HOST%%.*}_traefik_traefik, public IP $IP (Traefik answers HTTP ${code:-nothing} on /, as expected without routes)"
echo "::ip:: $IP"   # the page shows it at once (DNS record for the automatic DX installation, #96)

HOST="dx-demo.$IP.nip.io"
cat > "$OUT/README.txt" <<EOT
HCL DX Compose on OVHcloud Managed Kubernetes ($RES, region $REGION)
  nodes          : $NODES x $FLAVOR (node pool $RES)
  kubeconfig     : export KUBECONFIG=$KC   (Kubernetes API allowed from $ALLOWED_CIDR)
  DX host name   : $HOST  (nip.io resolves it to the load balancer IP $IP;
                   for a stable name, create a DNS A record to $IP)
  Ingress class  : traefik  ·  StorageClasses: dx-deploy-rwo (Cinder) / dx-deploy-rwx (NFS on Cinder)
It costs money while it exists. Delete everything with:
  NAME=$NAME OVH_PROJECT_ID=<project id> REGION=$REGION ./mks-destroy.sh
EOT
sed 's/^/  /' "$OUT/README.txt"
python3 - "$NAME" "$REGION" "$HOST" "$KC" "$IP" "$FLAVOR" "$NODES" <<'EOT'
import json, sys
n, r, h, kc, ip, t, c = sys.argv[1:]
print("::result:: " + json.dumps({"type": "mks", "name": n, "region": r, "dxHost": h, "ingress": "traefik", "loadBalancer": ip,
  "nodes": f"{c} x {t}", "scRwo": "dx-deploy-rwo", "scRwx": "dx-deploy-rwx", "platform": "kubernetes", "kubeconfig": kc}))
EOT
