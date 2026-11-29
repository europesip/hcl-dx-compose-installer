# Google Cloud environments

**English** · [Español](gcp.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

The installer can create the Kubernetes environment for HCL DX Compose on **Google Cloud**, next to AWS, Azure and
OVHcloud: one **Compute Engine** virtual machine with k3s (the counterpart of EC2 and the Azure VM) or a **Google
Kubernetes Engine (GKE Standard)** cluster (the counterpart of EKS and AKS). In the page: *I don't have Kubernetes* ›
*In the cloud: Google Cloud*.

![Google Cloud options with a price estimate](images/gcp.en.jpg)

## What each option creates

| Script | What it creates | Approx. price (europe-southwest1, EUR without VAT) |
|---|---|---|
| `vm-create.sh` | one n2-standard-16 VM (16 vCPU, 64 GB, Ubuntu 24.04, 200 GB balanced persistent disk) with k3s, Helm, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, Traefik; its own VPC network and subnet, two firewall rules and a static external IP; DX at `dx-demo.<IP>.nip.io` | ~0.86 EUR/hour · ~20.6 EUR/day · ~626 EUR/month |
| `gke-create.sh` | a zonal GKE Standard cluster with 2 × n2-standard-8 nodes in its own VPC network, Persistent Disk CSI (`dx-deploy-rwo`, pd-balanced), an NFS server on a 150 GB persistent disk (`dx-deploy-rwx`), Traefik behind a public Google Cloud load balancer, a kubeconfig of its own | ~0.99 EUR/hour · ~23.7 EUR/day · ~720 EUR/month |

They cost money while they exist: delete them when you finish. A month means 24×7; the page shows the cost per hour,
per day and per month of the chosen machine type. The prices are on-demand prices in **europe-southwest1 (Madrid)**
from the Cloud Billing catalogue (November 2026, EUR without VAT), without data transfer and without the sustained-use
discount that Google Cloud applies by itself to machines that run most of the month. The GKE estimate includes the
cluster management fee (~0.09 EUR/hour); the GKE free tier credit covers that fee for one zonal cluster per billing
account. Google Cloud sets the real amount.

**Machine types, regions and quotas.** The defaults (16 vCPU and 64 GB in total) leave room for the biggest
installation the installer can generate, with every stage and extra; the page warns if a smaller type is chosen. The
page offers the European regions (Madrid by default; Belgium, Frankfurt, Netherlands, Paris, Milan, Finland, London);
the scripts take any region (`REGION`) and use its first zone that is up (`ZONE` to choose it). A new project has small
quotas: the *Check* button shows the free vCPU quota of the region, and the page warns when the option needs more.
Check also `CPUS_ALL_REGIONS` and `SSD_TOTAL_GB` (balanced disks count as SSD: 200 GB for the VM, ~350 GB for GKE plus
the volumes of DX) in *IAM & Admin › Quotas*. The free trial cannot raise quotas: the project needs a billing account.

## One project, names and labels

Everything goes into **one Google Cloud project that already exists**, with billing and the **Compute Engine API**
enabled (and the **Kubernetes Engine API** for GKE):

```bash
gcloud services enable compute.googleapis.com container.googleapis.com --project <project id>
```

Every resource the scripts create is **named `dx-installer-<name>`** and, where Google Cloud has labels, carries the
label **`dx-installer=<name>`**: the VM, its disk and its external IP; the VPC network, its subnet and the firewall rules
(`dx-installer-<name>-ssh-api`, `-web`); the GKE cluster, whose nodes are `gke-dx-installer-<name>-…`, and the persistent
disks of the volumes (the label is a parameter of the `dx-deploy-rwo` StorageClass). The environment never uses the
`default` network. The destroy scripts delete **only what carries exactly that name or that label**, plus the firewall
rules of the network `dx-installer-<name>` (made by the scripts or by GKE for its nodes and load balancer) and the load
balancer pieces of the Traefik Service (named by GKE `a<service uid>`): anything else in the project is never touched.

## Signing in

The identity needs roles **only on that project**: **Compute Admin** for the VM; for GKE also **Kubernetes Engine
Admin** and **Service Account User** (the nodes run as the default Compute Engine service account). The VM itself runs
**without a service account**: it calls no Google Cloud API.

| Way | Where | How |
|---|---|---|
| **A service account key** | the page (paste the JSON, or load the file), or `GCP_KEY_FILE=<file>` for the scripts | In the page the key goes only to the installer's own server, for the operation you ask for: it is activated in a gcloud configuration folder of its own for that job (`CLOUDSDK_CONFIG`), the key file written there is deleted at once and the folder when the job ends; it is masked in the log and never stored by the installer. The scripts never change your own gcloud configuration: a key is activated in a temporary folder |
| **Your gcloud login** | the scripts on your own machine | `gcloud auth login` before running them |
| **The installer's own gcloud login** | the page, only when its administrator allows it | Start the server with `GCP_CLI_LOGIN=true` after a `gcloud auth login` on that machine (`CLOUDSDK_CONFIG` if it is not `~/.config/gcloud`). Off by default: anyone who can open the page could use that login |

```bash
gcloud iam service-accounts create dx-installer --project <project id>
for r in roles/compute.admin roles/container.admin roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding <project id> --member serviceAccount:dx-installer@<project id>.iam.gserviceaccount.com --role $r
done
gcloud iam service-accounts keys create key.json --iam-account dx-installer@<project id>.iam.gserviceaccount.com
```

**Service account keys are often blocked.** Organisations created since 2024 have the secure-by-default policy
`iam.managed.disableServiceAccountKeyCreation` (or the older `iam.disableServiceAccountKeyCreation`): the last command
then fails. Do not weaken the policy for this; instead:

- run the scripts **on your machine** with your own `gcloud auth login` (or the desktop app, whose WSL tools include
  gcloud);
- or run the installer with **its own gcloud login** (`GCP_CLI_LOGIN=true`), for example a container started by the
  administrator after `gcloud auth login`, reached only by the people allowed to use it;
- or, as a follow-up the installer does not offer yet, **Workload Identity Federation**: the installer pod would get
  short-lived Google tokens from its own Kubernetes identity, with no key at all.

The page's *Check* button shows the project, its number (shortened), the identity, the free vCPU quota of the region
and whether GKE can be used, before anything is created.

## Network and access

- **VM:** the firewall rule `dx-installer-<name>-ssh-api` allows SSH (22) and the Kubernetes API (6443) **only from the
  IPs you give** (your public IP is filled in) **and the installer's own public IP**, which it needs for SSH; the rule
  `-web` opens 80 and 443 (DX) and ping to everyone. The subnet is `10.100.0.0/20` (`SUBNET_CIDR`), outside the pod and
  service networks of k3s. The SSH key is only in the metadata of that VM (project-wide keys are blocked for it, OS
  Login off for it); the user is `dxadmin`.
- **GKE:** the Kubernetes API only accepts the same IPs (**master authorized networks**); the load balancer of Traefik
  (80, 443) is public. VPC-native (alias IPs) in the network `dx-installer-<name>`, Container-Optimized OS nodes with
  Shielded VM, the regular release channel.
- The kubeconfig works from outside without gcloud: the k3s certificate includes the external IP of the VM; for GKE it
  holds the token of a `cluster-admin` service account the script creates in the cluster (`kube-system/dx-installer-admin`),
  so it needs neither gcloud nor `gke-gcloud-auth-plugin`. Keep it safe and delete the cluster when you finish.

## Storage

| | VM (k3s) | GKE |
|---|---|---|
| `dx-deploy-rwo` | Longhorn, one replica, on the 200 GB disk | Persistent Disk (`pd.csi.storage.gke.io`, pd-balanced, `WaitForFirstConsumer`, label `dx-installer=<name>`) |
| `dx-deploy-rwx` | Longhorn RWX (NFS inside the node) | An NFS server inside the cluster ([nfs-ganesha server provisioner](https://github.com/kubernetes-sigs/nfs-ganesha-server-and-external-provisioner) 1.8.0, NFSv4.1) whose data is a 150 GB persistent disk (`NFS_GB`); every RWX volume is a folder of it |

**Why not Filestore?** Filestore, the managed NFS of Google Cloud, starts at 1 TiB (basic HDD; 2.5 TiB for SSD), far too
much for a proof of concept. The in-cluster NFS server is the same one the OVHcloud MKS option uses. A new NFS server
keeps a grace period of about 90 seconds after it starts, in which the first writes wait; the create script waits for it
in its test. The NFS server is a single pod: if its node goes down, the RWX volumes wait until it is back (fine for a
proof of concept, not for production). Both create scripts test the classes before they finish: two pods share an RWX
volume (and an RWO one on GKE).

## From your own machine

The scripts the page runs are in [`server/gcp`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/gcp)
(the page also offers them as a zip). They need the Google Cloud CLI (`gcloud`; for GKE also its
`gke-gcloud-auth-plugin`: `gcloud components install gke-gcloud-auth-plugin`), ssh and ssh-keygen (VM), kubectl and helm
(GKE), curl and python3:

```bash
cd server/gcp
gcloud auth login
NAME=dx-compose-poc GCP_PROJECT=<project id> REGION=europe-southwest1 ./vm-create.sh    # or gke-create.sh
NAME=dx-compose-poc GCP_PROJECT=<project id> REGION=europe-southwest1 ./vm-destroy.sh   # deletes everything named dx-installer-NAME
```

| Variable | Default | |
|---|---|---|
| `NAME` | `dx-compose-poc` | 3-32 lower case letters, digits and hyphens (GKE: at most 27, the cluster name has a 40-character limit); every resource is named `dx-installer-<NAME>` |
| `GCP_PROJECT` | (required) | The project id |
| `REGION` / `ZONE` | `europe-southwest1` / its first zone that is up | |
| `MACHINE_TYPE` | `n2-standard-16` (VM) / `n2-standard-8` (GKE nodes) | |
| `DISK_GB` (VM) | `200` | balanced persistent disk |
| `NODES`, `NODE_DISK_GB`, `NFS_GB`, `K8S_VERSION` (GKE) | `2`, `100`, `150`, the GKE default | |
| `SUBNET_CIDR` | `10.100.0.0/20` | |
| `ALLOWED_CIDR` | — | Comma-separated CIDRs allowed to reach SSH and the Kubernetes API (the IP of the machine running the script is always added) |
| `GCP_KEY_FILE` / `GCP_SA_KEY` | — | A service account key (file / its content) instead of your gcloud login |
| `OUT` | `./gcp-<name>` | Where the kubeconfig, the SSH key and README.txt are written |

`gke-create.sh` can be run again on a cluster it created (label `dx-installer=NAME`) whose setup stopped half way: it
skips the creation and finishes the rest.

## Deleting it

From the page (*Delete everything now*, or *Created an environment before and want to delete it?*) or with
`vm-destroy.sh` / `gke-destroy.sh`. The VM destroy deletes the VM (its disk goes with it), any disk labelled
`dx-installer=<name>`, the external IP, the firewall rules, the subnet and the VPC network, then checks that nothing named
`dx-installer-<name>` or labelled `dx-installer=<name>` is left. The GKE destroy first deletes, inside the cluster, the
LoadBalancer services, the namespaces of the workloads and every persistent volume claim (so GKE deletes the load
balancer and the persistent disks), then the cluster (with its nodes), any load balancer piece or labelled disk still
left, the firewall rules of the network (GKE's included), the subnet and the network, and checks again. If the
Kubernetes API no longer accepts your IP, it adds it to the master authorized networks first. If it is interrupted,
run it again with the same `OUT` folder: it keeps the name and IP of the load balancer in `OUT/.lb-name` and
`OUT/.lb-ip`.

## Tested

europe-southwest1 (Madrid), November 2026, with the Google Cloud CLI 594.0.1: the VM (k3s 1.35, Longhorn RWX test,
kubeconfig from outside, ~5 min to create, ~3.5 min to delete) and GKE 1.36 (2 × n2-standard-8, Persistent Disk and NFS
volumes shared between nodes, public load balancer IP, ~10 min to create, ~7-8 min to delete), created and deleted with
their scripts and from the page, nothing named or labelled for them left in the project. Stage 0 of a generated folder
(Traefik detection, namespaces, CAs, OpenLDAP on a persistent volume) ran on both. See the pull request of
[#65](https://github.com/europesip/hcl-dx-compose-installer/issues/65) for the evidence.
