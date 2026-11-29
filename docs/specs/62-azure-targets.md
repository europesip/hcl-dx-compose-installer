# Azure targets: a VM with k3s and AKS, like EC2 and EKS

Issue: #62 · Status: Implemented · Release: 2.15.0

## Summary
Add Microsoft Azure as an infrastructure target next to AWS: **Azure VM (k3s)**, one virtual machine with k3s, Longhorn
and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx` (like EC2), and **Azure AKS**, a managed cluster with Azure
Disk (RWO) and Azure Files (RWX) StorageClasses and a public load balancer (like EKS). Each one has a create and a
destroy script, a job in the Node server with the same live log as AWS, a section in the page and docs in English and
Spanish.

## Current behaviour
`server/index.mjs` runs `server/aws/{ec2,eks,rosa}-{create,destroy}.sh` as jobs (SSE log, `::step::` / `::result::`
protocol, kubeconfig and SSH key downloads, credentials only in the process environment). The page
(`src/aws-view.jsx`, `src/aws.js`) asks for the AWS keys, estimates the price and follows the job. There is no Azure.

## Specification
- Scripts in `server/azure/`: `lib.sh`, `vm-create.sh`, `vm-userdata.sh`, `vm-destroy.sh`, `aks-create.sh`,
  `aks-destroy.sh`, same output protocol as AWS, usable from a terminal with `az login`.
- Everything goes into **one resource group that already exists** (`RESOURCE_GROUP`); no resource group is created or
  deleted by the scripts (least privilege: Contributor on that group). Every resource carries the tag
  `dx-installer=<NAME>`; destroy finds the resources by that tag.
- Sign-in: a service principal (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`) or the Azure CLI login
  that exists; `AZURE_SUBSCRIPTION_ID` optional. In the page: the service principal, or the server's own `az login`
  only when the server runs with `AZURE_CLI_LOGIN=true` (off by default). The secret is never stored by the installer:
  the Azure CLI keeps the job's sign-in in its own `AZURE_CONFIG_DIR`, deleted when the job ends; it is masked in the log.
- VM: Standard_D16s_v7 by default, Ubuntu 24.04, 200 GB Premium SSD, its own virtual network (`10.100.0.0/16`), an NSG
  that allows 22/6443 only from the browser IP(s) and the installer's egress IP and 80/443 from the Internet, a static
  public IP; cloud-init installs k3s (its Traefik), Helm, Longhorn and the two classes and runs an RWX test; the
  kubeconfig points to the public IP (in the API certificate) and works from outside.
- AKS: free tier, 2 × Standard_D8s_v7, Azure CNI overlay, an explicit node resource group
  (`<resource-group>-<name>-nodes`), API authorized IP ranges = the same IPs, admin kubeconfig; classes `dx-deploy-rwo`
  (Azure Disk Premium, WaitForFirstConsumer) and `dx-deploy-rwx` (Azure Files NFS Premium, at least 100 GiB per share),
  RWO + RWX test, Traefik 42.4.3 behind a public Azure load balancer (TCP health probes). Re-running on a cluster it
  created finishes the setup.
- Server: kinds `azure-vm` and `aks`, `POST /api/azure/check` (subscription, resource group and its location),
  `GET /api/azure/scripts.zip`, `/api/info` returns `azure` and `azureCli`; `AZURE_ENABLED=false` hides it all.
  Chart value `azure.enabled` (default `true`); the NetworkPolicy allows egress when AWS or Azure is enabled.
- Page: *Create an environment* › *In the cloud: Azure* (view `env-azure`), the two options with a price estimate
  (West Europe, pay as you go), sign-in card, settings, live job panel, result card with downloads and deletion, and
  *delete an existing environment*. State `envSource: "azure"`, `azureKind: "vm" | "aks"` (headless enum too).
- Image: the Azure CLI, pinned (`AZURE_CLI_VERSION`, Microsoft package repository).

## Acceptance criteria
- [x] VM: created from the page and from the script, kubeconfig works from outside, destroy leaves nothing in the group.
- [x] AKS: created from the page and from the script, Azure Disk + Azure Files volumes bind and are shared, the load
  balancer gets a public IP, destroy deletes the cluster and its node resource group.
- [x] Docs EN/ES (`docs/azure.md`, `docs/azure.es.md`), CHANGELOG, README.
- [x] Real test in West Europe, documented in the PR.
- [ ] DX installed on the Azure environments: not run in this change (no HCL registry credential available for the
  test); the environments are the same as the EC2 / EKS ones that the installation is tested on.

## Out of scope
Creating the service principal or role assignments, private AKS clusters, Azure DNS records, other clouds.

## Test plan
`npm test`, `npm run build`, golden test unchanged (the engine is not touched), `helm lint` and the renders of CI,
real runs in West Europe: scripts and page, create, verify, destroy, `az resource list -g <group>` empty.
