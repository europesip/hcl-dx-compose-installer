# Resume or go Home on start; Home always reachable

Issue: #87 · Status: Implemented · Release: 2.18.0

## Summary
The app (and the page) opened straight into the screen of an unfinished process, with no visible way back to Home;
the logo went Home by resetting every answer. Now it opens on Home and asks, Home is on every screen, and going Home
never loses data silently.

## Current behaviour
`src/App.jsx` restored `dxi-view` / `dxi-history` on load; the logo called `restart()` (answers back to the factory
values); *Start again* on the Download page did the same without asking.

## Specification
- On start the view is always Home (`welcome`). An unfinished process (the saved `dxi-view`, or `dxi-resume` kept
  when the user went Home: `{view, history, envPick, at}`) opens a dialog: process (environment, deployment), step and
  date of the last change; **Continue where I left off** or **Go to Home**. Either way the answers stay.
- Home shows an *Unfinished process* card (**Continue where I left off**, **Discard**).
- **Home** on every screen: a header button (and the logo), a breadcrumb `Home › phase › environment` above each
  screen, and *View › Home* (Alt+Home) in the menu bar of the desktop app (EN / ES, `menu.home`), which runs
  `window.dispatchEvent(new CustomEvent("dxi-home"))` in the page.
- Going Home keeps the answers, the screen and its history (resumable). **Discard** and *Start again* ask for
  confirmation; then the answers go back to the factory values plus the default values (#83) and the process is no
  longer offered.

## Acceptance criteria
- [x] A reload in the middle of a process shows the choice; *Go to Home* keeps it resumable.
- [x] Home from any screen (button, breadcrumb, menu event) keeps the answers.
- [x] Discard asks first; Cancel keeps the process.
- [x] UI e2e, desktop e2e, Go test of the menu text, docs EN/ES, CHANGELOG.

## Test plan
`test/ui.e2e.mjs` 1d, `test/desktop.e2e.mjs` (Home button, resume card, `dxi-home`, the dialog after a reload),
`desktop/i18n_test.go` `TestHomeMenu`.
