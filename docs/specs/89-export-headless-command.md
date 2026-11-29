<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# Export tab: the headless command is optional and works

Issue: #89 · Status: Implemented · Release: 2.18.1

## Summary
Configuration → Export showed an `npx` command for the npm name `dx-installer` as the main content of the tab. Users
of the wizard took it for a step they must run, although the download button is all they need; the command does not
work (the package is private and that name is not on npm); and since the name is free, copying it could run
third-party code (typosquatting / dependency confusion).

## Current behaviour
`src/config-view.jsx` rendered the command in a `Code` block right under the description of the tab; the same text was
in `docs/config-file*.md` and the command line section of `docs/headless*.md`.

## Specification
- Export tab: a callout above the download button (EN/ES): to use these values in the wizard you only need the button
  (then *Import*); the command line is only for the headless mode (no page: CI pipelines, Backstage templates, scripts).
- The commands live in a `<details>` "Advanced: headless mode (command line)", closed by default, with the warning
  about a missing deployment (preset) and a link to `docs/headless.md` / `docs/headless.es.md`.
- Commands (`headlessCommands(version)` in `src/config-file.js`), pinned to the version of the page (`latest` / no
  `--branch` for a development build):
  - `docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work ghcr.io/europesip/hcl-dx-compose-installer:<v> node /app/bin/dx-installer.mjs generate --answers dx-installer-config.json --out dx-install`
    (the image has no ENTRYPOINT of its own: the Node one runs the command; `/app` has `src/` and `bin/`, no
    `node_modules` needed);
  - `git clone --depth 1 --branch v<v> …` + `node hcl-dx-compose-installer/bin/dx-installer.mjs generate …`.
- No `npx` command for the CLI in `src/`, `docs/` or the READMEs (unit test).

## Acceptance criteria
- [x] The tab opens with the sentence and the collapsed section; the commands only show when it is opened (UI e2e).
- [x] The image command generates the folder from an exported file (checked with the 2.18.0 image and rootless Podman
      with `--userns=keep-id`); the clone command works without `npm install`.
- [x] Unit test against the npx command; docs EN/ES; CHANGELOG EN/ES.

## Out of scope
Publishing the CLI on npm (it would need its own scoped package name, e.g. under `@europesip`).

## Test plan
Unit (`test/config-file.test.mjs`), UI e2e (`test/ui.e2e.mjs`, screenshot `5a-config-export-headless`), golden test
unchanged (the engine is not touched).
