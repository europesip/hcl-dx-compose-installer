#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Deletes the GKE cluster dx-installer-NAME of the project GCP_PROJECT and everything gke-create.sh made for it: first,
# inside the cluster, the Traefik load balancer and every persistent volume (Persistent Disks), so that nothing is left
# behind; then the cluster (its node pool, nodes and boot disks go with it); then anything still left: the load balancer
# pieces of the Traefik Service (by their name a<service uid>, or the recorded IP), the disks labelled
# dx-installer=NAME, the firewall rules of the VPC network dx-installer-NAME (made by GKE or by the scripts), its subnet
# and the network itself. Anything else in the project is never touched.
#
#   NAME=dx-compose-gke GCP_PROJECT=my-project REGION=europe-southwest1 ./gke-destroy.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need gcloud curl
check_name
whoami_gcp
# zone of the cluster dx-installer-NAME (wherever it is), or empty
cluster_zone(){ gl container clusters list --filter="name=$RES" --format='value(location)' | head -1; }
disks(){ gl compute disks list --filter="labels.$LABEL=$NAME" --format='csv[no-heading](name,zone.basename())'; }
LBN=""; [ -s "$OUT/.lb-name" ] && LBN=$(head -c 40 "$OUT/.lb-name")
LBIP=""; [ -s "$OUT/.lb-ip" ] && LBIP=$(head -c 20 "$OUT/.lb-ip")
[[ -z "$LBN" || "$LBN" =~ ^a[0-9a-f]{20,31}$ ]] || LBN=""
[[ -z "$LBIP" || "$LBIP" =~ ^[0-9.]+$ ]] || LBIP=""
# the load balancer pieces of the Traefik Service: GKE names them a<uid of the Service> (or they hold its IP)
lb_left(){
  local f=""
  [ -n "$LBN" ] && f="name=$LBN"
  [ -n "$LBIP" ] && f="${f:+$f OR }IPAddress=$LBIP"
  [ -z "$f" ] && return 0
  gl compute forwarding-rules list --filter="$f" --format='csv[no-heading](name,region.basename())'
  [ -z "$LBN" ] && return 0
  gl compute target-pools list --filter="name=$LBN" --format='csv[no-heading](name,region.basename())' | sed 's/^/tp:/'
  gl compute backend-services list --filter="name=$LBN" --format='csv[no-heading](name,region.basename())' | sed 's/^/bs:/'
}

Z=$(cluster_zone)
if [ -n "$Z" ]; then
  [ "$Z" = "$ZONE" ] || { log "the cluster is in $Z"; ZONE=$Z; }
  step "Load balancer and volumes of the cluster $RES"
  if command -v kubectl >/dev/null 2>&1 && [ "$(g container clusters describe "$RES" --zone "$ZONE" --format='value(status)')" = RUNNING ]; then
    allowed_cidrs
    # this machine must reach the Kubernetes API (its IP may have changed since the cluster was created)
    have=$(g container clusters describe "$RES" --zone "$ZONE" --format='value(masterAuthorizedNetworksConfig.cidrBlocks[].cidrBlock)' | tr ';' ',')
    case ",$have," in *",$MY_IP/32,"*) ;; *)
      gm container clusters update "$RES" --zone "$ZONE" --enable-master-authorized-networks --master-authorized-networks "${have:+$have,}$MY_IP/32" \
        && log "the Kubernetes API now also accepts $MY_IP (for this deletion)" || true;;
    esac
    KC="$GCLOUD_KC"; rm -f "$KC"
    ( umask 077; KUBECONFIG="$KC" g container clusters get-credentials "$RES" --zone "$ZONE" >/dev/null 2>&1 ) || true
    export KUBECONFIG="$KC"
    for i in $(seq 1 18); do kubectl get ns >/dev/null 2>&1 && break; sleep 10; done
    if kubectl get ns >/dev/null 2>&1; then
      # the names GKE gives the load balancer pieces of the Services of type LoadBalancer: a + the Service uid
      for u in $(kubectl get svc -A --field-selector spec.type=LoadBalancer -o jsonpath='{range .items[*]}{.metadata.uid}{"\n"}{end}'); do
        LBN="a$(echo "$u" | tr -d '-' | cut -c1-31)"; echo "$LBN" > "$OUT/.lb-name"
      done
      ip=$(kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null || true)
      [[ "$ip" =~ ^[0-9.]+$ ]] && { LBIP=$ip; echo "$ip" > "$OUT/.lb-ip"; }
      # Services of type LoadBalancer first (GKE deletes their load balancers), then the namespaces of the workloads
      # (their pods free the volumes) and every volume claim (the disks are deleted: reclaim policy Delete). The NFS
      # server goes last, once the claims on it are gone.
      kubectl delete svc -A --field-selector spec.type=LoadBalancer --wait=true --timeout=5m 2>/dev/null | sed 's/^/  /' || true
      for ns in $(kubectl get ns -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}' | grep -vxE 'default|kube-.*|gke-.*|gmp-.*|dx-nfs'); do
        kubectl delete ns "$ns" --wait=false >/dev/null 2>&1 && log "deleting the namespace $ns"
      done
      kubectl delete pod -n default --all --wait=false >/dev/null 2>&1 || true
      pds(){ kubectl get pv -o jsonpath='{range .items[*]}{.spec.csi.driver}{"\n"}{end}' 2>/dev/null | grep -c pd.csi || true; }
      for i in $(seq 1 30); do
        for ns in $(kubectl get pvc -A -o jsonpath='{range .items[*]}{.metadata.namespace}{"\n"}{end}' | sort -u | grep -vx dx-nfs); do
          kubectl delete pvc -n "$ns" --all --wait=false >/dev/null 2>&1 || true
        done
        [ "$(kubectl get pvc -A -o name 2>/dev/null | grep -vc '^$' || true)" -le 1 ] && break   # only the claim of the NFS server is left
        [ $((i % 6)) = 1 ] && log "waiting for the volume claims of the workloads to be deleted"; sleep 10
      done
      kubectl delete ns dx-nfs --wait=false >/dev/null 2>&1 || true
      kubectl delete pvc -n dx-nfs --all --wait=false >/dev/null 2>&1 || true
      for i in $(seq 1 30); do
        n=$(pds); [ "$n" = 0 ] && break
        [ $((i % 6)) = 1 ] && log "waiting for $n Persistent Disk volumes to be deleted"; sleep 10
      done
      log "Persistent Disk volumes left in the cluster: $(pds) (any left are deleted below, after the cluster)"
      for i in $(seq 1 30); do [ -z "$(lb_left)" ] && break; sleep 10; done
    else
      log "WARNING: the Kubernetes API is not reachable from here: the load balancer and the volumes are deleted below by name and label"
    fi
    rm -f "$KC" "$OUT/gke_gcloud_auth_plugin_cache"
  fi

  step "Deleting the cluster $RES (its nodes go with it, ~3-6 min)"
  gm container clusters delete "$RES" --zone "$ZONE" || log "WARNING: the deletion of the cluster reported an error: checking"
  for i in $(seq 1 90); do [ -z "$(cluster_zone)" ] && break; [ $((i % 6)) = 0 ] && log "the cluster is being deleted"; sleep 10; done
  [ -z "$(cluster_zone)" ] || die "the cluster $RES is still there after 15 minutes: run this script again"
  log "deleted the cluster $RES"
else
  step "Deleting the cluster $RES"
  log "no GKE cluster named $RES (cleaning what may be left)"
fi

step "Load balancer, disks, firewall rules and VPC network"
for x in $(lb_left); do
  n=${x%,*}; r=${x#*,}
  case "$n" in
    tp:*) gm compute target-pools delete "${n#tp:}" --region "$r" && log "deleted the target pool ${n#tp:}";;
    bs:*) gm compute backend-services delete "${n#bs:}" --region "$r" && log "deleted the backend service ${n#bs:}";;
    *) gm compute forwarding-rules delete "$n" --region "$r" && log "deleted the forwarding rule $n";;
  esac
done
# the health checks of the load balancers: a<service uid>, and k8s-<cluster id>-node, shared by the LoadBalancer
# Services of the cluster (the id is in the name of a firewall rule of our network, k8s-<cluster id>-node-http-hc)
for f in $(names compute firewall-rules list --filter="network~/networks/$RES\$"); do
  if [[ "$f" =~ ^k8s-([0-9a-f]{16})-node-http-hc$ ]]; then echo "${BASH_REMATCH[1]}" > "$OUT/.gke-cid"; fi
done
CID=""; [ -s "$OUT/.gke-cid" ] && CID=$(head -c 16 "$OUT/.gke-cid")
[[ "$CID" =~ ^[0-9a-f]{16}$ ]] || CID=""
hcs(){ local f=""; [ -n "$LBN" ] && f="name=$LBN"; [ -n "$CID" ] && f="${f:+$f OR }name=k8s-$CID-node"; [ -z "$f" ] || names compute http-health-checks list --filter="$f"; }
for h in $(hcs); do gm compute http-health-checks delete "$h" && log "deleted the health check $h"; done
# disks of the cluster that are still there (labelled dx-installer=NAME): free once the nodes are gone
for x in $(disks); do
  for i in $(seq 1 18); do gm compute disks delete "${x%,*}" --zone "${x#*,}" 2>/dev/null && { log "deleted the disk ${x%,*}"; break; }; sleep 10; done
done
drop_network

step "Checking that nothing is left"
left=""
[ -z "$(cluster_zone)" ] || left="$left cluster"
[ -z "$(lb_left)" ] || left="$left load-balancer"
[ -z "$(hcs)" ] || left="$left health-checks"
[ -z "$(disks)" ] || left="$left disks"
[ -z "$(names compute instances list --filter="name~^gke-$RES- OR labels.$LABEL=$NAME")" ] || left="$left instances"
[ -z "$(names compute firewall-rules list --filter="network~/networks/$RES\$")" ] || left="$left firewall-rules"
[ -z "$(names compute networks list --filter="name=$RES")" ] || left="$left network"
[ -z "$left" ] || die "still in $GCP_PROJECT, named $RES or labelled $LABEL=$NAME:$left (run this script again)"
rm -f "$OUT/.lb-name" "$OUT/.lb-ip" "$OUT/.gke-cid"
log "done: nothing named $RES or labelled $LABEL=$NAME is left in $GCP_PROJECT"
echo "::result:: {\"type\":\"gke\",\"name\":\"$NAME\",\"deleted\":true}"
