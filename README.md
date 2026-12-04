<p align="center"><img src="public/europesip-logo.svg" alt="EUROPESIP" width="260"></p>

<h1 align="center">DX Installer Wizard</h1>

<p align="center"><i>for HCL DX Compose · by EuropeSIP (not an HCL product)</i></p>

<p align="center"><b>From zero to a working HCL DX Compose, step by step.</b><br>
A guided web installer for proofs of concept and test environments, by <a href="https://www.europesip.com">EUROPESIP</a>.</p>

<p align="center"><b>English</b> · <a href="README.es.md">Español</a> · <a href="docs/faq.md">FAQ</a> · <a href="docs/troubleshooting.md">Frequent errors</a> · <a href="docs/deploy.md">Docker and Helm</a> · <a href="docs/aws.md">AWS</a> · <a href="docs/azure.md">Azure</a> · <a href="docs/ovh.md">OVHcloud</a> · <a href="docs/gcp.md">Google Cloud</a> · <a href="docs/how-it-works.md">How it works</a> · <a href="CHANGELOG.md">Releases</a></p>

<p align="center"><img src="docs/images/welcome.en.jpg" alt="The welcome page of the installer" width="860"></p>

## What it does

- 🧭 **Guides you, one screen at a time**, in English or Spanish (it starts in your browser's language).
- ☸️ **Gets your environment ready.** It checks your cluster, or creates one for you: on your PC (WSL2), on a Linux
  machine, on AWS (EC2 + k3s, EKS, ROSA), on Azure (VM + k3s, AKS), on OVHcloud (instance + k3s, MKS) or on Google Cloud (VM + k3s, GKE), with a cost estimate and one-click deletion; optionally it [installs DX on it right away](docs/auto-install.md), with your own host name and a Let's Encrypt certificate.
- 🚀 **Installs what you choose:** Everything, Custom, or the **Webinar · Hands-on labs** preset, in clear stages:
  0 Prerequisites · 1 Base DX · 2 LDAP · 3 External database · 4 AI Assistant · 5 Search.
- 📦 **Hands you a ready-to-run installation:** scripts filled in with your values, a RUNBOOK and, for the webinar,
  the presenter's script in Word.

<table>
<tr>
<td width="50%"><img src="docs/images/environment.en.jpg" alt="Choose where to create the environment"><br><sub><b>Your environment</b>: your PC, a Linux machine, AWS, Azure or OVHcloud</sub></td>
<td width="50%"><img src="docs/images/aws.en.jpg" alt="AWS options with a price estimate"><br><sub><b>AWS</b>: price estimate, live progress, delete it when you finish</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/azure.en.jpg" alt="Azure options with a price estimate"><br><sub><b>Azure</b>: a VM with k3s or AKS in your resource group, price estimate, delete it when you finish</sub></td>
<td width="50%"><img src="docs/images/ovh.en.jpg" alt="OVHcloud options with a price estimate"><br><sub><b>OVHcloud</b>: an instance with k3s or Managed Kubernetes in your Public Cloud project, price in EUR, delete it when you finish</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/deployment.en.jpg" alt="Quick deployments"><br><sub><b>Quick deployments</b>: Everything, Custom or Webinar · Hands-on labs</sub></td>
<td width="50%"><img src="docs/images/download.en.jpg" alt="Download the installation"><br><sub><b>Download</b>: zip, RUNBOOK and the webinar script</sub></td>
</tr>
</table>

## ☁️ Create the infrastructure in the cloud

No cluster yet? The installer can create one for you, show the live progress and delete it with one click when you finish.
It costs money while it exists.

| Cloud | Options | What you give the installer | Guide |
|---|---|---|---|
| **AWS** | EC2 + k3s (one machine), EKS, ROSA (OpenShift) | An access key, used only for that operation | [AWS environments](docs/aws.md) |
| **Azure** | VM + k3s (one machine, like EC2), AKS | A service principal with Contributor on **one existing resource group**; everything is created inside it and tagged, and deleting it leaves the group empty | [Azure environments](docs/azure.md) |
| **OVHcloud** 🇪🇺 *European sovereign cloud* | Public Cloud instance + k3s (one machine, like EC2), Managed Kubernetes (MKS) | API keys (application key, secret and a consumer key restricted to **one Public Cloud project**); everything is named `dx-installer-<name>` and deleting it removes only those resources | [Google Cloud environments](docs/gcp.md) | The Compute Engine VM with k3s and GKE: what they create in your project (named `dx-installer-<name>`, labelled), the service account key or the gcloud login (and keys blocked by the organisation), price, deletion |
| [OVHcloud environments](docs/ovh.md) |
| **Google Cloud** | Compute Engine VM + k3s (one machine, like EC2), GKE Standard | A service account key with roles on **one project**, or the installer's own gcloud login when the organisation blocks keys; everything is named `dx-installer-<name>` (and labelled), and deleting it removes only those resources | [Google Cloud environments](docs/gcp.md) |

All of them give you a kubeconfig, the StorageClasses DX needs (`dx-deploy-rwo` / `dx-deploy-rwx`) and access limited to your IP.
Then you install DX on it with the generated folder, exactly as on any other cluster.

## Ways to run the installer

The same page and the same engine, four ways. Pick the one that fits who uses it:

| Way | Advantages | Recommended for |
|-----|------------|-----------------|
| **Desktop app (Windows)** · [details](docs/desktop.md) | A double click, its own window, native *Save as* and *Save as a folder*; generating the installation needs nothing else. Creating cloud environments and running `install.sh` use the WSL 2 of Windows, asked for only at those steps (the app shows how to enable it there; it installs nothing by itself) | **Windows users who just want to try it** |
| **Docker / Podman** (`docker run`) | One command on any system with a container runtime; nothing installed; every cloud tool inside the image | **Linux and macOS users, and quick trials** |
| **Kubernetes (Helm chart)** · [details](docs/deploy.md) | Always on, shared by a team, behind a login, with the cloud functions (AWS, Azure, OVHcloud, Google Cloud) on the server | **Companies and partners** |
| **Headless (CLI / library)** · [details](docs/headless.md) | No page: `node bin/dx-installer.mjs generate --answers` (the image or a clone, not npm) or the Node library, for CI pipelines and Backstage templates | **Automation** |

## Get the installer running

**Option 0 · On Windows, the desktop app**: install it from the **[Microsoft Store](https://apps.microsoft.com/store/detail/XP9B6T9NHSX1KD)**, or
download `dx-installer-wizard-setup-windows-amd64.exe` from the
[releases](https://github.com/europesip/hcl-dx-compose-installer/releases) and run it (per user, no administrator
rights). See **[Desktop app](docs/desktop.md)**.


**Option 1 · On your Windows or Mac machine, with Docker**

```bash
docker run --rm -p 8080:8080 ghcr.io/europesip/hcl-dx-compose-installer:2.7.1
```

Then open http://localhost:8080.

**Option 2 · On a Kubernetes or OpenShift cluster, with Helm**

```bash
helm upgrade --install dx-installer oci://ghcr.io/europesip/charts/hcl-dx-compose-installer --version 2.7.1 \
  -n dx-installer --create-namespace --set ingress.enabled=true --set ingress.host=installer.example.com \
  --set auth.enabled=true --set auth.username=admin --set auth.password='S3cret!'
```

> 🔒 Reachable from outside? Keep `auth.enabled=true`. Every option of the chart and of the image:
> **[Docker and Helm](docs/deploy.md)**.

## Then, install DX Compose

Unzip what you downloaded and run it on a machine with `kubectl` and `helm` pointing to your cluster:

```bash
unzip dx-compose-install.zip && cd dx-install && ./install.sh     # or, for the webinar: ./prepare.sh, then ./demo.sh
```

## 🎬 Webinar and labs

The **Webinar · Hands-on labs (12 Nov 2026)** preset reproduces the HCL webinar of that day, so you can practise its
labs on your own environment: `prepare.sh` before the session, then `demo.sh` with stages 0 to 5, and the presenter's
script in Word and PDF.

- 📺 **The official HCL webinar**: [Deploy HCL DX Compose in Minutes](https://www.youtube.com/watch?v=3_Ayv9HaslQ)
- 🧪 **Every lab as a separate video**: [Deploy HCL DX Compose in Minutes: Hands-On Labs by EUROPESIP](https://www.youtube.com/playlist?list=PLZPHCOJUvpGo).
  New videos for advanced features not covered in the webinar (for example HCL DX Leap or Foundry) will be added there.
- 📁 **The files, slides and video of the webinar**: [HCL DX Compose showroom](https://github.com/europesip/hcl-dx-compose-showroom)

## 🔒 Security

Typing credentials for the cloud or other systems (HCL registry, OpenRouter, Red Hat, AWS, Azure, OVHcloud, Google Cloud) is always a risk, all the
more in a third-party tool. We know, and that is why:

- **The code is public and open source** (AGPL-3.0): anyone can check that credentials are not sent or stored anywhere.
- **The installation is generated in your browser.** Registry, OpenRouter and password values never leave it; they go
  into the scripts of your zip.
- **AWS, Azure, OVHcloud, Google Cloud and Red Hat credentials go only to your own installer**, for the operation you ask for: never to disk or logs.
- **You can limit its outbound access:** without the AWS functions, the pod (NetworkPolicy) or container connects to
  nothing at all.
- **Use the original image** (`ghcr.io/europesip/hcl-dx-compose-installer`) or build it from the source.
- **Good practice:** use ephemeral credentials, or rotate them when the installation is done.

All the details: **[Security of the installer](docs/security.md)**.

## FAQ

- **Is it for production?** No: proofs of concept, development and tests.
- **No Kubernetes?** The installer creates it. WSL2 on your PC is the recommended option: 24 GB of RAM and 8 cores.
- **Does the cloud cost money?** Yes, from ~0.89 USD/hour on AWS, ~1.37 USD/hour on Azure, ~0.41 EUR/hour on OVHcloud and ~0.86 EUR/hour on Google Cloud. Delete it from the page when you finish.
- **Are my credentials sent anywhere?** No: see [Security](docs/security.md).

More questions: **[FAQ](docs/faq.md)**. Something fails: **[Frequent errors](docs/troubleshooting.md)**.

## Learn more

| | |
|---|---|
| [Requirements](docs/requirements.md) | What you need to run the installer and the installation it generates: cluster, storage, sizing, tools, accounts |
| [Docker and Helm](docs/deploy.md) | Every option to run the installer, authentication, what to do with the download |
| [AWS environments](docs/aws.md) | What each AWS option creates, its price, how to delete it, ROSA and your Red Hat account |
| [Azure environments](docs/azure.md) | The Azure VM with k3s and AKS: what they create in your resource group, the service principal (Contributor on that group), price, deletion |
| [Google Cloud environments](docs/gcp.md) | The Compute Engine VM with k3s and GKE: what they create in your project (named `dx-installer-<name>`, labelled), the service account key or the gcloud login (and keys blocked by the organisation), price, deletion |
| [OVHcloud environments](docs/ovh.md) | The OVHcloud instance with k3s and Managed Kubernetes: what they create in your Public Cloud project (named `dx-installer-<name>`), the API keys, price, deletion |
| [Directory](docs/directory.md) | Stage 2: the demo OpenLDAP, your LDAP or your Active Directory; the bind password, the connection test, Keycloak and the admin group |
| [Advanced CI/CD: OpenBao](docs/openbao.md) | OpenBao secrets manager, Argo CD and the DX Delivery Operator: unsealing, and why a DX password change needs a helm upgrade |
| [Third-party software](docs/third-party.md) | OpenLDAP, PostgreSQL, LiteLLM, MCP, OpenBao, Argo CD and Keycloak: the peculiarities and tricks found in the lab |
| [Security](docs/security.md) | Where each credential goes, limited outbound access, the original image, good practice |
| [How it works](docs/how-it-works.md) | Your data, the code, development and CI |
| [Desktop app for Windows](docs/desktop.md) | The Windows app: the page and the folder generation inside the app, the cloud functions in WSL 2, data, removal, signature |
| [Export and import the configuration](docs/config-file.md) | Default values that fill step 4 and the cloud screens (secrets in the Windows Credential Manager in the desktop app); your answers in `dx-installer-config.json`: to another PC or a colleague, or with the command line; secrets only on request, encrypted with a passphrase |
| [Headless mode](docs/headless.md) | The engine as a Node library and a command line tool, without the web page: for a Backstage template, a CI job or a script |
| [How we work](docs/workflow.md) | Issues, the project board, pull requests and specs |
| [HCL DX Compose labs](https://github.com/europesip/hcl-dx-compose-labs) | The guides to learn every step by hand |
| [HCL DX Compose showroom](https://github.com/europesip/hcl-dx-compose-showroom) | The files, slides and video of the "Deploy HCL DX Compose in Minutes" webinar (12 Nov 2026), generated by this installer |
| [ÓRBITA](https://github.com/europesip/orbita) | An intranet for HCL DX Compose that the installer can add |

Contributions are welcome: open an issue or a pull request.

## Contributing

Contributions are welcome: bug reports, ideas, documentation and pull requests. Start with an issue (the forms are
short specs), then follow **[CONTRIBUTING.md](CONTRIBUTING.md)** for the setup, the tests and the pull request flow.
Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems are reported privately: see
[SECURITY.md](SECURITY.md).

## Licence and contact

Copyright (c) 2026 EUROPESIP (Europe SIP Communications, S.L.). Licensed under the
[GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`) · [NOTICE](NOTICE). Releases up to 2.16.0
were published under the MIT License and stay under it. HCL, HCL Digital Experience and HCL DX Compose are trademarks
of HCL Technologies; this project is not an HCL product.

**The files it generates are yours:** the `dx-install/` folder, its scripts, values and RUNBOOK can be used, changed and shared under any terms you choose (additional permission in [NOTICE](NOTICE)).

**What the AGPL means for you:** using the installer (the image, the chart or the desktop app) for your own
installations does not oblige you to publish anything. If you modify it and distribute it, or offer the modified version to
other people over a network, you must publish your source code under the same licence.

**Attribution:** any copy or redistribution of this code, modified or not (also when it is reworked with AI tools), must keep the copyright notice (`Copyright (c) 2026 EUROPESIP`), the AGPL-3.0 licence text and the NOTICE file.

**EUROPESIP** · https://www.europesip.com · info@europesip.com
