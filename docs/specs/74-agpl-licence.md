<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Licence: MIT to AGPL-3.0-only

Issue: #74 · Status: Implemented · Release: 2.17.0

## Summary
EUROPESIP decided on 29 November 2026 to license the whole installer repository under the GNU Affero General Public
License v3.0 only (`AGPL-3.0-only`) instead of MIT. Only this repository; releases up to and including 2.16.0 stay MIT.

## Specification
- `LICENSE`: the official text of https://www.gnu.org/licenses/agpl-3.0.txt, verbatim (same file as
  `desktop/build/windows/LICENSE-AGPL-3.0.txt`).
- `NOTICE`: `Copyright (c) 2026 EUROPESIP (Europe SIP Communications, S.L.)`, the licence, the note that releases up to
  2.16.0 stay MIT, and the third-party list (unchanged).
- `SPDX-License-Identifier: AGPL-3.0-only` in every source file that had MIT (and in the tests that check the headers
  of the cloud scripts); copyright headers unchanged (`Copyright (c) 2026 EUROPESIP`).
- `package.json` / root of `package-lock.json` `license`, chart `artifacthub.io/license`, image label
  `org.opencontainers.image.licenses`.
- README EN/ES "Licence and contact" (copyright, licence, MIT up to 2.16.0, what the AGPL means, attribution) and the
  security bullet; docs FAQ, index, security; page footer; disclaimer; webinar script.
- AGENTS.md (CLAUDE.md points to it) and `.github/copilot-instructions.md`: AGPL-3.0-only, never mark new code as MIT.
- Third-party licences (React, Vite, AWS CLI...) unchanged.

## Acceptance criteria
- [x] `git grep -w MIT` only finds third-party licences and the "up to 2.16.0" notes
- [x] `LICENSE` identical to the official AGPL-3.0 text (SHA-256 0d96a4ff…abcb0)
- [x] `npm test`, build, golden, `helm lint`, desktop vet/test/e2e green

## Out of scope
Other EUROPESIP repositories; a licence exception for the files the installer generates (separate decision).
