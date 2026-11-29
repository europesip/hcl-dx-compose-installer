// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Export and import of the configuration (#66): a button in the header and its dialog (src/config-file.js does the work).
import {useRef, useState} from "react";
import {createPortal} from "react-dom";
import {Modal, Button, Field, Secret, Check, Callout, Segmented, Code, cx} from "./ui.jsx";
import {download} from "./bundle.js";
import {CONFIG_FILE_NAME, ConfigError, canEncrypt, exportConfig, parseConfig, importConfig, liveCloudSecrets, setPendingCloudSecrets} from "./config-file.js";

const CLOUD_STORE = {aws: "dxi-aws", azure: "dxi-azure", ovh: "dxi-ovh", gcp: "dxi-gcp"};   // the settings the cloud views keep
const readCloud = () => Object.fromEntries(Object.entries(CLOUD_STORE).map(([k, key]) => {
  try { return [k, JSON.parse(localStorage.getItem(key) || "{}")]; } catch { return [k, {}]; }
}));
const writeCloud = cloud => { for (const [k, v] of Object.entries(cloud)) {
  try { localStorage.setItem(CLOUD_STORE[k], JSON.stringify({...readCloud()[k], ...v})); } catch { /* no storage */ }
} };
const IconFile = () => <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5M12 11v6M9 14l3 3 3-3" /></svg>;
const show = v => typeof v === "boolean" ? String(v) : v === "" ? "—" : String(v).length > 60 ? String(v).slice(0, 57) + "…" : String(v);

export function ConfigButton({t, form, set, version, onImported}){
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={t.cfgTitle}
        className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:border-navy-700 dark:text-slate-300 dark:hover:text-white">
        <IconFile /><span className="hidden sm:inline">{t.cfgButton}</span>
      </button>
      {/* in a portal: the sticky header (backdrop-blur) would otherwise be the containing block of the fixed dialog */}
      {open && createPortal(<ConfigDialog t={t} form={form} set={set} version={version} onClose={() => setOpen(false)} onImported={onImported} />, document.body)}
    </>
  );
}

function ConfigDialog({t, form, set, version, onClose, onImported}){
  const [tab, setTab] = useState("export");
  // export
  const [withSecrets, setWithSecrets] = useState(false), [pass, setPass] = useState(""), [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState("");
  // import
  const [parsed, setParsed] = useState(null), [fileName, setFileName] = useState(""), [ipass, setIpass] = useState("");
  const [result, setResult] = useState(null), [drag, setDrag] = useState(false);
  const input = useRef(null);
  const crypto = canEncrypt();
  const passErr = withSecrets && (pass.length < 10 ? t.cfgPassShort : pass !== pass2 ? t.cfgPassMismatch : "");
  const msg = e => e instanceof ConfigError ? (t.cfgErr[e.code] || e.message) : String(e && e.message || e);

  const doExport = async () => {
    setBusy(true); setErr(""); setDone("");
    try {
      const file = await exportConfig(form, {cloud: readCloud(), cloudSecrets: withSecrets ? liveCloudSecrets() : {}, includeSecrets: withSecrets, passphrase: pass, version});
      download(CONFIG_FILE_NAME, JSON.stringify(file, null, 2) + "\n", "application/json");
      setDone(withSecrets ? t.cfgSavedSecrets : t.cfgSaved);
    } catch (e) { setErr(msg(e)); }
    setBusy(false);
  };

  const prepare = async (p, passphrase) => {
    setErr(""); setResult(null);
    if (p.errors.length) return;
    setBusy(true);
    try { setResult(await importConfig(p.file, {passphrase, current: form, currentCloud: readCloud()})); }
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
  const apply = () => {
    set(result.form);
    writeCloud(result.cloud);
    setPendingCloudSecrets(result.cloudSecrets);
    onImported && onImported();
    onClose();
  };

  return (
    <Modal open title={t.cfgTitle} onClose={onClose} actions={<>
      <Button variant="secondary" onClick={onClose}>{t.cfgClose}</Button>
      {tab === "export"
        ? <Button onClick={doExport} disabled={busy || !!passErr}>{busy ? t.cfgWorking : t.cfgDownload}</Button>
        : <Button onClick={apply} disabled={busy || !result}>{t.cfgApply}</Button>}
    </>}>
      <Segmented value={tab} onChange={v => { setTab(v); setErr(""); setDone(""); }} options={[["export", t.cfgExport], ["import", t.cfgImport]]} />
      {tab === "export" ? (
        <div className="space-y-3">
          <p>{t.cfgExportP}</p>
          <Code copyLabel={t.copy} copiedLabel={t.copied}>{`npx dx-installer generate --answers ${CONFIG_FILE_NAME} --out dx-install`}</Code>
          {!form.preset && <Callout tone="warn">{t.cfgNoPreset}</Callout>}
          <Check checked={withSecrets} onChange={setWithSecrets} disabled={!crypto} hint={crypto ? t.cfgSecretsHint : t.cfgNoCrypto}>{t.cfgSecrets}</Check>
          {withSecrets && (
            <div className="space-y-3">
              <Field label={t.cfgPass} hint={t.cfgPassHint}><Secret value={pass} onChange={e => setPass(e.target.value)} autoComplete="new-password" aria-label={t.cfgPass} /></Field>
              <Field label={t.cfgPass2}><Secret value={pass2} onChange={e => setPass2(e.target.value)} autoComplete="new-password" aria-label={t.cfgPass2} /></Field>
              {passErr && <p className="text-xs text-rose-600 dark:text-rose-400">{passErr}</p>}
            </div>
          )}
          {done && <Callout tone="ok">{done}</Callout>}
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
      {err && <Callout tone="error">{err}</Callout>}
    </Modal>
  );
}
