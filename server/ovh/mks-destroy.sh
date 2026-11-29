#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# Deletes the MKS cluster dx-installer-NAME of the Public Cloud project OVH_PROJECT_ID and everything mks-create.sh
# made for it: first, inside the cluster, the Traefik load balancer (and its floating IP) and every persistent volume
# (Cinder volumes), so that nothing is left behind; then the cluster (its node pool and nodes go with it), the gateway
# and the private network dx-installer-NAME. Everything is found by its exact name, or, for what the cluster itself
# created (load balancers kube_service_<cluster>_..., volumes ovh-managed-kubernetes-<cluster>-...), by the id of the
# cluster named dx-installer-NAME; nothing else is ever touched.
#
#   NAME=dx-compose-mks OVH_PROJECT_ID=<project id> REGION=DE1 ./mks-destroy.sh
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
need curl python3
check_name
whoami_ovh
R="\$P/region/$REGION"
KUBE=$(kube_named)
CID=""   # the id MKS puts in the names of what the cluster creates: the first label of the API host name
[ -n "$KUBE" ] && CID=$(o -q 'x["url"].split(".")[0]' GET "\$P/kube/$KUBE")
# a run interrupted after the cluster was deleted: the id mks-create.sh (or an earlier run) wrote in OUT
[ -z "$CID" ] && [ -s "$OUT/.cluster-id" ] && CID=$(head -c 16 "$OUT/.cluster-id")
[[ -z "$CID" || "$CID" =~ ^[a-z0-9]{4,12}$ ]] || die "unexpected API host name of the cluster $RES"
lb_named(){ [ -n "$CID" ] || return 0; o -q "[l['id'] for l in x if l['name'].startswith('kube_service_${CID}_')]" GET "$R/loadbalancing/loadbalancer"; }
volumes_left(){ [ -n "$CID" ] || return 0; o -q "[v['id'] for v in x if v['region'] == '$REGION' and v['name'].startswith('ovh-managed-kubernetes-${CID}-')]" GET '$P/volume'; }

[ -n "$CID" ] && echo "$CID" > "$OUT/.cluster-id"
if [ -n "$KUBE" ]; then
  step "Load balancer and volumes of the cluster $RES"
  FIPS=""; for l in $(lb_named); do FIPS="$FIPS $(o -q 'x["floatingIp"]["id"] if x.get("floatingIp") else None' GET "$R/loadbalancing/loadbalancer/$l")"; done
  if command -v kubectl >/dev/null 2>&1 && [ "$(o -q 'x["status"]' GET "\$P/kube/$KUBE")" = READY ]; then
    allowed_cidrs
    # this machine must reach the Kubernetes API (its IP may have changed since the cluster was created)
    o_ POST "\$P/kube/$KUBE/ipRestrictions" "{\"ips\":[\"$MY_IP/32\"]}" >/dev/null 2>&1 || true
    KC="$OUT/kubeconfig.destroy"; ( umask 077; o -q 'x["content"]' POST "\$P/kube/$KUBE/kubeconfig" > "$KC" )
    export KUBECONFIG="$KC"
    for i in $(seq 1 18); do kubectl get ns >/dev/null 2>&1 && break; sleep 10; done
    if kubectl get ns >/dev/null 2>&1; then
      # Services of type LoadBalancer first (the cloud controller deletes their load balancers and floating IPs), then
      # the namespaces of the workloads (their pods free the volumes) and every volume claim (Cinder deletes the
      # volumes: reclaim policy Delete). The NFS server goes last, once the claims on it are gone.
      kubectl delete svc -A --field-selector spec.type=LoadBalancer --wait=true --timeout=5m 2>/dev/null | sed 's/^/  /' || true
      for ns in $(kubectl get ns -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}' | grep -vxE 'default|kube-.*|dx-nfs'); do
        kubectl delete ns "$ns" --wait=false >/dev/null 2>&1 && log "deleting the namespace $ns"
      done
      kubectl delete pod -n default --all --wait=false >/dev/null 2>&1 || true
      cinder(){ kubectl get pv -o jsonpath='{range .items[*]}{.spec.csi.driver}{"\n"}{end}' 2>/dev/null | grep -c cinder || true; }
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
        n=$(cinder); [ "$n" = 0 ] && break
        [ $((i % 6)) = 1 ] && log "waiting for $n Cinder volumes to be deleted"; sleep 10
      done
      log "Cinder volumes left in the cluster: $(cinder) (any left are deleted below, after the cluster)"
      for i in $(seq 1 30); do [ -z "$(lb_named)" ] && break; sleep 10; done
    else
      log "WARNING: the Kubernetes API is not reachable from here: the load balancer and the volumes are deleted below by name, the volumes made by the cluster cannot be found"
    fi
    rm -f "$KC"
  fi

  step "Deleting the cluster $RES (its node pool and nodes go with it, ~5 min)"
  o DELETE "\$P/kube/$KUBE" >/dev/null
  for i in $(seq 1 90); do [ -z "$(kube_named)" ] && break; [ $((i % 6)) = 0 ] && log "the cluster is being deleted"; sleep 10; done
  [ -z "$(kube_named)" ] || die "the cluster $RES is still there after 15 minutes: run this script again"
  log "deleted the cluster $RES"
else
  step "Deleting the cluster $RES"
  log "no MKS cluster named $RES (cleaning what may be left)"
fi

step "Load balancer, volumes, gateway and private network"
for l in $(lb_named); do
  FIPS="${FIPS:-} $(o -q 'x["floatingIp"]["id"] if x.get("floatingIp") else None' GET "$R/loadbalancing/loadbalancer/$l")"
  o DELETE "$R/loadbalancing/loadbalancer/$l" >/dev/null && log "deleted a load balancer of the cluster"
  for i in $(seq 1 30); do [ -z "$(lb_named)" ] && break; sleep 10; done
done
# the floating IPs of those load balancers (by the ids recorded above), if the cloud controller did not delete them
for f in ${FIPS:-}; do
  o_ GET "$R/floatingip/$f" >/dev/null 2>&1 || continue
  for i in $(seq 1 12); do o_ DELETE "$R/floatingip/$f" >/dev/null 2>&1 && { log "deleted the floating IP of a load balancer"; break; }; sleep 10; done
done
# Cinder volumes of the cluster that are still there (e.g. its API was not reachable): free once the nodes are gone
for v in $(volumes_left); do
  for i in $(seq 1 18); do o_ DELETE "\$P/volume/$v" >/dev/null 2>&1 && { log "deleted a volume of the cluster"; break; }; sleep 10; done
done
for g in $(o -q "[g['id'] for g in x if g['name'] == '$RES']" GET "$R/gateway"); do
  o DELETE "$R/gateway/$g" >/dev/null && log "deleting the gateway $RES"
  for i in $(seq 1 30); do [ -z "$(o -q "[g['id'] for g in x if g['name'] == '$RES']" GET "$R/gateway")" ] && break; sleep 10; done
done
for n in $(o -q "[n['id'] for n in x if n['name'] == '$RES']" GET "$R/network"); do
  for i in $(seq 1 12); do o_ DELETE "$R/network/$n" >/dev/null 2>&1 && { log "deleted the private network $RES"; break; }; sleep 10; done
done

step "Checking that nothing is left"
left=""
[ -z "$(kube_named)" ] || left="$left cluster"
[ -z "$(lb_named)" ] || left="$left load-balancer"
[ -z "$(volumes_left)" ] || left="$left volumes"
[ -z "$(o -q "[g['id'] for g in x if g['name'] == '$RES']" GET "$R/gateway")" ] || left="$left gateway"
[ -z "$(o -q "[n['id'] for n in x if n['name'] == '$RES']" GET "$R/network")" ] || left="$left private-network"
[ -z "$(o -q "[i['id'] for i in x if i['name'].startswith('$RES-')]" GET "\$P/instance?region=$REGION")" ] || left="$left nodes"
[ -z "$left" ] || die "still in the project, named $RES:$left (run this script again)"
rm -f "$OUT/.cluster-id"
log "done: nothing named $RES is left in the project"
echo "::result:: {\"type\":\"mks\",\"name\":\"$NAME\",\"deleted\":true}"
