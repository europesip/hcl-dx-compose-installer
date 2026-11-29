# OVHcloud environments

**English** · [Español](ovh.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

The installer can create the Kubernetes environment for HCL DX Compose on **OVHcloud Public Cloud**, next to AWS and
Azure: one Public Cloud instance with k3s (the counterpart of EC2 and the Azure VM) or an **OVHcloud Managed Kubernetes
Service (MKS)** cluster (the counterpart of EKS and AKS). In the page: *I don't have Kubernetes* › *In the cloud:
OVHcloud*.

![OVHcloud options with a price estimate](images/ovh.en.jpg)

## Why OVHcloud: European sovereignty

**🇪🇺 European sovereign cloud.** OVHcloud is a European company, headquartered in France. The regions the page offers
are data centres in the EU, operated by OVHcloud under EU law. OVHcloud has no US parent company: the US
CLOUD Act, which applies to providers under US jurisdiction, does not apply to its European services (its US regions
are run by a separate subsidiary, OVHcloud US, and are not offered by the installer). For a proof of concept whose data
must stay under European jurisdiction, this is the option that keeps both the machines and the provider in Europe.
The installer makes no certification claim: check the OVHcloud offers and contracts that your organisation requires.

## What each option creates

| Script | What it creates | Approx. price (EUR, without VAT) |
|---|---|---|
| `instance-create.sh` | one b3-64 instance (16 vCPU, 64 GB, 400 GB NVMe disk, public IPv4, Ubuntu 24.04) with k3s, Helm, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, Traefik; an SSH key and a security group; DX at `dx-demo.<IP>.nip.io` | ~0.41 EUR/hour · ~9.8 EUR/day · ~299 EUR/month |
| `mks-create.sh` | MKS (free plan) with 2 × b3-32 nodes, Cinder CSI (`dx-deploy-rwo`), an NFS server on a 200 GB Cinder volume (`dx-deploy-rwx`), Traefik behind a Public Cloud Load Balancer, a private network with a gateway, a kubeconfig of its own | ~0.45 EUR/hour · ~10.9 EUR/day · ~331 EUR/month |

They cost money while they exist: delete them when you finish. A month means 24×7; the page shows the cost per hour,
per day and per month of the chosen flavor. The prices are the hourly prices of the OVHcloud public catalogue
(November 2026, without VAT); data transfer is included by OVHcloud in the European regions. OVHcloud sets the real
amount.

**Flavors and regions.** The defaults (16 vCPU and 64 GB in total) leave room for the biggest installation the
installer can generate, with every stage and extra; the page warns if a smaller flavor is chosen. The default region
is **DE1** (Frankfurt); the page offers the EU regions enabled in your project (GRA9, GRA11, SBG5, WAW1,
EU-WEST-PAR, EU-SOUTH-MIL), only those with MKS for MKS. A new project has small quotas: check *Public Cloud › Quota and regions*
in the Control Panel (16 vCPU and 64 GB of RAM for the defaults).

## One project, names instead of tags

Everything goes into **one Public Cloud project** (its id, 32 characters, is under the project name in the Control
Panel). OVHcloud has no resource groups and no tags on most resources, so every resource the scripts create is
**named `dx-installer-<name>`**: the instance, the SSH key, the security group, the private network, its subnet and
gateway, the MKS cluster and its node pool (so the nodes are `dx-installer-<name>-node-…`). What the MKS cluster
creates by itself carries the cluster's own id (the first label of its API host name, e.g. `abc123` in
`abc123.c1.de1.k8s.ovh.net`): the load balancer of Traefik (`kube_service_<id>_traefik_traefik`) and the Cinder volumes
(`ovh-managed-kubernetes-<id>-pvc-…`). The destroy scripts delete **only what carries exactly those names**: anything
else in the project is never touched, so an existing project with other machines can be used safely.

## API access

The scripts talk to the OVHcloud API with an **API application** and a **consumer key**. Create them at
[api.ovh.com/createToken](https://eu.api.ovh.com/createToken/) (Europe) restricted to your project:

```
GET    /cloud/project/<project id>/*
POST   /cloud/project/<project id>/*
PUT    /cloud/project/<project id>/*
DELETE /cloud/project/<project id>/*
```

and a short validity (for example one day). That gives the application key, the application secret and the consumer
key.

| Way | Where | How |
|---|---|---|
| **API keys** (recommended) | the page, or the variables `OVH_APPLICATION_KEY`, `OVH_APPLICATION_SECRET`, `OVH_CONSUMER_KEY` (+ `OVH_ENDPOINT`: `ovh-eu`, `ovh-ca`, `ovh-us`) | In the page they go only to the installer's own server, for the operation you ask for, in the environment of that process; they are masked in the log (the project id too) and never stored |
| **Your `~/.ovh.conf`** | the scripts on your own machine | The file of the official `python-ovh` client: `[default] endpoint=ovh-eu` and `[ovh-eu]` with `application_key`, `application_secret`, `consumer_key` (or `OVH_CONF` with its path) |
| **The installer's own `ovh.conf`** | the page, only when its administrator allows it | Start the server with `OVH_CONF_LOGIN=true` and the file in `~/.ovh.conf` (or `OVH_CONF`). Off by default: anyone who can open the page could use those keys |

The page's *Check* button shows the project and the regions that can host the chosen option before anything is
created.

**Security groups.** The OVHcloud API has no security groups. To restrict the instance, `instance-create.sh` and
`instance-destroy.sh` create a **temporary OpenStack user** of the project (description `dx-installer-<name>`, roles
`network_operator` and `network_security_operator`), use its token for the OpenStack network API and **delete it when
the script ends**, also after an error or a cancel. That is why the consumer key needs `POST` and `DELETE` on
`/cloud/project/<id>/*` (the users are under `/cloud/project/<id>/user`).

## Network and access

- **Instance:** the security group allows SSH (22) and the Kubernetes API (6443) **only from the IPs you give** (your
  public IP is filled in) **and the installer's own public IP**, which it needs for SSH; ports 80 and 443 (DX) and ping
  are open to everyone. It replaces the default security group (which lets everything in) on the instance's public
  port right after the instance starts. The instance is on the public network (Ext-Net) with its own IPv4 address.
- **MKS:** the Kubernetes API only accepts the same IPs (the API server IP restrictions of MKS); the load balancer of
  Traefik (80, 443) is public. The nodes are in a private network `dx-installer-<name>` (`10.100.0.0/24`,
  `NET_CIDR`, on a free VLAN of the vRack of the project) with a gateway of size S: the load balancer needs it for its
  public floating IP. A vRack is required for private networks (Control Panel › Public Cloud › Private network).
- The kubeconfig works from outside: the k3s certificate includes the public IP of the instance; for MKS it holds the
  admin credentials of the cluster (a client certificate), so keep it safe and delete the cluster when you finish.

## Storage

| | Instance (k3s) | MKS |
|---|---|---|
| `dx-deploy-rwo` | Longhorn, one replica, on the 400 GB NVMe disk | Cinder (`cinder.csi.openstack.org`, high-speed, `WaitForFirstConsumer`) |
| `dx-deploy-rwx` | Longhorn RWX (NFS inside the node) | An NFS server inside the cluster ([nfs-ganesha server provisioner](https://github.com/kubernetes-sigs/nfs-ganesha-server-and-external-provisioner) 1.8.0, NFSv4.1) whose data is a 200 GB Cinder volume (`NFS_GB`); every RWX volume is a folder of it |

OVHcloud File Storage (managed NFS) needs a vRack network and a CSI driver of its own; the in-cluster NFS server is
simpler and works on any MKS cluster. A new NFS server keeps a grace period of about 90 seconds after it starts, in
which the first writes wait; the create script waits for it in its test. The NFS server is a single pod: if its node
goes down, the RWX volumes wait until it is back (fine for a proof of concept, not for production). Both create scripts test the classes before they finish: two pods share an RWX
volume (and an RWO one on MKS).

## From your own machine

The scripts the page runs are in [`server/ovh`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/ovh)
(the page also offers them as a zip). They need python3 (the API client `ovh.py` uses only its standard library: no
SDK, no OpenStack CLI), curl, ssh and ssh-keygen (instance), kubectl and helm (MKS):

```bash
cd server/ovh
NAME=dx-compose-poc OVH_PROJECT_ID=<project id> REGION=DE1 ./instance-create.sh    # or mks-create.sh
NAME=dx-compose-poc OVH_PROJECT_ID=<project id> REGION=DE1 ./instance-destroy.sh   # deletes everything named dx-installer-NAME
```

| Variable | Default | |
|---|---|---|
| `NAME` | `dx-compose-poc` | 3-32 lower case letters, digits and hyphens; every resource is named `dx-installer-<NAME>` |
| `OVH_PROJECT_ID` | (required) | The Public Cloud project |
| `REGION` | `DE1` | |
| `FLAVOR` | `b3-64` (instance) / `b3-32` (MKS nodes) | |
| `NODES`, `K8S_VERSION`, `NFS_GB`, `NET_CIDR` (MKS) | `2`, `1.35`, `200`, `10.100.0.0/24` | |
| `ALLOWED_CIDR` | — | Comma-separated CIDRs allowed to reach SSH and the Kubernetes API (the IP of the machine running the script is always added) |
| `OUT` | `./ovh-<name>` | Where the kubeconfig, the SSH key and README.txt are written |

`mks-create.sh` can be run again on a cluster it created whose setup stopped half way: it skips the creation and
finishes the rest.

## Deleting it

From the page (*Delete everything now*, or *Created an environment before and want to delete it?*) or with
`instance-destroy.sh` / `mks-destroy.sh`. The instance destroy deletes the instance (its disk goes with it), the
security group and the SSH key, and checks that nothing named `dx-installer-<name>` is left. The MKS destroy first
deletes, inside the cluster, the LoadBalancer services, the namespaces of the workloads and every persistent volume
claim (so the cloud controller and Cinder delete the load balancer, its floating IP and the volumes), then the cluster
(with its node pool and nodes), any load balancer or volume of that cluster still left (found by the cluster's id), the
gateway and the private network, and checks again. If it is interrupted after the cluster is gone, run it again with the
same `OUT` folder: it keeps the cluster's id in `OUT/.cluster-id` for that.

## Tested

DE1 (Frankfurt), November 2026: the instance (b3-64, k3s 1.35, Longhorn RWX test, kubeconfig from outside, ~6 min)
and MKS 1.35 (2 × b3-32, Cinder and NFS volumes, public load balancer IP, ~11 min), created and deleted with
their scripts and from the page; afterwards the API listing of the project showed nothing named `dx-installer-*`
(instances, volumes, clusters, private networks, gateways, load balancers, security groups, users, SSH keys). Stage 0
of a generated folder (Traefik detection, cluster and StorageClass check, namespaces, OpenLDAP on a persistent volume)
ran on both. Deleting the instance takes about a minute, MKS about 4 minutes. See the pull request of
[#64](https://github.com/europesip/hcl-dx-compose-installer/issues/64) for the evidence.
