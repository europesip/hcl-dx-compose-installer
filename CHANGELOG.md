# Release history

**English** · [Español](CHANGELOG.es.md)

To go back to an earlier release, run its image (`ghcr.io/europesip/hcl-dx-compose-installer:<version>`) or its chart
(`helm upgrade dx-installer oci://ghcr.io/europesip/charts/hcl-dx-compose-installer --version <version> --reuse-values`,
with `image.tag` set to that version if you pinned it). The new options are off by default: without them, the generated
installation is the same as in 2.0.x.

## Unreleased

### Changed

- **Web Engine on PostgreSQL**: the DX values now set `<domain>.DbType: postgresql` for the six domains under
  `dbDomainProperties` (no passwords: they stay in the Secret). With that, the chart adds the OpenJPA PostgreSQL
  dictionary to the Web Engine JVM, so `setup-postgres-dx.sql` no longer sets `standard_conforming_strings = off` (it
  also broke the `ESCAPE '\'` of WCM shortcuts). The CloudNativePG Cluster no longer creates the five JCR
  tablespaces (no table uses them) and gets `work_mem`, `maintenance_work_mem` and `checkpoint_completion_target`.
  Existing installations keep working; to switch one, see the docs (*Third-party software*, PostgreSQL).

- **PostgreSQL users, SSL and tuning** (#104): the Web Engine now uses two PostgreSQL users, `dxconfig` (config
  user: owner of `dx_core` and its schemas, DDL, the Derby transfer and the DBA tasks) and `dxruntime` (runtime user
  of the datasources, data only), with their own Secrets (`dx-pg-dxconfig`, `dx-pg-dxruntime`; in OpenBao
  `pg-dxconfig`, `pg-dxruntime`) instead of `dxuser`. `setup-postgres-dx.sql` gives the runtime roles access to the
  tables the config user creates. The CloudNativePG Cluster gets a 4Gi memory limit and HCL's tuning starting points
  (`shared_buffers` 1GB, `effective_cache_size` 3GB, `max_connections` 3000, `max_prepared_transactions` 100,
  `wal_level` replica). The JDBC URLs switch to `?ssl=true` when the Web Engine is CF240 or later (CF239 keeps
  `sslmode=verify-full`). Existing installations keep `dxuser`.

## 2.19.1 · 2026-12-01

### Changed

- **Automatic installation with your own host name** (#96): the option to create the DNS record in Amazon Route 53 is
  removed (the DNS of a customer can be anywhere: Namecheap, register.com, their own…). You create the record at your
  DNS provider while DX is installed: the page shows it as soon as the environment has its public IP, and **the
  installation no longer waits for the DNS before installing DX** (it does not need it). The DNS is checked only at the
  end: with Let's Encrypt the installer waits for it (up to 15 min, then *Check again* / *Finish without
  certificate*); without a certificate it only warns. `ROUTE53_SERVER_CREDENTIALS` is gone.

## 2.19.0 · 2026-12-01

### Added

- **Automatic DX installation after a cloud environment** (#96, optional and off by default):
  [docs/auto-install.md](docs/auto-install.md). In the AWS, Azure, OVHcloud and Google Cloud screens, *Install DX
  automatically when the environment is ready*, with the reasons to prefer two steps. You keep answering the wizard
  while the environment is created; at the last step the installer server waits for the environment, runs
  `install.sh --yes` against it and the page shows every step with its state, time and log. A failed step can be
  retried from that step; the folder with the answers is deleted when it ends.
- **Host name for it**: the automatic nip.io name, or your own name, with the DNS record made by hand (the page shows
  the public IP as soon as the environment has it and the installation waits until the name resolves, with Continue /
  Cancel) or created in **Amazon Route 53** (any cloud), and an optional **Let's Encrypt** certificate (cert-manager,
  HTTP-01).
- **Find my environments**: the cloud screens list the environments of the account, project or resource group by their
  `dx-installer` label (read-only), plus the ones created from this app, each with its Delete button, days later. The
  Route 53 record the installer made is deleted with its environment.
- Server: `ROUTE53_SERVER_CREDENTIALS=true` uses the AWS credentials of the server for Route 53;
  `DNS_WAIT_MINUTES` (30). The create scripts print the public IP as soon as they have it (`::ip::`).

## 2.18.3 · 2026-12-01

### Fixed

- **Basic preset with `IMAGE_PULL_SECRET` and no other registry** (#94): `install.sh` tried a `helm registry login hclcr.io`
  with the placeholders of the HCL e-mail and CLI secret, and pulled the chart with an undefined `$RC`. The chart now
  comes from hclcr.io with the credentials of that Secret, as with `altRegistry`. Found installing a test portal on a
  Google Cloud VM.

## 2.18.2 · 2026-11-29

### Added

- **Ready for community contributions (#91).** New [CONTRIBUTING.md](CONTRIBUTING.md) (Spanish:
  [CONTRIBUTING.es.md](CONTRIBUTING.es.md)): setup (Node 22 or later, Go for the desktop app), `npm test`, build,
  golden test, UI and desktop end-to-end tests, the issue → spec → pull request flow, commits, SPDX headers, never
  committing secrets, the product name rule ("DX Installer Wizard, by EUROPESIP") and the HCL trademark notice.
  Contributions are accepted under `AGPL-3.0-only` with the section 7 permission of NOTICE.
- **[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)** (Contributor Covenant 2.1, contact info@europesip.com) and
  **[SECURITY.md](SECURITY.md)** (EN/ES): vulnerabilities are reported privately, through GitHub private
  vulnerability reporting or info@europesip.com, never in a public issue.
- README EN/ES: a **Contributing** section. The pull request template, the issue forms and the issue chooser link
  CONTRIBUTING and SECURITY.

### Licence

- `LICENSE` is the official GNU AGPL-3.0 text, byte for byte (checked against https://www.gnu.org/licenses/agpl-3.0.txt),
  so GitHub detects the licence as **AGPL-3.0**. The copyright line and the additional permission under section 7
  (generated output) stay in NOTICE. The licence terms do not change. The installer itself is unchanged in this
  release.

## 2.18.1 · 2026-11-29

### Fixed

- **Configuration → Export no longer looks like a step to run (#89).** A sentence above the button says that, to use
  these values in the wizard, **Download dx-installer-config.json** (and later *Import*) is all you need; the command
  line is only for the headless mode (no page: CI pipelines, Backstage templates, scripts). The command moves into a
  collapsed **Advanced: headless mode (command line)** section, closed by default, with a link to the headless guide.
  Same text in the web page and the desktop app.
- **A command that works, and no `npx`.** The tab showed an `npx` command for the npm name `dx-installer`, which fails: the package is
  private and `dx-installer` is not on npm, and since that name is free anyone could publish it, so copying the command
  could run third-party code. It now shows the published image, pinned to the version of the page:
  `docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work ghcr.io/europesip/hcl-dx-compose-installer:<version> node /app/bin/dx-installer.mjs generate --answers dx-installer-config.json --out dx-install`
  (rootless Podman: add `--userns=keep-id`), or `node bin/dx-installer.mjs generate …` from a clone of the tag (no
  `npm install` needed). The headless guide, the configuration file guide and the READMEs use the same commands; a
  unit test fails if `src/`, `docs/` or a README mentions the npx command again.
- **Microsoft Store download URL.** The release job also uploads the signed Windows setup, the portable `.exe`,
  `update.json` and `SHA256SUMS` of each tag to the public GitLab package registry (`opensource/dx-installer-wizard`)
  and checks that the versioned URL answers 200 without a redirect: the Store needs a direct URL and GitHub release
  downloads redirect. Without the `GITLAB_MIRROR_TOKEN` secret (forks) the step only warns.

## 2.18.0 · 2026-11-29

**Default values** in the Configuration dialog (#83) and **Home always reachable, with resume on start** (#87).

- **Default values.** The **Configuration** button of the header now has the tabs *Default values*, *Cloud*, *Export*
  and *Import*. *Default values* holds what step 4 asks (HCL registry user and CLI secret or your own registry, DX host,
  wpsadmin password and demo users, AI provider and key, SOPS); *Cloud* the settings and credentials of the AWS, Azure,
  OVHcloud and Google Cloud screens. Step 4 and the cloud screens start already filled in; a default only fills a value
  you have not typed. Same checks as on the screens. When a screen differs from your defaults it offers **Save as
  default** (never a silent overwrite).
- **Where the secrets go.** Desktop app: the **Windows Credential Manager** of your user (`dx-installer-wizard:defaults…`,
  through the local API of the app), never a file. Web page: only the browser tab, unless you tick **Remember the
  secrets on this device** (plain browser storage, with a warning).
- **Export / import** carries the defaults: in clear without secrets (`defaults`), their secrets only inside
  `encryptedSecrets`. Importing adds them to your defaults. The command line ignores `defaults`.
- **Home on every screen.** A Home button in the header (the logo too), a breadcrumb above each screen and
  *View › Home* (Alt+Home) in the menu bar of the desktop app. Going Home keeps your answers.
- **Resume on start.** The app and the page open on Home; an unfinished process is offered: **Continue where I left
  off** (process, step and date) or **Go to Home**, and stays resumable from an *Unfinished process* card. **Discard**
  and *Start again* now ask first.

## 2.17.2 · 2026-11-29

Desktop app: two fixes found testing 2.17.1 on Windows 11 (#85).

- **The setup closes a running app.** Running the setup with the app open failed with *Error abriendo archivo para
  escritura: ...\dx-installer-wizard.exe* (Abort / Retry / Ignore): its close step ran the 32-bit PowerShell, which
  cannot see the path of the 64-bit app. Now the setup and the uninstaller detect the app of the installation folder
  (its `.exe` is locked), ask to close it (**OK** closes it, **Cancel** stops), ask its window to close and end it after
  a few seconds, and wait until the file is released; *Retry / Cancel* if it still runs. In silent mode (the in-app
  update) they wait for the app and close it by themselves.
- **The in-app update ends the app first.** After starting the new setup the app stops its WSL server and quits at once
  (and exits anyway after 10 s); the setup waits until it has ended before it copies the files. If the setup cannot be
  started, the app stays open with the error.
- **The menu bar and the native dialogs follow the page language.** File / View / Help, *About*, every answer of
  *Check for updates…*, the question when closing with cloud jobs and the titles of *Save as* and *Choose a folder* are
  in English or Spanish as the **EN / ES** choice of the page (kept by the app in `settings.json`); until you choose,
  the Windows display language. *Help › Documentation* opens the Spanish guide in Spanish.

## 2.17.1 · 2026-11-29

Desktop app: **the cloud functions (WSL) only when a step needs them** (#82). This release is also the first real test
of the in-app updater from 2.17.0.

- **No WSL panel at start.** The panel *Cloud functions (WSL 2)* with *Start the cloud functions* is gone from the top
  of the page, and the app no longer checks WSL when it starts: generating the installation needs nothing else. Only
  the banner of a new version and the save notes stay there. Help › About shows a one-line status of the cloud
  functions.
- **The cloud screens start them on Check.** In *In the cloud: AWS / Azure / OVHcloud / Google Cloud* the form is shown
  right away; clicking **Check** starts the cloud functions first when they are not running (a short progress message,
  *Details* with the log), then runs the check. No separate start button. A discreet *Cloud functions running in
  <distro> (WSL 2)* with *Stop* replaces the old panel there.
- **Without WSL, the step says what to do.** A cloud screen shows, as soon as it opens, the command (`wsl --install`…),
  **Check again** and the alternatives (generate the installation and run it on a Linux machine, or the web installer
  in Docker). **Run install.sh in WSL** checks WSL when clicked and offers the same, with copying `dx-install/` to a
  Linux machine as the alternative. **Save as a folder…** and every download keep working with no WSL at all.
- The Azure *python3-venv* card (#76) stays in the Azure screen and restarts the cloud functions the same way.

Webinar · Hands-on labs:

- **The video of each lab.** On the download page, *What it will run*, phase 2 (the demo) shows under each stage, 0 to
  5, a link **▶ Watch the lab video** to its YouTube video (the default browser in the desktop app, a new tab on the
  web). The webinar script (Word and PDF) has the same link in each stage. The URLs live next to the other webinar
  links in `src/webinar.js`.

## 2.17.0 · 2026-11-29

- **Generated files are yours:** additional permission (AGPL-3.0 section 7) in NOTICE: the files the installer generates (dx-install/, scripts, values, RUNBOOK, exports) can be used and shared under any terms.


**Licence: from MIT to AGPL-3.0-only** (#74). From this release the whole repository (page, engine, server, chart,
image, desktop app, docs) is licensed under the GNU Affero General Public License v3.0 only: `LICENSE` has the official
AGPL-3.0 text, `NOTICE` the copyright `Copyright (c) 2026 EUROPESIP (Europe SIP Communications, S.L.)`, and every SPDX
header, `package.json`, the chart (`artifacthub.io/license`), the image label, the README, the docs, the page footer
and the disclaimer say so. **Releases up to and including 2.16.0 remain under the MIT License.** Using the installer
for your own installations does not change; whoever distributes a modified version, or offers it to others over a
network, must publish its source code under the same licence. Third-party licences are unchanged.

Desktop app for Windows: **DX Installer Wizard, by EUROPESIP** (#61).

- **The page and the generation of the installation run inside the app** (`desktop/`, Wails v3 like DX Transfer
  Studio): the same React page and JS engine, served by the app on `127.0.0.1` with a session key only its window has.
  Downloads open the native *Save as*; **Save as a folder…** unpacks `dx-install/` into a folder you choose; **Run
  install.sh in WSL** opens a WSL terminal there.
- **Cloud functions in WSL 2**: the app detects WSL (`wsl.exe --list --verbose`), shows `wsl --install` when it is
  missing (it installs nothing by itself) and, on **Start the cloud functions**, copies the server bundle into
  `~/.dx-installer-wizard` of the distribution, installs the missing tools there without `sudo` (Node.js, kubectl,
  helm, eksctl, rosa, oc, AWS CLI at the image versions, SHA-256 in `desktop/wsl/tools.lock`; the Azure CLI through
  `python3-venv` when present) and runs `server/index.mjs` on `127.0.0.1` with a token; `/api` goes to it. It stops
  with **Stop**, when the app closes, or 30 s after the app is killed (heartbeat file). Closing with a cloud job
  running asks first.
- `server/index.mjs`: new optional `HOST` (address to listen on) and `API_TOKEN` (`X-DXI-Token` required on `/api`);
  without them nothing changes for the image and the chart.
- CI: new job `desktop` (Windows `.exe` cross-compiled without cgo, NSIS per-user installer, browser-mode test
  `test/desktop.e2e.mjs`, Authenticode signature with Azure Artifact Signing on tags when the `AZURE_*` secrets exist,
  files attached to the release of the tag). Docker/Podman stays the alternative.
- README: **Ways to run the installer** (desktop app, Docker/Podman, Helm, headless) and
  [Desktop app for Windows](docs/desktop.md).
- **In-app updates** (#75), like DX Transfer Studio: the app reads `update.json` of the latest release at start and
  from *Help › Check for updates…*, shows a banner (**Install and restart**, **Release notes**, **Later**), downloads
  the file, checks its size, its **SHA-256** and its **Authenticode signature by Europe SIP Communications, S.L.**
  (WinVerifyTrust plus the signer of the signature) before running the new setup silently (`/S /RELAUNCH`, new NSIS
  option) or replacing the portable `.exe`, and restarts. Data and answers are kept; with cloud jobs running it waits.
  CI: `desktop/scripts/update-manifest.sh` writes `update.json` after signing; on tags the job creates the release
  when it is missing (notes from this changelog, marked as latest) and attaches the setup, the portable `.exe`,
  `update.json` and `SHA256SUMS`.

- **Neutral wording for the AWS cloud.** *In the cloud: AWS* and the FAQ now say "If you prefer the AWS cloud…"
  instead of talking about spending or paying; the FAQ question about AWS is now "How do I remove the AWS environment
  when I finish?". The legal warning about creating infrastructure is unchanged.
- **Spanish texts fully in Spanish.** The PostgreSQL notes (page, RUNBOOK and Word script) now say "el script de
  tablas de HCL (versión preliminar)" instead of the English "table script from HCL (early release)". The golden test
  against the frozen labs wizard stays green (it compares the lab files and commands, not these notes).
- **Desktop app: the python3-venv prerequisite of the Azure CLI** (#76). The default Ubuntu 24.04 of WSL has no
  `python3-venv`, so the Azure CLI could not be installed without `sudo` and the Azure check only said that `az` was
  missing. Now the Azure screen of the app checks the distribution (`GET /api/desktop/azure/prereq`) and explains it,
  with **Open WSL terminal to run: sudo apt-get install -y python3-venv** (a WSL terminal with that fixed command: the
  user types their own password there, the app never handles it) and **Check again**, which (re)starts the cloud
  functions so that they install the Azure CLI. Clearer message in `desktop/wsl/setup-tools.sh` too.

Google Cloud targets: a Compute Engine VM with k3s and GKE (#65).

- **In the cloud: Google Cloud** (`env-gcp`), next to AWS, Azure and OVHcloud: a **Compute Engine VM** (n2-standard-16,
  Ubuntu 24.04, 200 GB balanced disk) with k3s, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, or a
  zonal **GKE Standard** cluster (2 × n2-standard-8) with Persistent Disk (RWO), an in-cluster NFS server on a 150 GB
  disk (RWX; Filestore starts at 1 TiB) and Traefik behind a public load balancer. Price estimate in EUR
  (europe-southwest1, Madrid), European regions, the free vCPU quota of the region after *Check*.
- Everything in **one existing project**, named `dx-installer-<name>` and labelled `dx-installer=<name>`, in a VPC
  network of its own: SSH and the Kubernetes API (firewall rule / master authorized networks) only from your IP and
  the installer's; the destroy scripts delete only that and verify that nothing is left.
- **Sign-in:** a service account key pasted or loaded in the page (activated in a gcloud configuration of its own for
  the job, never stored, masked in the log), or the server's own gcloud login with `GCP_CLI_LOGIN=true`. Organisations
  that block key creation (`iam.managed.disableServiceAccountKeyCreation`) and the alternatives are explained in
  [Google Cloud environments](docs/gcp.md).
- The GKE kubeconfig holds the token of a `cluster-admin` service account: it works without gcloud.
- Server: kinds `gcp-vm` / `gke`, `POST /api/gcp/check`, `GET /api/gcp/scripts.zip`, `/api/info` → `gcp`, `gcpCli`,
  `GCP_ENABLED=false`; chart value `gcp.enabled`. Image: the Google Cloud CLI 594.0.1 (slim, system Python) with
  `gke-gcloud-auth-plugin`. Desktop app: gcloud in the WSL tools. Headless: `envSource: "gcp"`, `gcpKind: "vm" | "gke"`.

## 2.16.0 · 2026-11-29

Export and import of the configuration (#66).

- **Configuration › Export / Import** (header of the page): the answers in `dx-installer-config.json`, in the answers
  format of the headless mode (`schemaVersion` 1, only the values that differ from the defaults), so the same file
  works in the page and with `dx-installer generate --answers`. The settings of the cloud screens go in `cloud`
  (AWS region and name, Azure resource group and name, OVHcloud project, region and name), never their credentials.
  Without secrets by default: safe to share and to commit.
- **Secrets only on request, encrypted with a passphrase** in the browser (WebCrypto: PBKDF2-SHA256 with 600 000
  iterations and a random salt, AES-256-GCM with a random IV, `encryptedSecrets.formatVersion` 1): HCL registry, AI
  keys, passwords, the TLS private key and the cloud credentials typed in the session; never in plain text. The CLI
  ignores `encryptedSecrets` with a warning.
- **Import** by drag and drop or file picker: checked with the answers schema, the passphrase asked only when the
  file has secrets (a wrong one gives a clear error; the file can also be imported without them), and the list of
  changes before applying. New `src/answers.js` (the schema and its checks, shared by the page and the headless
  mode) and `src/config-file.js`. See [Export and import the configuration](docs/config-file.md).

OVHcloud Public Cloud as an infrastructure target, next to AWS and Azure (#64).

- **OVHcloud instance (k3s) and OVHcloud Managed Kubernetes (MKS).** *Create an environment* › *In the cloud:
  OVHcloud*: one Public Cloud instance with k3s, Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`
  (the counterpart of EC2 and the Azure VM, b3-64 by default), or an MKS cluster (free plan, 2 × b3-32) with Cinder
  (`dx-deploy-rwo`), an NFS server on a Cinder volume (`dx-deploy-rwx`, nfs-ganesha provisioner) and Traefik behind a
  Public Cloud Load Balancer. Price estimate in EUR (OVHcloud public catalogue), European regions of the project
  (DE1 by default), live log, kubeconfig that works from outside, deletion from the page. Scripts in `server/ovh/`
  (`instance-create.sh`, `instance-destroy.sh`, `mks-create.sh`, `mks-destroy.sh`), also usable from a terminal with
  `~/.ovh.conf`. See [OVHcloud environments](docs/ovh.md).
- **One project, names instead of tags.** Everything goes into one Public Cloud project and is named
  `dx-installer-<name>` (the MKS node pool too, so its nodes are named after it; the load balancer and the volumes the
  cluster creates carry the cluster's id); the destroy scripts delete only what carries exactly those names, so a project with
  other machines can be used safely. The instance's security group allows SSH and the Kubernetes API only from your IP
  and the installer's (made with a temporary OpenStack user of the project, deleted when the script ends); the MKS API
  uses IP restrictions.
- **Credentials.** An API application key, secret and consumer key (restricted to `/cloud/project/<id>/*`) and the
  project id, typed in the page (masked in the log, never stored) or, only when the server runs with
  `OVH_CONF_LOGIN=true`, the server's own `~/.ovh.conf`. The API client `server/ovh/ovh.py` uses only the Python
  standard library: no new tool in the image. New server endpoints `/api/ovh/check` and `/api/ovh/scripts.zip`;
  `OVH_ENABLED=false` (chart `ovh.enabled=false`) hides the OVHcloud functions.
- **European sovereign cloud.** The OVHcloud card and the OVHcloud screen carry a *European sovereign cloud* badge
  (with the EU flag) with its reason: a European company, data centres in the EU, not subject to the US CLOUD Act.
- Tested on OVHcloud, DE1: instance and MKS created and deleted with the scripts and from the page, nothing named
  `dx-installer-*` left in the project.

The Webinar preset as hands-on labs (#68):

- **Webinar · Hands-on labs (12 Nov 2026).** The preset (formerly *Webinar · Showroom*) says that it reproduces the
  HCL webinar "Deploy HCL DX Compose in Minutes" of that day to practise its labs, and links the official HCL webinar
  and the EUROPESIP playlist "Deploy HCL DX Compose in Minutes: Hands-On Labs by EUROPESIP", with every lab as a
  separate video (new videos for advanced features not covered in the webinar, for example HCL DX Leap or Foundry,
  will be added there). The same links on the first page of the webinar script (Word and PDF) and in its references,
  and a "Webinar and labs" section in the README and the docs index (the showroom link stays).

Release fixes:

- Product texts (README, docs, page) say the code is public and **open source** (MIT); the local WSL2 option says
  "no cloud account needed", and *Create an environment* says that on your machine it uses your own resources and in
  the cloud the provider bills what you create.
- New screenshots (README, docs, and the welcome and deployment pictures of the webinar script in Word and PDF) with
  the current name *DX Installer Wizard, by EuropeSIP* and the *Configuration* button, in English and Spanish.

## 2.15.0 · 2026-11-29

Microsoft Azure as an infrastructure target, next to AWS (#62).

- **Azure VM (k3s) and Azure AKS.** *Create an environment* › *In the cloud: Azure*: one virtual machine with k3s,
  Longhorn and the StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx` (the counterpart of EC2, Standard_D16s_v7 by
  default), or an Azure Kubernetes Service cluster with Azure Disk (`dx-deploy-rwo`), Azure Files NFS (`dx-deploy-rwx`)
  and Traefik behind a public load balancer (the counterpart of EKS, 2 × Standard_D8s_v7). Price estimate (West Europe),
  live log, kubeconfig that works from outside, deletion from the page. Scripts in `server/azure/` (`vm-create.sh`,
  `vm-destroy.sh`, `aks-create.sh`, `aks-destroy.sh`), also usable from a terminal with `az login`. See
  [Azure environments](docs/azure.md).
- **One resource group, least privilege.** Everything goes into a resource group that already exists and carries the
  tag `dx-installer=<name>`: a service principal with the Contributor role on that group is enough. The VM's network
  security group allows SSH and the Kubernetes API only from your IP and the installer's; the AKS API uses authorized
  IP ranges. AKS keeps its nodes, disks and load balancer in a node resource group named after the environment, deleted
  with the cluster.
- **Sign-in.** A service principal typed in the page (masked in the log; the Azure CLI keeps that job's sign-in in a
  folder of its own, deleted when the job ends) or, only when the server runs with `AZURE_CLI_LOGIN=true`, the server's
  own `az login`. New server endpoints `/api/azure/check` and `/api/azure/scripts.zip`; `AZURE_ENABLED=false` (chart
  `azure.enabled=false`) hides the Azure functions; the NetworkPolicy allows egress when AWS or Azure is enabled.
- **Image:** the Azure CLI 2.93.0 (Microsoft package repository, pinned with `AZURE_CLI_VERSION`).
- **Fix, headless:** the comment that `secrets.env` carries when values are left to fill in contained the text
  `PUT-YOUR-`, so `install.sh` kept saying *Values still to fill in* after every value was filled. Found while running
  stage 0 of a generated folder on the Azure VM.
- Tested on Azure, West Europe: VM and AKS created and deleted with the scripts and from the page, nothing left in the
  resource group.

## 2.14.0 · 2026-11-26

Traefik is the Ingress controller installed by default, and two fixes found in the end-to-end test of 2.13.0 on AWS.

- **Traefik, installed by default** (#60). The Ingress class was already Traefik by default, but the folder expected
  the controller to be in the cluster: k3s brings one, a generic cluster without it left DX unreachable. Now, on
  Kubernetes, the first step of stage 0 installs Traefik with Helm (chart `traefik/traefik` 42.4.3, Traefik v3.7.20,
  namespace `traefik`, `LoadBalancer` Service, IngressClass `traefik` that is not the default class, 10 minute read
  timeouts for DAM uploads, `lab-base/traefik-values.yaml`) **only when the cluster has no IngressClass `traefik`**; with
  one (k3s on the EC2 instance or the PoC, a Traefik installed before) it does nothing. Every decision is a default:
  the wizard option *Install Traefik if the cluster has none* and the headless answers `INGRESS_INSTALL` (`true`),
  `TRAEFIK_NS` (`traefik`) and `TRAEFIK_SERVICE` (`LoadBalancer`, `NodePort`, `ClusterIP`). ingress-nginx and other
  classes work as before (never installed), OpenShift keeps its Routes, and the basic preset never installs it. With
  your own registry for every image (#51) Traefik's chart and image are in the inventory and its namespace gets the pull
  secret. `server/aws/eks-create.sh` puts Traefik behind the Network Load Balancer by default (`INGRESS=nginx` keeps
  ingress-nginx, whose project is retired upstream); `eks-destroy.sh` deletes either. `uninstall.sh` leaves the
  controller in place (it is shared by the cluster): `helm uninstall traefik -n traefik` removes it.
- **Own registry, *HCL images only*: DXClient too.** The push Jobs of Hello DX and ÓRBITA run HCL DXClient, a chart
  default (`hclcr.io/dx-public/dxclient`) that the folder did not write, so it was still pulled from hclcr.io. It now
  comes from your registry (`<registry>/dx-public/dxclient:…`), with the pull secret copied to the namespace of the
  release. The DX Delivery Operator is unchanged (its image already brings DXClient). Found in the AWS test of 2.14.0.

- **ÓRBITA on Traefik.** The ÓRBITA chart creates its Ingress with class `nginx` by default, which a Traefik never
  serves: `/orbita-api` answered 404 from DX on the EC2 environment, a PoC k3s or any cluster with Traefik. The step
  now sets `ingress.className` to the class of the cluster (Traefik or the one written in *Other*); with ingress-nginx
  nothing changes. Existing installations: `helm upgrade orbita … --reuse-values --set ingress.className=traefik`.
- **`install.sh --yes` without a terminal** (a CI job, a Pod, a background shell) with OpenBao: `lab-cicd/openbao-secrets.sh`
  stopped with `/dev/tty: No such device or address`. It now says which variable to export (`HCL_HARBOR_TOKEN`,
  `WPSADMIN_PASSWORD`...) and the demo users take the wpsadmin password, as pressing Enter does.

## 2.13.0 · 2026-11-26

DX Delivery Operator 0.17.0, your own LDAP or Active Directory, your own registry for every image (air-gapped), time zone and HCL prerequisites checker, version pinning of older folders, and `install.sh` inside a Pod.

- **Own registry for every image and chart, for air-gapped installations** (#51). *Use another image registry* gets a
  scope: *HCL images only* (default, the folder is the same as before) or **All images and charts**. With the second
  one nothing comes from a public registry: the folder brings an inventory for the chosen preset (`mirror/IMAGES.txt`,
  `mirror/images.json`, source → target), `mirror/mirror-images.sh` (skopeo, crane or oras for the images, helm pull +
  helm push for the charts, `--dry-run`, `--save` / `--load` for a registry with no Internet; logins as environment
  placeholders, no secrets) and a pre-flight, `mirror/check-images.sh`, that `install.sh` runs as its first step after
  creating the pull secret in every namespace (and on their `default` ServiceAccount). Every image and chart reference is
  rewritten: values and manifests, the Helm repositories (`helm repo add` → `oci://`), the operator charts, the
  Keycloak operator and DX Delivery Operator CRD manifests (downloaded into `mirror/manifests/`), and the images the
  charts use by default (`mirror/values/<chart>.yaml`). Also the ldapsearch test pod of an existing directory (#52) and the DX Delivery Operator 0.17.0. Path layout: `<registry>/<original registry>/<path>` (default)
  or flat. The CA of the registry goes to `internals-ca/registry-ca.crt`. Headless answers: `REGISTRY_SCOPE`,
  `REGISTRY_LAYOUT`, `REGISTRY_CHARTS_PATH`, `MIRROR_TOOL`, `MIRROR_PREFLIGHT`. Guide and known limits:
  [docs/air-gapped.md](docs/air-gapped.md). The frozen engine is untouched (output layer `src/mirror.js`).
- **Directory: your LDAP or Active Directory, not only the demo OpenLDAP** (#52). Stage 2 of the page now offers
  *OpenLDAP with demo users* (default, unchanged), *Your LDAP*, *Your Active Directory* or *No directory*. With an
  existing directory no OpenLDAP is installed: `lab-directory/custom-values.directory.yaml` gives DX the native LDAP
  block of the chart (`type: other`, `serverType` Custom or Microsoft Active Directory, `customLdapSecret`), LDAPS with
  the CA of the directory, `preferredLanguage`, and, only when the directory is not shaped like the chart expects, a
  configuration override with its filters, object classes, search bases and login attribute (`uid`, `mail`,
  `sAMAccountName`, `userPrincipalName`). `install.sh` tests the connection before DX (ldapsearch from a temporary
  pod), gives the Administrator role to the admin group (XMLAccess), and Keycloak federates the same directory
  (read-only, vendor `ad` for Active Directory). **The bind password is never written in the folder**: `install.sh`
  asks for it or reads `DIR_BIND_PASSWORD` (OpenBao: `dx/<DX_NS>/ad bindPassword`; or an existing Secret). ÓRBITA does
  not give its demo roles to users of your directory unless `ORBITA_DEMO_PEOPLE` says so. Every setting is a default
  that can be changed, also in headless mode (`dir` `ldap` / `ad`, `DIR_*`). The Active Directory option changes: the
  folder is `lab-directory/` (was `lab-ldap-ad/`), there is no `dx-ad-bind` Secret with the password in clear, and the
  `AD_*` keys are still read; the basic preset keeps `BASIC_LDAP_*` with the same values and also takes `DIR_*`.
  BUILD-INFO.txt names the directory (it said OpenLDAP without one). See [docs/directory.md](docs/directory.md).
- **DX Delivery Operator 0.17.0** (was 0.13.0; #53). The CI/CD extra installs chart
  `oci://ghcr.io/europesip/charts/dx-delivery-operator` 0.17.0 and applies its twelve CRDs first, the new
  `DXJavaExtension` included (also deleted by `--cleanup` and with an Argo CD health check). The installer still sets
  only `dxclient.acceptLicense=true`: the 0.15.0 security context defaults (no fixed UID, `runAsNonRoot`,
  `RuntimeDefault` seccomp, works on OpenShift `restricted-v2`) and `javaExtensions.enabled: false` (no webhook, no
  cert-manager) are kept as they come. The hello sample and the other CRDs are unchanged. A newer operator already in
  the cluster is never downgraded (#2). Docs: docs/openbao.md.
- **Older folders against a newer cluster** (#2). A generated folder records what it was generated with: bundle format
  2, the installer version and the pinned charts at the top of `install.sh` (also `prepare.sh` and `demo.sh`), in its
  header and in `BUILD-INFO.txt` (`bundle.format`, `operator`). The DX Delivery Operator, OpenBao, External Secrets
  Operator and Argo CD are never downgraded: if the cluster already runs a newer chart, the step keeps it and says so
  (the operator is looked for in every namespace, its CRDs are cluster-wide, and its CRDs are not re-applied).
  `install.sh` stops at the start, with the versions that differ, when a newer operator in the cluster does not serve
  the kinds of the folder; step OP-2 checks them before applying the hello sample. `--cleanup` deletes every kind of the
  operator the cluster serves, one by one. Without CI/CD only the version lines are new.
  See [docs/troubleshooting.md](docs/troubleshooting.md).
- **DX settings in the Advanced section: time zone and HCL prerequisites checker** (#3). Two new options on the
  details page, each with an (i) explanation: *Time zone of the DX containers* (IANA name, default `Europe/Madrid`,
  with suggestions; an invalid name is refused with a clear message) and *HCL prerequisites checker* (on by default, as
  in the chart). They set `configuration.containerTimezone` (also in the Search values, so DX and Search stay in the
  same zone) and `configuration.prereqsChecker.enabled` of `lab-base/custom-values.yaml`. The comment of the checker is
  corrected: it is a sidecar in the pods with volumes that checks them every day at 08:00 and only writes to its log; it
  never blocks a pod. RUNBOOK.md, the webinar Word/PDF script and BUILD-INFO.txt describe both settings, with the HCL
  warning: with WCM syndication or DAM Staging, every DX environment must use the same time zone. Headless answers:
  `DX_TIMEZONE`, `prereqsChecker`. With the defaults the values are the same as before (only the comments change);
  the frozen engine is untouched (output layer `src/dxconfig.js`).
- **`install.sh` inside a Pod** (#34): the cluster check uses `kubectl get --raw /version` instead of
  `kubectl version`, which goes to `localhost:8080` with kubectl 1.35 when there is only the in-cluster ServiceAccount
  and no kubeconfig. The summary shows `in-cluster (ServiceAccount)` when there is no kubeconfig context. Output layer
  (`src/retry.js`): the engine and the golden test are unchanged.
- **DX Delivery Operator 0.13.0** (was the *Script Application operator* 0.11.0; operator #52): the CI/CD extra
  installs the renamed operator, chart `oci://ghcr.io/europesip/charts/dx-delivery-operator` and CRDs from
  `europesip/dx-delivery-operator`; every text of the wizard, the RUNBOOK and the docs uses the new name. Includes the
  operator 0.12.0 changes (artifact kinds `theme` and `app`).

## 2.12.0 · 2026-11-22

- **Script Application operator 0.11.0** (was 0.3.1; operator #44, #45, installer #43). The CI/CD extra installs operator
  0.11.0 and applies its 11 CRDs before `helm upgrade` (new: DXWCMLibraryImport, DXWCMLibraryExport, DXExport,
  DXXMLAccess, DXWCMAdminTask); Argo CD health checks and the cleanup cover the new kinds. The hello sample's
  DXConnection uses the new field names `portalCredentialsSecret` and `tlsCASecret` (the old `credentialsSecret` and
  `caSecret` are still accepted by the operator, with a `DeprecatedField` warning) and states `runtime: compose`. The
  operator now asks for 500m CPU / 512 MiB (resource estimator updated). Existing installations: apply the CRDs of
  0.11.0 and `helm upgrade dxop … --version 0.11.0` (RUNBOOK step OP-1 does both); their resources keep working.

- **Docs: DX Core vs Web Engine and external databases** (#41). [docs/core-vs-webengine.md](docs/core-vs-webengine.md): every difference found with #38 in one page — measured product versions (WebSphere ND 9.0.5.29 on IBM Java 8 vs Open Liberty 26.0.0.9 on Semeru 21, RHEL 8.10 vs 9.8), chart values and credentials, tools (ConfigEngine and Config Wizard only on Core, DXClient common, XMLAccess on both), LDAP, database (the Core transfer is only possible with ConfigEngine), import/export (DXConnect vs dxFileTransfer, WCM formats), login, URLs. [docs/databases.md](docs/databases.md): existing server vs test instance per database and runtime, editions and licences, HCL CF239 support, what the installer and the operator create (#40). No change to the generated installation.

## 2.11.0 · 2026-11-22

- **The DX server: DX Compose or DX Core** (#38). *Choose what to install* → *DX server*: **DX Compose (Web Engine)**,
  preselected as always, or **DX Core**, the traditional HCL Digital Experience 9.5 server on WebSphere Application
  Server, from the same chart. Headless: `DX_RUNTIME=compose|core` (default `compose`), also with the `basic` preset.
  Phase 1 for Core: the base portal, with or without DAM, on Derby; the directory, the external database, IQ, Search,
  HCL Leap, the Script Application extra and the CI/CD and Keycloak options are switched off with a note. Core values:
  image `dx/core` (the chart default `dx-compose/core` does not exist in hclcr.io), the secrets `dx-core-wps`,
  `dx-core-was` and `dx-core-configwizard`, `volumes.core` (profile, log, tranlog on `SC_RWO`), `networking.core.host`.
  What Core configures differently, for phase 2: [docs/dx-core-phase2.md](docs/dx-core-phase2.md).
- **Label `dx.europesip.com/runtime`** (`compose` | `core`) on the DX namespace: always with Core and with the `basic`
  preset, so Backstage and the operator can tell the two apart. With DX Compose outside the `basic` preset the
  generated folder is exactly the same as in 2.10.0.

## 2.10.0 · 2026-11-18

- **Preset `basic`: its own PostgreSQL** (#35, `BASIC_PG`): a CloudNativePG Cluster in the DX namespace (the shared
  namespace of the labs is the DX namespace), made with the CNPG operator that is already in the cluster (its install
  and removal are taken out; the install stops if the operator is missing), then the transfer from Derby (~15 min more),
  as Lab 2B. Copy `setup-postgres-dx.sql` into `lab-bbdd/` before `install.sh`. Off by default.

## 2.9.0 · 2026-11-18

- **Preset `basic`: an LDAP that already exists** (#35): `BASIC_LDAP_HOST`, `BASIC_LDAP_PORT`, `BASIC_LDAP_SUFFIX` and
  `BASIC_LDAP_SECRET` (a Secret with `bindUser`/`bindPassword` already in the DX namespace). DX authenticates against
  that directory as in Lab 2A (wpsadmin still works); nothing is installed in another namespace. Off by default.

## 2.8.0 · 2026-11-18

- **Headless preset `basic`** (#32): a simple test portal (Lab 1: DX Compose with Derby) for an unattended Job in
  the same cluster, such as the *Install a new portal › Basic* button of the HCL DX plugin of Backstage. Only the DX
  namespace is created and cleaned up. `IMAGE_PULL_SECRET` uses a pull secret that already exists (no personal HCL
  token; `helm pull` reads it too), and `TLS_ISSUER` gives the Ingress a cert-manager certificate. `BASIC_DAM` (default true: Lab 1
  complete with DAM and Content Composer; false: Web Engine only, about half the resources). Off by default:
  the other presets produce the same folder.
- **Image:** the headless CLI (`node bin/dx-installer.mjs`) and `openssl`, so a Job with the installer image can
  generate the folder and run `install.sh`.

- `catalog-info.yaml` (commented) so that the EUROPESIP developer portal (Backstage) shows the wizard in its catalog
  (#21). Metadata only: no change to the wizard, its image or its chart.

- The demo LDAP users get **`displayName`** ("<name> <surname>", for example Macarena Cortés): HCL People Service
  shows it (its LDAP mapping is `displayName=displayName`); before, the directory listed people without a display name.

- **SOPS (age) for the base secrets of the webinar**, optional and off by default (*Your details › SOPS: encrypted
  secrets*): one or more age **public** keys, each with an optional name; a private key is refused. The zip gets
  `.sops.yaml` (every key, names as comments), prepare.sh a last step that encrypts `lab-base/secret-harbor.yaml` and
  `lab-base/secrets.yaml` with the real `sops` CLI (again, if a demo decrypted them), step 1-1 decrypts them, and the
  RUNBOOK says who can decrypt and how to add or remove a key (`sops updatekeys`). BUILD-INFO.txt names the keys.
- **Webinar, step 0-3:** the HCL Harbor CLI secret is no longer on the command line (nor in RUNBOOK.md / demo.sh): only
  the user, Helm asks for the password; then `ls -l charts/`. Without a terminal, demo.sh reads it from the pull secret.
  The pull secret has its own file, `lab-base/secret-harbor.yaml`.
- **Webinar, IQ deployment key:** back in `lab-iq/custom-iq-values.yaml`, with a comment that says why (hcl-dx-iq 1.0.3
  cannot read it from a Secret) and how to keep it out of Git in clear text (SOPS or `--set`); the Secret
  `iq-deployment-key` and the `--set` of step 4-3 are gone.
- **Webinar, step 0-1:** `kubectl top nodes` (CPU and memory in use on each node), as in the video; it does not stop
  the demo when the cluster has no metrics-server.
- Webinar: no Keycloak/ÓRBITA mentions in the comments of the PostgreSQL cluster and the LDAP layer.

- **Headless mode**: the engine runs without the web page, in Node. `import {generateInstall, schema} from
  "hcl-dx-compose-installer/headless"` and the CLI `dx-installer generate --answers answers.json --out dir` take the
  answers of the wizard (same keys as the page) and return the same `dx-install/` folder. For automation, e.g. a
  Backstage template "New HCL DX environment"; the folder is still installed by a person with real `helm`.
- **No secrets by default**: credentials are refused in the answers; the passwords the installation needs are generated
  at random into `secrets.env`, which the scripts read; `secretFiles` lists the files to keep out of Git. With
  `secrets: "include"` the folder is the same as the page download.
- `schema()` / `dx-installer schema`: JSON Schema of the answers. Examples in `docs/headless-examples/`. Docs:
  [docs/headless.md](docs/headless.md). No change to the web page or the generated folder.

- **TechDocs for Backstage** (#28): `mkdocs.yml`, an overview page for the catalog, a **requirements** page
  (installer and generated installation) and the headless page, in English and Spanish; `catalog-info.yaml` gets
  `backstage.io/techdocs-ref`, so the EUROPESIP Internal Developer Portal shows the docs. Links to files outside
  `docs/` are absolute GitHub links now.

## 2.7.1 · 2026-11-10 · New name: DX Installer Wizard, by EuropeSIP

- **The installer is now called "DX Installer Wizard"** (by EuropeSIP), in the web page, the README, the generated
  files, the Word and PDF scripts and the chart notes: the old name, "HCL DX Compose Installer", could suggest an HCL
  product. It is not: it is an open-source tool by EuropeSIP for HCL DX Compose. Nothing else changes (same repository,
  image and chart names).

## 2.7.0 · 2026-11-10 · Corporate CAs (LDAPS, PostgreSQL over SSL), sign-in by e-mail, the webinar showroom

- **OpenLDAP and PostgreSQL always come with SSL** (any configuration that installs them), as a corporate directory and
  database would: two corporate root CAs, *EUROPESIP Corporate Directory Root CA* and *EUROPESIP Corporate Database
  Root CA*, whose certificates stay in `internals-ca/` (what corporate IT would give you); `prep-pki/` plays the part
  of corporate IT (CA keys and server certificates, preparation only). OpenLDAP serves LDAPS (636) and requires TLS
  (`olcSecurity: tls=1`); PostgreSQL (CloudNativePG) uses its own server certificate and rejects any connection
  without SSL (`hostnossl all all all reject`). The OpenSearch CA stays separate.
- **DX trusts the corporate CAs** through `configuration.webEngine.customTruststoreSecrets` (secret `dx-corporate-cas`),
  connects to the LDAP over LDAPS (`port: 636`, `sslEnabled: true`) and to PostgreSQL with
  `?sslmode=verify-full` (the only form that works in every step of CF239 and validates the certificate: see the
  showroom `issues.md`). Keycloak federates the LDAP over LDAPS with the directory CA in its truststore.
- **Sign in with the e-mail or the short name**: a configuration override (`loginProperty` `uid` and `mail` on the
  `ldapRegistry` of the chart), next to the `preferredLanguage` one.
- **The demo LDAP users carry the real EUROPESIP names and e-mails** (uid, groups and passwords unchanged).
- **Webinar, stage 2**: a basic LDAP layer first (`custom-values.ldap-basic.yaml`, plain 389), then step 2-3 uploads the
  corporate CAs and applies the complete layer (overrides + LDAPS), and step 2-4 closes plain LDAP live. The webinar
  folder also includes `lab-ldap/example-active-directory.yaml`, an advanced Active Directory example (not applied).
- **IQ 1.0.3 ignores `dbTlsEnabled`**: with the IQ database in PostgreSQL, `pg_hba` keeps an exception for `iqdb` only.
- **The webinar showroom**: the generated webinar files (credentials redacted), the slides and the video are published
  in their own repository, [hcl-dx-compose-showroom](https://github.com/europesip/hcl-dx-compose-showroom).

## 2.6.0 · 2026-11-10 · Webinar more live, supportability

- **Webinar, stage 0 live**: `prepare.sh` now only creates the namespace of the third-party tools and installs OpenLDAP
  and PostgreSQL. The demo creates the DX namespace (it shows the generic YAML and the OpenShift one, with the SCC
  annotations HCL requires, then applies one), signs in to the HCL Harbor and pulls the charts.
  The OpenLDAP admin secret moves to `lab-ldap/secrets.openldap.yaml`; the DX bind secret is applied in step 2-1.
- **LiteLLM opens stage 4, with IQ** (HCL feedback: installing it before DX was confusing), in the installation and in
  the webinar: only IQ uses it, and the HCL documentation has it under IQ. Without IQ it is not installed.
- **DX checked with `kubectl port-forward` before the Ingress** (new step after the DX install, installation and webinar):
  most installation problems come from the network, so DX is reached first through a tunnel to its HAProxy, without
  Ingress, DNS or open ports; it shows the HTTP code and never fails.
- **Administrator role for dxadmins (XMLAccess), new step 2-2** with its file `lab-ldap/admin-role.xml`, generated by the
  installer (demo OpenLDAP only; until now the webinar added it by hand).
- **Search Admin UI enabled** (`configuration.searchMiddleware.adminUI.enabled: true` in `custom-values.search.yaml`, off
  by default in the chart): content sources, crawlers and field mappings at `/dx/ui/search/admin-ui`.
- **OpenSearch certificates, one step each** (5-1 to 5-5): the CA, the admin, node and client certificates and the
  secrets, every command visible instead of a loop.
- **IQ deployment key with `--set`**: it leaves `custom-iq-values.yaml` for the Secret `iq-deployment-key`
  (`lab-iq/secrets.yaml`); the IQ install reads it into a variable and passes it with `--set`, because chart 1.0.3
  cannot read it from a secret yet.
- RUNBOOK and Word/PDF script: the two usual ways to create Kubernetes objects (imperative and declarative) and why the
  webinar follows the declarative one (GitOps); the values layers, `--reuse-values` and the single values file.
- **Supportability** (user feedback): `BUILD-INFO.txt` in the folder (installer version, platform, Ingress, Helm and
  options, no secrets) and the same stamp at the top of the scripts and the RUNBOOK; `support/environment-info.sh`
  (workstation, tools, cluster, Ingress and the access to DX layer by layer), also added to `--collect`; an access
  diagnosis step after the Ingress (DX through `kubectl port-forward`, Ingress controller, port 443, DNS).
- **Fixes found in the release tests**: the single-node PoC (WSL2 / Linux) waits for the ServiceAccount `default` of a
  k3s installed seconds before (step 0-1 failed); the new VPC of the AWS EC2 environment uses `10.100.0.0/16` instead of
  `10.42.0.0/16`, which is the pod network of k3s (the pods could not reach the Kubernetes API and Longhorn never got
  ready). A VPC range inside the k3s networks is now refused. The access diagnosis tries every address of the Ingress
  (LoadBalancer, node external and internal, the resolved one) before saying that port 443 fails: in a cloud the k3s
  LoadBalancer shows a private address.
- **Helm 3 compatibility**: the scripts generated for Helm 4 adapt `--wait=legacy` and `--force-conflicts` by themselves
  when they find Helm 3.
- **Frequent errors** page ([docs/troubleshooting.md](docs/troubleshooting.md)): k3s inside WSL and ports 80/443, `nip.io`
  blocked by DNS, Helm 3, `ImagePullBackOff`, the LiteLLM variables; linked from the README and the FAQ.

## 2.5.0 · 2026-11-09 · Scope disclaimer

- **Scope disclaimer** ([#5](https://github.com/europesip/hcl-dx-compose-installer/issues/5)): *Get started* opens a dialog
  with what the installer is for and what it is not (demos and PoCs, no production tuning, the most frequent options,
  Professional Services for large environments, provided as is under the MIT licence). It must be accepted every time
  the wizard starts. The same text opens the generated RUNBOOK.md and the webinar Word/PDF guide.

## 2.4.1 · 2026-11-08 · Script Application operator 0.3.1

- The operator is installed at **0.3.1**: one XMLAccess request at a time to DX (concurrent ones were sometimes answered
  empty and a page or a theme showed `DXError` for a while).

## 2.4.0 · 2026-11-08 · Script Application operator 0.3.0

- The operator is installed at **0.3.0**, whose resources all have the DX prefix: the hello sample is now a
  `DXScriptApplication` (and `DXPage`), and the Argo CD health checks and `--cleanup` use `DXScriptApplication`,
  `DXDamCollection` and `DXDatabase` (DXDatabase now supports PostgreSQL, Oracle and SQL Server).
- Re-running an older installation: the new hello sample adopts the application already in DX; the old
  `ScriptApplication` stays in Kubernetes (see the migration notes of the operator 0.3.0 to remove it).

## 2.3.1 · 2026-11-08 · Script Application operator 0.2.1

- The operator is installed at **0.2.1**: it manages DX **themes** too (DXTheme), and it no longer stays in `DXError` (HTTP
  401) after DX restarts — which happens in every installation, since DX is upgraded after the operator is installed.
- Its CRDs are applied from the operator's tag before its chart: Helm only installs CRDs on the first install, so
  re-running the installation over an older operator now gets the new DXTheme CRD too.
- Argo CD health check and `--cleanup` cover DXTheme.

## 2.3.0 · 2026-11-08 · Keycloak theme, logout, retries and resources

- **Keycloak login theme**: the default Keycloak theme (with the Keycloak logo) or, ticking *EUROPESIP login theme*, an
  EUROPESIP theme (logo, colours, gradient background) mounted from a ConfigMap. **Full logout**: "Log out" in DX also
  ends the Keycloak session.
- **Downloads are retried** in `install.sh` (charts, repositories, manifests); a `helm upgrade` is retried only when the
  chart could not be downloaded.
- **Resource estimate**: the deployment pages, the download page and RUNBOOK.md show the CPU and memory the chosen
  installation asks for, split into HCL software, prerequisites and extras, with the warning that the HCL requirement only
  covers the HCL software. The AWS sizes are checked against the biggest installation.
- **AWS**: cost per hour, per day and per month (24×7) in the breakdown of the chosen size.
- **Webinar script (Word / PDF)**: an appendix on the advanced options and the resources.
- `install.sh --collect` no longer warns "could not copy the Liberty logs" when they were copied.

## 2.2.0 · 2026-11-08 · Own image registry, Keycloak, version on screen

- **Version and build date in the footer**, so it is clear which release is running.
- **Use another image registry** (replaces the "air-gapped, under construction" option): the HCL images and charts come
  from your Harbor, Quay, Artifactory... instead of hclcr.io, with a dialog explaining the conditions (a copy of the
  images with the same names, or a proxy / mirror). The HCL account e-mail is asked separately, only for the PostgreSQL
  table script.
- **Keycloak (single sign-on)**, pre-integrated with the OpenLDAP of the installation, optional and independent of
  OpenBao: official operator, realm with LDAP federation, and the OIDC layer of DX. The optional IQ checks sign in with
  the portal form when it is on, and ÓRBITA 3.1.2 is used. Why each setting is there: [docs/third-party.md](docs/third-party.md).
- The Script Application operator is installed at 0.1.3 (works with DX on OpenID Connect).
- [docs/third-party.md](docs/third-party.md): the peculiarities of every third-party product (OpenLDAP, PostgreSQL,
  LiteLLM, MCP, OpenBao, Argo CD, Keycloak).

## 2.1.2 · 2026-11-08 · Advanced CI/CD

- **Advanced CI/CD** in the Custom deployment: OpenBao (secrets manager) with External Secrets Operator, Argo CD and the
  Script Application operator; off by default, not on OpenShift yet.
- **Use the secrets manager**: no credential in the zip; only the Harbor user is asked. [docs/openbao.md](docs/openbao.md).
- The image build retries its downloads (2.1.0 and 2.1.1 were tagged but never published because of a GitHub outage
  and a fix of that fix).

## 2.0.x · 2026-11-07

- 2.0.0: the new installer (React + Tailwind, own engine, AWS environments, quick deployments including the webinar).
- 2.0.1 - 2.0.3: ROSA sign-in, documentation, webinar script in Word and PDF, folders named after their content, MCP over
  HTTPS, Claude directly (Anthropic API) as AI provider.
