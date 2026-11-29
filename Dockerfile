# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
# DX Installer Wizard: the React page and a small Node server, with the tools that create the
# AWS, Azure, OVHcloud and Google Cloud environments (aws, eksctl, rosa, oc, az, python3 for the OVHcloud API, gcloud with
# gke-gcloud-auth-plugin, kubectl, helm, ssh), and the
# headless CLI (bin/dx-installer.mjs).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim
ARG TARGETARCH
ARG VERSION=dev
ARG AWS_CLI_VERSION=2.38.2
ARG EKSCTL_VERSION=0.231.0
ARG ROSA_VERSION=1.2.66
ARG OC_VERSION=4.19.50
ARG KUBECTL_VERSION=v1.35.5
ARG HELM_VERSION=v4.3.1
ARG AZURE_CLI_VERSION=2.93.0
ARG GCLOUD_VERSION=594.0.1
LABEL org.opencontainers.image.title="DX Installer Wizard" \
      org.opencontainers.image.description="Web installer for HCL DX Compose: from the environment (your cluster, a PC, AWS, Azure, OVHcloud or Google Cloud) to a ready-to-run installation" \
      org.opencontainers.image.source="https://github.com/europesip/hcl-dx-compose-installer" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${VERSION}"
# The Azure CLI comes from the Microsoft package repository (it brings its own Python), pinned to AZURE_CLI_VERSION.
# The Google Cloud CLI is the versioned archive of Google, slimmed: the system python3 instead of its bundled Python,
# without bq and gsutil, plus gke-gcloud-auth-plugin (kubectl needs it for the gcloud credentials of GKE).
RUN set -eux; \
    apt-get update; apt-get install -y --no-install-recommends ca-certificates curl unzip openssh-client python3 libnss-wrapper openssl; \
    ln -s "$(find /usr/lib -name libnss_wrapper.so | head -1)" /usr/local/lib/libnss_wrapper.so; \
    a=$([ "$TARGETARCH" = arm64 ] && echo aarch64 || echo x86_64); g=$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo amd64); \
    cd /tmp; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 -o aws.zip "https://awscli.amazonaws.com/awscli-exe-linux-$a-$AWS_CLI_VERSION.zip"; unzip -q aws.zip; ./aws/install -b /usr/local/bin; rm -rf aws aws.zip; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 "https://github.com/eksctl-io/eksctl/releases/download/v$EKSCTL_VERSION/eksctl_Linux_$g.tar.gz" | tar xz -C /usr/local/bin eksctl; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 -o rosa.zip "https://github.com/openshift/rosa/releases/download/v$ROSA_VERSION/rosa_linux_$g.zip"; unzip -q rosa.zip rosa -d /usr/local/bin; rm rosa.zip; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 "https://mirror.openshift.com/pub/openshift-v4/$a/clients/ocp/$OC_VERSION/openshift-client-linux.tar.gz" | tar xz -C /usr/local/bin oc; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 -o /usr/local/bin/kubectl "https://dl.k8s.io/release/$KUBECTL_VERSION/bin/linux/$g/kubectl"; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 "https://get.helm.sh/helm-$HELM_VERSION-linux-$g.tar.gz" | tar xz --strip-components=1 -C /usr/local/bin "linux-$g/helm"; \
    chmod 755 /usr/local/bin/*; \
    install -d -m 755 /etc/apt/keyrings; \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 -o /etc/apt/keyrings/microsoft.asc https://packages.microsoft.com/keys/microsoft.asc; \
    echo "deb [arch=$g signed-by=/etc/apt/keyrings/microsoft.asc] https://packages.microsoft.com/repos/azure-cli/ bookworm main" > /etc/apt/sources.list.d/azure-cli.list; \
    apt-get update; apt-get install -y --no-install-recommends "azure-cli=$AZURE_CLI_VERSION-1~bookworm"; \
    ga=$([ "$TARGETARCH" = arm64 ] && echo arm || echo x86_64); \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 15 "https://dl.google.com/dl/cloudsdk/channels/rapid/downloads/google-cloud-cli-$GCLOUD_VERSION-linux-$ga.tar.gz" | tar xz -C /opt; \
    export CLOUDSDK_PYTHON=/usr/bin/python3 CLOUDSDK_CONFIG=/tmp/gcloud-build; \
    /opt/google-cloud-sdk/bin/gcloud components install gke-gcloud-auth-plugin --quiet; \
    /opt/google-cloud-sdk/bin/gcloud components remove bq gsutil --quiet; \
    rm -rf /opt/google-cloud-sdk/platform/bundledpythonunix /opt/google-cloud-sdk/.install/.backup /opt/google-cloud-sdk/.install/.download /tmp/gcloud-build; \
    find /opt/google-cloud-sdk -name __pycache__ -prune -exec rm -rf {} +; \
    ln -s /opt/google-cloud-sdk/bin/gcloud /opt/google-cloud-sdk/bin/gke-gcloud-auth-plugin /usr/local/bin/; \
    apt-get purge -y unzip; apt-get autoremove -y; rm -rf /var/lib/apt/lists/* /usr/local/aws-cli/v2/*/dist/awscli/examples; \
    aws --version; eksctl version; rosa version; oc version --client; kubectl version --client; helm version --short; \
    az version --output tsv --query '"azure-cli"'; gcloud version; gke-gcloud-auth-plugin --version
WORKDIR /app
COPY package.json ./
# the engine and the headless CLI (#23, #32): "node bin/dx-installer.mjs generate ...", e.g. in a Job that installs a
# basic test portal (the image also has kubectl, helm, curl and openssl to run the generated install.sh)
COPY src ./src
COPY bin ./bin
COPY server ./server
COPY --from=build /app/dist ./dist
ENV NODE_ENV=production PORT=8080 HOME=/tmp USER=installer WORK_DIR=/tmp/dx-installer APP_VERSION=${VERSION} \
    CLOUDSDK_PYTHON=/usr/bin/python3 CLOUDSDK_CORE_DISABLE_USAGE_REPORTING=true CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK=true
USER 1000
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
