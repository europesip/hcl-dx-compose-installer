# DX Installer Wizard · FAQ

**English** · [Español](faq.es.md) · [Frequent errors](troubleshooting.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

**What is it?**
A guided web installer for **HCL DX Compose** by EUROPESIP. It helps you get a Kubernetes environment ready, choose
what to install, and download an installation ready to run (scripts filled in with your values and a RUNBOOK).

**Is it for production?**
No. It is meant for **proofs of concept, development and test environments**. For production, tuning and sizing
are needed; EUROPESIP and HCL partners offer that as a service.

**Is it open source?**
Yes, under the [GNU AGPL-3.0 licence](https://github.com/europesip/hcl-dx-compose-installer/blob/main/LICENSE). HCL DX Compose itself is an HCL product: you need your own HCL
account to download its images and charts from hclcr.io.

**What do I need?**
An HCL account with access to hclcr.io, a Kubernetes cluster (or a few minutes to create one) and, for the AI
assistant, an OpenRouter API key. To run the installer itself: Docker, or a Kubernetes cluster.

**How do I go back to the start? Do I lose my answers?**
**Home** is on every screen (the button and the logo in the header, the breadcrumb above the screen, and *View › Home*
in the desktop app). Your answers are kept: Home shows the *Unfinished process* card to continue it, and when the page
or the app opens again it asks whether to continue where you left off. Only **Discard** (it asks first) starts again.

**Can I avoid typing the same values every time?**
Yes: **Configuration › Default values / Cloud** (HCL registry, DX host, wpsadmin password, AI key, cloud credentials)
fill step 4 and the cloud screens. See [Default values](config-file.md#default-values).

**I don't have Kubernetes. Which environment should I choose?**
- **Your Windows PC with WSL2** (recommended): a single-node k3s that makes the most of your machine. At least 24 GB of
  RAM and 8 cores; modern laptops are usually enough. No cloud account needed.
- **A Linux machine**: if you already have a Linux server or VM with at least 24 GB of RAM and 8 cores.
- **AWS**: if you prefer the AWS cloud or want the environment reachable from the Internet. A single EC2 instance
  (~0.89 USD/hour), Amazon EKS (~1.08 USD/hour) or ROSA (~2 USD/hour, experimental).

**How do I remove the AWS environment when I finish?**
Delete the environment when you finish: from the page (**Delete everything now**) or with the `*-destroy.sh` script.
Everything the installer creates carries the tag `dx-installer=<name>`, and the scripts check that nothing is left.
See [AWS environments](aws.md).

**What is the Webinar · Hands-on labs mode?**
It reproduces the HCL webinar "Deploy HCL DX Compose in Minutes" (12 Nov 2026), presented with EUROPESIP, so you can
practise its labs, in two phases: `prepare.sh` installs every prerequisite except LiteLLM and
stops; on the day, `demo.sh` runs stages 0 to 5 (Prerequisites, Base DX, LDAP, External database, AI Assistant,
Search), showing each command and waiting for Enter. It comes with the presenter's script in Word.
Watch [the official HCL webinar](https://www.youtube.com/watch?v=3_Ayv9HaslQ) and [every lab as a separate video](https://www.youtube.com/playlist?list=PLZPHCOJUvpGo) (new videos for advanced features not
covered in the webinar, for example HCL DX Leap or Foundry, will be added to that playlist).

**Are my credentials sent anywhere?**
The installation is generated in your browser: what you type in its steps is not sent to any server. AWS keys go
only to the installer's own server (the container or pod you run) when you ask it to create or delete an AWS
environment, and only for that operation, never to disk or logs. The code is public so that you can check it, and
without the AWS functions the installer can run with no outbound access at all. Details: [Security](security.md).

**How do I use it more safely?**
Use the original EUROPESIP image (or build it from the source), turn on its authentication if it is reachable from
outside, and use ephemeral credentials (AWS session tokens, a Red Hat device code, an OpenRouter key with a limit) or
rotate them when the installation is done. See [Security](security.md).

**Should I protect the page?**
Yes, if the machine or cluster where you deploy it can be reached from outside: turn on its user and password
(`auth.enabled=true` with Helm, `AUTH_USER` / `AUTH_PASSWORD` with Docker). See [Docker and Helm](deploy.md).

**Does it work with OpenShift?**
Yes: choose OpenShift for your own cluster, or create a ROSA cluster on AWS (experimental).

**What about the configuration wizard of the labs?**
This installer replaces it. The wizard of the [HCL DX Compose labs](https://github.com/europesip/hcl-dx-compose-labs)
is frozen; the labs guides are still the reference to learn every step by hand.

**Can I keep the passwords out of the zip?**
Yes: in the Custom deployment, choose OpenBao in *Advanced CI/CD*, then *Use the secrets manager* on the credentials
page. Only your Harbor user is asked; the operator enters the secrets in OpenBao. See [Advanced CI/CD: OpenBao](openbao.md)
(also how to unseal it after a restart, and why a DX password change needs a `helm upgrade`).

**How much CPU and memory do I need?**
The HCL requirement (~8 CPU, ~14 GiB) covers only the HCL software. The prerequisites (OpenLDAP, PostgreSQL, LiteLLM) and
the extras (Keycloak, OpenBao, Argo CD, ÓRBITA...) add to it: the installer shows the estimate as you choose the options,
and RUNBOOK.md repeats it. Everything together asks for about 9.3 CPU and 20.6 GiB (look for ~13 CPU and ~27 GiB free).

**Can I use my own image registry (Harbor, Quay...) instead of HCL Harbor?**
Yes: on the credentials page, *Use another image registry*. Usual in air-gapped environments, where the security team
controls and scans every image. The registry must already hold a copy of the HCL images and charts with the same names
and paths as in hclcr.io (or proxy / mirror hclcr.io); otherwise change the image paths in the custom values before
installing. With *HCL images only* (the default) the third-party images (OpenLDAP, PostgreSQL, LiteLLM...) still come
from their public registries; choose *All images and charts* for an air-gapped installation where nothing comes from a
public registry: [air-gapped.md](air-gapped.md).

**Can I change the time zone of DX, or switch off the HCL prerequisites checker?**
Yes: *Advanced › DX settings* on the details page. The time zone (IANA name, `Europe/Madrid` by default) sets `TZ` in
every DX container and in Search: logs and scheduled tasks follow it; without it the containers run in UTC. With WCM
syndication or DAM Staging, every DX environment must use the same time zone. The prerequisites checker (on by default,
as in the HCL chart) is a sidecar in the pods with volumes (DAM, Persistence Node) that checks them every day at 08:00
and writes the result to its log (`kubectl logs <pod> -c prereqs-checker`); it never blocks a pod.

**Can DX users sign in with Keycloak?**
Yes: *Keycloak* in the advanced section of the Custom deployment (it needs the OpenLDAP of stage 2, not OpenBao). What
we had to do to make it work: [Third-party software](third-party.md).

**Can I add options, environments or languages?**
Yes, contributions are welcome: open an issue or a pull request. [How it works](how-it-works.md) explains the code.

**Who can help us with a real project?**
EUROPESIP: installation, sizing, migration from the traditional HCL DX, integrations and support.
https://www.europesip.com · info@europesip.com
