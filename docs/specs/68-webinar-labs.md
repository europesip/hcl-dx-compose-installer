# Webinar preset as hands-on labs

Issue: #68 · Status: Implemented · Release: 2.16.0

## Summary
Make clear what the Webinar preset is for and link the related videos: the official HCL webinar "Deploy HCL DX Compose
in Minutes" (12 Nov 2026) and the EUROPESIP playlist with every lab as a separate video.

## Current behaviour
`src/i18n.js` `dWeb`/`dWebT` call the preset *Webinar · Showroom* ("exactly what the webinar shows"), with no link to
the recording. The webinar script (`src/script.js`, rendered by `src/word.js` and `src/pdf.js`) only links the labs,
the showroom and the installer repositories in its references. README and docs index mention the showroom only.

## Specification
- Page (quick deployments, EN/ES): the preset is *Webinar · Hands-on labs (12 Nov 2026)* /
  *Webinar · Laboratorios prácticos (12 nov 2026)*; its text says it reproduces the HCL webinar to practise its labs.
  When selected, a card under the two phases links the official HCL webinar
  (`https://www.youtube.com/watch?v=3_Ayv9HaslQ`) and the EUROPESIP playlist
  (`https://www.youtube.com/playlist?list=PLZPHCOJUvpGo`), noting that new videos for advanced features not covered in
  the webinar (for example HCL DX Leap or Foundry) will be added there. The summary shows the new name.
- The URLs live in one module, `src/webinar.js` (`WEBINAR.video`, `WEBINAR.labs`), used by the page and the script.
- Webinar script (Word and PDF): both links on the cover page, and in the references.
- README EN/ES and docs index EN/ES: a "Webinar and labs" section with the same text and links; the showroom link stays.
  The FAQ entry is renamed and links both videos; the cloud single-machine options say "the webinar labs".
- The engine and the generated folder do not change (golden test green).

## Acceptance criteria
- [x] Page EN/ES, README EN/ES, docs, script, CHANGELOG.
- [x] Links verified (official HCL video and public playlist).

## Out of scope
New videos; changes to the stages of the webinar.

## Test plan
`npm test`, `npm run build`, golden test, the UI test (`test/ui.e2e.mjs`, it selects the new preset name), the Word
and PDF opened to check the cover page; new screenshots of the quick deployments page (EN/ES).
