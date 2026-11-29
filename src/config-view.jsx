// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// The Configuration dialog of the header: the default values of step 4 and of the cloud screens (#83, src/defaults.js)
// and the export and import of the configuration (#66, src/config-file.js).
import {useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {Modal, Button, Field, Input, Secret, Select, Textarea, Check, Callout, Segmented, Code, H2, cx} from "./ui.jsx";
import {CLOUD_FACTORY, changesDefaults, checkDefaults, cleanDefaults, countDefaults, emptyDefaults, keyEmail, mergeDefaults, OVH_ENDPOINTS} from "./defaults.js";
import {REGIONS} from "./aws.js";
import {OVH_REGIONS} from "./ovh.js";
import {GCP_REGIONS} from "./gcp.js";
import {parseSopsKeys} from "./sops.js";
import {download} from "./bundle.js";
import {CONFIG_FILE_NAME, ConfigError, headlessCommands, canEncrypt, exportConfig, parseConfig, importConfig, liveCloudSecrets, setPendingCloudSecrets} from "./config-file.js";

const CLOUD_STORE = {aws: "dxi-aws", azure: "dxi-azure", ovh: "dxi-ovh", gcp: "dxi-gcp"};   // the settings the cloud views keep
const readCloud = () => Object.fromEntries(Object.entries(CLOUD_STORE).map(([k, key]) => {
  try { return [k, JSON.parse(localStorage.getItem(key) || "{}")]; } catch { return [k, {}]; }
}));
const writeCloud = cloud => { for (const [k, v] of Object.entries(cloud)) {
  try { localStorage.setItem(CLOUD_STORE[k], JSON.stringify({...readCloud()[k], ...v})); } catch { /* no storage */ }
} };
const IconFile = () => <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5M12 11v6M9 14l3 3 3-3" /></svg>;
const show = v => typeof v === "boolean" ? String(v) : v === "" ? "—" : String(v).length > 60 ? String(v).slice(0, 57) + "…" : String(v);

export function ConfigButton({t, form, set, version, onImported, defaults, defStore, onSaveDefaults}){
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={t.cfgTitle}
        className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:border-navy-700 dark:text-slate-300 dark:hover:text-white">
        <IconFile /><span className="hidden sm:inline">{t.cfgButton}</span>
      </button>
      {/* in a portal: the sticky header (backdrop-blur) would otherwise be the containing block of the fixed dialog */}
      {open && createPortal(<ConfigDialog t={t} form={form} set={set} version={version} onClose={() => setOpen(false)} onImported={onImported}
        defaults={defaults} defStore={defStore} onSaveDefaults={onSaveDefaults} />, document.body)}
    </>
  );
}

function ConfigDialog({t, form, set, version, onClose, onImported, defaults, defStore, onSaveDefaults}){
  const [tab, setTab] = useState("defaults");
  // default values (#83): a draft of them, saved with "Save"
  const [draft, setDraft] = useState(() => cleanDefaults(defaults || emptyDefaults()));
  const [remember, setRemember] = useState(defStore === "device"), [clearAsk, setClearAsk] = useState(false);
  const defErrs = useMemo(() => checkDefaults(draft), [draft]);
  const desktopStore = defStore === "keyring" || defStore === "memory";
  const dirty = JSON.stringify(cleanDefaults(draft)) !== JSON.stringify(cleanDefaults(defaults)) || (!desktopStore && remember !== (defStore === "device"));
  const saveDefs = async d => {
    setBusy(true); setErr(""); setDone("");
    try { await onSaveDefaults(d, {remember}); setDraft(cleanDefaults(d)); setDone(t.defSaved); }
    catch (e) { setErr(String(e && e.message || e)); }
    setBusy(false);
  };
  // export
  const [withSecrets, setWithSecrets] = useState(false), [pass, setPass] = useState(""), [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState("");
  // import
  const [parsed, setParsed] = useState(null), [fileName, setFileName] = useState(""), [ipass, setIpass] = useState("");
  const [result, setResult] = useState(null), [drag, setDrag] = useState(false);
  const input = useRef(null);
  const crypto = canEncrypt();
  const cmds = useMemo(() => headlessCommands(version), [version]);
  const passErr = withSecrets && (pass.length < 10 ? t.cfgPassShort : pass !== pass2 ? t.cfgPassMismatch : "");
  const msg = e => e instanceof ConfigError ? (t.cfgErr[e.code] || e.message) : String(e && e.message || e);

  const doExport = async () => {
    setBusy(true); setErr(""); setDone("");
    try {
      const file = await exportConfig(form, {cloud: readCloud(), cloudSecrets: withSecrets ? liveCloudSecrets() : {}, defaults, includeSecrets: withSecrets, passphrase: pass, version});
      download(CONFIG_FILE_NAME, JSON.stringify(file, null, 2) + "\n", "application/json");
      setDone(withSecrets ? t.cfgSavedSecrets : t.cfgSaved);
    } catch (e) { setErr(msg(e)); }
    setBusy(false);
  };

  const prepare = async (p, passphrase) => {
    setErr(""); setResult(null);
    if (p.errors.length) return;
    setBusy(true);
    try { setResult(await importConfig(p.file, {passphrase, current: form, currentCloud: readCloud(), currentDefaults: defaults})); }
    catch (e) { setErr(msg(e)); }
    setBusy(false);
  };
  const readFile = async f => {
    if (!f) return;
    setFileName(f.name); setIpass(""); setResult(null); setErr("");
    if (f.size > 1024 * 1024) { setParsed({file: null, needsPassphrase: false, errors: [t.cfgTooBig]}); return; }
    const p = parseConfig(await f.text());
    setParsed(p);
    if (!p.needsPassphrase) prepare(p);
  };
  const skipSecrets = () => { const {encryptedSecrets, ...rest} = parsed.file; prepare({...parsed, file: rest, needsPassphrase: false}); };   // eslint-disable-line no-unused-vars
  const apply = async () => {
    // the default values of the file (#83) join the saved ones first: the form then keeps what the file says
    if (result.defaults) {
      setBusy(true);
      try { await onSaveDefaults(mergeDefaults(defaults, result.defaults), {remember: defStore === "device"}); }
      catch (e) { setErr(String(e && e.message || e)); setBusy(false); return; }
      setBusy(false);
    }
    set(result.form);
    writeCloud(result.cloud);
    setPendingCloudSecrets(result.cloudSecrets);
    onImported && onImported();
    onClose();
  };
  const defTab = tab === "defaults" || tab === "cloud";

  return (
    <Modal open wide title={t.cfgTitle} onClose={onClose} actions={<>
      <Button variant="secondary" onClick={onClose}>{t.cfgClose}</Button>
      {defTab ? <>
          {clearAsk ? <Button variant="danger" onClick={() => { setClearAsk(false); saveDefs(emptyDefaults()); }} disabled={busy}>{t.defClearSure}</Button>
                    : <Button variant="ghost" onClick={() => setClearAsk(true)} disabled={busy || !countDefaults(defaults).plain && !countDefaults(defaults).secret}>{t.defClear}</Button>}
          <Button onClick={() => saveDefs(draft)} disabled={busy || !dirty || Object.keys(defErrs).length > 0} data-testid="defaults-save">{busy ? t.cfgWorking : t.defSave}</Button>
        </>
        : tab === "export"
        ? <Button onClick={doExport} disabled={busy || !!passErr}>{busy ? t.cfgWorking : t.cfgDownload}</Button>
        : <Button onClick={apply} disabled={busy || !result}>{t.cfgApply}</Button>}
    </>}>
      <Segmented value={tab} onChange={v => { setTab(v); setErr(""); setDone(""); setClearAsk(false); }}
        options={[["defaults", t.defTab], ["cloud", t.defCloudTab], ["export", t.cfgExport], ["import", t.cfgImport]]} />
      {defTab ? (
        <DefaultsForm t={t} tab={tab} draft={draft} setDraft={d => { setDraft(d); setDone(""); }} errs={defErrs}
          store={defStore} remember={remember} setRemember={setRemember} desktopStore={desktopStore} />
      ) : tab === "export" ? (
        <div className="space-y-3">
          <p>{t.cfgExportP}</p>
          <Callout tone="info">{t.cfgExportOnly}</Callout>
          <Check checked={withSecrets} onChange={setWithSecrets} disabled={!crypto} hint={crypto ? t.cfgSecretsHint : t.cfgNoCrypto}>{t.cfgSecrets}</Check>
          {withSecrets && (
            <div className="space-y-3">
              <Field label={t.cfgPass} hint={t.cfgPassHint}><Secret value={pass} onChange={e => setPass(e.target.value)} autoComplete="new-password" aria-label={t.cfgPass} /></Field>
              <Field label={t.cfgPass2}><Secret value={pass2} onChange={e => setPass2(e.target.value)} autoComplete="new-password" aria-label={t.cfgPass2} /></Field>
              {passErr && <p className="text-xs text-rose-600 dark:text-rose-400">{passErr}</p>}
            </div>
          )}
          {done && <Callout tone="ok">{done}</Callout>}
          {/* the command line is only for the headless mode (#89): collapsed, never with npx (see headlessCommands) */}
          <details className="rounded-xl border border-slate-200 p-3 dark:border-navy-700" data-testid="export-headless">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">{t.cfgHeadless}</summary>
            <div className="mt-2 space-y-2 text-sm">
              <p>{t.cfgHeadlessP}</p>
              <Code copyLabel={t.copy} copiedLabel={t.copied}>{cmds.docker}</Code>
              <p>{t.cfgHeadlessClone}</p>
              <Code copyLabel={t.copy} copiedLabel={t.copied}>{cmds.clone}</Code>
              {!form.preset && <Callout tone="warn">{t.cfgNoPreset}</Callout>}
              <p><a href={t.cfgHeadlessUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-blue underline dark:text-blue-300">{t.cfgHeadlessDoc} ↗</a></p>
            </div>
          </details>
        </div>
      ) : (
        <div className="space-y-3">
          <p>{t.cfgImportP}</p>
          <div onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}
            className={cx("rounded-xl border-2 border-dashed p-5 text-center transition", drag ? "border-brand-blue bg-blue-50 dark:bg-blue-500/10" : "border-slate-300 dark:border-navy-700")}>
            <p className="mb-2">{fileName ? <span className="font-mono">{fileName}</span> : t.cfgDrop}</p>
            <Button variant="secondary" onClick={() => input.current && input.current.click()}>{t.cfgPick}</Button>
            <input ref={input} type="file" accept=".json,application/json" className="hidden" data-testid="config-file" onChange={e => { readFile(e.target.files[0]); e.target.value = ""; }} />
          </div>
          {parsed && parsed.errors.length > 0 && (
            <Callout tone="error" title={t.cfgInvalid}><ul className="list-disc pl-5">{parsed.errors.map(x => <li key={x}>{x}</li>)}</ul></Callout>
          )}
          {parsed && !parsed.errors.length && parsed.needsPassphrase && !result && (
            <div className="space-y-2">
              <Field label={t.cfgPassImport} hint={crypto ? t.cfgPassImportHint : t.cfgNoCrypto}>
                <Secret value={ipass} onChange={e => setIpass(e.target.value)} autoComplete="off" aria-label={t.cfgPassImport}
                  onKeyDown={e => e.key === "Enter" && ipass && prepare(parsed, ipass)} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => prepare(parsed, ipass)} disabled={busy || !ipass || !crypto}>{busy ? t.cfgWorking : t.cfgDecrypt}</Button>
                <Button variant="ghost" onClick={skipSecrets} disabled={busy}>{t.cfgSkipSecrets}</Button>
              </div>
            </div>
          )}
          {result && (
            <div>
              <div className="mb-1 font-semibold text-slate-900 dark:text-white">{result.changes.length ? t.cfgChanges(result.changes.length) : t.cfgNoChanges}</div>
              {result.changes.length > 0 && (
                <ul className="max-h-60 space-y-0.5 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-xs dark:bg-navy-950" data-testid="config-changes">
                  {result.changes.map(c => <li key={c.key}><span className="font-semibold">{c.key}</span>: {show(c.from)} → {show(c.to)}{c.secret ? ` (${t.cfgSecret})` : ""}</li>)}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t.cfgApplyHint}</p>
            </div>
          )}
        </div>
      )}
      {defTab && done && <Callout tone="ok">{done}</Callout>}
      {err && <Callout tone="error">{err}</Callout>}
    </Modal>
  );
}

// The fields of the default values (#83): the same labels and checks as step 4 and the cloud screens
function DefaultsForm({t, tab, draft, setDraft, errs, store, remember, setRemember, desktopStore}){
  const [cloud, setCloud] = useState("aws");
  const get = path => { const [s, a, b] = path.split("."); return s === "answers" ? draft.answers[a] : (draft.cloud[a] || {})[b]; };
  const put = (path, v) => {
    const [s, a, b] = path.split(".");
    setDraft(s === "answers" ? {...draft, answers: {...draft.answers, [a]: v}} : {...draft, cloud: {...draft.cloud, [a]: {...draft.cloud[a], [b]: v}}});
  };
  const err = path => errs[path] && <span className="mt-1 block text-xs text-rose-600 dark:text-rose-400" data-testid="default-error">{t.defErr[errs[path]]}</span>;
  const F = (path, label, o = {}) => {
    const v = get(path) ?? "", on = e => put(path, o.trim ? e.target.value.trim() : e.target.value);
    return (
      <Field label={label} hint={o.hint} className={o.className}>
        {o.secret ? <Secret value={v} onChange={on} placeholder={o.placeholder} aria-label={label} autoComplete="off" />
          : o.textarea ? <Textarea mono className={cx("min-h-20 text-xs", o.masked && "[-webkit-text-security:disc]")} value={v} onChange={on} placeholder={o.placeholder} aria-label={label} />
          : o.options ? <Select value={v || o.factory || ""} onChange={on} aria-label={label}>{o.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          : <Input mono={o.mono} value={v} onChange={on} placeholder={o.placeholder} aria-label={label} />}
        {err(path)}
      </Field>
    );
  };
  const a = draft.answers, provider = a.LLM_PROVIDER || "openrouter";
  const sops = a.SOPS_KEYS ? parseSopsKeys(a.SOPS_KEYS) : null;
  const f = CLOUD_FACTORY;
  return (
    <div className="space-y-5">
      <p>{tab === "defaults" ? t.defP : t.defCloudP}</p>
      {tab === "defaults" ? <>
        <section className="space-y-3">
          <H2 className="mb-1 text-base">{t.harbor}</H2>
          <div className="grid gap-3 sm:grid-cols-2">{F("answers.HCL_HARBOR_USER", t.harborUser, {placeholder: "name@company.com", trim: true})}{F("answers.HCL_HARBOR_TOKEN", t.harborToken, {secret: true})}</div>
          <Check checked={!!a.altRegistry} onChange={v => put("answers.altRegistry", v)}>{t.altReg}</Check>
          {a.altRegistry && <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-navy-800">
            {F("answers.REGISTRY", t.altHost, {mono: true, placeholder: "harbor.company.com/hcl", hint: t.altHostHint, trim: true})}
            <div className="grid gap-3 sm:grid-cols-2">{F("answers.REGISTRY_USER", t.altUser, {mono: true, trim: true})}{F("answers.REGISTRY_PASSWORD", t.altPw, {secret: true})}</div>
            {F("answers.HCL_EMAIL", t.altEmail, {placeholder: "name@company.com", trim: true})}
            <Field label={t.altScope}><Segmented value={a.REGISTRY_SCOPE === "all" ? "all" : "hcl"} onChange={v => put("answers.REGISTRY_SCOPE", v)} options={[["hcl", t.altScopeHcl], ["all", t.altScopeAll]]} /></Field>
          </div>}
        </section>
        <section className="space-y-3">
          <H2 className="mb-1 text-base">{t.access}</H2>
          {F("answers.DX_HOST", t.dxHost, {mono: true, placeholder: "dx-demo.example.com", trim: true})}
          {F("answers.LAB_PASSWORD", t.labPassword, {secret: true, hint: t.defLabHint})}
          <Check checked={a.demoSame !== false} onChange={v => put("answers.demoSame", v)}>{t.demoSame}</Check>
          {a.demoSame === false && F("answers.DEMO_PASSWORD", t.demoPassword, {secret: true})}
        </section>
        <section className="space-y-3">
          <H2 className="mb-1 text-base">{t.aiProvider}</H2>
          <Segmented value={provider} onChange={v => put("answers.LLM_PROVIDER", v)} options={[["openrouter", t.aiOpenRouter], ["bedrock", t.aiBedrock], ["anthropic", t.aiAnthropic]]} />
          {provider === "bedrock" ? <>
            {F("answers.BEDROCK_API_KEY", t.bedrockKey, {secret: true})}
            <Field label={t.bedrockRegion}><Segmented value={a.BEDROCK_REGION || "us-east-1"} onChange={v => put("answers.BEDROCK_REGION", v)} options={[["us-east-1", t.bedrockUs], ["eu-west-1", t.bedrockEu]]} /></Field>
          </> : provider === "anthropic" ? F("answers.ANTHROPIC_API_KEY", t.anthropicKey, {secret: true, placeholder: "sk-ant-…"})
            : F("answers.OPENROUTER_API_KEY", t.openrouter, {secret: true, placeholder: "sk-or-v1-…"})}
        </section>
        <section className="space-y-3">
          <H2 className="mb-1 text-base">{t.sopsTitle}</H2>
          <Check checked={!!a.sops} onChange={v => put("answers.sops", v)} hint={t.defSopsHint}>{t.sopsUse}</Check>
          {a.sops && <>{F("answers.SOPS_KEYS", t.sopsKeys, {textarea: true, hint: t.sopsHint, placeholder: "andres  age1…"})}
            {sops && !sops.privateKey && sops.keys.length > 0 && <p className="text-xs text-emerald-700 dark:text-emerald-300">{t.sopsCount(sops.keys.length)}</p>}</>}
        </section>
      </> : <>
        <Segmented value={cloud} onChange={setCloud} options={[["aws", "AWS"], ["azure", "Azure"], ["ovh", "OVHcloud"], ["gcp", "Google Cloud"]]} />
        {cloud === "aws" && <div className="grid gap-3 sm:grid-cols-2">
          {F("cloud.aws.region", t.region, {options: REGIONS.map(r => [r, r]), factory: f.aws.region})}
          {F("cloud.aws.name", t.envName, {mono: true, placeholder: f.aws.name, trim: true})}
          {F("cloud.aws.accessKeyId", t.accessKey, {mono: true, placeholder: "AKIA…", trim: true})}
          {F("cloud.aws.secretAccessKey", t.secretKey, {secret: true, trim: true})}
          {F("cloud.aws.sessionToken", `${t.sessionToken} (${t.optional})`, {secret: true, trim: true, className: "sm:col-span-2"})}
        </div>}
        {cloud === "azure" && <div className="grid gap-3 sm:grid-cols-2">
          {F("cloud.azure.resourceGroup", t.azRg, {mono: true, trim: true})}
          {F("cloud.azure.name", t.envName, {mono: true, placeholder: f.azure.name, trim: true})}
          {F("cloud.azure.tenantId", t.azTenant, {mono: true, placeholder: "00000000-0000-0000-0000-000000000000", trim: true})}
          {F("cloud.azure.clientId", t.azClientId, {mono: true, placeholder: "00000000-0000-0000-0000-000000000000", trim: true})}
          {F("cloud.azure.clientSecret", t.azClientSecret, {secret: true, trim: true})}
          {F("cloud.azure.subscriptionId", `${t.azSubscription} (${t.optional})`, {mono: true, placeholder: "00000000-0000-0000-0000-000000000000", trim: true})}
        </div>}
        {cloud === "ovh" && <div className="grid gap-3 sm:grid-cols-2">
          {F("cloud.ovh.projectId", t.ovhProject, {mono: true, placeholder: "0123456789abcdef0123456789abcdef", trim: true})}
          {F("cloud.ovh.region", t.region, {options: Object.entries(OVH_REGIONS).map(([r, c]) => [r, `${r} · ${c}`]), factory: f.ovh.region})}
          {F("cloud.ovh.name", t.envName, {mono: true, placeholder: f.ovh.name, trim: true})}
          {F("cloud.ovh.endpoint", t.ovhEndpoint, {options: OVH_ENDPOINTS.map(e => [e, e]), factory: f.ovh.endpoint})}
          {F("cloud.ovh.applicationKey", t.ovhAppKey, {mono: true, trim: true})}
          {F("cloud.ovh.applicationSecret", t.ovhAppSecret, {secret: true, trim: true})}
          {F("cloud.ovh.consumerKey", t.ovhConsumerKey, {secret: true, trim: true})}
        </div>}
        {cloud === "gcp" && <div className="grid gap-3 sm:grid-cols-2">
          {F("cloud.gcp.projectId", t.gcpProject, {mono: true, placeholder: "my-project-123456", trim: true})}
          {F("cloud.gcp.region", t.region, {options: Object.entries(GCP_REGIONS).map(([r, c]) => [r, `${r} · ${c}`]), factory: f.gcp.region})}
          {F("cloud.gcp.name", t.envName, {mono: true, placeholder: f.gcp.name, trim: true})}
          <div className="sm:col-span-2">{F("cloud.gcp.key", t.gcpKey, {textarea: true, masked: true, trim: true, placeholder: '{"type": "service_account", ...}'})}
            {keyEmail(get("cloud.gcp.key") || "") && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">{t.gcpKeyOf} {keyEmail(get("cloud.gcp.key"))}</p>}</div>
        </div>}
      </>}
      <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950" data-testid="defaults-store">
        {desktopStore ? <p className="text-xs">{store === "keyring" ? t.defKeyring : t.defMemory}</p> : <>
          <Check checked={remember} onChange={setRemember} hint={remember ? undefined : t.defSessionHint}>{t.defRemember}</Check>
          {remember && <Callout tone="warn" className="mt-2">{t.defRememberWarn}</Callout>}
        </>}
      </div>
    </div>
  );
}

// "Save as default" (#83) of step 4 and the cloud screens: shown when the values on the screen differ from the saved
// defaults; only an explicit click changes them (never a silent overwrite)
export function SaveAsDefault({t, defaults, patch, onSave, className}){
  const [state, setState] = useState(""), [err, setErr] = useState("");   // "" | busy | done
  const differs = !!onSave && changesDefaults(defaults || emptyDefaults(), patch);
  if (!differs && state !== "done") return null;
  const save = async () => {
    setState("busy"); setErr("");
    try { await onSave(patch); setState("done"); } catch (e) { setErr(String(e && e.message || e)); setState(""); }
  };
  return (
    <div className={cx("flex flex-wrap items-center gap-2 text-xs", className)} data-testid="save-as-default">
      {differs ? <>
        <span className="text-slate-500 dark:text-slate-400">{t.defDiffers}</span>
        <button type="button" onClick={save} disabled={state === "busy"} className="rounded-lg border border-brand-blue/40 px-2.5 py-1 font-semibold text-brand-blue hover:bg-brand-blue/5 disabled:opacity-50 dark:text-blue-300">{state === "busy" ? t.cfgWorking : t.defSaveAs}</button>
      </> : <span className="text-emerald-700 dark:text-emerald-300">✓ {t.defSavedShort}</span>}
      {err && <span className="text-rose-600 dark:text-rose-400">{err}</span>}
    </div>
  );
}
