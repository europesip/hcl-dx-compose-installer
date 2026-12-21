// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Unit tests (node --test): presets, dependencies, stages and numbering, the webinar phases, the zip,
// masking, and the Word script of the webinar.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS, normalise, applyPreset, toEngineState, depsOf} from "../src/state.js";
import {generate, zipBytes, keyChanges, maskText, secretValues, isSecretStep, filesOfStep} from "../src/bundle.js";
import {buildWord} from "../src/word.js";
import {estimate} from "../src/aws.js";
import {WEB_ENGINE_CF, PG_TUNING} from "../src/pg-users.js";
import {HCL_IMAGES} from "../src/mirror.js";

const CREDS = {DX_HOST: "dx.example.com", HCL_HARBOR_USER: "someone@example.com", HCL_HARBOR_TOKEN: "harbor-token-123", OPENROUTER_API_KEY: "sk-or-v1-secret", LAB_PASSWORD: "Lab-Passw0rd", dxcLicense: true};
const make = (preset, extra = {}, lang = "en") => generate(applyPreset({...DEFAULTS, ...CREDS, ...extra}, preset), lang);

test("an empty host is an error, in both languages", () => {
  assert.match(generate(applyPreset({...DEFAULTS}, "webinar"), "en").check.err.join(" "), /host name/i);
  assert.match(generate(applyPreset({...DEFAULTS}, "webinar"), "es").check.err.join(" "), /host/i);
});

test("dependencies follow the stages", () => {
  assert.deepEqual(depsOf(applyPreset(DEFAULTS, "webinar")), {ldap: true, pg: true, llm: true, mcp: false});
  assert.deepEqual(depsOf(applyPreset(DEFAULTS, "all")), {ldap: true, pg: true, llm: true, mcp: true});
  const f = normalise({...DEFAULTS, preset: "custom", lab3: false, lab3b: true, iqdb: true, iqrag: true});
  assert.equal(f.lab3b, false); assert.equal(f.iqdb, false); assert.equal(f.iqrag, false);
  assert.deepEqual(depsOf({...f, db: "none", dir: "none"}), {ldap: false, pg: false, llm: false, mcp: false});
});

test("PoC gets the nip.io host by default", () => {
  assert.equal(toEngineState({...DEFAULTS, platform: "poc"}).DX_HOST, "dx-demo.127.0.0.1.nip.io");
});

test("PoC: the DAM volume pod waits for the ServiceAccount default of a new k3s", () => {
  const g = make("custom", {platform: "poc"});
  const sh = g.entries.find(e => e.name === "dx-install/install.sh").text;
  assert.match(sh, /until kubectl -n default get serviceaccount default[^\n]*\n\s*kubectl apply -f lab-poc\/prepare-dam-volume\.yaml/);
});

test("everything: stages 0 to 6, extras named, new ids", () => {
  const g = make("all");
  assert.deepEqual(g.check.err, []);
  assert.deepEqual([...new Set(g.steps.map(s => s.stage))], [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(g.steps.every(s => /^[0-6]-\d+$/.test(s.id)));
  assert.ok(g.steps.some(s => s.extra && s.title.startsWith("Extra · ")));
  assert.equal(g.steps.find(s => s.origId === "4-2").stage, 5);
  assert.equal(g.steps.find(s => s.origId === "D-5").stage, 4, "LiteLLM in stage 4, with IQ");
  assert.equal(g.steps.find(s => s.origId === "D-5").id, "4-1");
  // DX is checked with kubectl port-forward right after its install and before the Ingress
  const ids = g.steps.map(s => s.origId);
  assert.deepEqual(ids.slice(ids.indexOf("1-4"), ids.indexOf("1-4") + 3), ["1-4", "1-4p", "1-5"]);
  assert.match(g.steps.find(s => s.origId === "1-4p").cmd, /port-forward svc\/dx-deployment-haproxy 8443:443/);
  // the Administrator role for dxadmins (XMLAccess), right after the LDAP upgrade, with its file
  assert.equal(ids[ids.indexOf("2A-3") + 1], "2A-3r");
  assert.match(g.files["lab-ldap/admin-role.xml"].text, /cn=dxadmins,ou=groups,dc=dxdemo,dc=com/);
  assert.match(g.files["lab-search/custom-values.search.yaml"].text, /damIndexing: true[^\n]*\n\s*# Search Admin UI[^\n]*\n\s*adminUI:\n\s*enabled: true/);
  const noIq = generate({...applyPreset({...DEFAULTS, ...CREDS}, "custom"), lab3: false}, "en");
  assert.ok(!noIq.steps.some(s => s.origId === "3-4"));
  assert.equal(noIq.steps.find(s => s.origId === "D-5")?.stage ?? 0, 0, "without IQ, LiteLLM (if any) stays a prerequisite");
  const names = g.entries.map(e => e.name);
  for (const f of ["install.sh", "uninstall.sh", "RUNBOOK.md", "lab-base/custom-values.yaml", "lab-iq/custom-iq-values.rag.yaml", "lab-orbita/secrets.yaml"]) assert.ok(names.includes("dx-install/" + f), f);
  const install = g.entries.find(e => e.name === "dx-install/install.sh");
  assert.equal(install.mode, 0o100755);
  assert.match(install.text, /IDS=\('0-1' /);
  assert.match(g.runbook, /### 4 · AI Assistant/);
});

test("webinar: two phases, no LiteLLM in the preparation, stages 0 to 5, no extras", () => {
  const g = make("webinar", {}, "es");
  assert.deepEqual(g.check.err, []);
  assert.ok(g.webinar);
  assert.ok(g.prep.every(s => /^P-\d+$/.test(s.id)));
  assert.ok(!g.prep.some(s => /litellm/i.test(s.title + s.cmd.replace(/secrets\.yaml/g, ""))), "no LiteLLM in the preparation");
  assert.ok(g.prep.some(s => /openldap/i.test(s.cmd)) && g.prep.some(s => /cnpg/.test(s.cmd)));
  // live in the demo (webinar feedback): the DX namespace, the HCL Harbor and the charts, nothing of dx-demo in the preparation
  assert.ok(!g.prep.some(s => /helm (pull|registry)|namespace-dx|lab-base\/secrets|lab-ldap\/secrets\.yaml/.test(s.cmd)), "nothing of the DX namespace in the preparation");
  const st0 = g.demo.filter(s => s.stage === 0).map(s => s.cmd).join("\n");
  assert.ok(st0.indexOf("namespace-dx.openshift.yaml") < st0.indexOf("helm registry login") && st0.includes("helm pull") && !/litellm/i.test(st0), "namespace, then Harbor and the charts; no LiteLLM in stage 0");
  assert.ok(!/\[ -f charts/.test(st0), "the pulls are shown as they are");
  assert.ok(g.files["lab-base/namespace-dx.yaml"] && g.files["lab-base/namespace-dx.openshift.yaml"] && !g.files["lab-base/namespaces.yaml"]);
  assert.ok(g.files["lab-ldap/secrets.openldap.yaml"] && !/dx-ldap-bind/.test(g.files["lab-ldap/secrets.openldap.yaml"].text));
  assert.ok(g.demo.find(s => s.stage === 2).cmd.startsWith("kubectl apply -f lab-ldap/secrets.yaml"));
  // one step per OpenSearch certificate; the IQ deployment key in the IQ values, no --set (#17)
  assert.equal(g.demo.filter(s => s.stage === 5 && /openssl/.test(s.cmd)).length, 4);
  assert.ok(!g.demo.some(s => /for n in/.test(s.cmd)));
  assert.doesNotMatch(g.demo.find(s => s.origId === "3-4").cmd, /--set configuration\.licensing\.deploymentKey/);
  assert.match(g.files["lab-iq/custom-iq-values.yaml"].text, /^\s*deploymentKey:/m);
  assert.doesNotMatch(g.files["lab-iq/secrets.yaml"].text, /name: iq-deployment-key/);
  assert.match(g.runbook, /GitOps/);
  assert.deepEqual([...new Set(g.demo.map(s => s.stage))], [0, 1, 2, 3, 4, 5]);
  // LiteLLM opens stage 4, with IQ (HCL feedback), before the IQ install
  const st4 = g.demo.filter(s => s.stage === 4).map(s => s.origId);
  assert.deepEqual(st4.slice(0, 3), ["D-5", "D-6", "3-4"], "LiteLLM and its check open stage 4");
  assert.ok(!g.demo.some(s => s.extra));
  const names = g.entries.map(e => e.name);
  for (const f of ["prepare.sh", "demo.sh", "uninstall.sh", "RUNBOOK.md"]) assert.ok(names.includes("dx-install/" + f), f);
  assert.ok(!names.includes("dx-install/install.sh"));
  const demo = g.entries.find(e => e.name === "dx-install/demo.sh").text, prep = g.entries.find(e => e.name === "dx-install/prepare.sh").text;
  assert.match(demo, /PAUSE=1/); assert.match(demo, /VERIFY=1/); assert.match(prep, /PAUSE=0/);
  assert.match(prep, /Entorno preparado para la sesión/);
  assert.match(g.entries.find(e => e.name === "dx-install/uninstall.sh").text, /prepare\.sh" --cleanup/);
  assert.match(g.runbook, /Fase 1 · Preparación/); assert.match(g.runbook, /Fase 2 · La demo/);
});

test("key changes and the files of a step", () => {
  const g = make("webinar", {DX_HOST: "portal.acme.com", SC_RWO: "fast-rwo"});
  const ch = keyChanges(g.files["lab-base/custom-values.yaml"].text);
  assert.ok(ch.some(c => c.line.includes("portal.acme.com")));
  assert.ok(ch.some(c => c.line.includes("fast-rwo")));
  const inst = g.demo.find(s => s.origId === "1-4");
  assert.ok(filesOfStep(inst, g.files).includes("lab-base/custom-values.yaml"));
  assert.ok(g.steps.some(isSecretStep));
});

test("zip is a valid archive with every entry", () => {
  const g = make("all");
  const z = zipBytes([...g.entries, {name: "dx-install/x.bin", data: new Uint8Array([1, 2, 3])}]);
  const dv = new DataView(z.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  const end = z.length - 22;
  assert.equal(dv.getUint32(end, true), 0x06054b50);
  assert.equal(dv.getUint16(end + 10, true), g.entries.length + 1);
});

test("masking hides every credential", () => {
  const g = make("all");
  const all = g.entries.map(e => e.text).join("\n");
  assert.ok(all.includes("harbor-token-123"));
  const masked = maskText(all, secretValues(g.s));
  for (const v of ["harbor-token-123", "sk-or-v1-secret", "Lab-Passw0rd", g.litellmKey]) assert.ok(!masked.includes(v), v);
});

test("webinar Word script: purpose, EUROPESIP, date, stages, files, logos, masked by default", async () => {
  const {unzipSync, strFromU8} = await import("./unzip.mjs");
  const {readFileSync} = await import("node:fs");
  const logos = {europesip: new Uint8Array(readFileSync("public/brand/europesip.png")), hcl: new Uint8Array(readFileSync("public/brand/hcl-software.png"))};
  for (const lang of ["en", "es"]) {
    const g = make("webinar", {}, lang);
    const rows = [["Host", g.s.DX_HOST]];
    const z = unzipSync(new Uint8Array(await buildWord(g, lang, rows, {as: "buffer", logos})));
    const xm = strFromU8(z["word/document.xml"]);
    for (const x of lang === "es"
      ? ["Guion del webinar", "El propósito del webinar", "Sobre EUROPESIP", "12 de noviembre de 2026", "preparar tarde, rotar justo después", "Asistente de IA", "Valores que enseñar", "Diapositiva 12"]
      : ["Webinar script", "The purpose of the webinar", "About EUROPESIP", "12 November 2026", "prepare late, rotate right after", "AI Assistant", "Values to show", "Slide 12"])
      assert.ok(xm.includes(x), x);
    assert.ok(xm.includes("prepare.sh") && xm.includes("demo.sh"));
    assert.equal(Object.keys(z).filter(k => k.startsWith("word/media/")).length >= 2, true, "logos embedded");
    for (const v of ["harbor-token-123", "sk-or-v1-secret", "Lab-Passw0rd"]) assert.ok(!xm.includes(v), v);
    const plain = await buildWord(g, lang, rows, {mask: false, as: "buffer"});
    assert.ok(strFromU8(unzipSync(new Uint8Array(plain))["word/document.xml"]).includes("harbor-token-123"));
  }
});

test("AWS estimates are positive and ordered", () => {
  const e = estimate("ec2"), k = estimate("eks"), r = estimate("rosa");
  assert.ok(e.hour > 0.5 && e.hour < k.hour && k.hour < r.hour);
  assert.equal(Math.round(e.month), Math.round(e.hour * 730));
});

test("demo users can have their own password (LDIF and the chat as macarena), wpsadmin keeps its own", async () => {
  const {DEFAULTS: D, applyPreset: ap} = await import("../src/state.js");
  const g = generate(ap({...D, ...CREDS, demoSame: false, DEMO_PASSWORD: "Demo-Users-1"}, "all"), "en");
  const ldif = g.files["lab-ldap/demo-users.ldif"].text;
  assert.match(ldif, /hash of "Demo-Users-1"/);
  assert.match(g.files["lab-base/secrets.yaml"].text, /Lab-Passw0rd/);
  const ask = g.steps.find(s => s.origId === "5-3").cmd;
  assert.match(ask, /"username":"macarena","password":"Demo-Users-1"/);
  assert.ok(!maskText(g.entries.map(e => e.text).join("\n"), secretValues(g.s)).includes("Demo-Users-1"));
  const same = generate(ap({...D, ...CREDS}, "all"), "en");
  assert.match(same.files["lab-ldap/demo-users.ldif"].text, /hash of "Lab-Passw0rd"/);
});

test("PostgreSQL script: in the zip for EUROPESIP/HCL users, flagged as missing for the others", () => {
  assert.equal(make("webinar", {HCL_HARBOR_USER: "a@europesip.com"}).pgMissing, false);
  assert.ok(make("webinar", {HCL_HARBOR_USER: "a@europesip.com"}).entries.some(e => e.name.endsWith("setup-postgres-dx.sql")));
  const other = make("webinar", {HCL_HARBOR_USER: "someone@example.com"});
  assert.equal(other.pgMissing, true);
  assert.match(other.runbook, /table script from HCL/);
});

test("AWS Bedrock: litellm-values with the existing model IDs and the region, the key in litellm-env, no Qwen or RAG", () => {
  for (const [region, pre] of [["us-east-1", "us"], ["eu-west-1", "eu"]]) {
    const g = make("all", {LLM_PROVIDER: "bedrock", BEDROCK_API_KEY: "bedrock-key-123", BEDROCK_REGION: region, IQ_LLM: "qwen"});
    const v = g.files["lab-iq/litellm-values.yaml"].text;
    assert.match(v, new RegExp(`model: bedrock/${pre}\\.anthropic\\.claude-sonnet-4-6\\n`));
    assert.match(v, new RegExp(`model: bedrock/${pre}\\.anthropic\\.claude-haiku-4-5-20251001-v1:0`));
    assert.match(v, new RegExp(`aws_region_name: ${region}`));
    assert.ok(!v.includes("20250514"), "not the wrong documented Sonnet ID");
    assert.ok(!/openrouter\.ai/.test(v.split("proxy_config:")[1]));
    assert.match(g.files["lab-iq/secrets.yaml"].text, /AWS_BEARER_TOKEN_BEDROCK: 'bedrock-key-123'/);
    assert.equal(g.s.IQ_LLM, "claude"); assert.equal(g.s.iqrag, false);
    assert.ok(!Object.keys(g.files).some(f => f.includes("qwen") || f.includes("rag")));
    assert.ok(!maskText(g.entries.map(e => e.text).join("\n"), secretValues(g.s)).includes("bedrock-key-123"));
  }
  assert.match(make("webinar").files["lab-iq/secrets.yaml"].text, /OPENROUTER_API_KEY/);   // OpenRouter stays the default
});

test("zip folders named after their content (lab-base, lab-ldap, lab-bbdd...), no numbered lab names", () => {
  for (const [p, extra] of [["all", {}], ["webinar", {}], ["custom", {dir: "ad", db: "oracle", platform: "poc"}]]) {
    const g = make(p, extra);
    const dirs = new Set(g.entries.map(e => e.name.split("/")[1]).filter(x => !/\./.test(x)));
    for (const d of dirs) assert.ok(/^(lab-[a-z-]+|support|internals-ca|prep-pki)$/.test(d), d);
    const text = g.entries.filter(e => !e.name.endsWith(".sql")).map(e => e.text).join("\n") + g.steps.map(s => s.cmd).join("\n");
    assert.ok(!/(^|[^\w.-])(0-poc|1-dx|1b-scriptapp|2a-ldap|2a-ad|2b-postgres|2b-oracle|3-iq|3b-mcp|4-search|5-orbita)\//m.test(text));
    assert.ok(!/\bLab [0-5][AB]?\b/.test(text));
  }
  assert.ok(make("custom", {dir: "ad", db: "oracle"}).files["lab-bbdd-oracle/custom-values.oracle.yaml"]);
  assert.match(make("all").runbook, /Documentation|HCL documentation/);
  assert.match(make("all").runbook, /help\.hcl-software\.com\/digital-experience\/dx-compose\/CF239\/deploy_dx\/manage\/cfg_webengine\/ldap_configuration/);
});

test("webinar Word: the installer that made it, the PostgreSQL script, the credentials and the HCL docs", async () => {
  const {unzipSync, strFromU8} = await import("./unzip.mjs");
  const xml = async (g, lang, o = {}) => strFromU8(unzipSync(new Uint8Array(await buildWord(g, lang, [["Host", g.s.DX_HOST]], {as: "buffer", ...o})))["word/document.xml"]);
  const inside = make("webinar", {HCL_HARBOR_USER: "a@europesip.com"}, "es"), outside = make("webinar", {}, "es");
  const a = await xml(inside, "es"), b = await xml(outside, "es"), plain = await xml(inside, "es", {mask: false});
  for (const x of ["Cómo se ha hecho este documento", "github.com/europesip/hcl-dx-compose-installer", "Contraseñas y credenciales", "dado que has escogido en el instalador que se oculten",
                   "se entiende que eres un usuario autorizado", "Incluido en el ZIP", "Documentación oficial de HCL", "DX Compose · LDAP configuration"]) assert.ok(a.includes(x), x);
  assert.ok(b.includes("No incluido: recuerda que debes solicitarlo") && b.includes("En tu caso no viene incluido"));
  assert.ok(!a.includes("Lab-Passw0rd") && plain.includes("Lab-Passw0rd") && plain.includes("Has escogido en el instalador que se muestren"));
  const en = await xml(make("webinar"), "en");
  for (const x of ["How this document was made", "Passwords and credentials", "HCL documentation"]) assert.ok(en.includes(x), x);
});

test("Claude directly (Anthropic API): LiteLLM values, secret, no Qwen/RAG, and the stage 0 text of the script", async () => {
  const g = make("all", {LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-key-123", IQ_LLM: "qwen", iqrag: true});
  const v = g.files["lab-iq/litellm-values.yaml"].text;
  assert.match(v, /model: anthropic\/claude-sonnet-4-6/); assert.match(v, /model: anthropic\/claude-haiku-4-5-20251001/);
  assert.match(v, /api_key: os.environ\/ANTHROPIC_API_KEY/); assert.ok(!/openrouter/i.test(v.replace(/^#.*$/gm, "")));
  assert.match(g.files["lab-iq/secrets.yaml"].text, /ANTHROPIC_API_KEY: 'sk-ant-key-123'/);
  assert.ok(!g.files["lab-iq/litellm-values.qwen.yaml"] && !g.files["lab-iq/custom-iq-values.rag.yaml"]);
  assert.ok(!maskText(g.entries.map(e => e.text).join("\n"), secretValues(g.s)).includes("sk-ant-key-123"));
  const {unzipSync, strFromU8} = await import("./unzip.mjs");
  const xml = async (gen, lang) => strFromU8(unzipSync(new Uint8Array(await buildWord(gen, lang, [], {as: "buffer"})))["word/document.xml"]);
  const es = await xml(make("webinar", {LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-key-123"}, "es"), "es");
  assert.ok(es.includes("los enruta al LLM escogido (Claude Sonnet 4.6 / Claude Haiku 4.5) a través de la API de Anthropic (Claude directo)"));
  assert.ok(es.includes("OpenRouter, AWS Bedrock o directamente Claude") && es.includes("mínimo de crédito"));
  const or = await xml(make("webinar", {}, "es"), "es");
  assert.ok(or.includes("a través de OpenRouter"));
  const br = await xml(make("webinar", {LLM_PROVIDER: "bedrock", BEDROCK_API_KEY: "bk-123456"}, "en"), "en");
  assert.ok(br.includes("routes them to the chosen LLM (Claude Sonnet 4.6 / Claude Haiku 4.5) through AWS Bedrock"));
});

test("MCP Server over HTTPS as documented by HCL; custom MCP servers stay on HTTP", () => {
  const g = make("all");
  const v = g.files["lab-iq/custom-iq-values.yaml"].text;
  assert.match(v, /\n  mcpServer:\n(?:    #.*\n)*    httpsEnabled: true\n    tlsCertSecret: "dx-tls-cert"\n/);
  const reg = g.steps.map(s => s.cmd).join("\n");
  assert.match(reg, /https:\/\/dx-iq-mcp-server:3000,http:\/\/europesip-mcp\./);
  assert.ok(!/http:\/\/dx-iq-mcp-server/.test(g.entries.map(e => e.text).join("\n")));
  const s = g.files["lab-search/custom-search-values.yaml"].text;
  assert.match(s, /fileProcessor: true/); assert.match(s, /haproxyProtocol: "?https"?/);
});

test("Word guide: important notes on LITELLM_BASE_URL, the documentation contradiction and Search", async () => {
  const {unzipSync, strFromU8} = await import("./unzip.mjs");
  for (const [lang, xs] of [["es", ["LITELLM_BASE_URL es OBLIGATORIA", "Contradicción en la documentación de HCL", "Usamos la segunda", "Activa el File Processor", "Protocolo del HAProxy", "Notas importantes"]],
                            ["en", ["LITELLM_BASE_URL is MANDATORY", "Contradiction in the HCL documentation", "We use the second option", "Enable the File Processor", "HAProxy protocol"]]]) {
    const xml = strFromU8(unzipSync(new Uint8Array(await buildWord(make("webinar", {}, lang), lang, [], {as: "buffer"})))["word/document.xml"]);
    for (const x of xs) assert.ok(xml.includes(x), x);
  }
});

test("scope disclaimer (#5) at the top of RUNBOOK.md and of the webinar script, in both languages", async () => {
  const {buildScript} = await import("../src/script.js");
  for (const [lang, title, asIs] of [["en", "what this installer is, and what it is not", "As is"], ["es", "qué es este instalador, y qué no es", "Tal cual"]]) {
    for (const preset of ["all", "webinar"]) {
      const g = make(preset, {}, lang);
      const head = g.runbook.split("\n").slice(0, 4).join("\n");
      assert.match(head, new RegExp(title), `${lang} ${preset} runbook`);
      assert.match(g.runbook, new RegExp(`\\*\\*${asIs}`));
      assert.equal(g.entries.find(e => e.name.endsWith("RUNBOOK.md")).text, g.runbook);
    }
    const blocks = buildScript(make("webinar", {}, lang), lang, []).blocks;
    const i = blocks.findIndex(b => b.t === "h1" && b.text.includes(title));
    assert.ok(i > 0 && i < blocks.findIndex(b => b.t === "h1" && b !== blocks[i]) + 1, `${lang} script`);
  }
});

test("demo LDAP users carry the real EUROPESIP names and e-mails (uid, groups and passwords unchanged)", () => {
  const ldif = make("all").files["lab-ldap/demo-users.ldif"].text;
  assert.match(ldif, /^mail: andres@europesip\.com$/m);
  assert.match(ldif, /^sn: Gorostidi$/m);
  assert.match(ldif, /^mail: macarena\.cortes@europesip\.com$/m);
  assert.match(ldif, /^cn:: /m);                                  // non-ASCII names go base64 (RFC 2849)
  assert.match(ldif, /^uid: macarena$/m);
  assert.ok(!/@dxdemo\.com/.test(ldif));
  // displayName (#19), for HCL People Service: "<givenName> <sn>", base64 when not ASCII, once per demo user
  assert.match(ldif, /^displayName: Macarena Cort|^displayName:: /m);
  assert.match(ldif, /^displayName: Eduardo Barranca$/m);
  assert.ok(ldif.includes(`displayName:: ${Buffer.from("Andrés Gorostidi").toString("base64")}`));
  assert.equal((ldif.match(/^displayName::? /gm) || []).length, 8);
});

test("corporate CA: OpenLDAP and PostgreSQL over SSL, DX signs in by e-mail and trusts the CA", () => {
  const g = make("all"), f = k => g.files[k].text, cmds = g.steps.map(s => s.cmd).join("\n");
  assert.ok(g.steps.some(s => /Corporate CA/.test(s.title)));
  assert.match(cmds, /Corporate Directory Root CA/); assert.match(cmds, /Corporate Database Root CA/);
  assert.ok(g.files["internals-ca/README.md"]);
  assert.match(f("lab-ldap/openldap-values.yaml"), /tls_enabled: true\n\s*secret: openldap-tls/);
  assert.match(cmds, /olcSecurity: tls=1/);                       // plain LDAP closed at install
  assert.match(cmds, /ldaps:\/\/localhost:1636/);
  const v = f("lab-ldap/custom-values.ldap.yaml");
  assert.match(v, /port: 636/); assert.match(v, /sslEnabled: true/); assert.match(v, /corporate-cas: "dx-corporate-cas"/);
  assert.match(v, /<loginProperty name="mail"\/>/);
  assert.match(cmds, /-n dx-demo create secret generic dx-corporate-cas --from-file=internals-ca\/corporate-directory-ca\.crt --from-file=internals-ca\/corporate-database-ca\.crt/);
  assert.match(f("lab-bbdd/cluster-dx-pg.yaml"), /hostnossl all all all reject/);
  assert.match(f("lab-bbdd/cluster-dx-pg.yaml"), /serverTLSSecret: dx-pg-tls/);
  assert.match(f("lab-bbdd/dx_dbdomain.properties"), /DbUrl=jdbc:postgresql:\/\/\S+\?sslmode=verify-full$/m);
  assert.ok(!/^[^#].*sslmode=disable/m.test(f("lab-bbdd/dx_dbdomain.properties")));
  assert.ok(!/^[^#].*DbUrl=.*&/m.test(f("lab-bbdd/dx_dbdomain.properties")));   // the DB transfer breaks with "&" in the URL   // only in the comment that compares both URLs
  assert.match(f("lab-bbdd/custom-values.postgres.yaml"), /corporate-cas: "dx-corporate-cas"/);
});

test("webinar: basic LDAP layer first, then overrides + LDAPS (2-3) and plain LDAP closed live (2-4)", () => {
  const g = make("webinar"), demo = g.steps.filter(s => /^[0-5]-/.test(s.id));
  assert.ok(g.files["lab-ldap/custom-values.ldap-basic.yaml"]);
  assert.match(g.files["lab-ldap/custom-values.ldap-basic.yaml"].text, /port: 389/);
  assert.ok(!/configOverrideFiles/.test(g.files["lab-ldap/custom-values.ldap-basic.yaml"].text));
  const by = id => demo.find(s => s.id === id);
  assert.match(by("2-1").cmd, /custom-values\.ldap-basic\.yaml/);
  assert.match(by("2-3").cmd, /dx-corporate-cas[\s\S]*-f lab-ldap\/custom-values\.ldap\.yaml/);
  assert.match(by("2-4").cmd, /olcSecurity: tls=1/);
  assert.ok(g.steps.some(s => /^P-/.test(s.id) && /Corporate CA/.test(s.title)));      // the CA in the preparation
  assert.ok(!g.steps.filter(s => /^P-/.test(s.id)).some(s => /olcSecurity/.test(s.cmd)));   // plain LDAP still open for 2-1
  assert.match(g.files["lab-ldap/example-active-directory.yaml"].text, /sAMAccountName[\s\S]*memberOf:member/);   // advanced AD example, shown not applied
  assert.ok(!g.steps.some(s => /example-active-directory/.test(s.cmd)));
});

test("webinar: the video of each lab (stages 0 to 5) in the demo steps and in the script, in both languages", async () => {
  const {buildScript} = await import("../src/script.js");
  const {WEBINAR} = await import("../src/webinar.js");
  assert.equal(WEBINAR.labVideos.length, 6);
  for (const u of WEBINAR.labVideos) assert.match(u, /^https:\/\/youtu\.be\/[\w-]{11}$/);
  for (const [lang, label] of [["en", "▶ Watch the lab video"], ["es", "▶ Ver el vídeo del lab"]]) {
    const g = make("webinar", {}, lang);
    assert.deepEqual([...new Set(g.demo.map(s => s.stage))], [0, 1, 2, 3, 4, 5]);   // the page links each stage to its video
    const links = buildScript(g, lang, []).blocks.filter(b => b.t === "links" && !b.title && b.items[0][0] === label);
    assert.deepEqual(links.map(b => b.items[0][1]), WEBINAR.labVideos, lang);
  }
});

test("PostgreSQL of the Web Engine: config and runtime users, tuning starting points (src/pg-users.js)", () => {
  const g = make("all", {db: "postgres", HCL_HARBOR_USER: "someone@europesip.com"}), f = k => g.files[k].text;
  const sec = f("lab-bbdd/secrets.yaml"), cl = f("lab-bbdd/cluster-dx-pg.yaml"), p = f("lab-bbdd/dx_dbdomain.properties"), sql = f("lab-bbdd/setup-postgres-dx.sql");
  assert.match(sec, /name: dx-pg-dxconfig[\s\S]*username: 'dxconfig'/); assert.match(sec, /name: dx-pg-dxruntime[\s\S]*username: 'dxruntime'/);
  assert.ok(!/dxuser/.test(sec));
  assert.match(cl, /owner: dxconfig/); assert.match(cl, /secret:\n\s*name: dx-pg-dxconfig/);
  assert.match(cl, /- name: dxruntime\n\s*ensure: present\n\s*login: true\n[\s\S]*?inRoles: \[wp_base_runtime_users, wp_jcr_runtime_users, wp_pzn_runtime_users\]\n\s*passwordSecret:\n\s*name: dx-pg-dxruntime/);
  for (const [k, v] of Object.entries(PG_TUNING)) assert.equal((cl.match(new RegExp(`^\\s+${k}: "${v}"$`, "gm")) || []).length, 1, k);
  assert.match(cl, /limits:\n\s*memory: 4Gi/); assert.match(cl, /timezone: "Europe\/Madrid"/);
  for (const d of ["release", "community", "customization", "jcr", "feedback", "likeminds"]) {
    assert.match(p, new RegExp(`^${d}\\.DbUser=dxconfig$`, "m")); assert.match(p, new RegExp(`^${d}\\.DBA\\.DbUser=dxconfig$`, "m"));
    assert.match(p, new RegExp(`^${d}\\.DbRuntimeUser=dxruntime$`, "m"));
    assert.match(sql, new RegExp(`CREATE SCHEMA IF NOT EXISTS ${d} AUTHORIZATION dxconfig;`));
    assert.match(sql, new RegExp(`ALTER DEFAULT PRIVILEGES FOR ROLE dxconfig IN SCHEMA ${d} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO WP_\\w+_RUNTIME_USERS;`));
  }
  assert.ok(!/dxuser/.test(p)); assert.ok(!/dxuser/.test(sql));
  assert.match(sql, /GRANT WP_BASE_RUNTIME_USERS, WP_JCR_RUNTIME_USERS, WP_PZN_RUNTIME_USERS TO dxruntime;/);
  assert.ok(!/standard_conforming_strings/.test(sql));
});

test("the JDBC SSL parameter follows the CF of the Web Engine the folder installs", () => {
  const cf = +(/webengine:CF(\d+)/.exec(Object.values(HCL_IMAGES).flatMap(v => v.compose || []).join(" ")) || [])[1];
  assert.equal(WEB_ENGINE_CF, cf);   // keep src/pg-users.js in step with src/mirror.js
  const p = make("all", {db: "postgres", HCL_HARBOR_USER: "someone@europesip.com"}).files["lab-bbdd/dx_dbdomain.properties"].text;
  assert.match(p, new RegExp(`DbUrl=jdbc:postgresql:\\/\\/\\S+\\?${cf >= 240 ? "ssl=true" : "sslmode=verify-full"}$`, "m"));
});
