# Headless mode: the installer without its web page

**English** · [Español](headless.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

The engine of the DX Installer Wizard can run **without its web page**, in Node: a library and a small command line
tool take the answers of the wizard in a JSON file and return the same `dx-install/` folder that the page downloads.
It is meant for automation, for example a **Backstage template "New HCL DX environment"** in an Internal Developer
Portal (IDP), a CI job, or a script.

> **The folder is still run by a person, with real `helm`, following the RUNBOOK.** HCL DX is not installed by Argo CD
> or any GitOps controller: its Helm charts keep state in the Helm release (hooks, upgrades, database transfer). In an
> automated flow, Git stores and reviews the generated folder (a merge request); a person (or a manual CI job that
> runs the same `install.sh`) installs it.

## Library

Node 20.19 or later. Until it is published as a package, install it from a release tag:

```bash
npm install github:europesip/hcl-dx-compose-installer#v2.10.0
```

```js
import {generateInstall, schema, validateAnswers} from "hcl-dx-compose-installer/headless";

const r = generateInstall({
  answers: {schemaVersion: 1, preset: "all", DX_HOST: "dx.example.com", HCL_HARBOR_USER: "you@example.com", dxcLicense: true},
  lang: "en",            // or "es": language of the RUNBOOK and the messages
  secrets: "omit",       // the default: see "Secrets" below
});
if (!r.ok) throw new Error(r.check.err.join("\n"));
r.files;        // {"install.sh": {text, mode}, "RUNBOOK.md": {...}, ...}  no secret inside: safe to commit
r.secretFiles;  // {"secrets.env": {...}, "lab-base/secrets.yaml": {...}, ...}  keep them OUT of Git
r.zip;          // Uint8Array: the whole dx-install/ folder, as the web page downloads it
r.check.warn;   // warnings, as on the page
```

| Function | What it does |
|---|---|
| `generateInstall({answers, lang, secrets})` | The folder. `ok` is false when `check.err` is not empty (missing host, invalid option...) |
| `schema()` | JSON Schema of the answers: every key, its type, its allowed values and its default. Useful to build a form, e.g. the parameters of a Backstage template |
| `validateAnswers(answers, {secrets})` | Only the checks of the answers (unknown keys, types, values, secrets) |
| `VERSION`, `SCHEMA_VERSION` | Installer version, and version of the answers format |

## Answers

The answers are the options of the web page, with the same names (`src/state.js`, `DEFAULTS`). Only `preset` is
required; every key that is left out takes its default. Unknown keys are an error, so a typo does not go unnoticed.
Examples: [`docs/headless-examples/`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/docs/headless-examples) (`poc.json`, `webinar.json`, `all.json`).

| Key | Values |
|---|---|
| `preset` | `all` (every stage and extra), `webinar` (stages 0-5 as in the webinar: `prepare.sh` + `demo.sh`), `custom` (what you set) |
| `platform` | `kubernetes`, `openshift`, `poc` (k3s on one machine) |
| `DX_HOST` | Host name of the portal (PoC: `dx-demo.127.0.0.1.nip.io` by default) |
| `DX_NS`, `SHARED_NS` | Namespaces of HCL DX and of the third-party tools |
| `INGRESS_KIND`, `SC_RWO`, `SC_RWX`, `helm` | Ingress (`traefik` by default, `nginx`, `other` with `INGRESS_CLASS`), storage classes, Helm 3 or 4 |
| `INGRESS_INSTALL`, `TRAEFIK_NS`, `TRAEFIK_SERVICE` | With `traefik` on Kubernetes: `true` (default) installs Traefik (chart `traefik/traefik`) when the cluster has no IngressClass `traefik`, and does nothing when it has one (k3s); its namespace (`traefik`) and Service type (`LoadBalancer`, `NodePort`, `ClusterIP`). `false`: never installed. Not for the PoC, OpenShift or `basic` |
| `lab1b`, `dir`, `db`, `lab3`, `lab3b`, `iqdb`, `iqrag`, `lab4`, `lab5`, `keycloak`, `cicd*`... | The stages and extras of the page |
| `dir` | The directory (#52): `openldap` (default, the demo OpenLDAP is installed), `ldap` (an LDAP that already exists), `ad` (Active Directory), `none`. Not `ldap` / `ad` with the webinar |
| `DIR_HOST`, `DIR_PORT`, `DIR_SSL`, `DIR_CA_FILE` / `DIR_CA_SECRET`, `DIR_BASE_DN`, `DIR_USER_BASE`, `DIR_GROUP_BASE`, `DIR_BIND_DN` / `DIR_BIND_SECRET`, `DIR_LOGIN_ATTR`, `DIR_USER_CLASS`, `DIR_GROUP_CLASS`, `DIR_MEMBER_ATTR`, `DIR_ADMIN_GROUP`, `DIR_TEST_IMAGE`, `ORBITA_DEMO_PEOPLE` | Your directory, only with `dir` `ldap` or `ad`; every empty value takes the default of the kind. The bind password is never an answer: `install.sh` asks for it or reads `DIR_BIND_PASSWORD`. See [Directory](directory.md). `AD_HOST`, `AD_PORT`, `AD_BASE_DN`, `AD_BIND_USER` and `AD_CA_FILE` (before #52) are still read when the `DIR_*` ones are empty |
| `DX_TIMEZONE` | Time zone of every DX container (`configuration.containerTimezone`, also in Search): an IANA name, `Europe/Madrid` by default (`UTC`, `Europe/London`...). An invalid name is an error. With WCM syndication or DAM Staging, every DX environment must use the same time zone |
| `prereqsChecker` | `true` (default, as the chart): the HCL prerequisites checker sidecar in the pods with volumes, which checks them every day at 08:00 and writes the result to its log. `false`: no sidecar |
| `altRegistry`, `REGISTRY`, `REGISTRY_USER`, `REGISTRY_SCOPE`, `REGISTRY_LAYOUT`, `MIRROR_TOOL`, `MIRROR_PREFLIGHT` | Your own image registry. `REGISTRY_SCOPE` `hcl` (default): only the HCL images and charts; `all`: every image and chart, for air-gapped installations (inventory, mirror script, pre-flight): [air-gapped.md](air-gapped.md) |

The full list, with types and defaults: `dx-installer schema`.

The **Configuration › Export** button of the web page writes this same format (`dx-installer-config.json`), so a file
exported from the page is an answers file. Its extra keys `exported`, `cloud` and `encryptedSecrets` are not answers
and are ignored here (`encryptedSecrets` with a warning: only the page decrypts it). See
[Export and import the configuration](config-file.md).

## Secrets

**`secrets: "omit"` (default).** The answers must not carry any credential (`HCL_HARBOR_TOKEN`, API keys, passwords):
they are refused. The folder is split so that the part meant for Git has no secret:

- The passwords the installation needs anyway (wpsadmin, LDAP, databases, demo users) are **generated at random**
  for this call, never the documented default, and written to **`secrets.env`**, together with the LiteLLM key.
- `install.sh` (or `prepare.sh` and `demo.sh`) reads `secrets.env` from its own folder; the RUNBOOK says to run
  `source secrets.env` before copying a command.
- The credentials that were left out (the HCL Harbor CLI secret, the API key of the AI) are filled in on the machine
  that runs the folder: `secrets.env` and the secret files have `PUT-YOUR-...-HERE`, and the script stops and lists them
  while one is left.
- `secretFiles` lists every file with a secret (`secrets.env`, the `secrets.yaml` files, the LDIF with password
  hashes, the database properties): keep them in a password manager or OpenBao, never in Git.

**`secrets: "include"`.** The answers may carry the credentials, as on the web page, and the folder is byte for byte
the one the page downloads (except the generation date and the random salts of the LDIF). `secretFiles` still tells
which files hold them.

## Preset `basic`: a simple test portal, installed by a Job

`preset: "basic"` (headless only) generates **Lab 1**: DX Compose with Derby, no directory, no external database, no
IQ, no Search. It is meant to run **unattended inside the same cluster**: for example, the HCL DX plugin of Backstage
uses it for its button *Install a new portal › Basic*. On top of the usual answers it takes:

| Key | What it does |
|---|---|
| `IMAGE_PULL_SECRET` | Name of a `kubernetes.io/dockerconfigjson` Secret that **already exists** in `DX_NS`, for example made by an ExternalSecret. No `regcred` and no personal HCL token: the images use it, and `helm pull` reads its credentials (`--registry-config`) to pull the chart |
| `altRegistry` + `REGISTRY` | Where the images and the chart come from, usually a **Harbor proxy cache of hclcr.io** (e.g. `harbor.example.com/hclcr-proxy`) |
| `BASIC_DAM` | `true` (default): Lab 1 complete, with DAM, Content Composer, the image processor and the persistence of DAM (about 4.8 CPU and 10.5 GiB requested). `false`: the lightest portal, Web Engine with Derby, HAProxy and the Ring API (about 2.6 CPU and 5 GiB) |
| `BASIC_PG` | `true`: its own PostgreSQL, a CloudNativePG Cluster in `DX_NS` made with the CNPG operator already in the cluster (never installs one), and the transfer from Derby (~15 min more). Copy `setup-postgres-dx.sql` into `lab-bbdd/` first. `false` (default): Derby |
| `DX_RUNTIME` | The DX server. `compose` (default): DX Compose, the Web Engine. `core`: DX Core, the traditional HCL DX 9.5 server on WebSphere Application Server (#38). Phase 1: base portal, with or without DAM (`BASIC_DAM`), on Derby; not with `BASIC_PG` or `BASIC_LDAP_*`, and only with the `basic` and `custom` presets. The namespace gets the label `dx.europesip.com/runtime=core` (the `basic` preset labels Compose namespaces `compose`). What Core configures differently: [dx-core-phase2.md](dx-core-phase2.md) |
| `BASIC_LDAP_HOST`, `BASIC_LDAP_PORT`, `BASIC_LDAP_SUFFIX`, `BASIC_LDAP_SECRET` | A directory that **already exists** (no OpenLDAP is installed): host, port (389), base DN, and a Secret that already exists in `DX_NS` with `bindUser` and `bindPassword` (default `dx-ldap-bind`, e.g. made by an ExternalSecret). DX gets the native LDAP block (type other) and the `preferredLanguage` property, as Lab 2A; wpsadmin still works. Empty host: no LDAP. Since #52 the basic preset also takes `dir` `ldap` / `ad` with the `DIR_*` keys (LDAPS, Active Directory, admin group), and `install.sh` tests the connection before DX ([Directory](directory.md)) |
| `TLS_ISSUER` | A cert-manager `ClusterIssuer`: the Ingress gets a public certificate (Secret `dx-tls-public`); HAProxy keeps its self-signed one behind it |

What changes in the folder:
- only the namespace `DX_NS` is created;
- `install.sh --cleanup` and `uninstall.sh` touch nothing else (no namespace of third-party tools);
- `install.sh --yes` runs without a prompt. Every step prints `━━━ [n/m] <stage> · <id> · <title>`, which is easy to
  follow from a log;
- `install.sh` needs `kubectl`, `helm`, `openssl` and `curl`. The image of the installer has them all, and the CLI
  too.

Example: a Job with the installer image, the answers mounted from a Secret, and `secrets: "include"` so that the
wpsadmin password is the one chosen.

```bash
node /app/bin/dx-installer.mjs generate --answers /answers/answers.json --secrets include --out /work/dx-install
/work/dx-install/install.sh --yes
```

```json
{"schemaVersion": 1, "preset": "basic", "platform": "kubernetes", "DX_NS": "dx-basic-1", "DX_HOST": "dx-basic-1.example.com",
 "INGRESS_KIND": "nginx", "SC_RWO": "longhorn", "SC_RWX": "longhorn", "altRegistry": true,
 "REGISTRY": "harbor.example.com/hclcr-proxy", "IMAGE_PULL_SECRET": "harbor-hclcr-pull", "TLS_ISSUER": "letsencrypt-prod",
 "LAB_PASSWORD": "<the wpsadmin password: only in a Secret>"}
```

The Job installs with real `helm` (never Argo CD), so its ServiceAccount needs wide rights in the cluster: create
namespaces, and everything the HCL chart creates in them (Roles, RoleBindings, StatefulSets, PVCs...). See the
documentation of the HCL DX plugin of Backstage for the ServiceAccount it uses.

`install.sh` also runs inside a Pod with only that in-cluster ServiceAccount, without a kubeconfig: it checks the
cluster with `kubectl get --raw /version` and its summary shows the context as `in-cluster (ServiceAccount)`.

## Command line

The CLI is `bin/dx-installer.mjs`. It is **not published on npm**: never run it with `npx`, the npm name `dx-installer` is not
ours and would download somebody else's code. Run it with the published image or from a clone.

With the image (Docker; with rootless Podman add `--userns=keep-id`), in the folder of the answers file. `--user`
makes the generated files yours:

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work \
  ghcr.io/europesip/hcl-dx-compose-installer:latest \
  node /app/bin/dx-installer.mjs generate --answers answers.json --out dx-install
```

From a clone, with Node 20.19 or later (the CLI only uses Node itself: no `npm install` needed):

```bash
git clone --depth 1 https://github.com/europesip/hcl-dx-compose-installer.git
DXI=hcl-dx-compose-installer/bin/dx-installer.mjs
node $DXI generate --answers answers.json --out dx-install      # the folder (files with secrets are listed)
node $DXI generate --answers answers.json --zip dx-install.zip  # the zip, as the page downloads it
node $DXI generate --answers answers.json --lang es --secrets include --out dx-install
node $DXI schema                                                # the JSON Schema of the answers
node $DXI --version
```

The same arguments work after `node /app/bin/dx-installer.mjs` in the image. To get exactly the same folder as the
page that exported the file, use its version: the image tag (`:2.18.1`) or the tag of the clone (`--branch v2.18.1`).
**Configuration → Export → Advanced: headless mode** in the page shows both commands with its version.

Exit code: `0` done, `1` the answers or the folder have errors (printed on stderr), `2` wrong usage. With `--out`,
the files with secrets are written with permissions `600`.

## Use case: Backstage "New HCL DX environment"

1. The template asks for the answers (its form can be built from `schema()`).
2. A scaffolder action calls `generateInstall()` and opens a merge request with `files` in an environments repository
   (not a repository that Argo CD applies).
3. `secretFiles` go to OpenBao or are handed to the person who installs; they never go to Git.
4. After review, a person runs `install.sh` with real `helm` (or a manual CI job runs it), following the RUNBOOK.
