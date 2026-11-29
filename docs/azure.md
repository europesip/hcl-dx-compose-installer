# Azure environments

**English** · [Español](azure.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

The installer can create the Kubernetes environment for HCL DX Compose on **Microsoft Azure**, next to AWS: one
virtual machine with k3s (the counterpart of the EC2 option) or an **Azure Kubernetes Service (AKS)** cluster (the
counterpart of EKS). In the page: *I don't have Kubernetes* › *In the cloud: Azure*.

![Azure options with a price estimate](images/azure.en.jpg)

## What each option creates

| Script | What it creates | Approx. price (West Europe) |
|---|---|---|
| `vm-create.sh` | one Standard_D16s_v7 VM (16 vCPU, 64 GiB, Ubuntu 24.04, 200 GB Premium SSD) with k3s, Helm, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, Traefik; its own virtual network, a network security group and a static public IP; DX at `dx-demo.<IP>.nip.io` | ~1.37 USD/hour · ~33 USD/day · ~1,000 USD/month |
| `aks-create.sh` | AKS (free control plane tier) with 2 × Standard_D8s_v7, Azure Disk CSI (`dx-deploy-rwo`, Premium SSD), Azure Files CSI (`dx-deploy-rwx`, Premium NFS shares), Traefik behind a public Azure load balancer, a kubeconfig of its own | ~1.45 USD/hour · ~35 USD/day · ~1,057 USD/month |

They cost money while they exist: delete them when you finish. A month means 24×7; the page shows the cost per hour,
per day and per month of the chosen size. The prices are pay-as-you-go Linux prices in West Europe (Azure retail
prices, November 2026) without taxes or data transfer; Azure sets the real amount.

**Sizes.** The defaults (16 vCPU and 64 GiB in total) leave room for the biggest installation the installer can
generate, with every stage and extra; the page warns if a smaller size is chosen. Check that your subscription has
quota for the family (the Dsv7 family by default: 16 vCPU for the VM, 16 for AKS) in the location of the resource
group: `az vm list-usage -l westeurope -o table`. Some subscriptions cannot use every size in every location
(`az vm list-skus -l westeurope --size Standard_D16s_v7 -o table` shows the restrictions).

## One resource group, least privilege

Everything goes into **one resource group that already exists**, given in the page (or `RESOURCE_GROUP`). The scripts
never create or delete resource groups of their own, so the identity that runs them only needs the **Contributor role
on that resource group** (nothing at subscription level):

```bash
az group create -n rg-dx-poc -l westeurope                     # once, by someone with rights on the subscription
az ad sp create-for-rbac -n dx-installer-poc --role Contributor \
  --scopes /subscriptions/<subscription-id>/resourceGroups/rg-dx-poc
```

Every resource carries the tag `dx-installer=<name>`, which is how the destroy scripts find it. AKS keeps its nodes,
their disks, the file shares and the load balancer in its **node resource group** (by default
`<resource-group>-<name>-nodes`, `NODE_RESOURCE_GROUP` to change it). AKS itself creates that group and deletes it with
the cluster; it is not a group the service principal needs rights on.

## Signing in

| Way | Where | How |
|---|---|---|
| **Service principal** (recommended) | the page, or the variables `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | Created as above. In the page the secret goes only to the installer's own server, for the operation you ask for: the Azure CLI keeps that sign-in in a folder of its own for the job, deleted when the job ends; it is masked in the log and never stored by the installer |
| **Your Azure CLI login** | the scripts on your own machine | `az login` before running them |
| **The installer's own Azure CLI login** | the page, only when its administrator allows it | Start the server with `AZURE_CLI_LOGIN=true` after an `az login` on that machine (`AZURE_CONFIG_DIR` if it is not `~/.azure`). Off by default: anyone who can open the page could use that login |

`AZURE_SUBSCRIPTION_ID` (the *Subscription* field) chooses the subscription; empty, the default one of the sign-in.
The page's *Check* button shows the subscription, the resource group and its location before anything is created.

## Network and access

- **VM:** the network security group allows SSH (22) and the Kubernetes API (6443) **only from the IPs you give**
  (your public IP is filled in) **and the installer's own public IP**, which it needs for SSH; ports 80 and 443 (DX)
  are open to everyone. The virtual network is `10.100.0.0/16` (`VNET_CIDR`), outside the pod and service networks of
  k3s.
- **AKS:** the Kubernetes API only accepts the same IPs (`--api-server-authorized-ip-ranges`); the load balancer of
  Traefik (80, 443) is public. Azure CNI overlay, a managed virtual network.
- The kubeconfig works from outside without the Azure CLI: the k3s certificate includes the public IP of the VM; for
  AKS it holds the cluster's admin credentials (a client certificate), so keep it safe and delete the cluster when
  you finish.

## Storage

| | VM (k3s) | AKS |
|---|---|---|
| `dx-deploy-rwo` | Longhorn, one replica | Azure Disk (`disk.csi.azure.com`, Premium SSD, `WaitForFirstConsumer`) |
| `dx-deploy-rwx` | Longhorn RWX (NFS inside the node) | Azure Files NFS (`file.csi.azure.com`, `protocol: nfs`, Premium): POSIX permissions, as EFS on EKS. Each share is at least 100 GiB, in a storage account the driver creates in the node resource group, only reachable from the cluster's virtual network |

Both create scripts test the classes before they finish: two pods share an RWX volume (and an RWO one on AKS).

## From your own machine

The scripts the page runs are in [`server/azure`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/azure)
(the page also offers them as a zip). They need the Azure CLI, ssh and ssh-keygen (VM), kubectl and helm (AKS),
curl and python3:

```bash
cd server/azure
az login
NAME=dx-compose-poc RESOURCE_GROUP=rg-dx-poc ./vm-create.sh      # or aks-create.sh
NAME=dx-compose-poc RESOURCE_GROUP=rg-dx-poc ./vm-destroy.sh     # deletes everything tagged dx-installer=NAME
```

| Variable | Default | |
|---|---|---|
| `NAME` | `dx-compose-poc` | 3-32 lower case letters, digits and hyphens; the tag value and the prefix of every resource |
| `RESOURCE_GROUP` | (required) | The resource group, which must exist |
| `LOCATION` | the location of the resource group | |
| `VM_SIZE` / `NODE_TYPE` | `Standard_D16s_v7` / `Standard_D8s_v7` | |
| `DISK_GB` (VM), `NODES`, `NODE_DISK_GB` (AKS) | `200`, `2`, `128` | |
| `ALLOWED_CIDR` | — | Comma-separated CIDRs allowed to reach SSH and the Kubernetes API (the IP of the machine running the script is always added) |
| `K8S_VERSION` (AKS) | the AKS default | |
| `NODE_RESOURCE_GROUP` (AKS) | `<resource-group>-<name>-nodes` | |
| `OUT` | `./azure-<name>` | Where the kubeconfig, the SSH key and README.txt are written |

`aks-create.sh` can be run again on a cluster it created (tag `dx-installer=NAME`) whose setup stopped half way: it
skips the creation and finishes the rest.

## Deleting it

From the page (*Delete everything now*, or *Created an environment before and want to delete it?*) or with
`vm-destroy.sh` / `aks-destroy.sh`. The VM destroy deletes the VM, its disk, the network interface, the public IP, the
network security group and the virtual network, then checks that nothing tagged `dx-installer=<name>` is left. The AKS
destroy deletes the cluster (AKS deletes its node resource group with everything in it: nodes, disks, file shares,
load balancer, public IPs) and waits until that group is gone. The resource group you gave is never deleted.

## Tested

West Europe, November 2026, with the Azure CLI 2.93.0: the VM (k3s 1.35, Longhorn RWX test, kubeconfig from outside,
~5.5 min) and AKS 1.36 (2 × Standard_D8s_v7, Azure Disk and Azure Files NFS volumes, public load balancer IP, ~7 min),
created and deleted with their scripts and from the page, nothing left in the resource group. Stage 0 of a generated
folder (Traefik detection, cluster and StorageClass check, namespaces, OpenLDAP on a persistent volume) ran on both.
Deleting the VM takes under a minute; deleting AKS took between 6 and 27 minutes (Azure's own time). See the pull request of
[#62](https://github.com/europesip/hcl-dx-compose-installer/issues/62) for the evidence.
