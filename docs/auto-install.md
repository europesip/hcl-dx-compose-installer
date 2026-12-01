# Automatic DX installation after a cloud environment

**English** · [Español](auto-install.es.md)

When the page creates the environment for you (AWS, Azure, OVHcloud or Google Cloud), it can also install DX on it
right away, and show every step while it runs. It is **optional and off by default** (#96).

## We still recommend two steps

It works, but two separate steps (create the environment, then install DX) are easier to follow:

- you check the new cluster first (nodes, storage classes, the RWX test) before DX is on it;
- you create the DNS record calmly, and install DX **from the start with your final host name and its certificate**;
- if something fails, you know in which stage.

## How it works

1. In the cloud screen, tick **Install DX automatically when the environment is ready** and choose the host name
   (below). Create the environment.
2. **You don't have to wait**: press *Next* and answer the rest of the wizard (deployment, details) while the
   environment is being created.
3. At the last step (*Download*) the installation starts on its own. The installer server:
   - waits for the environment (its kubeconfig and public IP);
   - with your own name, waits until the name resolves to the environment (or creates the record in Route 53);
   - runs `install.sh --yes` of the folder the page generated, against the new cluster;
   - optionally, gets a Let's Encrypt certificate for your name.
4. The page shows the phases (*Environment · DNS · Install DX · Certificate · Ready*) and every step of `install.sh`
   with its state and time, plus the log. At the end, the portal link.

The job runs on the installer server: closing the browser does not stop it, and reopening the page shows it again.
You can still download the folder (`dx-compose-install.zip`) as always.

## The host name

| Choice | What happens |
|---|---|
| **Automatic name (nip.io)** | `dx-demo.<IP>.nip.io`, filled in as soon as the environment has its IP. Nothing to configure. For tests and demos, not for production. |
| **My own name** · *I create the DNS record* | As soon as the environment has its public IP (with a VM, a few minutes before it is ready), the page shows the record to create (`A <name> → <IP>`, or a `CNAME` to the load balancer on EKS). Before installing DX, the installer checks through public resolvers (1.1.1.1, 8.8.8.8) that the name resolves to it, every 10 s for up to 30 min; then it pauses with **Continue** / **Cancel** instead of failing. You can also skip the check. |
| **My own name** · *Create it in Amazon Route 53* | The installer creates (or updates) the record in the public hosted zone of your AWS account that holds the name, as soon as the IP is known, so it propagates while the cluster is built. Any cloud: the domain only needs to be in Route 53. The keys need `route53:ListHostedZones`, `ListResourceRecordSets` and `ChangeResourceRecordSets`; they stay in the page's memory (or the server uses its own credentials, below). |
| **Let's Encrypt** (own name only) | cert-manager (installed if the cluster has none), a ClusterIssuer with the HTTP-01 challenge through the Ingress controller, and a Certificate for the name (Secret `dx-tls-public`). The DX route switches to it once it is Ready; until then DX keeps its self-signed certificate, so a failure here never breaks the portal. Port 80 must reach the cluster. |

On managed Kubernetes (EKS, AKS, GKE, MKS) the public IP is the load balancer of the cluster, known near the end of
its creation. ROSA always uses the automatic name of the OpenShift router.

## When a step fails

The failed step is marked in red with the error. **Retry from <step>** runs `install.sh --from <step>` again with the
same folder, after you fix the cause. The folder of a failed installation holds your answers (passwords, the HCL
token), so it stays on the server only for the retry: **Discard its folder** deletes it, and so does a successful
installation, and stopping the server. The values the page marks as secret are masked in the log.

## Deleting an environment days later

The cloud screens already could delete an environment by its name (*Created an environment before and want to delete
it?*). Now that card also has:

- **Find my environments**: a read-only list of what carries the `dx-installer` label (or name) in the account,
  project or resource group, each with its **Delete** button.
- The environments **created from this app** (kept in this browser or in the desktop app), marked as such.
- When the installer created the DNS record in Route 53, deleting the environment deletes that record too. If the AWS
  credentials are not at hand any more, the record is listed with a **Delete the DNS record** button.

## Server settings

| Variable | Default | Meaning |
|---|---|---|
| `ROUTE53_SERVER_CREDENTIALS` | `false` | `true`: the Route 53 records use the AWS credentials of the machine (or pod) that runs the server (its environment or profile), instead of keys typed in the page. Anyone who can open the page could use them. |
| `DNS_WAIT_MINUTES` | `30` | How long the installation waits for the DNS before it pauses. |

The server needs the same tools as `install.sh` (`kubectl`, `helm`, `openssl`, `curl`): the container image and the
desktop app already have them.

## API (for automation)

- `POST /api/installs` `{env, host, hostMode: auto|own, zip (base64 of the folder), steps, mask, dns: manual|route53, creds, letsencrypt, acmeEmail}`
- `GET /api/installs/<id>` and `/events` (server-sent events: `state`, `line`, `end`)
- `POST /api/installs/<id>/continue | cancel | retry {from} | discard`
- `POST /api/jobs {kind, action: "list", params, creds}`: the environments found (`envs`)
- `POST /api/dns/delete {record, creds}`
