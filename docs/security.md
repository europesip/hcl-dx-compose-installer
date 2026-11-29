# Security of the installer

**English** · [Español](security.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

Typing access credentials for the cloud or other systems (the HCL registry, OpenRouter, Red Hat, AWS, Azure, OVHcloud, Google Cloud…) is **always a
security risk**, all the more in a third-party product such as this wizard. At EUROPESIP we are aware of it. That is
why the code of the installer is **public and open source** ([AGPL-3.0](https://github.com/europesip/hcl-dx-compose-installer/blob/main/LICENSE)): anyone can check what it does with each
value, and that nothing is sent or stored anywhere it should not be.

## Where each value goes

| What you type | Where it goes | Stored? |
|---|---|---|
| HCL registry user and CLI secret, OpenRouter key, passwords, Oracle | **Nowhere.** The installation is generated in your browser and the values are written into the scripts of the zip you download | No. The page remembers your choices in your browser, never the credentials |
| The bind password of your LDAP / Active Directory | **Not typed in the installer** and never written in the zip: `install.sh` asks for it (or reads `DIR_BIND_PASSWORD`) and creates the Kubernetes Secret; with OpenBao it is stored there. See [Directory](directory.md) | In a Kubernetes Secret (or OpenBao), inside your cluster |
| The same credentials with **Use the secrets manager (OpenBao)** | **Not typed in the installer** (only the Harbor user). The operator enters them in OpenBao or when `install.sh` asks; External Secrets Operator creates the Kubernetes Secrets. See [Advanced CI/CD: OpenBao](openbao.md) | In OpenBao, inside your cluster |
| AWS keys, Red Hat token or service account | Only to the **server of this installer** (the container or pod you run), and only when you ask it to create or delete an AWS environment. It passes them to the AWS / ROSA CLI for that operation | No. Never on disk or in the logs; they are masked in the output and forgotten when the operation ends |
| Azure service principal (tenant, client ID, client secret) | Only to the **server of this installer**, when you check the sign-in or create or delete an Azure environment. It passes them to the Azure CLI for that operation | Not by the installer: masked in the output. The Azure CLI keeps the sign-in of that operation in a folder of its own, in the work directory of the server (an `emptyDir` in the chart), deleted when the operation ends |
| OVHcloud API keys (application key, application secret, consumer key) and the project id | Only to the **server of this installer**, when you check the access or create or delete an OVHcloud environment. It passes them to `server/ovh/ovh.py` (the OVHcloud API client) in the environment of that process only | No. Never on disk or in the logs; they are masked in the output (the project id too) and forgotten when the operation ends. The temporary OpenStack user the instance scripts create for the security group is deleted when the script ends |
| Google Cloud service account key (JSON) and the project id | Only to the **server of this installer**, when you check the sign-in or create or delete a Google Cloud environment. It passes the key to gcloud for that operation, in the environment of that process | Not by the installer: masked in the output. gcloud keeps the sign-in of that operation in a configuration folder of its own (`CLOUDSDK_CONFIG`) in the work directory of the server (an `emptyDir` in the chart); the key file written there for `gcloud auth activate-service-account` is deleted at once, the folder when the operation ends |

You can check it yourself:
- The page is served with a Content-Security-Policy with `connect-src 'self'`: the browser blocks any request to a
  server other than the installer itself. Your browser's developer tools (Network tab) show every request.
- The server is one file, [`server/index.mjs`](https://github.com/europesip/hcl-dx-compose-installer/blob/main/server/index.mjs), and the AWS, Azure, OVHcloud and Google Cloud scripts are in
  [`server/aws`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/aws) [`server/azure`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/azure) [`server/ovh`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/ovh) and [`server/gcp`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/gcp).

## Run it with limited outbound access

The installer only needs to connect to the Internet for the AWS, Azure, OVHcloud and Google Cloud functions. Without them, nothing leaves it.

- **Kubernetes:** `--set aws.enabled=false --set azure.enabled=false --set ovh.enabled=false --set gcp.enabled=false --set networkPolicy.enabled=true`. The NetworkPolicy of the chart then allows
  **no outbound traffic at all**: the pod cannot connect anywhere. With the AWS, Azure, OVHcloud or Google Cloud functions on, it allows only DNS and
  HTTPS, SSH and 6443 (the cloud APIs, the new instance or VM and its Kubernetes API).
- **Docker:** `-e AWS_ENABLED=false -e AZURE_ENABLED=false -e OVH_ENABLED=false -e GCP_ENABLED=false` hides the cloud functions and the server never makes a connection. You can also
  block the outbound traffic of the container with your firewall.
- **Even stricter:** create the cloud environment from your own machine with the scripts ([AWS](aws.md), [Azure](azure.md), [OVHcloud](ovh.md), [Google Cloud](gcp.md)), and use the page
  only to generate the installation.

## Use the original image

Use only the official image, **`ghcr.io/europesip/hcl-dx-compose-installer`**, published by the GitHub Actions of this
repository. Pin a version (`:2.5.0`) or its digest. If you prefer, build it yourself from the source code:

```bash
git clone https://github.com/europesip/hcl-dx-compose-installer.git && cd hcl-dx-compose-installer
docker build -t dx-installer . && docker run --rm -p 8080:8080 dx-installer
```

## Good practice: ephemeral credentials, rotated afterwards

| Credential | Recommended |
|---|---|
| **AWS** | Temporary credentials (a session token from AWS IAM Identity Center or `aws sts get-session-token`), or an IAM user created only for this and deleted afterwards |
| **Azure** | A service principal created only for this, with the Contributor role only on the resource group and a secret that expires soon (`az ad sp credential reset --years 1` or less), deleted afterwards |
| **OVHcloud** | An API application and a consumer key created only for this, restricted to `/cloud/project/<id>/*` and valid for a short time (one day), revoked afterwards |
| **Google Cloud** | No key at all if you can (your own `gcloud auth login` with the scripts, or the installer's own gcloud login); otherwise a service account created only for this, with roles only on the project, and its key deleted afterwards (`gcloud iam service-accounts keys delete`) |
| **Red Hat** | The device code (nothing to paste), or a service account created only for this and deleted with the cluster |
| **OpenRouter** | A key only for this PoC, with a spending limit, deleted when you finish |
| **HCL registry** | Regenerate your CLI secret at hclcr.io when you finish (then update the `regcred` pull secret of the cluster) |
| **Lab passwords** | Change them after the installation, or delete the environment when the PoC ends |

The zip you download contains the credentials in plain text (it has to, to install): keep it private and delete it
when you no longer need it. The Word script of the webinar hides them by default.

## Webinar: the base secrets encrypted with SOPS

The webinar can keep the pull secret and wpsadmin encrypted with [SOPS](https://github.com/getsops/sops) and
[age](https://github.com/FiloSottile/age), as they would be in a Git repository (option *SOPS: encrypted secrets* in
*Your details*).

- **Only public keys** (`age1…`) are asked for, one or more (one per person, with an optional name). A public key can
  only encrypt; each person decrypts with their own private key (`~/.config/sops/age/keys.txt`), which never goes
  through the wizard. A private key pasted by mistake (`AGE-SECRET-KEY-1…`) is refused.
- The wizard writes `.sops.yaml` and the commands; **prepare.sh encrypts** `lab-base/secret-harbor.yaml` and
  `lab-base/secrets.yaml` with the real `sops` CLI on your machine (it must be installed). Until then, the files of the
  zip are in plain text, as always.
- Step 1-1 decrypts them: the pull secret on the fly (`sops -d … | kubectl apply -f -`), wpsadmin in place.
- To add or remove someone: change the list in `.sops.yaml` and run `sops updatekeys -y` on each encrypted file. When
  you remove someone, rotate the secrets too. Keep a copy of your private key: without it, the files cannot be decrypted.

In the webinar, the HCL Harbor sign-in (step 0-3) only has the user on the command line: Helm asks for the CLI secret,
which is not shown and is not written in RUNBOOK.md or demo.sh.

## Protect the page

If the installer can be reached from outside your machine, turn on its user and password: `auth.enabled=true` in the
chart, or `AUTH_USER` / `AUTH_PASSWORD` in Docker. See [Docker and Helm](deploy.md).

## Report a problem

Found a security problem? Write to info@europesip.com rather than opening a public issue.
