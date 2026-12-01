// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Google Cloud: estimate, sign-in (a service account key, or the gcloud login of the installer when it allows it),
// create the environment in a project (the installer server runs server/gcp/*.sh and streams their output), use it
// and delete it. The same flow as the AWS, Azure and OVHcloud pages, whose job panel and result card it reuses.
import {useEffect, useRef, useState} from "react";
import {Nav, Card, Title, H2, Choice, Button, Field, Input, Textarea, Select, Check, Callout, Code, Segmented,
        IconServer, IconCloud, IconTrash, IconWarn, Spinner} from "./ui.jsx";
import {GCP_KINDS, GCP_TYPES, GCP_REGIONS, estimateGcp} from "./gcp.js";
import {money, api} from "./aws.js";
import {JobPanel, Ready} from "./aws-view.jsx";
import {FULL, fmt} from "./resources.js";
import {SecurityNote} from "./security.jsx";
import {setLiveCloudSecrets, takePendingCloudSecrets} from "./config-file.js";
import {cloudStart, cloudPatch, NAME_RE, GCP_PROJECT_RE, keyEmail} from "./defaults.js";
import {SaveAsDefault} from "./config-view.jsx";
import {CloudStatus, ensureCloud} from "./desktop-view.jsx";
import {AutoInstallOptions, IpNotice, FindEnvs, useAuto, loadAuto, autoStarted, autoReady, autoHost, rememberEnv, envDeleted} from "./auto-install.jsx";

const load = () => { try { return JSON.parse(localStorage.getItem("dxi-gcp") || "{}"); } catch { return {}; } };
const save = v => { try { localStorage.setItem("dxi-gcp", JSON.stringify(v)); } catch { /* */ } };
const PROJECT_RE = GCP_PROJECT_RE;   // the checks are shared with the defaults (#83, src/defaults.js)
const KIND = {vm: "gcp-vm", gke: "gke"};
const EUR = (v, lang) => money(v, lang, "EUR");
// a project number is not a secret, but it is not shown in full either (screenshots, screen sharing)
const short = id => id ? `${String(id).slice(0, 2)}…${String(id).slice(-2)}` : "";
// the service account of a pasted key, or "" when it is not one

export function EnvGcp({t, lang, form, set, go, back, info, defaults, saveAsDefault}){
  const saved = load(), init = cloudStart("gcp", saved, defaults);   // the defaults of the Configuration dialog (#83)
  const [kind, setKind] = useState(KIND[form.gcpKind] || "gcp-vm");
  const cliAllowed = !!info?.gcpCli;
  // credentials: only in memory; an imported configuration (#66) may hand some in, and the export may read them
  const [creds, setCreds] = useState(() => { const c = {mode: cliAllowed ? "cli" : "key", key: init.key, projectId: init.projectId, ...takePendingCloudSecrets("gcp")}; return c.mode === "cli" && !cliAllowed ? {...c, mode: "key"} : c; });
  useEffect(() => { setLiveCloudSecrets("gcp", creds); }, [creds]);
  const [who, setWho] = useState(null), [checking, setChecking] = useState(false), [checkErr, setCheckErr] = useState("");
  const [p, setP] = useState(() => ({name: init.name, ...GCP_KINDS[kind].defaults, region: init.region, allowedCidr: ""}));
  const [accept, setAccept] = useState(false);
  const [job, setJob] = useState(null);
  const [env, setEnv] = useState(saved.env || null);
  const [showLog, setShowLog] = useState(false);
  const [manage, setManage] = useState(false), [delName, setDelName] = useState(""), [delKind, setDelKind] = useState("gcp-vm");
  const es = useRef(null);
  const [auto] = useAuto();   // the automatic DX installation (#96)
  // in the desktop app the cloud functions start on demand, when Check is clicked (#82): the form is shown before
  const lazy = !!(info && info.desktop && info.gcp === false);
  const noServer = !lazy && (info === false || (info && info.gcp === false));
  const live = !!(info && info.gcp);

  useEffect(() => { if (cliAllowed) setCreds(c => c.mode === "key" && !c.key ? {...c, mode: "cli"} : c); }, [cliAllowed]);
  useEffect(() => { setP(x => ({...GCP_KINDS[kind].defaults, name: x.name, region: x.region, allowedCidr: x.allowedCidr})); setAccept(false); set({gcpKind: kind === "gke" ? "gke" : "vm"}); }, [kind]);
  useEffect(() => { if (live) api("/api/myip").then(r => r.ip && setP(x => x.allowedCidr ? x : {...x, allowedCidr: r.ip + "/32"})).catch(() => {}); }, [live]);
  useEffect(() => { save({projectId: creds.projectId, region: p.region, name: p.name, env, jobId: job?.id}); }, [creds.projectId, p.region, p.name, env, job?.id]);
  useEffect(() => {   // after a reload, follow a job that is still running
    if (saved.jobId && live) api(`/api/jobs/${saved.jobId}`).then(j => { setJob(j); if (j.status === "running") follow(j.id);
      else if (j.status === "done" && j.action === "create" && j.result && !saved.env) applyEnv(j); }).catch(() => {});   // finished while the wizard went on (#96)
    return () => es.current?.close();
  }, []);

  function follow(id){
    es.current?.close();
    const src = new EventSource(`/api/jobs/${id}/events`);
    es.current = src;
    setJob(j => ({...j, steps: [], lines: []}));
    src.addEventListener("step", e => setJob(j => ({...j, steps: [...(j.steps || []), JSON.parse(e.data)]})));
    src.addEventListener("line", e => setJob(j => ({...j, lines: [...(j.lines || []).slice(-800), JSON.parse(e.data)]})));
    src.addEventListener("ip", e => setJob(j => ({...j, ip: JSON.parse(e.data)})));
    src.addEventListener("end", e => {
      const fin = JSON.parse(e.data); src.close();
      setJob(j => ({...j, ...fin}));
      if (fin.status === "done" && fin.action === "create" && fin.result) applyEnv(fin);
      if (fin.status === "done" && fin.action === "destroy") { setEnv(v => v && v.name === fin.name ? null : v); envDeleted("gcp", fin.name); }
    });
    src.onerror = () => { /* the browser retries by itself */ };
  }
  function applyEnv(fin){
    const r = fin.result;
    setEnv({...r, jobId: fin.id, files: fin.files});
    set({envSource: "gcp", gcpKind: r.type === "gke" ? "gke" : "vm", platform: r.platform, DX_HOST: autoHost(loadAuto(), r.dxHost), INGRESS_KIND: "traefik",
         SC_RWO: r.scRwo, SC_RWX: r.scRwx, envConfirmed: true});
    rememberEnv({cloud: "gcp", kind: r.type, name: r.name, region: r.region, project: r.project});
  }

  async function check(){
    setChecking(true); setCheckErr(""); setWho(null);
    try { if (info && info.desktop) await ensureCloud(); setWho(await api("/api/gcp/check", {method: "POST", body: {creds, region: p.region}})); }
    catch (e) { if (!e.cloud) setCheckErr(e.message); } finally { setChecking(false); }
  }
  async function start(action, k = kind, name = p.name, region){
    const params = action === "create" ? p : {name, region: region || (action === "destroy" && env?.name === name ? env.region : p.region)};
    try {
      const j = await api("/api/jobs", {method: "POST", body: {kind: k, action, params, creds}});
      setJob(j); setShowLog(false); follow(j.id);
      if (action === "create" && loadAuto().on) {   // the rest of the wizard can go on while it is created (#96)
        autoStarted("gcp", j, k);
        set({envSource: "gcp", gcpKind: k === "gke" ? "gke" : "vm", platform: "kubernetes", INGRESS_KIND: "traefik", SC_RWO: "dx-deploy-rwo", SC_RWX: "dx-deploy-rwx",
             ...(loadAuto().hostMode === "own" ? {DX_HOST: loadAuto().host} : {}), envConfirmed: true});
      }
    } catch (e) { setJob({status: "failed", action, error: e.message, steps: [], lines: []}); }
  }
  const cancel = () => job?.id && api(`/api/jobs/${job.id}/cancel`, {method: "POST"}).catch(() => {});
  const askDelete = (k, name, region) => { const v = window.prompt(t.confirmDelete(name)); if (v === name) start("destroy", k, name, region); };
  function loadKeyFile(e){
    const f = e.target.files?.[0]; e.target.value = "";
    if (f && f.size < 16384) f.text().then(text => setC({key: text.trim()}));
  }

  const running = job?.status === "running";
  const est = estimateGcp(kind, p);
  const credsOk = !!who;
  const email = keyEmail(creds.key);
  const keyOk = creds.mode === "cli" || !!email;
  const canCheck = keyOk && PROJECT_RE.test(creds.projectId) && !checking;
  const gkeOk = kind !== "gke" || !who || who.gke;
  const canCreate = credsOk && gkeOk && NAME_RE.test(p.name) && (kind !== "gke" || p.name.length <= 27) && accept && !running && autoReady(auto);
  const kinds = [["gcp-vm", t.kGcpVm, t.kGcpVmT, <IconServer key="1" />], ["gke", t.kGke, t.kGkeT, <IconCloud key="2" />]];
  const setC = patch => { setCreds(c => ({...c, ...patch})); setWho(null); };
  // free vCPU: the quota of the region and the quota of the whole project (CPUS_ALL_REGIONS), whichever is lower
  const quota = (() => { const r = who?.quota?.cpus, g = who?.quota?.cpusAll; if (!r) return null; return g && g[1] - g[0] < r[1] - r[0] ? g : r; })();

  const credsCard = (
    <Card className="space-y-4">
      <H2>{t.gcpCreds}</H2>
      <p className="text-xs text-slate-500">{t.gcpCredsHint}</p>
      <SecurityNote t={t} lang={lang} kind="gcp" />
      {cliAllowed && <Segmented value={creds.mode} onChange={v => setC({mode: v})} options={[["key", t.gcpKey], ["cli", t.gcpCli]]} />}
      {creds.mode === "cli" ? <p className="text-xs text-slate-600 dark:text-slate-400">{t.gcpCliHow}</p> : <>
        <Field label={t.gcpKeyJson} hint={email ? `${t.gcpKeyOf} ${email}` : t.gcpKeyHint}>
          <Textarea mono className="min-h-24 text-xs [-webkit-text-security:disc]" value={creds.key} onChange={e => setC({key: e.target.value.trim()})} placeholder='{"type": "service_account", ...}' />
        </Field>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300">
          <input type="file" accept=".json,application/json" className="hidden" onChange={loadKeyFile} />{t.gcpKeyFile}
        </label>
        {creds.key && !email && <Callout tone="error">{t.gcpKeyBad}</Callout>}
      </>}
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
        <Field label={t.gcpProject} hint={t.gcpProjectHint}><Input mono value={creds.projectId} onChange={e => setC({projectId: e.target.value.trim().toLowerCase()})} placeholder="my-project-123456" /></Field>
        <Button variant="secondary" onClick={check} disabled={!canCheck}>{checking ? <><Spinner />{t.checking}</> : t.check}</Button>
      </div>
      {checkErr && <Callout tone="error">{checkErr}</Callout>}
      {who && <Callout tone="ok"><b>{t.gcpProjectName}:</b> {who.project} <span className="font-mono text-xs">({who.projectId} · {short(who.projectNumber)})</span><br />
        {quota && <span className="text-xs">{t.gcpQuota(who.region, quota[1] - quota[0])}<br /></span>}
        {!who.gke && <span className="text-xs">{t.gcpNoGke}<br /></span>}
        <span className="break-all text-xs">{who.account}</span></Callout>}
      <SaveAsDefault t={t} defaults={defaults} onSave={saveAsDefault} patch={cloudPatch("gcp", {region: p.region, name: p.name, ...(creds.mode === "cli" ? {projectId: creds.projectId} : creds)})} />
    </Card>
  );

  return (
    <div>
      <Title>{t.gcpTitle}</Title>
      <Callout tone="warn" title={<span className="flex items-center gap-2"><IconWarn className="h-4 w-4" />{t.gcpWarnT}</span>} className="mb-6">{t.gcpWarn}</Callout>

      <div className="grid gap-5 lg:grid-cols-2">
        {kinds.map(([k, title, text, icon]) => {
          const e = estimateGcp(k, k === kind ? p : GCP_KINDS[k].defaults);
          return (
            <Choice key={k} selected={kind === k} onClick={() => !running && setKind(k)} icon={icon} title={title} badge={k === "gcp-vm" ? t.recommended : null}>
              {text}
              <span className="mt-4 block w-full rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
                <span className="flex items-baseline gap-1"><span className="text-2xl font-bold text-slate-900 dark:text-white">{EUR(e.hour, lang)}</span><span className="text-xs text-slate-500">{t.perHour}</span></span>
                <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500"><span>≈ {EUR(e.day, lang)}{t.perDay}</span><span>≈ {EUR(e.month, lang)}{t.perMonth}</span></span>
                <span className="mt-1 block text-xs text-slate-500">{t.created} {GCP_KINDS[k].minutes} {t.minutes}</span>
              </span>
            </Choice>
          );
        })}
      </div>

      {info && info.desktop && <CloudStatus lang={lang} />}
      {noServer ? (
        <Card className="mt-5">
          <Callout tone="info">{t.gcpNoBackend}</Callout>
          <Code {...{copyLabel: t.copy, copiedLabel: t.copied}}>{`git clone https://github.com/europesip/hcl-dx-compose-installer.git && cd hcl-dx-compose-installer/server/gcp\ngcloud auth login\nNAME=${p.name} GCP_PROJECT=${creds.projectId || "<project id>"} REGION=${p.region} ./${kind === "gke" ? "gke" : "vm"}-create.sh\nNAME=${p.name} GCP_PROJECT=${creds.projectId || "<project id>"} REGION=${p.region} ./${kind === "gke" ? "gke" : "vm"}-destroy.sh   # ${lang === "es" ? "al terminar" : "when you finish"}`}</Code>
        </Card>
      ) : env && !running ? (
        <>
          <Ready t={t} lang={lang} env={env} onDelete={() => askDelete(env.type, env.name)} job={job} canDelete={credsOk} cloud="gcp" />
          {!credsOk && <div className="mt-5 max-w-xl">{credsCard}</div>}
        </>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {credsCard}
          <Card className="space-y-4">
            <H2>{t.params}</H2>
            <Field label={t.envName} hint={kind === "gke" ? t.gcpNameHintGke : t.gcpNameHint}><Input mono value={p.name} onChange={e => setP({...p, name: e.target.value.toLowerCase()})} /></Field>
            <Field label={t.region}>
              <Select value={p.region} onChange={e => { setP({...p, region: e.target.value}); setWho(null); }}>
                {Object.entries(GCP_REGIONS).map(([r, city]) => <option key={r} value={r}>{r} · {city}</option>)}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label={kind === "gcp-vm" ? t.gcpMachine : t.nodeType}>
                <Select value={p.instanceType} onChange={e => setP({...p, instanceType: e.target.value})}>
                  {Object.entries(GCP_TYPES).map(([k, [c, m]]) => <option key={k} value={k}>{k} · {c} vCPU · {m} GB</option>)}
                </Select>
              </Field>
              {kind === "gcp-vm"
                ? <Field label={t.diskGb}><Input mono value={p.diskGb} onChange={e => setP({...p, diskGb: e.target.value.replace(/\D/g, "")})} /></Field>
                : <Field label={t.nodes}><Select value={p.nodes} onChange={e => setP({...p, nodes: Number(e.target.value)})}>{[2, 3, 4].map(n => <option key={n}>{n}</option>)}</Select></Field>}
            </div>
            {kind === "gke" && who && !who.gke && <Callout tone="warn">{t.gcpNoGke}</Callout>}
            <Field label={kind === "gcp-vm" ? t.allowedCidr : t.azApiAllowed} hint={kind === "gcp-vm" ? t.allowedHint : t.azApiAllowedHint}><Input mono value={p.allowedCidr} onChange={e => setP({...p, allowedCidr: e.target.value.trim()})} placeholder="203.0.113.10/32" /></Field>
            <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-navy-950">
              {est.lines.map(([l, v]) => <div key={l} className="flex justify-between gap-3 py-0.5 text-slate-600 dark:text-slate-400"><span>{l}</span><span className="font-mono">{EUR(v, lang)}{t.perHour}</span></div>)}
              <div className="mt-1 grid grid-cols-3 gap-2 border-t border-slate-200 pt-1.5 font-semibold text-slate-900 dark:border-navy-800 dark:text-white">
                <span>{EUR(est.hour, lang)}{t.perHour}</span><span className="text-center">≈ {EUR(est.day, lang)}{t.perDay}</span><span className="text-right">≈ {EUR(est.month, lang)}{t.perMonth}</span>
              </div>
            </div>
            {(() => {   // capacity of the chosen machines against the biggest installation (every stage and extra), and the quota
              const ty = GCP_TYPES[p.instanceType] || [0, 0], n = kind === "gcp-vm" ? 1 : Number(p.nodes || 2);
              const cap = [ty[0] * n, ty[1] * n], need = FULL.free, ok = cap[0] >= need[0] && cap[1] >= need[1];
              const free = quota ? quota[1] - quota[0] : Infinity;
              return <>
                <Callout tone={ok ? "info" : "warn"}>{(ok ? t.awsCapOk : t.awsCapLow)(`${cap[0]} vCPU · ${cap[1]} GB`, fmt(need, lang))}</Callout>
                {cap[0] > free && <Callout tone="warn">{t.gcpQuotaLow(cap[0], free)}</Callout>}
              </>;
            })()}
            <AutoInstallOptions lang={lang} kind={kind} />
            <Check checked={accept} onChange={setAccept}>{t.gcpAcceptCost}</Check>
            <Button onClick={() => start("create")} disabled={!canCreate} className="w-full">{running && job?.action === "create" ? <><Spinner />{t.creating}</> : t.create}</Button>
          </Card>
        </div>
      )}

      {job && (job.status !== "done" || job.action === "destroy") && (
        <JobPanel t={t} job={job} kind={job.kind || kind} showLog={showLog} setShowLog={setShowLog} cancel={cancel} />
      )}
      <IpNotice lang={lang} job={job} />

      {!noServer && !running && (
        <div className="mt-6">
          <button type="button" onClick={() => setManage(!manage)} className="text-sm font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">{manage ? "▾" : "▸"} {t.alreadyHave}</button>
          {manage && (
            <Card className="mt-3 rise">
              <p className="mb-3 text-xs text-slate-500">{t.gcpDeleteHint(p.region)}</p>
              <div className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_auto]">
                <Field label={lang === "es" ? "Tipo" : "Type"}><Select value={delKind} onChange={e => setDelKind(e.target.value)}><option value="gcp-vm">VM (k3s)</option><option value="gke">GKE</option></Select></Field>
                <Field label={t.envName}><Input mono value={delName} onChange={e => setDelName(e.target.value.toLowerCase())} placeholder="dx-compose-poc" /></Field>
                <Button variant="danger" disabled={!credsOk || !NAME_RE.test(delName)} onClick={() => askDelete(delKind, delName)}><IconTrash className="h-4 w-4" />{t.deleteExisting}</Button>
              </div>
              <FindEnvs lang={lang} cloud="gcp" kind="gcp-vm" creds={creds} params={{region: p.region}} canList={credsOk} onDelete={askDelete} />
            </Card>
          )}
        </div>
      )}

      <Nav t={t} back={back} next={() => go("deploy")} nextDisabled={running ? !(auto.on && job?.action === "create" && auto.envJob === job?.id) : !env} />
    </div>
  );
}
