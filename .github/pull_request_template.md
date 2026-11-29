<!-- Thank you! Please read CONTRIBUTING.md (https://github.com/europesip/hcl-dx-compose-installer/blob/main/CONTRIBUTING.md) first. Security problems: SECURITY.md, never in a public pull request. -->

## What and why

Closes #<!-- issue number: every change starts from an issue (its spec) -->

<!-- One or two sentences. The detail lives in the issue. -->

## Acceptance criteria

<!-- Copy the checklist of the issue and tick what this PR proves. -->

- [ ]

## How it was tested

- [ ] `npm test`
- [ ] Golden test (`node test/golden.e2e.mjs`): engine output unchanged, or the change is the one the spec asks for
- [ ] Installation on the lab cluster: stages …
- [ ] Other (AWS, OpenShift, screenshots):

## Release checklist

- [ ] CHANGELOG.md and CHANGELOG.es.md
- [ ] Docs in English and Spanish (README, docs/)
- [ ] Version in package.json and the chart (only in the release PR)
- [ ] No credentials, keys or licence data in the diff
- [ ] New source files have the SPDX header (`AGPL-3.0-only`, `Copyright (c) 2026 EUROPESIP`)
