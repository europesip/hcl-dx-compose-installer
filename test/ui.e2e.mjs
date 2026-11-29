// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// UI test: walks the flow in Spanish twice (your own cluster + Webinar, and a WSL PoC + Everything)
// and downloads the zips, the Word script and RUNBOOK.md. Also checks the API of the server.
//   node test/ui.e2e.mjs http://localhost:8080/ /tmp/out
import {chromium} from "playwright";
import {mkdirSync, readFileSync} from "node:fs";
const [url, out = "/tmp/installer-e2e"] = process.argv.slice(2); mkdirSync(out, {recursive: true});
const b = await chromium.launch();
const ctx = await b.newContext({acceptDownloads: true, viewport: {width: 1280, height: 900}, locale: "es-ES"});
const p = await ctx.newPage(); const errs = [];
p.on("pageerror", e => errs.push(e.message)); p.on("console", m => m.type() === "error" && errs.push(m.text()));
const shot = async n => { await p.waitForTimeout(500); await p.screenshot({path: `${out}/${n}.png`, fullPage: true}); };
const next = () => p.click("main button:has-text('Siguiente')");
// The scope disclaimer (#5): shown on every start, Continue disabled until the box is ticked
const disclaimer = async () => {
  await p.waitForSelector("[role=dialog] >> text=Antes de empezar");
  const cont = p.locator("[role=dialog] button:has-text('Continuar')");
  if (await cont.isEnabled()) throw new Error("Continue must be disabled until the disclaimer is accepted");
  await p.check("#dxi-disclaimer-accept"); await cont.click();
};
const save = async selector => { const [d] = await Promise.all([p.waitForEvent("download"), p.click(selector)]); await d.saveAs(out + "/" + d.suggestedFilename()); return d.suggestedFilename(); };

// 1. Own cluster, webinar
await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload();
if (!(await p.textContent("h1")).includes("Instala HCL DX Compose")) throw new Error("the browser language (es) was not detected");
await shot("1-welcome");
await p.click("text=Empezar"); await p.click("[role=dialog] button:has-text('Cancelar')");
if (await p.$("[role=dialog]")) throw new Error("Cancel must close the disclaimer");
await p.click("text=Empezar"); await shot("1b-disclaimer"); await disclaimer();
await p.click("text=Sí, tengo un clúster"); await next();
await p.selectOption("select", "nginx");
await p.fill("input[placeholder='dx-demo.example.com']", "dx-demo.apps.example.com");
await p.click("text=He comprobado"); await shot("2-own"); await next();
await p.click("text=Webinar · Laboratorios prácticos"); await shot("3-deploy"); await next();
await p.fill("input[placeholder='name@company.com']", "someone@example.com");
await (await p.$$("input[type=password]"))[0].fill("harbor-token-123");
await p.fill("input[placeholder='sk-or-v1-…']", "sk-or-v1-test");
await shot("4-details"); await next();
// a user outside EUROPESIP/HCL with PostgreSQL in stage 3: the dialog about the table script
await p.waitForSelector("text=PostgreSQL necesita un script de HCL"); await shot("4b-pg-dialog"); await p.click("button:has-text('Entendido')");
await shot("5-download-webinar");
if (!(await p.textContent("main")).includes("script de tablas de HCL")) throw new Error("the download page should remind the PostgreSQL script");
// the demo (phase 2): a link to the video of each lab, stages 0 to 5
const vids = await p.$$eval("main a:has-text('Ver el vídeo del lab')", as => as.map(a => a.href));
if (vids.length !== 6 || !vids.every(u => u.startsWith("https://youtu.be/"))) throw new Error("lab videos: " + vids.join(" "));
const files = [await save("a:has-text('Instalación (.zip)')"), await save("a:has-text('Guion del webinar (Word)')"), await save("a:has-text('Guion del webinar (PDF)')"), await save("a:has-text('Cada paso con su comando')")];

// 1b. Export and import of the configuration (#66): without secrets, then with them encrypted; wrong passphrase
const dlg = "[role=dialog]";
const saveAs = async (selector, name) => { const [d] = await Promise.all([p.waitForEvent("download"), p.click(selector)]); await d.saveAs(out + "/" + name); return readFileSync(out + "/" + name, "utf8"); };
await p.click("header button[title='Configuración']"); await p.click(`${dlg} button:has-text('Exportar')`);
// #89: the button is all the wizard needs; the command line is collapsed, works (the image or a clone), never npx
await p.waitForSelector(`${dlg} >> text=solo necesitas el botón de abajo`);
if (await p.isVisible(`${dlg} >> text=node /app/bin/dx-installer.mjs`)) throw new Error("the headless command must be collapsed by default");
if ((await p.textContent(dlg)).includes(["npx", "dx-installer"].join(" "))) throw new Error("the export tab must never show the npx command");
await p.click(`${dlg} summary:has-text('modo headless')`);
await p.waitForSelector(`${dlg} >> text=ghcr.io/europesip/hcl-dx-compose-installer`);
await shot("5a-config-export-headless"); await p.click(`${dlg} summary:has-text('modo headless')`);
const plain = await saveAs(`${dlg} button:has-text('Descargar dx-installer-config.json')`, "dx-installer-config.json");
if (plain.includes("harbor-token-123") || !plain.includes("dx-demo.apps.example.com") || plain.includes("encryptedSecrets")) throw new Error("the export without secrets is wrong");
await p.click(`${dlg} >> text=Incluir los secretos`);
for (const i of await p.$$(`${dlg} input[type=password]`)) await i.fill("una frase de paso larga");
const enc = await saveAs(`${dlg} button:has-text('Descargar dx-installer-config.json')`, "dx-installer-config-secrets.json");
if (enc.includes("harbor-token-123") || !enc.includes("encryptedSecrets")) throw new Error("the secrets must be encrypted");
await shot("5b-config-export");
await p.evaluate(() => localStorage.clear()); await p.reload();
await p.click("header button[title='Configuración']");
await p.click(`${dlg} button:has-text('Importar')`);
await p.setInputFiles("[data-testid=config-file]", out + "/dx-installer-config-secrets.json");
await p.fill(`${dlg} input[type=password]`, "otra frase de paso"); await p.click(`${dlg} button:has-text('Descifrar')`);
await p.waitForSelector(`${dlg} >> text=Frase de paso incorrecta`);
await p.fill(`${dlg} input[type=password]`, "una frase de paso larga"); await p.click(`${dlg} button:has-text('Descifrar')`);
await p.waitForSelector("[data-testid=config-changes] >> text=HCL_HARBOR_TOKEN"); await shot("5c-config-import");
await p.click(`${dlg} button:has-text('Aplicar')`);
if (!(await p.evaluate(() => localStorage.getItem("dxi-form") || "")).includes("dx-demo.apps.example.com")) throw new Error("the import was not applied");

// 1c. Default values (#83): set in the Configuration dialog, step 4 and the AWS screen start with them; the secrets only
// for the session unless "Remember on this device"; "Save as default" from step 4; the export carries them
await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload();
await p.click("header button[title='Configuración']");
await p.waitForSelector(`${dlg} >> text=Los valores que usas siempre`);
const lab = l => `${dlg} [aria-label='${l}']`;
await p.fill(lab("Usuario (el e-mail de tu cuenta de HCL)"), "defaults@example.com");
await p.fill(lab("CLI secret (hclcr.io › User Profile › CLI secret)"), "default-cli-secret");
await p.fill(lab("Nombre de host de DX"), "dx.defaults.example.com");
await p.fill(lab("Contraseña de wpsadmin (administrador de DX)"), "Default-Pass-123");
await p.fill(lab("Clave de API de OpenRouter"), "sk-or-v1-default");
await p.fill(lab("Usuario (el e-mail de tu cuenta de HCL)"), "defaults@example.com");
await p.click(`${dlg} button:has-text('Nube')`);
await p.selectOption(lab("Región"), "eu-central-1");
await p.fill(lab("Access key ID"), "AKIADEFAULTEXAMPLE00");
await p.fill(lab("Nombre"), "Bad Name");
await p.waitForSelector(`${dlg} [data-testid=default-error]`);
if (await p.isEnabled("[data-testid=defaults-save]")) throw new Error("defaults with an error must not be saved");
await p.fill(lab("Nombre"), "dx-defaults");
await shot("5d-defaults-cloud");
await p.click("[data-testid=defaults-save]"); await p.waitForSelector(`${dlg} >> text=Guardado: el paso 4`);
{ const st = await p.evaluate(() => ({ls: localStorage.getItem("dxi-defaults") || "", lsSecrets: localStorage.getItem("dxi-defaults-secrets"), ss: sessionStorage.getItem("dxi-defaults-secrets") || ""}));
  if (st.ls.includes("default-cli-secret") || st.ls.includes("AKIADEFAULT") || !st.ls.includes("dx.defaults.example.com") || st.lsSecrets !== null || !st.ss.includes("default-cli-secret"))
    throw new Error("defaults storage: " + JSON.stringify(st)); }
await p.click(`${dlg} button:has-text('Valores por defecto')`); await shot("5e-defaults");
await p.click(`${dlg} button:has-text('Cerrar')`);
await p.click("text=Empezar"); await disclaimer();
await p.click("text=Sí, tengo un clúster"); await next();
if (await p.inputValue("input[placeholder='dx-demo.example.com']") !== "dx.defaults.example.com") throw new Error("the DX host default was not applied");
await p.click("text=He comprobado"); await next();
await p.click("text=Webinar · Laboratorios prácticos"); await next();
if (await p.inputValue("input[placeholder='name@company.com']") !== "defaults@example.com") throw new Error("step 4 does not start with the defaults");
if (await p.inputValue("input[placeholder='sk-or-v1-…']") !== "sk-or-v1-default") throw new Error("the AI key default was not applied");
if (await p.$("[data-testid=save-as-default] button")) throw new Error("Save as default with the same values");
await p.fill("input[placeholder='name@company.com']", "changed@example.com");
await p.click("[data-testid=save-as-default] button:has-text('Guardar como valor por defecto')");
await p.waitForSelector("[data-testid=save-as-default] >> text=Guardado como valor por defecto"); await shot("5f-details-save-default");
if (!(await p.evaluate(() => localStorage.getItem("dxi-defaults"))).includes("changed@example.com")) throw new Error("Save as default did not save");
// Remember on this device: the secrets move to localStorage (with the warning)
await p.click("header button[title='Configuración']");
await p.click(`${dlg} >> text=Recordar los secretos en este dispositivo`);
await p.waitForSelector(`${dlg} >> text=en texto plano`);
await p.click("[data-testid=defaults-save]"); await p.waitForSelector(`${dlg} >> text=Guardado: el paso 4`);
if (!(await p.evaluate(() => localStorage.getItem("dxi-defaults-secrets") || "")).includes("default-cli-secret") || await p.evaluate(() => sessionStorage.getItem("dxi-defaults-secrets")))
  throw new Error("Remember on this device did not move the secrets");
// the export carries the defaults without their secrets
await p.click(`${dlg} button:has-text('Exportar')`);
const withDefs = JSON.parse(await saveAs(`${dlg} button:has-text('Descargar dx-installer-config.json')`, "dx-installer-config-defaults.json"));
if (!withDefs.defaults || withDefs.defaults.answers.HCL_HARBOR_USER !== "changed@example.com" || withDefs.defaults.cloud.aws.region !== "eu-central-1" || JSON.stringify(withDefs).includes("default-cli-secret") || JSON.stringify(withDefs).includes("AKIADEFAULT"))
  throw new Error("export of the defaults: " + JSON.stringify(withDefs.defaults));
await p.click(`${dlg} button:has-text('Cerrar')`);
// the AWS screen starts with the cloud defaults (through Home and the resume card, #87)
await p.evaluate(() => { localStorage.setItem("dxi-view", JSON.stringify("env-aws")); }); await p.reload();
await p.click("[role=dialog] button:has-text('Continuar donde lo dejé')");
if (await p.inputValue("input[placeholder='AKIA…']") !== "AKIADEFAULTEXAMPLE00" || await p.inputValue("main select") !== "eu-central-1") throw new Error("the AWS screen does not start with the defaults");
await shot("5g-aws-defaults");
// a new browser storage: importing the file brings the defaults back
await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload();
await p.click("header button[title='Configuración']"); await p.click(`${dlg} button:has-text('Importar')`);
await p.setInputFiles("[data-testid=config-file]", out + "/dx-installer-config-defaults.json");
await p.waitForSelector("[data-testid=config-changes] >> text=defaults.answers.HCL_HARBOR_USER");
await p.click(`${dlg} button:has-text('Aplicar')`);
if (!(await p.evaluate(() => localStorage.getItem("dxi-defaults") || "")).includes("changed@example.com")) throw new Error("the import did not save the defaults");

// 1d. Home and resume (#87): Home on every screen keeps the process; on start, continue or go Home; discard asks first
await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload();
if (await p.$("[role=dialog]") || await p.$("[data-testid=resume-card]")) throw new Error("nothing to resume on a clean start");
await p.click("text=Empezar"); await disclaimer();
await p.click("text=No, ayúdame a crear uno"); await next(); await p.click("text=En la nube: AWS"); await next();
await p.waitForSelector("[data-testid=breadcrumb] >> text=AWS");
await p.click("[data-testid=breadcrumb] button:has-text('Inicio')");
await p.waitForSelector("[data-testid=resume-card] >> text=Proceso sin terminar"); await shot("10-home-resume-card");
await p.click("[data-testid=resume-card] button:has-text('Continuar donde lo dejé')");
await p.waitForSelector("[data-testid=breadcrumb] >> text=AWS");
await p.reload();
await p.waitForSelector("[role=dialog] >> text=¿Continuar donde lo dejaste?");
await p.waitForSelector("[data-testid=resume-facts] >> text=AWS"); await shot("11-resume-dialog");
await p.click("[role=dialog] button:has-text('Ir al inicio')");
await p.waitForSelector("[data-testid=resume-card]");
await p.click("[data-testid=resume-card] button:has-text('Continuar donde lo dejé')");
await p.evaluate(() => window.dispatchEvent(new CustomEvent("dxi-home")));   // what View → Home of the desktop app runs
await p.waitForSelector("[data-testid=resume-card]");
await p.click("[data-testid=home]"); await p.click("[data-testid=resume-card] button:has-text('Descartar')");
await p.waitForSelector("[role=dialog] >> text=¿Descartar este proceso?"); await p.click("[role=dialog] button:has-text('Cancelar')");
if (!(await p.$("[data-testid=resume-card]"))) throw new Error("Cancel must keep the process");
await p.click("[data-testid=resume-card] button:has-text('Descartar')"); await p.click("[role=dialog] button:has-text('Descartar y empezar de nuevo')");
if (await p.$("[data-testid=resume-card]")) throw new Error("discard did not remove the process");
await p.reload();
if (await p.$("[role=dialog]")) throw new Error("a discarded process is offered again");

// 2. WSL PoC, everything
await p.evaluate(() => localStorage.clear()); await p.reload();
await p.click("text=Empezar"); await disclaimer();   // asked again on every start
await p.click("text=No, ayúdame a crear uno"); await next();
await p.click("text=Mi PC con Windows (WSL2)"); await next(); await shot("6-wsl");
await p.click("text=k3s funciona"); await next();
await p.click("text=Todo"); await next();
await p.click("text=He leído y acepto la licencia");
await next(); await p.click("button:has-text('Entendido')"); await shot("7-download-all");
if (await p.$("text=Guion del webinar (Word)")) throw new Error("only the webinar has a Word script");
files.push(await save("a:has-text('Instalación (.zip)')"));

// 2b. Custom: switch LDAP off and on again, and the MCP dialog
await p.evaluate(() => localStorage.setItem("dxi-view", JSON.stringify("deploy"))); await p.reload(); await p.click("[role=dialog] button:has-text('Continuar donde lo dejé')");
await p.click("text=Personalizado"); await next();
await p.click("button:has-text('Sin directorio')"); await p.click("button:has-text('OpenLDAP con usuarios de demo')");
const mcpBox = "label:has-text('Servidor MCP de EUROPESIP') input";
if (await p.isChecked(mcpBox)) await p.click("text=Servidor MCP de EUROPESIP");   // "Everything" had it on: off first
await p.click("text=Servidor MCP de EUROPESIP"); await p.waitForSelector("text=un ejemplo, no una recomendación"); await shot("7b-mcp-dialog");
await p.click("button:has-text('Incluirlo')");
if (!(await p.isChecked(mcpBox))) throw new Error("the MCP extra should be included after the dialog");

// 3. AWS view and the API
await p.evaluate(() => { localStorage.setItem("dxi-view", JSON.stringify("env-aws")); }); await p.reload(); await p.click("[role=dialog] button:has-text('Continuar donde lo dejé')"); await shot("8-aws");
const info = await (await p.request.get(url + "api/info")).json();
const check = await p.request.post(url + "api/aws/check", {data: {creds: {accessKeyId: "AKIAAAAAAAAAAAAAAAAA", secretAccessKey: "x".repeat(40)}, region: "eu-west-1"}});
const r = await p.request.get(url); const csp = r.headers()["content-security-policy"] || "";
await p.click("header button:has-text('en')"); await shot("9-aws-en");
console.log("files:", files.join(", "));
console.log("api/info:", JSON.stringify(info), "· aws/check with a fake key:", check.status());
console.log("CSP:", csp ? csp.slice(0, 70) + "…" : "(none)");
if (check.status() !== 400) errs.push("aws/check should reject a fake key");
if (errs.length) { console.error(errs); process.exitCode = 1; }
await b.close();
