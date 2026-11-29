# Google Cloud targets: a Compute Engine VM with k3s and GKE

Issue: #65 · Status: Implemented · Release: next

## Summary
Add Google Cloud as an infrastructure target next to AWS, Azure and OVHcloud: a **Compute Engine VM (k3s)**, one virtual
machine with k3s, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx` (like EC2 and the Azure VM), and
**GKE Standard**, a managed cluster with Persistent Disk (RWO), an in-cluster NFS server (RWX) and a public load
balancer (like EKS and AKS). Each one has a create and a destroy script, a job in the Node server with the same live log,
a section in the page and docs in English and Spanish.

## Current behaviour
`server/index.mjs` runs the scripts of `server/aws`, `server/azure` and `server/ovh` as jobs (SSE log, `::step::` /
`::result::` protocol, kubeconfig and SSH key downloads, credentials only in the process environment). There is no
Google Cloud.

## Specification
- Scripts in `server/gcp/`: `lib.sh`, `vm-create.sh`, `vm-userdata.sh` (startup script), `vm-destroy.sh`,
  `gke-create.sh`, `gke-destroy.sh`; same output protocol; usable from a terminal with `gcloud auth login`.
- Everything goes into **one project that already exists** (`GCP_PROJECT`); the scripts never create projects, enable
  APIs, or change IAM or organisation policies. Every resource is named `dx-installer-<NAME>[-suffix]` and, where Google
  Cloud has labels, labelled `dx-installer=<NAME>`. The environment has its own VPC network `dx-installer-<NAME>`
  (never the `default` network), so destroy may delete every firewall rule of that network. A failed listing stops
  the script, also inside `$(...)`, so a destroy never reports "nothing left" on an error.
- Sign-in: `GCP_SA_KEY` (the JSON of a service account key) or `GCP_KEY_FILE`, activated in a private
  `CLOUDSDK_CONFIG` (the key file written there is deleted at once; the user's own gcloud configuration is never
  changed); otherwise the existing gcloud login. In the page: a pasted (or loaded) key, or the server's own gcloud
  login only when the server runs with `GCP_CLI_LOGIN=true` (off by default). The key is masked in the log
  (private key id and key lines) and never stored by the installer; the job's `CLOUDSDK_CONFIG` is deleted when the
  job ends. The org policy `iam.managed.disableServiceAccountKeyCreation` (Google's secure default) and the
  alternatives (own login, server login, Workload Identity Federation as a follow-up) are documented.
- VM: n2-standard-16 by default, Ubuntu 24.04, 200 GB pd-balanced, no service account, a static external IP, firewall
  rules `-ssh-api` (22/6443 only from the browser IP(s) and the installer's egress IP) and `-web` (80/443 and ICMP from
  everyone), the SSH key only in the instance metadata (project keys blocked, OS Login off for the VM); the startup
  script installs k3s (its Traefik), Helm, Longhorn and the two classes and runs an RWX test (once: it does nothing on
  later boots); the kubeconfig points to the external IP (in the API certificate) and works from outside.
- GKE: zonal Standard cluster (one cluster fits the free tier credit), 2 × n2-standard-8 (100 GB pd-balanced),
  VPC-native in its own network, COS + Shielded nodes, regular channel, master authorized networks = the same IPs,
  label `dx-installer=<NAME>`; `dx-deploy-rwo` = Persistent Disk CSI (pd-balanced, WaitForFirstConsumer, label
  parameter), `dx-deploy-rwx` = nfs-ganesha server provisioner 1.8.0 on a 150 GB disk (Filestore starts at 1 TiB);
  RWO + RWX test; Traefik 42.4.3 behind a public load balancer; the handed-out kubeconfig holds the token of a
  `cluster-admin` service account (no gcloud needed to use it). Re-running on a cluster it created finishes the setup.
  The cluster name must fit GKE's 40 characters (NAME ≤ 27).
- GKE destroy: re-authorizes the caller's IP if needed, deletes LoadBalancer Services, workload namespaces and PVCs
  inside the cluster, then the cluster, then leftovers: forwarding rule / target pool / backend service / health
  check named `a<service uid>` (or holding the recorded IP), disks labelled `dx-installer=<NAME>`, the firewall rules
  of the network, the subnet and the network; verifies.
- Server: kinds `gcp-vm` and `gke`, `POST /api/gcp/check` (project, number, identity, vCPU quota of the region, GKE
  availability), `GET /api/gcp/scripts.zip`, `/api/info` returns `gcp` and `gcpCli`; `GCP_ENABLED=false` hides it all.
  Chart value `gcp.enabled` (default `true`); the NetworkPolicy allows egress when any cloud is enabled.
- Page: *Create an environment* › *In the cloud: Google Cloud* (view `env-gcp`), the two options with a price
  estimate in EUR (europe-southwest1, on demand), sign-in card, European regions, settings, quota warning, live job
  panel, result card with downloads and deletion, and *delete an existing environment*. State `envSource: "gcp"`,
  `gcpKind: "vm" | "gke"` (headless enum too); configuration export keeps `cloud.gcp: {projectId, region, name}` and,
  only encrypted, the key.
- Image: the Google Cloud CLI, pinned (`GCLOUD_VERSION`, Google's versioned archive), slimmed (system python3, no bq
  or gsutil) with `gke-gcloud-auth-plugin`. Desktop app: gcloud added to the WSL tools (`desktop/wsl/tools.lock`).

## Acceptance criteria
- [x] VM: created from the page and from the script, kubeconfig works from outside, RWX shared, destroy leaves nothing.
- [x] GKE: created from the page and from the script, RWO + RWX volumes bind and are shared, the load balancer gets a
  public IP, destroy leaves nothing named or labelled for the environment.
- [x] Docs EN/ES (`docs/gcp.md`, `docs/gcp.es.md`), CHANGELOG, README cloud table.
- [x] Real test in europe-southwest1, documented in the PR.
- [ ] DX installed on the Google Cloud environments: not run in this change (no HCL registry credential used, as for
  Azure and OVHcloud); stage 0 of a generated folder runs on both.

## Out of scope
Creating the project, billing, APIs, service accounts or IAM bindings; Workload Identity Federation for the installer
pod; private GKE clusters, Autopilot, regional clusters, Cloud DNS records, Filestore.

## Test plan
`npm test` (`test/gcp.test.mjs`), `npm run build`, golden test unchanged (the engine is not touched), `helm lint` and
the renders of CI, the container smoke test (gcloud and the plugin in the image, `/api/info`, the scripts zip, the key
check), real runs in europe-southwest1: scripts and page, create, verify, destroy, and the listings of instances,
disks, firewall rules, addresses, forwarding rules, networks and clusters filtered to the environment are empty.
