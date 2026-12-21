// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// What the installer downloads, built on the engine (src/engine/core.js) and its stages:
//   - All / Custom: the dx-install/ zip (install.sh, uninstall.sh, RUNBOOK.md and every file filled in);
//   - Webinar: the same zip with prepare.sh (phase 1) and demo.sh (phase 2, stages 0-5), plus the
//     Word script of the webinar inside it (src/word.js).
import {peopleLdif} from "./people.js";
import {corporateCaFiles, corporateCaSteps, corporateCaKeycloak} from "./corporate-ca.js";
import {pgUsersFiles} from "./pg-users.js";
import {createEngine} from "./engine/core.js";
import {disclaimerMd} from "./disclaimer.js";
import {renumber, webinarPhases, webinarFiles, buildRunbook, portForwardStep, adminRoleFile, adminRoleStep} from "./engine/stages.js";
import {toEngineState, SECRET_KEYS} from "./state.js";
import {retryScript, fixCollector} from "./retry.js";
import {buildInfo, stampOf, accessStep, environmentInfoSh, collectorExtras} from "./support.js";
import {resourcesMd} from "./resources.js";
import {altRegistryOn, registryForm, applyRegistry, REGISTRY_NOTE} from "./registry.js";
import {mirrorOn, mirrorSteps, mirrorPrep, applyMirror, MIRROR_NOTE, MIRROR_DIR} from "./mirror.js";
import {basicOn, applyBasic, BASIC_NOTE} from "./basic.js";
import {coreOn, applyRuntime, CORE_NOTE} from "./runtime.js";
import {applyDxConfig, tzError, dxConfigMd} from "./dxconfig.js";
import {sopsOn, parseSopsKeys, sopsErrors, baseSecretFiles, harborPromptDemo, sopsRunbookNote, SOPS_FILES} from "./sops.js";
import {applyCicd, cicdInstallSh, cicdRunbook, cicdOn, vaultOn, vaultForm, operatorCompat, keycloakOn, CICD_DIR} from "./cicd.js";
import {applyDirectory, dirErrors, dirWarnings, DIR_NOTE} from "./directory.js";
import {compatScript, compatBuildInfo} from "./compat.js";
import {applyIngress, ingressErrors} from "./ingress.js";
export {zipBytes} from "./zip.js";

export const engine = createEngine();
export const ZIP_NAME = "dx-compose-install.zip";
export const ZIP_NAME_WEBINAR = "dx-compose-webinar.zip";
export const WORD_NAME_EN = "DX-Compose-webinar-script.docx";
export const WORD_NAME_ES = "Guion-webinar-DX-Compose.docx";

const DIRS = {
  en: {"install.sh": "runs every step, by stages", "prepare.sh": "webinar phase 1: OpenLDAP and PostgreSQL (the rest is done live)", "demo.sh": "webinar phase 2: stages 0 to 5, one command at a time",
       "uninstall.sh": "deletes everything that was installed", "RUNBOOK.md": "this document", "charts/": "HCL charts, downloaded by the first steps",
       "BUILD-INFO.txt": "what this folder was generated for (installer version, platform, Ingress, Helm, options): send it if something fails", "support/": "support data: environment-info.sh and the HCL collector (--collect)", "internals-ca/": "the CAs of corporate IT (directory and databases) that DX must trust", "prep-pki/": "plays the part of corporate IT: the keys of those CAs and the server certificates (preparation only)", ".sops.yaml": "SOPS rules: which files are encrypted and for which age public keys"},
  es: {"install.sh": "ejecuta todos los pasos, por etapas", "prepare.sh": "fase 1 del webinar: OpenLDAP y PostgreSQL (el resto, en directo)", "demo.sh": "fase 2 del webinar: etapas 0 a 5, comando a comando",
       "uninstall.sh": "borra todo lo instalado", "RUNBOOK.md": "este documento", "charts/": "charts de HCL, los descargan los primeros pasos",
       "BUILD-INFO.txt": "para qué se generó esta carpeta (versión del instalador, plataforma, Ingress, Helm, opciones): envíalo si algo falla", "support/": "datos para soporte: environment-info.sh y el recolector de HCL (--collect)", "internals-ca/": "las CAs de IT corporativo (directorio y bases de datos) en las que DX debe confiar", "prep-pki/": "hace el papel de IT corporativo: las claves de esas CAs y los certificados de servidor (solo la preparación)", ".sops.yaml": "reglas de SOPS: qué ficheros se cifran y para qué claves públicas de age"},
};

const finishPrep = lang => lang === "es"
  ? ["echo \"${G}${B}✔ Entorno preparado para la sesión en $(( (SECONDS-T0)/60 )) min.${N}\"",
     "echo \"  Detente aquí. El día de la demo: ./demo.sh (etapas 0 a 5).\""]
  : ["echo \"${G}${B}✔ Environment ready for the session in $(( (SECONDS-T0)/60 )) min.${N}\"",
     "echo \"  Stop here. On the day of the demo: ./demo.sh (stages 0 to 5).\""];

// The folders of the zip are named after what they hold (lab-base, lab-ldap, lab-bbdd...), not after
// the numbered labs of the repository (1-dx, 2a-ldap, 2b-postgres...). The engine keeps the lab names
// (the golden test compares it with the frozen wizard): the installer renames them in its output.
export const FOLDERS = [["0-poc", "lab-poc"], ["1-dx", "lab-base"], ["1b-scriptapp", "lab-scriptapp"], ["2a-ldap", "lab-ldap"], ["2a-ad", "lab-directory"],
  ["2b-postgres", "lab-bbdd"], ["2b-oracle", "lab-bbdd-oracle"], ["3-iq", "lab-iq"], ["3b-mcp", "lab-mcp"], ["4-search", "lab-search"], ["5-orbita", "lab-orbita"]];
const FOLDER_RE = FOLDERS.map(([a, b]) => [new RegExp(`(?<![\\w.-])${a}/`, "g"), b + "/"]);
// "Lab 2B", "Lab 3" and so on in the comments and messages: the name of the folder instead
const LABEL_RE = [[/\(Lab 2 guide, 2B step 3\)/g, "(RUNBOOK.md)"], [/\bLab 0\b/g, "lab-poc"], [/\bLab 1B\b/g, "lab-scriptapp"], [/\bLab 1\b/g, "lab-base"],
  [/\bLab 2A\b/g, "lab-ldap"], [/\bLab 2B?\b/g, "lab-bbdd"], [/\bLab 3B\b/g, "lab-mcp"], [/\bLab 3A?\b/g, "lab-iq"], [/\bLab 4\b/g, "lab-search"], [/\bLab 5\b/g, "lab-orbita"]];
// The HCL MCP Server over HTTPS, as in the example values of the HCL documentation ("Deploying IQ services"):
// the engine keeps the HTTP of the frozen wizard; the installer enables HTTPS in its output (the custom MCP
// servers, such as the EUROPESIP one, stay on HTTP).
const HCL_RE = [[/http:\/\/([\w.-]+-mcp-server):3000/g, "https://$1:3000"]];
const MCP_HTTPS = `  mcpServer:
    # HTTPS, as in the example values of the HCL documentation ("Deploying IQ services"): the MCP Server uses
    # the HAProxy certificate (dx-tls-cert) and the chart writes https://<IQ_RELEASE>-mcp-server:3000 in the
    # Integrator ConfigMap. Custom MCP servers can stay on HTTP.
    httpsEnabled: true
    tlsCertSecret: "dx-tls-cert"
`;
const alignFile = (p, text) => p.endsWith("lab-iq/custom-iq-values.yaml") ? text.replace(/\n  mcpServer:\n/, "\n" + MCP_HTTPS) : text;
export const renameText = text => typeof text !== "string" ? text : [...FOLDER_RE, ...LABEL_RE, ...HCL_RE].reduce((x, [re, b]) => x.replace(re, b), text);
const renamePath = p => FOLDER_RE.reduce((x, [re, b]) => x.replace(re, b), p);
const renameStep = st => ({...st, title: renameText(st.title), note: renameText(st.note), cmd: renameText(st.cmd), manual: renameText(st.manual)});

export function generate(form, lang){
  engine.setLang(lang);
  const vault = vaultOn(form), cicd = cicdOn(form);
  const rf = registryForm(form);                              // own image registry (src/registry.js)
  const s = toEngineState(vault ? vaultForm(rf) : rf);   // with the secrets manager the engine gets sentinels, not secrets (src/cicd.js)
  const check = engine.validate(s);
  if (vault) check.warn = check.warn.filter(w => !/password|contraseña/i.test(w));
  if (form.cicdOperator && cicd && !form.dxcLicense) check.err.push(lang === "es" ? "El DX Delivery Operator incluye HCL DXClient: acepta su licencia." : "The DX Delivery Operator includes HCL DXClient: accept its license.");
  if (form.altRegistry && !altRegistryOn(form)) check.err.push(lang === "es" ? "Indica la dirección de tu repositorio de imágenes." : "Enter the address of your image registry.");
  if (cicd && form.cicdSameNs === false && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test((form.CICD_NS || "").trim())) check.err.push(lang === "es" ? "Namespace de CI/CD no válido." : "Invalid CI/CD namespace.");
  { const e = tzError(form, lang); if (e) check.err.push(e); }   // time zone of the DX containers (src/dxconfig.js)
  if (s.dirExt) {   // an existing LDAP / Active Directory (src/directory.js): its settings; ÓRBITA does not map lab users onto it
    check.err.push(...dirErrors(s.dirExt, lang)); check.warn = check.warn.filter(w => !/demo\.people/.test(w)); check.warn.push(...dirWarnings(s.dirExt, lang));
    if (form.AD_BIND_PASSWORD && !vault) check.warn.push(lang === "es" ? "La contraseña de bind ya no se escribe en la carpeta: install.sh la pide (o lee DIR_BIND_PASSWORD)." : "The bind password is no longer written in the folder: install.sh asks for it (or reads DIR_BIND_PASSWORD).");
    if (s.lab5) check.warn.push(lang === "es" ? "ÓRBITA con tu directorio: sus papeles de demo no se asignan a usuarios de tu directorio (RR. HH. = wpsadmin), salvo los de ORBITA_DEMO_PEOPLE."
      : "ÓRBITA with your directory: its demo roles are not given to users of your directory (HR = wpsadmin), except the ones of ORBITA_DEMO_PEOPLE.");
  }
  engine.ensureLitellmKey();                 // the same key in every file of this page load
  const lk = t => vault && typeof t === "string" ? t.split(engine.litellmKey).join("@@OB:litellm:masterKey@@") : t;
  let files = Object.fromEntries(Object.entries(engine.bundleFiles(s)).map(([p, f]) =>
    [renamePath(p), /\.sql$/.test(p) ? f : {...f, text: lk(alignFile(renamePath(p), renameText(f.text)))}]));   // the HCL table script is left as it is
  files = Object.fromEntries(Object.entries(files).map(([p, f]) => [p, p.endsWith("demo-users.ldif") ? {...f, text: peopleLdif(f.text)} : f]));   // real EUROPESIP people (src/people.js)
  files = applyDxConfig(form, files);   // time zone and prerequisites checker of the Advanced section (src/dxconfig.js)
  files = corporateCaFiles(files, s, {webinar: form.preset === "webinar"});   // OpenLDAP and PostgreSQL over SSL (src/corporate-ca.js)
  files = pgUsersFiles(files);   // PostgreSQL: config and runtime users, tuning starting points (src/pg-users.js)
  let raw = engine.directSteps(s).map(renameStep).map(st => ({...st, cmd: lk(st.cmd)}));
  ({files, steps: raw} = applyDirectory(form, s, files, raw, lang, {vault, keycloak: keycloakOn(form)}));   // existing LDAP / AD (src/directory.js)
  ({files, steps: raw} = applyCicd(form, s, files, raw, lang));
  files = corporateCaKeycloak(files, s);
  const webinar = form.preset === "webinar";
  const sops = sopsOn(form), sopsKeys = sops ? parseSopsKeys(form.SOPS_KEYS).keys : [];
  check.err.push(...sopsErrors(form, lang));
  if (webinar) ({files} = webinarFiles(files, s));
  if (webinar) files = baseSecretFiles(files, s, {sops, keys: sopsKeys});   // pull secret apart, .sops.yaml (src/sops.js)
  // A k3s installed seconds ago has no ServiceAccount "default" yet: the one-off DAM volume pod would be refused
  const DAM_POD = "kubectl apply -f lab-poc/prepare-dam-volume.yaml";
  raw = raw.map(st => typeof st.cmd === "string" && st.cmd.includes(DAM_POD) ? {...st, cmd: st.cmd.replace(DAM_POD,
    `until kubectl -n default get serviceaccount default >/dev/null 2>&1; do sleep 2; done   # a new k3s creates it a few seconds after it starts\n${DAM_POD}`)} : st);
  // ÓRBITA: its chart creates an Ingress of class nginx by default, which a Traefik (or any other class) never serves,
  // so /orbita-api answered 404 from DX. The Ingress takes the class of the cluster (#58, found in the AWS test of 2.13.0)
  if (s.INGRESS_CLASS && s.INGRESS_CLASS !== "nginx" && !s.openshift)
    raw = raw.map(st => typeof st.cmd === "string" && /helm upgrade --install orbita /.test(st.cmd) && !st.cmd.includes("ingress.className")
      ? {...st, cmd: st.cmd.replace("  --set dx.host=", `  --set ingress.className=${s.INGRESS_CLASS} --set dx.host=`)} : st);
  { const at = raw.findIndex(x => x.id === "1-4");   // DX checked with kubectl port-forward before it is published
    if (at >= 0) raw.splice(at + 1, 0, portForwardStep(s, lang)); }
  { const k = "lab-search/custom-values.search.yaml", f = files[k];   // the new Search Admin UI (content sources, crawlers), off by default in the chart
    if (f && !/adminUI:/.test(f.text)) files = {...files, [k]: {...f, text: f.text.replace(/^(\s*)damIndexing: true.*$/m, (m, sp) =>
      `${m}\n${sp}# Search Admin UI (content sources and crawlers): https://${s.DX_HOST}/dx/ui/search/admin-ui\n${sp}adminUI:\n${sp}  enabled: true`)}}; }
  { const f = s.dir !== "ad" && adminRoleFile(files), at = raw.findIndex(x => x.id === "2A-3");   // dxadmins as Administrator (XMLAccess)
    if (f && at >= 0) { files = {...files, [f.path]: {text: f.text}}; raw.splice(at + 1, 0, adminRoleStep(s, lang)); } }   // DX namespace live, OpenLDAP secret apart, IQ key in a Secret
  raw = corporateCaSteps(raw, s, files, lang, {webinar});
  if (!webinar) raw = mirrorSteps(form, s, raw, lang);   // own registry, all images: pull secrets and pre-flight (src/mirror.js, #51)
  ({files, steps: raw} = applyIngress(form, s, files, raw, lang, {webinar, mirror: mirrorOn(form)}));   // Traefik when the cluster has none (src/ingress.js)
  check.err.push(...ingressErrors(form, lang));
  const pgSql = !!engine.pgSqlFor(s);
  const out = [], P = "dx-install/";
  let steps, prep, demo, runbook;
  const dirs = {};
  if (webinar) {
    ({prep, demo} = webinarPhases(raw, s, lang, {sops}));
    prep = mirrorPrep(form, s, raw, prep, lang);
    steps = [...prep, ...demo];
    out.push({name: P + "prepare.sh", mode: 0o100755, text: engine.buildInstallSh(s, prep, {name: "prepare.sh", headline: lang === "es" ? "preparación del webinar" : "webinar preparation",
      purpose: "Webinar phase 1: the namespace of the third-party tools, OpenLDAP and PostgreSQL, then stops (the environment is ready for the session).", finish: finishPrep(lang), reinstall: "prepare.sh"})});
    out.push({name: P + "demo.sh", mode: 0o100755, text: engine.buildInstallSh(s, demo, {name: "demo.sh", pause: true, verify: true, headline: lang === "es" ? "demo del webinar" : "webinar demo",
      purpose: "Webinar phase 2 (the day of the demo): stages 0 to 5, showing each command and waiting for Enter.", reinstall: "prepare.sh"})});
    out.push({name: P + "uninstall.sh", mode: 0o100755, text: engine.buildUninstallSh(s, "prepare.sh")});
    for (const k of ["prepare.sh", "demo.sh", "uninstall.sh", "BUILD-INFO.txt", "support/", ...(files["internals-ca/README.md"] ? ["internals-ca/", "prep-pki/"] : []), ...(sops ? [".sops.yaml"] : [])]) dirs[k] = DIRS[lang][k];
  } else {
    const at = raw.findIndex(x => x.id === "1-6");     // diagnosis of the access, after the portal check
    if (at >= 0) raw.splice(at + 1, 0, accessStep(s, lang));
    steps = renumber(raw, lang);
    out.push({name: P + "install.sh", mode: 0o100755, text: cicdInstallSh(form, s, engine.buildInstallSh(s, steps, {headline: lang === "es" ? "instalación" : "installation"}))});
    out.push({name: P + "uninstall.sh", mode: 0o100755, text: engine.buildUninstallSh(s, "install.sh")});
    for (const k of ["install.sh", "uninstall.sh"]) dirs[k] = DIRS[lang][k];
    for (const k of ["BUILD-INFO.txt", "support/", ...(files["internals-ca/README.md"] ? ["internals-ca/", "prep-pki/"] : [])]) dirs[k] = DIRS[lang][k];
    if (cicd) dirs["lab-cicd/"] = CICD_DIR[lang] || CICD_DIR.en;
  }
  if (mirrorOn(form)) dirs["mirror/"] = MIRROR_DIR[lang] || MIRROR_DIR.en;
  runbook = cicdRunbook(form, s, buildRunbook(s, webinar ? {prep, demo} : {steps}, files, lang, {pgSql, dirs}), lang);
  { const i = runbook.search(/\n## (Run it|Ejecutarlo|Phase 1|Fase 1|CI\/CD|Advanced CI\/CD)/);   // resources before running it
    const add = resourcesMd(form, lang) + "\n" + dxConfigMd(form, lang);   // and the DX settings (time zone, checker: src/dxconfig.js)
    runbook = i < 0 ? runbook + "\n" + add : runbook.slice(0, i + 1) + add + "\n" + runbook.slice(i + 1); }
  runbook = runbook.replace(/^(# .*\n)/, m => m + "\n" + disclaimerMd(lang));   // scope disclaimer (#5)
  runbook = supportRunbook(runbook, s, steps, webinar, lang);
  if (sops) { const i = runbook.indexOf("\n#### 1-2 ·");   // what SOPS does in step 1-1, who can decrypt (src/sops.js)
    if (i >= 0) runbook = runbook.slice(0, i + 1) + sopsRunbookNote(sopsKeys, lang) + "\n" + runbook.slice(i + 1); }
  out.unshift({name: P + "RUNBOOK.md", text: runbook});
  for (const e of out) e.text = renameText(e.text);   // install.sh, demo.sh, uninstall.sh and RUNBOOK.md
  for (const [p, f] of Object.entries(files)) out.push({name: P + p, text: f.text, mode: f.mode});
  const now = new Date().toISOString().slice(0, 16).replace("T", " ");   // what the folder was generated for (src/support.js)
  out.push({name: P + "BUILD-INFO.txt", text: buildInfo(form, s, steps, {webinar, vault, cicd, lang, now})});
  out.push({name: P + "support/environment-info.sh", mode: 0o100755, text: environmentInfoSh(s)});
  for (const e of out) if (/^dx-install\/(install|prepare|demo|uninstall)\.sh$/.test(e.name))
    e.text = e.text.replace(/^(# dx-install\/\S+ · generated by the (?:DX Installer Wizard|DX Installer Wizard).*)$/m, `$1 · ${stampOf(s)} (BUILD-INFO.txt)`);
  if (altRegistryOn(form)) {
    if (mirrorOn(form)) {   // every image and chart from the registry (src/mirror.js, #51); the HCL ones are left to applyRegistry
      const m = applyMirror(form, s, out, lang);
      out.splice(0, out.length, ...m.entries);
      check.err.push(...m.inv.err.map(x => "own registry: " + x));
      for (const e of out) if (!files[e.name.slice(P.length)] && /^dx-install\/(mirror\/|internals-ca\/README\.md$)/.test(e.name)) files[e.name.slice(P.length)] = {text: e.text, mode: e.mode};
    }
    out.splice(0, out.length, ...applyRegistry(form, out));
    const note = mirrorOn(form) ? (MIRROR_NOTE[lang] || MIRROR_NOTE.en).replace("LAYOUT", form.REGISTRY_LAYOUT === "flat" ? "flat" : "host") : REGISTRY_NOTE[lang] || REGISTRY_NOTE.en;
    out[0] = {...out[0], text: out[0].text.replace(/^(> (?:⚠️|🔐)[^\n]*\n)/m, `$1\n${note.replace("REG", form.REGISTRY.trim())}\n`)};
    for (const e of out) if (files[e.name.slice(P.length)]) files[e.name.slice(P.length)] = {...files[e.name.slice(P.length)], text: e.text};
  }
  if (s.dirExt) out[0] = {...out[0], text: out[0].text.replace(/^(> (?:⚠️|🔐)[^\n]*\n)/m, `$1\n${(DIR_NOTE[lang] || DIR_NOTE.en)(s.dirExt)}\n`)};
  if (basicOn(form)) {   // preset basic (src/basic.js): only the DX namespace, existing pull secret, cert-manager issuer
    out.splice(0, out.length, ...applyBasic(form, s, out));
    out[0] = {...out[0], text: out[0].text.replace(/^(> (?:⚠️|🔐)[^\n]*\n)/m, `$1\n${(BASIC_NOTE[lang] || BASIC_NOTE.en).replace("NS", s.DX_NS)}\n`)};
    for (const e of out) if (files[e.name.slice(P.length)]) files[e.name.slice(P.length)] = {...files[e.name.slice(P.length)], text: e.text};
  }
  if (webinar) for (const e of out) {   // Harbor password at the prompt (demo.sh), SOPS in BUILD-INFO.txt (src/sops.js)
    if (e.name === P + "demo.sh") e.text = harborPromptDemo(e.text, sops);
    if (e.name === P + "BUILD-INFO.txt" && sops) e.text = e.text.replace(/^(extras {12}: .*)$/m, `$1\nsops              : age · ${sopsKeys.length} public key${sopsKeys.length > 1 ? "s" : ""} (${sopsKeys.map(k => k.name || k.key.slice(0, 12) + "…").join(", ")}) · ${SOPS_FILES.join(", ")} (encrypted by prepare.sh)`);
  }
  for (const e of out) {   // retries of downloads in the scripts, and the collector fix (src/retry.js)
    if (/\/(install|prepare|demo)\.sh$/.test(e.name)) e.text = retryScript(e.text, {helm: s.helm});
    if (/collect-support-data\.sh$/.test(e.name)) { e.text = collectorExtras(fixCollector(e.text)); if (files[e.name.slice(P.length)]) files[e.name.slice(P.length)] = {...files[e.name.slice(P.length)], text: e.text}; }
  }
  if (coreOn(form) || basicOn(form)) {   // the DX server (src/runtime.js): DX Core, and the runtime label of the basic preset
    out.splice(0, out.length, ...applyRuntime(form, s, out));
    if (coreOn(form)) out[0] = {...out[0], text: out[0].text.replace(/^(> (?:⚠️|🔐)[^\n]*\n)/m, `$1\n${CORE_NOTE[lang] || CORE_NOTE.en}\n`)};
    for (const e of out) if (files[e.name.slice(P.length)]) files[e.name.slice(P.length)] = {...files[e.name.slice(P.length)], text: e.text};
  }
  { const operator = operatorCompat(form, s);   // what the folder was generated with, never downgrade, operator kinds (src/compat.js, #2)
    for (const e of out) {
      if (/^dx-install\/(install|prepare|demo)\.sh$/.test(e.name)) e.text = compatScript(e.text, {operator});
      if (e.name === P + "BUILD-INFO.txt") e.text = compatBuildInfo(e.text, {operator});
    } }
  runbook = out[0].text;
  if (vault) {   // nothing secret may be left in the zip
    const left = out.filter(e => typeof e.text === "string" && /@@OB:/.test(e.text)).map(e => e.name);
    if (left.length) check.err.push("internal: secret sentinels left in " + left.join(", "));
  }
  return {form, s, check, files, steps, prep, demo, webinar, entries: out, runbook, litellmKey: vault ? "" : engine.litellmKey, pgSql, pgMissing: s.db === "postgres" && !pgSql, vault};
}

// RUNBOOK: what it was generated for (a comment and the "Generated by" line), the Helm it expects, and
// what to do and send when something fails (src/support.js)
function supportRunbook(rb, s, steps, webinar, lang){
  const es = lang === "es", stamp = stampOf(s), main = webinar ? "demo.sh" : "install.sh";
  const diag = steps.find(x => x.origId === "1-6d");
  const helm = s.helm === "3"
    ? (es ? "- **Helm 3:** los comandos usan `--wait`; también funcionan con Helm 4." : "- **Helm 3:** the commands use `--wait`; they also work with Helm 4.")
    : (es ? "- **Helm 4:** los comandos usan `--wait=legacy` y `--force-conflicts`, que no existen en Helm 3. Con Helm 3, usa `--wait` y quita `--force-conflicts` (los scripts lo hacen solos cuando encuentran Helm 3). `helm version` te dice cuál tienes."
          : "- **Helm 4:** the commands use `--wait=legacy` and `--force-conflicts`, which do not exist in Helm 3. With Helm 3, use `--wait` and leave out `--force-conflicts` (the scripts do it by themselves when they find Helm 3). `helm version` tells you which one you have.");
  const fail = es ? ["## Si algo falla", "",
      `- Corrige la causa y continúa desde el paso que falló: \`./${main} --from <paso>\`.`,
      ...(diag ? [`- **El portal no responde** (todos los pods en Running): \`./${main} --from ${diag.id} --to ${diag.id} --verify\` comprueba el acceso capa a capa (DX sin Ingress con \`kubectl port-forward\`, el controlador de Ingress, el puerto 443 y el DNS) y dice qué capa falla.`] : []),
      "- **Errores frecuentes** (Helm 3, puertos 80/443 con k3s en WSL, nombres nip.io…): https://github.com/europesip/hcl-dx-compose-installer/blob/main/docs/troubleshooting.es.md",
      "- **Para pedir ayuda**, envía:",
      "  - `BUILD-INFO.txt`: para qué se generó esta carpeta (versión del instalador, plataforma, Ingress, Helm y opciones). No tiene secretos.",
      "  - `support/environment-info.sh > environment-info.txt`: tu equipo, las herramientas, el clúster, el Ingress y el acceso a DX.",
      `  - O todo junto: \`./${main} --collect\` genera el \`.tar.gz\` que pide el soporte de HCL, con los dos ficheros anteriores y los secretos enmascarados. Revísalo antes de enviarlo.`, ""]
    : ["## If something fails", "",
      `- Fix the cause and resume from the step that failed: \`./${main} --from <step>\`.`,
      ...(diag ? [`- **The portal does not answer** (every pod Running): \`./${main} --from ${diag.id} --to ${diag.id} --verify\` checks the access layer by layer (DX without the Ingress through \`kubectl port-forward\`, the Ingress controller, port 443 and the DNS) and tells you which layer fails.`] : []),
      "- **Frequent errors** (Helm 3, ports 80/443 with k3s in WSL, nip.io names…): https://github.com/europesip/hcl-dx-compose-installer/blob/main/docs/troubleshooting.md",
      "- **To ask for help**, send:",
      "  - `BUILD-INFO.txt`: what this folder was generated for (installer version, platform, Ingress, Helm and options). It has no secrets.",
      "  - `support/environment-info.sh > environment-info.txt`: your workstation, the tools, the cluster, the Ingress and the access to DX.",
      `  - Or everything at once: \`./${main} --collect\` makes the \`.tar.gz\` that HCL Support asks for, with both files above and the secrets masked. Review it before sending it.`, ""];
  rb = `<!-- Generated by the DX Installer Wizard · ${stamp} · details in BUILD-INFO.txt -->\n` + rb
    .replace(/^((?:Generated by|Generado por) the (?:DX Installer Wizard|DX Installer Wizard).*|Generado por el (?:DX Installer Wizard|DX Installer Wizard).*)$/m, `$1 · ${stamp}`)
    .replace(/^(- (?:You need|Necesitas) `kubectl`.*)$/m, `$1\n${helm}`);
  return rb.replace(/\s*$/, "\n\n" + fail.join("\n"));
}

// Values that must not appear in a document meant to be shared
export function secretValues(s){
  const v = SECRET_KEYS.map(k => s[k]).filter(x => x && String(x).length >= 4);
  if (engine.litellmKey) v.push(engine.litellmKey);
  return [...new Set(v)].sort((a, b) => b.length - a.length);
}
export function maskText(text, values){
  let t = text;
  for (const v of values) t = t.split(v).join("********");
  return t;
}

// Which template a generated file comes from ("# Based on <path> (hcl-dx-compose-labs)")
export const sourceOf = text => (text.match(/^# Based on (\S+) \(hcl-dx-compose-labs\)/m) || [])[1] || "";

// The values a file sets compared with the lab template: the lines that are new or changed
// (comments and blank lines left out), with the template line they replace when there is one.
export function keyChanges(text){
  const src = sourceOf(text), tpl = src && engine.TPL[src];
  if (!tpl) return [];
  const norm = l => l.trim();
  const isCode = l => norm(l) && !norm(l).startsWith("#");
  const before = new Set(tpl.split("\n").filter(isCode).map(norm));
  const keyOf = l => { const m = norm(l).match(/^(-\s*)?([^:=\s]+)\s*[:=]/); return m ? m[2] : ""; };
  const byKey = new Map();
  for (const l of tpl.split("\n").filter(isCode)) { const k = keyOf(l); if (k && !byKey.has(k)) byKey.set(k, norm(l)); }
  const out = [];
  for (const l of text.split("\n").filter(isCode)) {
    if (before.has(norm(l))) continue;
    const k = keyOf(l);
    out.push({line: norm(l), was: (k && byKey.get(k)) || ""});
  }
  return out;
}

// Files a step uses (-f file, --from-file=file, file=path)
export function filesOfStep(st, files){
  const out = new Set();
  for (const m of st.cmd.matchAll(/(?:-f\s+|--from-file=(?:[\w.-]+=)?)([\w./-]+)/g)) if (files[m[1]]) out.add(m[1]);
  return [...out];
}

// Steps that create credentials or keys: secrets, certificates, registry logins, keys
export const isSecretStep = st => !st.opt && /kubectl (apply -f \S*secret|create secret)|kind: Secret|htpasswd|openssl|registry login|ssha|master.?key/i.test(st.cmd);

export function download(name, data, type){
  const blob = data instanceof Blob ? data : new Blob([data], {type});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
