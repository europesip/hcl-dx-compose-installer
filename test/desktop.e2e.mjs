// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Desktop app test (#61), in browser mode with the test dialogs: the WSL panel, the download through the app ("Save
// as"), "Save as a folder" (the dx-install folder unpacked by the app) and, with START_CLOUD=1, the cloud functions
// (the server in WSL, or the local bash outside Windows) with a check that fails cleanly without real credentials and,
// with UPDATE_TEST=1 (the app started with DXI_UPDATE_URL pointing to a manifest of version 99.0.0), the update banner.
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
await p.waitForSelector("[data-testid=desktop-panel] >> text=Cloud functions (WSL 2)");
await p.screenshot({path: `${out}/1-panel.png`});
const info = await p.evaluate(() => fetch("/api/desktop/info").then(r => r.json()));
if (!info.desktop || !info.native) fail("expected the desktop app with (test) dialogs: " + JSON.stringify(info));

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

if (process.env.START_CLOUD === "1") {
  await p.click("[data-testid=desktop-panel] button:has-text('Start the cloud functions')");
  await p.waitForSelector("text=Running in", {timeout: 900000});
  const r = await p.evaluate(async () => {
    const post = (u, body) => fetch(u, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)}).then(async x => [x.status, await x.json()]);
    return {info: await fetch("/api/info").then(x => x.json()),
      aws: await post("/api/aws/check", {region: "eu-west-1", creds: {accessKeyId: "AKIAEXAMPLEFAKEKEY00", secretAccessKey: "notARealSecretJustATestForTheDocs0000000"}})};
  });
  console.log(JSON.stringify(r));
  if (!r.info.aws || r.aws[0] !== 400 || !r.aws[1].error) fail("the AWS check should answer a clean error without real credentials");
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
if (errs.length) fail("page errors: " + errs.join(" | "));
console.log("desktop e2e OK");
await b.close();
