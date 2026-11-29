# Export and import the configuration

**English** · [Español](config-file.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer#readme)

The page remembers your answers only in your browser. To take them to another PC or browser, share them with a
colleague, or reuse them in automation, use the **Configuration** button at the top of the page:

- **Default values** and **Cloud** keep the values you use every time, so the screens start already filled in (see
  [Default values](#default-values)).
- **Export** saves `dx-installer-config.json`.
- **Import** opens one again: drop it on the dialog or choose it. Before anything is applied, you see what changes.

## Default values

The **Default values** tab holds the values asked in step 4 (*Details*): the HCL registry user and CLI secret (or
your own image registry, its user and password), the DX host name, the wpsadmin password and the demo users, the AI
provider and its key, and SOPS (public age keys). The **Cloud** tab holds the settings and credentials of the
environment screens: AWS (region, name, access keys), Azure (resource group, name, tenant, client, secret,
subscription), OVHcloud (project, region, name, endpoint and keys) and Google Cloud (project, region, name and the
service account key). Every field has the same checks as on its screen; leave it empty for no default.

- When you reach step 4 or a cloud screen, it starts with your defaults. A default only fills a value that still has
  its factory value: **what you typed is never replaced**.
- When a screen holds other values than your defaults, it offers **Save as default**. Nothing changes your defaults
  without that click.
- The keys are those of the answers of the [headless mode](headless.md#answers) and of the cloud settings below,
  so defaults are answers.

![The Configuration dialog: the default values of step 4](images/config-defaults.png)

Where they are kept:

| | Values that are not secrets | Secrets (CLI secret, passwords, AI keys, cloud credentials) |
|---|---|---|
| Desktop app | The storage of the app on this PC | **Windows Credential Manager** of your user (*Control Panel › Credential Manager › Windows Credentials*, `dx-installer-wizard:defaults…`), never in a file |
| Web page (container, Helm chart) | This browser (localStorage) | **Only this browser tab**, until you close it (sessionStorage), unless you tick **Remember the secrets on this device**: then in this browser, in plain text, with a warning. Only on your own computer |

**Clear all** removes every default (in the desktop app, from the Credential Manager too).

The export below carries the defaults: those that are not secrets in clear (`defaults`), their secrets only inside
`encryptedSecrets`. Importing the file adds them to your saved defaults and fills the screens.

## One file for the page and the command line

The file uses **the answers format of the [headless mode](headless.md)** (`schemaVersion` 1, the same keys as
`dx-installer schema`). The same file therefore works in three places:

- in the page, with **Import**;
- with the command line of the headless mode, only for automation without the page (CI, scripts): see
  [Command line](headless.md#command-line). In the wizard you only need **Download dx-installer-config.json** and
  **Import**;
- in automation that uses the headless library, for example a Backstage template.

```json
{
  "schemaVersion": 1,
  "exported": {"by": "DX Installer Wizard 2.16.0", "at": "2026-11-29T10:00:00.000Z"},
  "envSource": "aws", "awsKind": "eks", "preset": "all", "DX_HOST": "dx.example.com", "HCL_HARBOR_USER": "you@example.com",
  "cloud": {"aws": {"region": "eu-central-1", "name": "dx-poc-1"}}
}
```

- Only the answers that differ from their default are written. When you import, an answer that is not in the file takes
  its default value, as in the command line.
- `exported` (which installer wrote the file, and when), `cloud` and `encryptedSecrets` are not answers.
  `dx-installer generate` ignores them.
- `cloud` keeps the settings of the cloud screens, never their credentials:
  - AWS: region and name;
  - Azure: resource group and name;
  - OVHcloud: project id, region and name;
  - Google Cloud: project id, region and name.
- If no deployment was chosen yet, the file has no `preset`. The page imports it, but the command line asks for one.

## Without secrets by default

The file has **no secret** unless you ask for them. Leaving out the HCL registry CLI secret, the AI provider keys, the
passwords, the TLS private key and the cloud credentials makes the file safe to share and to commit to Git.

## Secrets, encrypted with a passphrase

Tick **Include the secrets, encrypted with a passphrase** and type a passphrase twice (at least 10 characters). The
secrets go into `encryptedSecrets`, **never in plain text**:

- HCL registry, AI provider keys, passwords, Oracle, the TLS private key;
- the cloud credentials typed in this session (AWS, Azure, OVHcloud, Google Cloud). They are kept only in memory, never in the
  browser storage.

| | |
|---|---|
| Key derivation | PBKDF2 with SHA-256, **600 000 iterations**, random 16-byte salt |
| Encryption | AES-256-GCM, random 12-byte IV, authenticated (a modified file is rejected) |
| Where | In your browser, with WebCrypto: nothing is sent to any server |
| Format | `encryptedSecrets.formatVersion` 1, with the algorithm, the iteration count, the salt and the IV in the file |

Keep the passphrase: without it, the secrets cannot be recovered. Share it by another channel, never next to the file.

> WebCrypto works only on a secure page: **HTTPS or `localhost`**. If the installer is opened over plain HTTP on
> another address, the page can still export without secrets, and can import a file without its secrets.

The command line does not decrypt `encryptedSecrets`: it leaves them out with a warning, as with any answers file
without secrets (see [Secrets](headless.md#secrets)). To use the secrets, import the file in the page.

## Import

1. Drop the file on the dialog, or choose it.
2. It is checked against the answers schema. Errors are listed (unknown key, wrong value, newer `schemaVersion`) and
   nothing is applied.
3. If the file has secrets, the page asks for the passphrase. A wrong passphrase gives a clear error. You can also
   import the file **without the secrets**.
4. You see every change (`key: before → after`). Secrets are shown only as `••••`.
5. **Apply.** The secrets you typed in this session stay, unless the file brings new ones.

The cloud settings go to the cloud screens. The imported credentials fill in the form of the cloud screen the next
time you open it. The default values of the file (`defaults.…` in the list of changes) join your saved defaults.
