// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Desktop app test (#61), in browser mode with the test dialogs: nothing about WSL at start (#82), the download through
// the app ("Save as"), "Save as a folder" (the dx-install folder unpacked by the app) and, with START_CLOUD=1, the cloud
// functions started on demand by Check in the AWS screen (the server in WSL, or the local bash outside Windows) with a
// check that fails cleanly without real credentials; with UPDATE_TEST=1 (the app started with DXI_UPDATE_URL pointing
// to a manifest of version 99.0.0), the update banner; with NO_WSL_TEST=1 (the app started with DXI_TEST_WSL=no-wsl),
// the WSL instructions in the AWS screen and on "Run install.sh in WSL", while the folder is still saved.
//   DXI_TEST_SAVE_DIR=/tmp/save desktop/dist/dx-installer-wizard-linux-amd64 --no-browser --port 47990   (prints the URL)
//   node test/desktop.e2e.mjs '<URL with ?k=...>' /tmp/save /tmp/shots
import {chromium} from "playwright";
import {existsSync, mkdirSync, readFileSync} from "node:fs";
const [url, saveDir, out = "/tmp/desktop-e2e"] = process.argv.slice(2); mkdirSync(out, {recursive: true});
const b = await chromium.launch();
const p = await (await b.newContext({viewport: {width: 1320, height: 900}, locale: "en-US"})).newPage();
const errs = []; p.on("pageerror", e => errs.push(e.message));
const next = () => p.click("main button:has-text('Next')");
const fail = m => { throw new Error(m); };

await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForSelector("text=Get started");
const info = await p.evaluate(() => fetch("/api/desktop/info").then(r => r.json()));
if (!info.desktop || !info.native) fail("expected the desktop app with (test) dialogs: " + JSON.stringify(info));
// #82: no cloud-functions panel at start, and WSL is not checked until a step needs it
if (await p.$("[data-testid=cloud-functions]") || await p.$("text=Cloud functions (WSL 2)") || await p.$("text=Start the cloud functions")) fail("a WSL panel at start");
if (info.backend.wsl.checked) fail("/api/desktop/info checked WSL at start");
await p.waitForTimeout(1500);   // the welcome animation
await p.screenshot({path: `${out}/1-start.png`});
const toCloud = async label => {
  await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.click("text=Get started"); await p.check("#dxi-disclaimer-accept"); await p.click("[role=dialog] button:has-text('Continue')");
  await p.click("text=No, help me create one"); await next();
  await p.click(`text=${label}`); await next();
};
const awsCreds = async () => {
  await p.fill("input[placeholder='AKIA…']", "AKIAEXAMPLEFAKEKEY00");
  await (await p.$$("input[type=password]"))[0].fill("notARealSecretJustATestForTheDocs0000000");
};

// in-app update: the banner of the newer version (outside Windows only the link to the release, no in-app install)
if (process.env.UPDATE_TEST === "1") {
  const u = await p.evaluate(() => fetch("/api/desktop/update?check=1").then(r => r.json()));
  if (!u.available || u.version !== "99.0.0" || u.canInstall) fail("update check: " + JSON.stringify(u));
  await p.reload();
  await p.waitForSelector("[data-testid=update-banner] >> text=A new version of DX Installer Wizard is available: 99.0.0");
  if (await p.$("[data-testid=update-banner] button:has-text('Install and restart')")) fail("no in-app install outside Windows");
  await p.screenshot({path: `${out}/0-update.png`});
  const r = await p.evaluate(() => fetch("/api/desktop/update/install", {method: "POST"}).then(async x => [x.status, await x.json()]));
  if (r[0] !== 400 || !/Windows app/.test(r[1].error)) fail("install outside Windows: " + JSON.stringify(r));
  await p.click("[data-testid=update-banner] button:has-text('Later')");
  if (await p.$("[data-testid=update-banner]")) fail("Later did not hide the banner");
}

// #85: the menu bar and the native dialogs follow the EN/ES of the page (POST /api/desktop/lang, saved by the app); a
// page without a saved choice starts in the language of the app
{
  const nativeLang = () => p.evaluate(() => fetch("/api/desktop/lang").then(r => r.json()).then(j => j.lang));
  const langBtn = l => p.locator("[role=group][aria-label=Language] button", {hasText: new RegExp(`^${l}$`, "i")});
  const until = async (want, what) => { for (let i = 0; i < 40; i++) { if (await nativeLang() === want) return; await p.waitForTimeout(100); } fail(`${what}: the app language is ${await nativeLang()}, expected ${want}`); };
  await until("en", "page in English");
  await langBtn("es").click();
  await until("es", "page switched to ES");
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector("text=Empezar");
  if (await p.evaluate(() => document.documentElement.lang) !== "es") fail("a page without a saved choice did not start in the language of the app");
  await langBtn("en").click();
  await until("en", "page switched back to EN");
  await p.waitForSelector("text=Get started");
}

// to the download page: a Linux machine, Custom, the HCL registry fields
await p.click("text=Get started"); await p.check("#dxi-disclaimer-accept"); await p.click("[role=dialog] button:has-text('Continue')");
await p.click("text=No, help me create one"); await next();
await p.click("text=A Linux machine"); await next();
await p.click("text=k3s is running"); await next();
await p.click("text=Custom"); await next(); await next();
await p.fill("input[placeholder='name@company.com']", "someone@example.com");
await (await p.$$("input[type=password]"))[0].fill("harbor-token-123");
await next();
if (await p.$("text=PostgreSQL needs a script from HCL")) await p.click("button:has-text('Understood')");
await p.waitForSelector("text=Your installation is ready");

// RUNBOOK.md: the click goes to the app ("Save as"), not to a browser download
await p.waitForSelector("a[download='RUNBOOK.md']");
await p.click("a[download='RUNBOOK.md']");
await p.waitForSelector("text=Saved:");
if (!readFileSync(`${saveDir}/RUNBOOK.md`, "utf8").includes("install.sh")) fail("RUNBOOK.md was not saved by the app");

// Save as a folder: dx-install/ unpacked into the chosen folder
await p.click("button:has-text('Save as a folder')");
await p.waitForSelector("[data-testid=desktop-folder] >> text=Installation folder:");
await p.screenshot({path: `${out}/2-folder.png`});
for (const f of ["install.sh", "uninstall.sh", "RUNBOOK.md"]) if (!existsSync(`${saveDir}/dx-install/${f}`)) fail(`dx-install/${f} missing`);
// a second time: the folder exists, a clear error
await p.click("button:has-text('Save as a folder')");
await p.waitForSelector("[data-testid=desktop-folder] >> text=already exists");

// without WSL (faked): the folder is saved (above), and Run install.sh in WSL explains what to do and the alternative
if (process.env.NO_WSL_TEST === "1") {
  await p.click("[data-testid=desktop-folder] button:has-text('Run install.sh in WSL')");
  await p.waitForSelector("[data-testid=desktop-folder] [data-testid=wsl-missing] >> text=wsl --install");
  await p.waitForSelector("[data-testid=desktop-folder] >> text=copy the dx-install folder to a Linux machine");
  await p.screenshot({path: `${out}/4-run-no-wsl.png`});
  await toCloud("In the cloud: AWS");
  await p.waitForSelector("[data-testid=cloud-functions] [data-testid=wsl-missing] >> text=This step needs WSL 2");
  await p.waitForSelector("[data-testid=cloud-functions] >> text=use the web installer in Docker");
  await awsCreds();
  await p.click("main button:text-is('Check')");
  await p.waitForTimeout(800);
  if ((await p.evaluate(() => fetch("/api/desktop/backend").then(r => r.json()))).state !== "stopped") fail("started without WSL");
  await p.locator("[data-testid=cloud-functions]").scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, -160));
  await p.screenshot({path: `${out}/5-aws-no-wsl.png`});
}

// the cloud functions start when Check is clicked in a cloud screen (no start button)
if (process.env.START_CLOUD === "1") {
  await toCloud("In the cloud: AWS");
  await p.waitForSelector("[data-testid=cloud-functions] >> text=When you click Check, the app starts the cloud functions");
  await awsCreds();
  await p.click("main button:text-is('Check')");
  await p.waitForSelector("[data-testid=cloud-functions] >> text=Cloud functions running", {timeout: 900000});
  await p.waitForSelector("main button:text-is('Check')", {timeout: 120000});
  const r = await p.evaluate(() => fetch("/api/info").then(x => x.json()));
  console.log(JSON.stringify(r));
  if (!r.aws) fail("the cloud functions did not turn the AWS screen on");
  if (await p.$("text=Account:")) fail("the AWS check should fail without real credentials");
  await p.locator("[data-testid=cloud-functions]").scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, -160));
  await p.screenshot({path: `${out}/6-aws-started.png`});
}
// Azure screen without the Azure CLI nor python3-venv in WSL (#76): with AZURE_PREREQ_TEST=1 and the app started with
// DXI_TEST_AZURE_PREREQ=no-venv (a faked check), the card, the terminal button and Check again
if (process.env.AZURE_PREREQ_TEST === "1") {
  await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.click("text=Get started"); await p.check("#dxi-disclaimer-accept"); await p.click("[role=dialog] button:has-text('Continue')");
  await p.click("text=No, help me create one"); await next();
  await p.click("text=In the cloud: Azure"); await next();
  await p.waitForSelector("[data-testid=azure-prereq] >> text=The Azure CLI is missing in WSL");
  await p.waitForSelector("[data-testid=azure-prereq] >> text=sudo apt-get install -y python3-venv");
  await p.screenshot({path: `${out}/3-azure-prereq.png`});
  await p.click("[data-testid=azure-prereq] button:has-text('Open WSL terminal to run: sudo apt-get install -y python3-venv')");
  await p.waitForSelector("[data-testid=azure-prereq] >> text=Terminal opened");
  await p.click("[data-testid=azure-prereq] button:has-text('Check again')");
  await p.waitForSelector("[data-testid=azure-prereq]", {state: "detached"});
}
// Home (#87): the Home button and the breadcrumb keep the process; View → Home of the menu sends dxi-home
await p.goto(url); await p.evaluate(() => localStorage.setItem("dxi-view", JSON.stringify("download"))); await p.reload();
await p.click("[role=dialog] button:has-text('Continue where I left off')");
await p.waitForSelector("[data-testid=breadcrumb] >> text=Download");
await p.click("[data-testid=home]");
await p.waitForSelector("[data-testid=resume-card] >> text=Unfinished process");
await p.click("[data-testid=resume-card] button:has-text('Continue where I left off')");
await p.waitForSelector("[data-testid=breadcrumb] >> text=Download");
await p.evaluate(() => window.dispatchEvent(new CustomEvent("dxi-home")));
await p.waitForSelector("[data-testid=resume-card]");
await p.reload();
await p.waitForSelector("[role=dialog] >> text=Continue where you left off?"); await p.waitForTimeout(1500);
await p.screenshot({path: `${out}/7-resume.png`});
await p.click("[role=dialog] button:has-text('Go to Home')");

// Default values (#83): the secrets go to the keyring of the app (or its memory), never to the browser storage
{
  await p.click("header button[title='Configuration']");
  const dlg = "[role=dialog]", lab = l => `${dlg} [aria-label='${l}']`;
  await p.waitForSelector(`${dlg} [data-testid=defaults-store] >> text=/Windows Credential Manager|no keyring/`);
  if (await p.$(`${dlg} >> text=Remember the secrets on this device`)) fail("the desktop app offers browser storage for the secrets");
  await p.fill(lab("CLI secret (hclcr.io › User Profile › CLI secret)"), "desktop-default-secret");
  await p.fill(lab("DX host name"), "dx.desktop.example.com");
  await p.click(`${dlg} button:has-text('Cloud')`);
  await p.fill(lab("Access key ID"), "AKIADESKTOPDEFAULT00");
  await p.click("[data-testid=defaults-save]"); await p.waitForSelector(`${dlg} >> text=Saved: step 4`);
  await p.screenshot({path: `${out}/8-defaults.png`});
  const kept = await p.evaluate(() => fetch("/api/desktop/secrets").then(r => r.json()));
  if (kept.values["answers.HCL_HARBOR_TOKEN"] !== "desktop-default-secret" || kept.values["cloud.aws.accessKeyId"] !== "AKIADESKTOPDEFAULT00") fail("secrets not in the app: " + JSON.stringify(Object.keys(kept.values)));
  const st = await p.evaluate(() => JSON.stringify({...localStorage}) + JSON.stringify({...sessionStorage}));
  if (st.includes("desktop-default-secret") || st.includes("AKIADESKTOP") || !st.includes("dx.desktop.example.com")) fail("browser storage: " + st.slice(0, 300));
  await p.click(`${dlg} button:has-text('Close')`);
  // a new browser storage: the secrets are still in the app, and the AWS screen starts with them
  await toCloud("In the cloud: AWS");
  if (await p.inputValue("input[placeholder='AKIA…']") !== "AKIADESKTOPDEFAULT00") fail("the AWS screen does not start with the default from the app");
  await p.evaluate(() => fetch("/api/desktop/secrets", {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify({values: {}})}));
}

if (errs.length) fail("page errors: " + errs.join(" | "));
console.log("desktop e2e OK");
await b.close();
