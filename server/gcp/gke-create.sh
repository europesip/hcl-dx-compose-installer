#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Creates a Google Kubernetes Engine (GKE Standard) cluster ready for the HCL DX Compose installation (the Google
# Cloud counterpart of ../aws/eks-create.sh and ../azure/aks-create.sh):
#   - a zonal cluster dx-installer-NAME with NODES x MACHINE_TYPE nodes, in a VPC network of its own (VPC-native);
#   - Persistent Disk CSI -> StorageClass dx-deploy-rwo (pd-balanced, ReadWriteOnce);
#   - an NFS server inside the cluster on one pd-balanced disk -> StorageClass dx-deploy-rwx (ReadWriteMany: Filestore,
#     the managed NFS of Google Cloud, starts at 1 TiB);
#   - Traefik behind a public Google Cloud load balancer (IngressClass traefik);
#   - the Kubernetes API only reachable from ALLOWED_CIDR and the public IP of the machine that runs this script
#     (master authorized networks);
#   - a kubeconfig of its own, with the token of a cluster-admin service account: it needs neither gcloud nor its
#     gke-gcloud-auth-plugin.
# The cluster, its nodes and its disks carry the label dx-installer=NAME; gke-destroy.sh deletes all of it.
#
#   NAME=dx-compose-gke GCP_PROJECT=my-project REGION=europe-southwest1 ./gke-create.sh
#
# It costs money while it exists (nodes, disks, load balancer, cluster fee): delete it with gke-destroy.sh.
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
: "${MACHINE_TYPE:=${NODE_TYPE:-${INSTANCE_TYPE:-n2-standard-8}}}"
: "${NODES:=2}"
: "${NODE_DISK_GB:=100}"
: "${NODE_DISK_TYPE:=pd-balanced}"
: "${NFS_GB:=150}"                       # the pd-balanced disk behind the RWX StorageClass
: "${K8S_VERSION:=}"                     # empty: the default version of GKE (regular release channel)
: "${SUBNET_CIDR:=10.100.0.0/20}"
: "${TRAEFIK_VERSION:=42.4.3}"           # Traefik chart (Traefik v3.7.20), the same as install.sh (src/ingress.js)
: "${NFS_PROVISIONER_VERSION:=1.8.0}"    # kubernetes-sigs nfs-ganesha-server-and-external-provisioner (nfs-provisioner v4.0.8)
[[ "$MACHINE_TYPE" =~ ^[a-z][a-z0-9]{1,5}-[a-z]+-[0-9]{1,3}$ ]] || die "invalid MACHINE_TYPE: $MACHINE_TYPE"
[[ "$NODES" =~ ^[1-9][0-9]?$ ]] || die "invalid NODES: $NODES"
[[ -z "$K8S_VERSION" || "$K8S_VERSION" =~ ^1\.[0-9]{2}(\.[0-9a-z.-]+)?$ ]] || die "invalid K8S_VERSION: $K8S_VERSION"
need gcloud kubectl helm curl python3
check_name
whoami_gcp
[ ${#RES} -le 40 ] || die "the cluster name $RES is longer than 40 characters (GKE's limit): use a NAME of at most 27"
allowed_cidrs

step "Checking that the cluster $RES does not exist yet"
RESUME=""
if lab=$(g container clusters describe "$RES" --zone "$ZONE" --format="value(resourceLabels.$LABEL)" 2>/dev/null); then
  # a cluster made by this script whose setup stopped half way (e.g. a network error): run the rest of the setup again
  [ "$lab" = "$NAME" ] || die "a GKE cluster $RES already exists in $ZONE: delete it first (gke-destroy.sh) or use another NAME"
  RESUME=1; log "the cluster $RES (label $LABEL=$NAME) already exists: finishing its setup"
elif [ -n "$(names container clusters list --filter="name=$RES")" ]; then
  die "a GKE cluster $RES already exists in another location of $GCP_PROJECT: delete it first or use another NAME"
fi
g container get-server-config --zone "$ZONE" --format='value(defaultClusterVersion)' >/dev/null 2>&1 \
  || die "the Kubernetes Engine API is not enabled in $GCP_PROJECT (gcloud services enable container.googleapis.com)"

step "Creating the GKE cluster ($NODES x $MACHINE_TYPE in $ZONE, ~6-10 min)"
log "Kubernetes API allowed from $ALLOWED_CIDR"
make_network "$SUBNET_CIDR"
if [ -z "$RESUME" ]; then
  # (gcloud writes its credentials into $KUBECONFIG, the private file of lib.sh; only its errors are shown)
  g container clusters create "$RES" --zone "$ZONE" ${K8S_VERSION:+--cluster-version "$K8S_VERSION"} \
    --release-channel regular --network "$RES" --subnetwork "$RES" --enable-ip-alias \
    --num-nodes "$NODES" --machine-type "$MACHINE_TYPE" --disk-type "$NODE_DISK_TYPE" --disk-size "$NODE_DISK_GB" \
    --image-type COS_CONTAINERD --enable-shielded-nodes --shielded-secure-boot --shielded-integrity-monitoring --tags "$RES" \
    --labels "$LABEL=$NAME" --node-labels app=dx-installer \
    --enable-master-authorized-networks --master-authorized-networks "$ALLOWED_CIDR" \
    --addons GcePersistentDiskCsiDriver --no-enable-basic-auth --no-issue-client-certificate 2>&1 \
    | grep -E '^ERROR' | sed 's/^/  /' || true
  g container clusters describe "$RES" --zone "$ZONE" --format='value(status)' 2>/dev/null | grep -qx RUNNING || die "the cluster $RES was not created (see above)"
else
  g container clusters update "$RES" --zone "$ZONE" --enable-master-authorized-networks --master-authorized-networks "$ALLOWED_CIDR" >/dev/null 2>&1
fi
log "cluster $RES ready"

step "kubeconfig"
KC="$OUT/kubeconfig"
TMPKC="$GCLOUD_KC"
rm -f "$TMPKC"
# gcloud's own kubeconfig (it calls gke-gcloud-auth-plugin) only to create the cluster-admin service account; the
# kubeconfig handed out holds that account's token, so kubectl needs no Google Cloud tool to use it
( umask 077; KUBECONFIG="$TMPKC" g container clusters get-credentials "$RES" --zone "$ZONE" >/dev/null 2>&1 ) \
  || die "cannot read the credentials of the cluster (is gke-gcloud-auth-plugin installed?)"
KUBECONFIG="$TMPKC" kubectl apply -f - >/dev/null <<'EOT'
apiVersion: v1
kind: ServiceAccount
metadata: {name: dx-installer-admin, namespace: kube-system, labels: {app: dx-installer}}
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata: {name: dx-installer-admin, labels: {app: dx-installer}}
roleRef: {apiGroup: rbac.authorization.k8s.io, kind: ClusterRole, name: cluster-admin}
subjects: [{kind: ServiceAccount, name: dx-installer-admin, namespace: kube-system}]
---
apiVersion: v1
kind: Secret
metadata: {name: dx-installer-admin-token, namespace: kube-system, labels: {app: dx-installer}, annotations: {kubernetes.io/service-account.name: dx-installer-admin}}
type: kubernetes.io/service-account-token
EOT
TOKEN=""
for i in $(seq 1 30); do
  TOKEN=$(KUBECONFIG="$TMPKC" kubectl -n kube-system get secret dx-installer-admin-token -o jsonpath='{.data.token}' 2>/dev/null | base64 -d)
  [ -n "$TOKEN" ] && break; sleep 2
done
[ -n "$TOKEN" ] || die "the token of the service account dx-installer-admin was not created"
rm -f "$TMPKC" "$OUT/gke_gcloud_auth_plugin_cache"   # the plugin caches a Google access token next to the kubeconfig
read -r ENDPOINT CA < <(g container clusters describe "$RES" --zone "$ZONE" --format='value(endpoint,masterAuth.clusterCaCertificate)')
( umask 077; cat > "$KC" <<EOT
apiVersion: v1
kind: Config
clusters:
- name: $RES
  cluster: {server: "https://$ENDPOINT", certificate-authority-data: $CA}
users:
- name: dx-installer-admin
  user: {token: $TOKEN}
contexts:
- name: $NAME
  context: {cluster: $RES, user: dx-installer-admin}
current-context: $NAME
EOT
)
export KUBECONFIG="$KC"
kubectl wait node --all --for=condition=Ready --timeout=600s >/dev/null
kubectl get nodes | sed 's/^/  /'

step "StorageClasses dx-deploy-rwo (Persistent Disk) and dx-deploy-rwx (NFS on a Persistent Disk)"
kubectl apply -f - <<EOT
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: {name: dx-deploy-rwo, labels: {app: dx-installer}}
provisioner: pd.csi.storage.gke.io
# the label lets gke-destroy.sh find (and delete) any disk the cluster leaves behind
parameters: {type: pd-balanced, csi.storage.k8s.io/fstype: ext4, labels: "$LABEL=$NAME"}
reclaimPolicy: Delete
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
EOT
helm repo add nfs-ganesha https://kubernetes-sigs.github.io/nfs-ganesha-server-and-external-provisioner/ >/dev/null 2>&1 || true
helm repo update nfs-ganesha >/dev/null
# One NFS server (NFSv4.1) whose data lives on a Persistent Disk of NFS_GB; every RWX volume is a folder of it.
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

step "Traefik behind a public Google Cloud load balancer (IngressClass traefik)"
helm repo add traefik https://traefik.github.io/charts >/dev/null 2>&1 || true
helm repo update traefik >/dev/null
# 10 minute timeouts for large DAM uploads, as the Traefik of the VM and of install.sh
helm upgrade --install traefik traefik/traefik --version "$TRAEFIK_VERSION" -n traefik --create-namespace \
  --set ingressClass.enabled=true --set ingressClass.name=traefik --set ingressClass.isDefaultClass=false \
  --set providers.kubernetesIngress.publishedService.enabled=true \
  --set ports.web.transport.respondingTimeouts.readTimeout=600s --set ports.websecure.transport.respondingTimeouts.readTimeout=600s \
  --wait --timeout 10m 2>&1 | tail -3 | sed 's/^/  /'
IP=""
for i in $(seq 1 60); do
  IP=$(kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  [ -n "$IP" ] && break; sleep 10
done
[ -n "$IP" ] || die "the load balancer has no public IP after 10 minutes"
# gke-destroy.sh finds the load balancer pieces left behind by this IP and by their name (a + the uid of the Service)
echo "$IP" > "$OUT/.lb-ip"
echo "a$(kubectl -n traefik get svc traefik -o jsonpath='{.metadata.uid}' | tr -d '-' | cut -c1-31)" > "$OUT/.lb-name"
code=""
for i in $(seq 1 30); do code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://$IP/" || true); [ "$code" = 404 ] && break; sleep 10; done
log "load balancer public IP $IP (Traefik answers HTTP ${code:-nothing} on /, as expected without routes)"
echo "::ip:: $IP"   # the page shows it at once (DNS record for the automatic DX installation, #96)

HOST="dx-demo.$IP.nip.io"
cat > "$OUT/README.txt" <<EOT
HCL DX Compose on Google Kubernetes Engine ($RES, project $GCP_PROJECT, $ZONE)
  nodes          : $NODES x $MACHINE_TYPE
  kubeconfig     : export KUBECONFIG=$KC   (Kubernetes API allowed from $ALLOWED_CIDR)
  DX host name   : $HOST  (nip.io resolves it to the load balancer IP $IP;
                   for a stable name, create a DNS A record to $IP)
  Ingress class  : traefik  ·  StorageClasses: dx-deploy-rwo (Persistent Disk) / dx-deploy-rwx (NFS on a Persistent Disk)
It costs money while it exists. Delete everything with:
  NAME=$NAME GCP_PROJECT=$GCP_PROJECT REGION=$REGION ./gke-destroy.sh
EOT
sed 's/^/  /' "$OUT/README.txt"
python3 - "$NAME" "$REGION" "$ZONE" "$GCP_PROJECT" "$HOST" "$KC" "$IP" "$MACHINE_TYPE" "$NODES" <<'EOT'
import json, sys
n, r, z, p, h, kc, ip, t, c = sys.argv[1:]
print("::result:: " + json.dumps({"type": "gke", "name": n, "region": r, "zone": z, "project": p, "dxHost": h,
  "ingress": "traefik", "loadBalancer": ip, "nodes": f"{c} x {t}", "scRwo": "dx-deploy-rwo", "scRwx": "dx-deploy-rwx",
  "platform": "kubernetes", "kubeconfig": kc}))
EOT
