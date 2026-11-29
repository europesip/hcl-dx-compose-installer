<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Contributing to DX Installer Wizard, by EUROPESIP

**English** · [Español](CONTRIBUTING.es.md)

Thank you for helping. Bug reports, ideas, documentation fixes and pull requests are all welcome. This page explains
how to set up the project, how a change goes from an issue to a merged pull request, and the few rules every
contribution has to follow. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

> **Security problems are not reported in public issues.** See [SECURITY.md](SECURITY.md).

## Set up

| You need | For |
|---|---|
| **Node.js 22 or later** (CI uses 24) and npm | the page, the server, the unit tests and the build |
| **Go** (the version in `desktop/go.mod`) | only the desktop app (`desktop/`) |
| **Playwright Chromium** (`npx playwright install --with-deps chromium`) | the golden test and the UI / desktop end-to-end tests |
| Docker or Podman, Helm | optional: the container image and the chart |

```bash
git clone https://github.com/europesip/hcl-dx-compose-installer.git
cd hcl-dx-compose-installer
npm ci
npm run dev        # page with hot reload (Vite)
npm run preview    # build + the real server on http://localhost:8080
```

## Test and build

What CI runs (`.github/workflows/build.yml`) on every pull request:

```bash
npm test           # unit tests (node --test test/*.test.mjs)
npm run build      # production build into dist/
```

- **Golden test.** The generation engine (`src/engine/`) must keep producing the same files as the frozen wizard of
  [HCL DX Compose Labs](https://github.com/europesip/hcl-dx-compose-labs):
  `WIZARD=<path to hcl-dx-compose-labs>/docs/index.html node test/golden.e2e.mjs`
- **UI end-to-end test**, against a running server: `node test/ui.e2e.mjs http://localhost:8080/ /tmp/e2e`
- **Version check.** In a release, `version` in `package.json` must match `appVersion` in
  `chart/hcl-dx-compose-installer/Chart.yaml`; `helm lint chart/hcl-dx-compose-installer` must pass.
- **Desktop app** (`desktop/`):

  ```bash
  cd desktop
  scripts/prepare.sh                 # embeds the page and the server bundle
  go vet ./... && GOOS=windows go vet ./... && go test ./...
  scripts/build.sh                   # Windows .exe and the Linux browser-mode binary in desktop/dist/
  ```

  The browser-mode binary is tested with `test/desktop.e2e.mjs` (see the `desktop` job of the workflow and
  [docs/desktop.md](docs/desktop.md)).

`dist/` and `package-lock.json` are generated: never edit them by hand.

## From an issue to a pull request

The full process is in [docs/workflow.md](docs/workflow.md). In short:

1. **Open an issue first** with one of the forms (enhancement as a short spec, bug, tech debt). Blank issues are
   disabled. Questions go to the [FAQ](docs/faq.md); problems of DX Compose itself go to HCL Support.
2. For changes with an effort of 5 or more, write the spec in `docs/specs/<issue>-<short-name>.md` from
   [docs/specs/TEMPLATE.md](docs/specs/TEMPLATE.md).
3. **Fork** the repository (outside contributors) and create a branch `<issue>-<short-name>`, for example
   `42-oracle-ssl`.
4. Open a pull request that says `Closes #<issue>` and fill in the template: acceptance criteria, how it was tested,
   release checklist.
5. A maintainer reviews it. CI must be green before it is merged. Maintainers prepare releases (version, tag,
   image, chart, desktop app): a pull request does not change the version unless it is the release pull request.

## Rules for every change

- **Documentation in English and Spanish:** `*.md` and `*.es.md`, README, CHANGELOG, and new pages in the
  `mkdocs.yml` nav (the docs are also published as TechDocs).
- **Commits:** short imperative subject in English that says what changed and why, the issue number when there is
  one (`(#42)`). Sign-off (`git commit -s`) is welcome but not required.
- **SPDX header in every new source file**, in the comment syntax of the language:
  `SPDX-License-Identifier: AGPL-3.0-only` and `Copyright (c) 2026 EUROPESIP`.
- **Never commit secrets:** passwords, tokens, kubeconfigs, keys, licence data of HCL products, the PostgreSQL setup
  SQL of DX, or internal host names. Use `example.com` in docs and samples.
- **Product names:** this project is **"DX Installer Wizard, by EUROPESIP"**. Never put "HCL" in the name of this
  project, a fork presented as ours, or any of its parts, and keep the "not an HCL product" disclaimer. Refer to HCL
  products by their own names (HCL DX Compose, HCL Digital Experience).
- **Generated folders must survive newer clusters** and the engine must keep the golden test green: see
  [AGENTS.md](AGENTS.md) for the details, also when you work with AI coding tools.

## Licence of contributions

DX Installer Wizard is licensed under the **GNU Affero General Public License v3.0 only** (`AGPL-3.0-only`,
[LICENSE](LICENSE)), with the additional permission under section 7 in [NOTICE](NOTICE): the files the wizard
generates belong to whoever generates them.

By opening a pull request you agree that your contribution is licensed under the same terms (`AGPL-3.0-only` with
the NOTICE permission), and you confirm that you have the right to submit it. Keep the copyright notice, the licence
text, the NOTICE file and the "by EUROPESIP" attribution in any copy or rework of the code.

## Trademarks

HCL, HCL Digital Experience and HCL DX Compose are trademarks of HCL Technologies. This project is not an HCL
product and is not endorsed by HCL. EUROPESIP and its logo are trademarks of EUROPESIP. Other product names are
trademarks of their respective owners.

## Contact

**EUROPESIP** · https://www.europesip.com · info@europesip.com
