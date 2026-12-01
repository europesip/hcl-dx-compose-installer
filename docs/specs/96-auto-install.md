# Automatic DX installation after a cloud environment

Issue: #96 · Status: Implemented · Release: 2.19.0, changed in 2.19.1

## Summary
Optional "install DX automatically when the environment is ready": after the page creates a cloud environment, the
installer server runs the generated `install.sh --yes` against it and the page shows the progress step by step. Off by
default, with the reasons to prefer two steps. Plus: own host names (DNS by hand or Route 53, optional Let's Encrypt)
and finding the environments again days later to delete them (with their DNS record). User guide:
[docs/auto-install.md](../auto-install.md).

## Current behaviour (before 2.19.0)
Stage 1 (environment) ran on the server as a job (`/api/jobs`, `server/<cloud>/*-create.sh`); stage 2 (DX) was
always manual: download the folder and run `install.sh` on a machine that reaches the cluster. Deleting an environment
later needed its exact name.

## Specification
- Cloud screens (AWS, Azure, OVHcloud, Google Cloud): the opt-in, off by default, with the note "possible, but two steps
  recommended" (check the cluster first; DNS and final host name with its certificate from the start; know in which
  stage something failed). Host: automatic (nip.io) or own name (DNS by hand, or Route 53 with keys or the server's
  credentials), optional Let's Encrypt e-mail. ROSA: always the router name.
- The create scripts print `::ip:: <ip>` (and `::lb:: <name>` on EKS) as soon as the public IP exists; the page shows
  it with the record to create. With the option on, *Next* is enabled while the environment is created.
- Download step: the panel starts the installation by itself (once the host is known and the folder has no errors):
  phases Environment · DNS · Install DX · Certificate · Ready, every step of install.sh (pending, running, done,
  failed, seconds), the log, Cancel, Continue (DNS), Retry from the failed step, Discard the folder.
- Server (`server/install.mjs`): `POST /api/installs` with the zip of the folder, the steps and the secret values to
  mask; waits for the environment job; Route 53 record as soon as the IP is known; DNS wait through 1.1.1.1/8.8.8.8 with
  a timeout that pauses; `install.sh --yes [--from]` with the kubeconfig of the environment; `letsencrypt.sh`. The
  folder (mode 700) is deleted on success, on Discard and when the server stops.
- Find my environments: `POST /api/jobs {action: "list"}` runs `server/<cloud>/envs-list.sh` (read-only) and returns
  `envs`; the page also lists the environments it created (localStorage `dxi-envs`). Deleting one deletes its Route 53
  record (`POST /api/dns/delete`).

## Acceptance criteria
- [x] The option is off by default and shows the "two steps recommended" note.
- [x] With nip.io: one flow creates the environment and installs DX; the page shows each step and the portal URL.
- [x] With an own name: the IP is shown early, the installation waits for the DNS (skip/cancel) or creates it in
      Route 53, and installs with that host; optional Let's Encrypt certificate.
- [x] Closing and reopening the page keeps the job and its progress.
- [x] A failed step can be retried from that step.
- [x] No secret in the job log; the folder is deleted at the end.
- [x] Environments found by label and deleted days later, with their DNS record.
- [x] Tested on a Google Cloud VM (2.19.0 video).

## Out of scope
DX with Argo CD (planned for CF240); installing DX on an existing cluster from the page; DNS providers other than
Route 53.

## Test plan
`test/install.test.mjs` (zip, steps, retry, masking, folder deleted, DNS wait and Continue, request checks, scripts);
`envs-list.sh` read-only on Google Cloud and AWS; full run on a Google Cloud VM with Route 53 and Let's Encrypt.

## Change in 2.19.1 (Andrés, 1-dic-2026)
No DNS provider integration: the user creates the record at their own DNS provider (Route 53 removed). The
installation does not wait for the DNS; the DNS is checked after install.sh, before the Let's Encrypt certificate
(wait up to 15 min, then Check again / Finish without certificate), and only warned about without a certificate.
