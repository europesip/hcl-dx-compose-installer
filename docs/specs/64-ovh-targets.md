# OVHcloud targets: a Public Cloud instance with k3s and Managed Kubernetes (MKS)

Issue: #64 · Status: Implemented · Release: 2.16.0

## Summary
Add OVHcloud Public Cloud as an infrastructure target next to AWS and Azure: **OVHcloud instance (k3s)**, one Public
Cloud instance with k3s, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx` (like EC2 and the Azure VM),
and **OVHcloud Managed Kubernetes (MKS)**, a managed cluster with Cinder block storage (RWO), an NFS server on Cinder
(RWX) and a public load balancer (like EKS and AKS). Each one has a create and a destroy script, a job in the Node
server with the same live log as AWS and Azure, a section in the page and docs in English and Spanish.

## Current behaviour
`server/index.mjs` runs the AWS (`server/aws`) and Azure (`server/azure`) scripts as jobs (SSE log, `::step::` /
`::result::` protocol, kubeconfig and SSH key downloads, credentials only in the process environment). There is no
OVHcloud.

## Specification
- Scripts in `server/ovh/`: `lib.sh`, `ovh.py`, `instance-create.sh`, `instance-userdata.sh`, `instance-destroy.sh`,
  `mks-create.sh`, `mks-destroy.sh`, same output protocol, usable from a terminal with `~/.ovh.conf`.
- **API client without an SDK:** `ovh.py` signs the OVHcloud API calls with the Python standard library (python3 is
  already in the image: no new tool, no OpenStack CLI). It also calls the OpenStack APIs of the project with a token.
- **One Public Cloud project, names instead of tags.** OVHcloud has no resource groups or tags on every resource, so
  everything the scripts create is named `dx-installer-<NAME>` (instance, SSH key, security group, private network,
  subnet, gateway, MKS cluster, node pool, so its nodes are `dx-installer-<NAME>-node-…`). What the MKS cluster creates
  by itself carries the cluster's id (first label of its API host name): the load balancer
  `kube_service_<id>_traefik_traefik` (the MKS cloud controller ignores the name annotation) and the Cinder volumes
  `ovh-managed-kubernetes-<id>-pvc-…`. Destroy selects by those names only, the id taken from the cluster named
  `dx-installer-<NAME>`; nothing else in the project is ever touched.
- **Credentials:** an API application key, application secret and consumer key (restricted to
  `/cloud/project/<id>/*` with GET/POST/PUT/DELETE is enough), endpoint `ovh-eu` / `ovh-ca` / `ovh-us`, and the
  project id. In the page they go only to the job's process environment, are masked in the log (the project id too)
  and never stored. The server's own `~/.ovh.conf` (or `OVH_CONF`) only when it runs with `OVH_CONF_LOGIN=true`.
- **Security group of the instance:** the OVHcloud API has no security groups, so the scripts create a temporary
  OpenStack user of the project (`POST /user`, description `dx-installer-<NAME>`, roles `network_operator` and
  `network_security_operator`), use its token for the Neutron API and delete it when the script exits (trap, also on
  errors and cancel). The group allows 22/6443 from the browser IP(s) plus the installer's egress IP, 80/443 from
  everyone, and replaces the default group on the instance's port.
- **Instance:** b3-64 by default (16 vCPU, 64 GB, 400 GB NVMe, public IPv4 on Ext-Net), Ubuntu 24.04, cloud-init
  installs k3s with the instance IP in the API certificate, Helm, Longhorn, the two classes and runs an RWX test; the
  kubeconfig works from outside.
- **MKS:** free plan, Kubernetes 1.35, a private network (vRack, a free VLAN) with subnet `10.100.0.0/24` and a gateway
  S (the load balancer needs it for its floating IP), one node pool of 2 × b3-32, API IP restrictions = the same IPs;
  classes `dx-deploy-rwo` (Cinder CSI, high-speed, WaitForFirstConsumer) and `dx-deploy-rwx` (the kubernetes-sigs
  nfs-ganesha server provisioner 1.8.0, NFSv4.1, its data on a 200 GB Cinder volume), RWO + RWX test, Traefik 42.4.3
  behind an OVHcloud Public Cloud Load Balancer (Octavia, size S). Re-running on a cluster it created finishes the
  setup. Destroy deletes the LoadBalancer services and every PVC inside the cluster first (so the cloud controller and
  Cinder delete the load balancer, its floating IP and the volumes), then the cluster, the gateway and the network.
- Server: kinds `ovh-instance` and `mks`, `POST /api/ovh/check` (project name, regions of the project and MKS
  regions), `GET /api/ovh/scripts.zip`, `/api/info` returns `ovh` and `ovhConf`; `OVH_ENABLED=false` hides it all.
  Chart value `ovh.enabled` (default `true`); the NetworkPolicy allows egress when any cloud is enabled.
- Page: *Create an environment* › *In the cloud: OVHcloud* (view `env-ovh`), the two options with a price estimate in
  EUR (OVHcloud public catalogue, hourly, without VAT), credentials card with *Check*, region (European regions of the
  project, only MKS regions for MKS), flavor, nodes, allowed IPs, live job panel, result card and *delete an existing
  environment*. State `envSource: "ovh"`, `ovhKind: "instance" | "mks"` (headless enum too).

## Acceptance criteria
- [x] Instance: created from the page and from the script, kubeconfig works from outside, StorageClasses present,
  destroy leaves nothing named `dx-installer-<NAME>`.
- [x] MKS: created from the page and from the script, RWO + RWX volumes bind and are shared, the load balancer gets a
  public IP, destroy deletes cluster, node pool, load balancer, volumes, gateway and network.
- [x] Docs EN/ES (`docs/ovh.md`, `docs/ovh.es.md`), README cloud table, CHANGELOG.
- [x] Real test on OVHcloud (DE1), documented in the PR.
- [ ] DX installed on the OVHcloud environments: not run in this change (stage 0 only), as for Azure.

## Out of scope
Creating the API application or the consumer key, private-only MKS clusters, OVHcloud DNS records, OVHcloud File
Storage (Manila) for RWX, other clouds.

## Test plan
`npm test`, `npm run build`, golden test unchanged (the engine is not touched), `helm lint` and the renders of CI,
real runs in DE1: scripts and page, create, verify, destroy, API listing of the project filtered to `dx-installer-*`
empty (instances, volumes, clusters, private networks, gateways, load balancers, security groups, users, SSH keys).
