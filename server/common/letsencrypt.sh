#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# A Let's Encrypt certificate for the DX host name, after the automatic installation (#96): cert-manager (if the cluster
# has none), a ClusterIssuer with the HTTP-01 challenge through the Ingress controller, a Certificate for DX_HOST in the
# DX namespace (Secret dx-tls-public), and the DX route switched to it once it is Ready. Until then DX keeps its
# self-signed certificate, so a failure here never breaks the portal.
#
#   KUBECONFIG=... DX_HOST=dx.example.com DX_NS=digital-experience DX_RELEASE=dx-deployment ACME_EMAIL=me@example.com \
#   INGRESS_CLASS=traefik ./letsencrypt.sh
set -Eeuo pipefail
: "${DX_HOST:?}" "${DX_NS:?}" "${DX_RELEASE:=dx-deployment}" "${ACME_EMAIL:?}" "${INGRESS_CLASS:=traefik}"
: "${CERT_MANAGER_VERSION:=v1.20.5}" "${ACME_SERVER:=https://acme-v02.api.letsencrypt.org/directory}"
step(){ echo "::step:: $*"; }
log(){ echo "  $*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
[[ "$DX_HOST" =~ ^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$ ]] || die "invalid DX_HOST"
[[ "$ACME_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$ ]] || die "invalid ACME_EMAIL"

step "Let's Encrypt certificate for $DX_HOST"
if kubectl get crd certificates.cert-manager.io >/dev/null 2>&1; then
  log "cert-manager is already installed: using it"
else
  log "installing cert-manager $CERT_MANAGER_VERSION"
  helm upgrade --install cert-manager cert-manager --repo https://charts.jetstack.io --version "$CERT_MANAGER_VERSION" \
    -n cert-manager --create-namespace --set crds.enabled=true --wait --timeout 10m 2>&1 | sed 's/^/  /' | tail -3
fi
kubectl apply -f - <<YAML >/dev/null
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata: {name: dx-installer-letsencrypt, labels: {app: dx-installer}}
spec:
  acme:
    server: $ACME_SERVER
    email: $ACME_EMAIL
    privateKeySecretRef: {name: dx-installer-letsencrypt-account}
    solvers: [{http01: {ingress: {ingressClassName: $INGRESS_CLASS}}}]
---
apiVersion: cert-manager.io/v1
kind: Certificate
metadata: {name: dx-tls-public, namespace: $DX_NS, labels: {app: dx-installer}}
spec:
  secretName: dx-tls-public
  dnsNames: ["$DX_HOST"]
  issuerRef: {kind: ClusterIssuer, name: dx-installer-letsencrypt}
YAML
log "ClusterIssuer dx-installer-letsencrypt (HTTP-01 through $INGRESS_CLASS) · Certificate dx-tls-public"
for i in $(seq 1 60); do
  [ "$(kubectl -n "$DX_NS" get certificate dx-tls-public -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null)" = True ] && break
  sleep 10
done
if [ "$(kubectl -n "$DX_NS" get certificate dx-tls-public -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}')" != True ]; then
  kubectl -n "$DX_NS" describe certificate dx-tls-public 2>/dev/null | tail -8 | sed 's/^/  /'
  die "the certificate is not Ready after 10 minutes (does $DX_HOST resolve to the cluster, and is port 80 open?): DX keeps its self-signed certificate"
fi
log "certificate Ready, valid until $(kubectl -n "$DX_NS" get certificate dx-tls-public -o jsonpath='{.status.notAfter}')"
# the DX route: the Traefik IngressRoute, or the standard Ingress
if kubectl -n "$DX_NS" get ingressroute "$DX_RELEASE-ingress" >/dev/null 2>&1; then
  kubectl -n "$DX_NS" patch ingressroute "$DX_RELEASE-ingress" --type merge -p '{"spec":{"tls":{"secretName":"dx-tls-public"}}}' >/dev/null
  log "IngressRoute $DX_RELEASE-ingress now serves dx-tls-public"
elif kubectl -n "$DX_NS" get ingress "$DX_RELEASE-ingress" >/dev/null 2>&1; then
  kubectl -n "$DX_NS" patch ingress "$DX_RELEASE-ingress" --type json -p '[{"op":"replace","path":"/spec/tls/0/secretName","value":"dx-tls-public"}]' >/dev/null
  log "Ingress $DX_RELEASE-ingress now serves dx-tls-public"
else
  die "no IngressRoute or Ingress $DX_RELEASE-ingress in $DX_NS: point your route to the Secret dx-tls-public by hand"
fi
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$DX_HOST/wps/portal" || true)
log "https://$DX_HOST/wps/portal answers HTTP ${code:-nothing} with the public certificate"
