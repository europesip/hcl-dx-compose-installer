// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// OVHcloud: estimate, credentials (API keys of an application, or the ovh.conf of the installer when it allows it),
// create the environment in a Public Cloud project (the installer server runs server/ovh/*.sh and streams their
// output), use it and delete it. The same flow as the AWS and Azure pages, whose job panel and result card it reuses.
import {useEffect, useRef, useState} from "react";
import {Nav, Card, Title, H2, Choice, Button, Field, Input, Secret, Select, Check, Callout, Code, Segmented, Badge, EuFlag,
        IconServer, IconCloud, IconTrash, IconWarn, Spinner} from "./ui.jsx";
import {OVH_KINDS, OVH_FLAVORS, OVH_REGIONS, estimateOvh} from "./ovh.js";
import {money, api} from "./aws.js";
import {JobPanel, Ready} from "./aws-view.jsx";
import {FULL, fmt} from "./resources.js";
import {SecurityNote} from "./security.jsx";
import {setLiveCloudSecrets, takePendingCloudSecrets} from "./config-file.js";
import {cloudStart, cloudPatch, NAME_RE, OVH_KEY_RE, OVH_PROJECT_RE} from "./defaults.js";
import {SaveAsDefault} from "./config-view.jsx";
import {CloudStatus, ensureCloud} from "./desktop-view.jsx";
import {AutoInstallOptions, IpNotice, FindEnvs, useAuto, loadAuto, autoStarted, autoReady, autoHost, rememberEnv, envDeleted} from "./auto-install.jsx";

const load = () => { try { return JSON.parse(localStorage.getItem("dxi-ovh") || "{}"); } catch { return {}; } };
const save = v => { try { localStorage.setItem("dxi-ovh", JSON.stringify(v)); } catch { /* */ } };
const KEY_RE = OVH_KEY_RE, PROJECT_RE = OVH_PROJECT_RE;   // the checks are shared with the defaults (#83, src/defaults.js)
const KIND = {instance: "ovh-instance", mks: "mks"};
const EUR = (v, lang) => money(v, lang, "EUR");
// a project id is not a secret, but it is not shown in full either (screenshots, screen sharing)
const short = id => id ? `${id.slice(0, 4)}…${id.slice(-4)}` : "";

export function EnvOvh({t, lang, form, set, go, back, info, defaults, saveAsDefault}){
  const saved = load(), init = cloudStart("ovh", saved, defaults);   // the defaults of the Configuration dialog (#83)
  const [kind, setKind] = useState(KIND[form.ovhKind] || "ovh-instance");
  const confAllowed = !!info?.ovhConf;
  // credentials: only in memory; an imported configuration (#66) may hand some in, and the export may read them
  const [creds, setCreds] = useState(() => { const c = {mode: confAllowed ? "conf" : "keys", endpoint: init.endpoint, applicationKey: init.applicationKey, applicationSecret: init.applicationSecret, consumerKey: init.consumerKey, projectId: init.projectId, ...takePendingCloudSecrets("ovh")}; return c.mode === "conf" && !confAllowed ? {...c, mode: "keys"} : c; });
  useEffect(() => { setLiveCloudSecrets("ovh", creds); }, [creds]);
  const [who, setWho] = useState(null), [checking, setChecking] = useState(false), [checkErr, setCheckErr] = useState("");
  const [p, setP] = useState(() => ({name: init.name, ...OVH_KINDS[kind].defaults, region: init.region, allowedCidr: ""}));
  const [accept, setAccept] = useState(false);
  const [job, setJob] = useState(null);
  const [env, setEnv] = useState(saved.env || null);
  const [showLog, setShowLog] = useState(false);
  const [manage, setManage] = useState(false), [delName, setDelName] = useState(""), [delKind, setDelKind] = useState("ovh-instance");
  const es = useRef(null);
  const [auto] = useAuto();   // the automatic DX installation (#96)
  // in the desktop app the cloud functions start on demand, when Check is clicked (#82): the form is shown before
  const lazy = !!(info && info.desktop && info.ovh === false);
  const noServer = !lazy && (info === false || (info && info.ovh === false));
  const live = !!(info && info.ovh);

  useEffect(() => { if (confAllowed) setCreds(c => c.mode === "keys" && !c.applicationKey ? {...c, mode: "conf"} : c); }, [confAllowed]);
  useEffect(() => { setP(x => ({...OVH_KINDS[kind].defaults, name: x.name, region: x.region, allowedCidr: x.allowedCidr})); setAccept(false); set({ovhKind: kind === "mks" ? "mks" : "instance"}); }, [kind]);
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
      if (fin.status === "done" && fin.action === "destroy") { setEnv(v => v && v.name === fin.name ? null : v); envDeleted("ovh", fin.name); }
    });
    src.onerror = () => { /* the browser retries by itself */ };
  }
  function applyEnv(fin){
    const r = fin.result;
    setEnv({...r, jobId: fin.id, files: fin.files});
    set({envSource: "ovh", ovhKind: r.type === "mks" ? "mks" : "instance", platform: r.platform, DX_HOST: autoHost(loadAuto(), r.dxHost), INGRESS_KIND: "traefik",
         SC_RWO: r.scRwo, SC_RWX: r.scRwx, envConfirmed: true});
    rememberEnv({cloud: "ovh", kind: r.type, name: r.name, region: r.region, resourceGroup: r.resourceGroup});
  }

  async function check(){
    setChecking(true); setCheckErr(""); setWho(null);
    try { if (info && info.desktop) await ensureCloud(); setWho(await api("/api/ovh/check", {method: "POST", body: {creds}})); }
    catch (e) { if (!e.cloud) setCheckErr(e.message); } finally { setChecking(false); }
  }
  async function start(action, k = kind, name = p.name){
    const params = action === "create" ? p : {name, region: action === "destroy" && env?.name === name ? env.region : p.region};
    try {
      const j = await api("/api/jobs", {method: "POST", body: {kind: k, action, params, creds}});
      setJob(j); setShowLog(false); follow(j.id);
      if (action === "create" && loadAuto().on) {   // the rest of the wizard can go on while it is created (#96)
        autoStarted("ovh", j, k);
        set({envSource: "ovh", ovhKind: k === "mks" ? "mks" : "instance", platform: "kubernetes", INGRESS_KIND: "traefik", SC_RWO: "dx-deploy-rwo", SC_RWX: "dx-deploy-rwx",
             ...(loadAuto().hostMode === "own" && k !== "rosa" ? {DX_HOST: loadAuto().host} : {}), envConfirmed: true});
      }
    } catch (e) { setJob({status: "failed", action, error: e.message, steps: [], lines: []}); }
  }
  const cancel = () => job?.id && api(`/api/jobs/${job.id}/cancel`, {method: "POST"}).catch(() => {});
  const askDelete = (k, name) => { const v = window.prompt(t.confirmDelete(name)); if (v === name) start("destroy", k, name); };

  const running = job?.status === "running";
  const est = estimateOvh(kind, p);
  const credsOk = !!who;
  const keysOk = creds.mode === "conf" || (KEY_RE.test(creds.applicationKey) && KEY_RE.test(creds.applicationSecret) && KEY_RE.test(creds.consumerKey));
  const canCheck = keysOk && PROJECT_RE.test(creds.projectId) && !checking;
  // the regions of the project (after Check) that also have MKS when MKS is chosen; the known European ones before
  const regions = who ? Object.keys(OVH_REGIONS).filter(r => who.regions.includes(r) && (kind !== "mks" || who.mksRegions.includes(r))) : Object.keys(OVH_REGIONS);
  const regionOk = regions.includes(p.region);
  const canCreate = credsOk && regionOk && NAME_RE.test(p.name) && accept && !running && autoReady(auto);
  const kinds = [["ovh-instance", t.kOvhInst, t.kOvhInstT, <IconServer key="1" />], ["mks", t.kMks, t.kMksT, <IconCloud key="2" />]];
  const setC = patch => { setCreds({...creds, ...patch}); setWho(null); };

  const credsCard = (
    <Card className="space-y-4">
      <H2>{t.ovhCreds}</H2>
      <p className="text-xs text-slate-500">{t.ovhCredsHint}</p>
      <SecurityNote t={t} lang={lang} kind="ovh" />
      {confAllowed && <Segmented value={creds.mode} onChange={v => setC({mode: v})} options={[["keys", t.ovhKeys], ["conf", t.ovhConf]]} />}
      {creds.mode === "conf" ? <p className="text-xs text-slate-600 dark:text-slate-400">{t.ovhConfHow}</p> : <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.ovhAppKey}><Input mono value={creds.applicationKey} onChange={e => setC({applicationKey: e.target.value.trim()})} autoComplete="off" /></Field>
          <Field label={t.ovhEndpoint}><Select value={creds.endpoint} onChange={e => setC({endpoint: e.target.value})}><option value="ovh-eu">OVHcloud Europe (ovh-eu)</option><option value="ovh-ca">OVHcloud Canada (ovh-ca)</option><option value="ovh-us">OVHcloud US (ovh-us)</option></Select></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.ovhAppSecret}><Secret value={creds.applicationSecret} onChange={e => setC({applicationSecret: e.target.value.trim()})} /></Field>
          <Field label={t.ovhConsumerKey}><Secret value={creds.consumerKey} onChange={e => setC({consumerKey: e.target.value.trim()})} /></Field>
        </div>
      </>}
      <div className="flex items-end gap-3">
        <Field label={t.ovhProject} hint={t.ovhProjectHint} className="flex-1"><Secret value={creds.projectId} onChange={e => setC({projectId: e.target.value.trim().toLowerCase()})} placeholder="0123456789abcdef0123456789abcdef" /></Field>
        <Button variant="secondary" onClick={check} disabled={!canCheck}>{checking ? <><Spinner />{t.checking}</> : t.check}</Button>
      </div>
      {checkErr && <Callout tone="error">{checkErr}</Callout>}
      {who && <Callout tone="ok"><b>{t.ovhProjectName}:</b> {who.project || "—"} <span className="font-mono text-xs">({short(who.projectId)})</span><br />
        <span className="text-xs">{t.ovhRegionsOk(regions.length)}</span></Callout>}
      <SaveAsDefault t={t} defaults={defaults} onSave={saveAsDefault} patch={cloudPatch("ovh", {region: p.region, name: p.name, ...(creds.mode === "conf" ? {projectId: creds.projectId} : creds)})} />
    </Card>
  );

  return (
    <div>
      <Title>{t.ovhTitle}</Title>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-400" title={t.ovhSovT}><Badge tone="blue"><EuFlag className="mr-1.5 h-3 w-[1.125rem]" />{t.ovhSovBadge}</Badge><span>{t.ovhSovT}</span></div>
      <Callout tone="warn" title={<span className="flex items-center gap-2"><IconWarn className="h-4 w-4" />{t.ovhWarnT}</span>} className="mb-6">{t.ovhWarn}</Callout>

      <div className="grid gap-5 lg:grid-cols-2">
        {kinds.map(([k, title, text, icon]) => {
          const e = estimateOvh(k, k === kind ? p : OVH_KINDS[k].defaults);
          return (
            <Choice key={k} selected={kind === k} onClick={() => !running && setKind(k)} icon={icon} title={title} badge={k === "ovh-instance" ? t.recommended : null}>
              {text}
              <span className="mt-4 block w-full rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
                <span className="flex items-baseline gap-1"><span className="text-2xl font-bold text-slate-900 dark:text-white">{EUR(e.hour, lang)}</span><span className="text-xs text-slate-500">{t.perHour}</span></span>
                <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500"><span>≈ {EUR(e.day, lang)}{t.perDay}</span><span>≈ {EUR(e.month, lang)}{t.perMonth}</span></span>
                <span className="mt-1 block text-xs text-slate-500">{t.created} {OVH_KINDS[k].minutes} {t.minutes}</span>
              </span>
            </Choice>
          );
        })}
      </div>

      {info && info.desktop && <CloudStatus lang={lang} />}
      {noServer ? (
        <Card className="mt-5">
          <Callout tone="info">{t.ovhNoBackend}</Callout>
          <Code {...{copyLabel: t.copy, copiedLabel: t.copied}}>{`git clone https://github.com/europesip/hcl-dx-compose-installer.git && cd hcl-dx-compose-installer/server/ovh\n# ~/.ovh.conf (application key, secret and consumer key)\nNAME=${p.name} OVH_PROJECT_ID=<project id> REGION=${p.region} ./${kind === "mks" ? "mks" : "instance"}-create.sh\nNAME=${p.name} OVH_PROJECT_ID=<project id> REGION=${p.region} ./${kind === "mks" ? "mks" : "instance"}-destroy.sh   # ${lang === "es" ? "al terminar" : "when you finish"}`}</Code>
        </Card>
      ) : env && !running ? (
        <>
          <Ready t={t} lang={lang} env={env} onDelete={() => askDelete(env.type, env.name)} job={job} canDelete={credsOk} cloud="ovh" />
          {!credsOk && <div className="mt-5 max-w-xl">{credsCard}</div>}
        </>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {credsCard}
          <Card className="space-y-4">
            <H2>{t.params}</H2>
            <Field label={t.envName} hint={t.ovhNameHint}><Input mono value={p.name} onChange={e => setP({...p, name: e.target.value.toLowerCase()})} /></Field>
            <div className={kind === "mks" ? "grid gap-4 sm:grid-cols-3" : "grid gap-4 sm:grid-cols-2"}>
              <Field label={t.region}>
                <Select value={p.region} onChange={e => setP({...p, region: e.target.value})}>
                  {regions.map(r => <option key={r} value={r}>{r} · {OVH_REGIONS[r]}</option>)}
                  {!regionOk && <option value={p.region}>{p.region}</option>}
                </Select>
              </Field>
              <Field label={kind === "ovh-instance" ? t.ovhFlavor : t.nodeType}>
                <Select value={p.instanceType} onChange={e => setP({...p, instanceType: e.target.value})}>
                  {Object.entries(OVH_FLAVORS).map(([k, [c, m]]) => <option key={k} value={k}>{k} · {c} vCPU · {m} GB</option>)}
                </Select>
              </Field>
              {kind === "mks" && <Field label={t.nodes}><Select value={p.nodes} onChange={e => setP({...p, nodes: Number(e.target.value)})}>{[2, 3, 4].map(n => <option key={n}>{n}</option>)}</Select></Field>}
            </div>
            {!regionOk && who && <Callout tone="warn">{t.ovhRegionNo(p.region)}</Callout>}
            <Field label={kind === "ovh-instance" ? t.allowedCidr : t.azApiAllowed} hint={kind === "ovh-instance" ? t.allowedHint : t.azApiAllowedHint}><Input mono value={p.allowedCidr} onChange={e => setP({...p, allowedCidr: e.target.value.trim()})} placeholder="203.0.113.10/32" /></Field>
            <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-navy-950">
              {est.lines.map(([l, v]) => <div key={l} className="flex justify-between gap-3 py-0.5 text-slate-600 dark:text-slate-400"><span>{l}</span><span className="font-mono">{EUR(v, lang)}{t.perHour}</span></div>)}
              <div className="mt-1 grid grid-cols-3 gap-2 border-t border-slate-200 pt-1.5 font-semibold text-slate-900 dark:border-navy-800 dark:text-white">
                <span>{EUR(est.hour, lang)}{t.perHour}</span><span className="text-center">≈ {EUR(est.day, lang)}{t.perDay}</span><span className="text-right">≈ {EUR(est.month, lang)}{t.perMonth}</span>
              </div>
            </div>
            {(() => {   // capacity of the chosen machines against the biggest installation (every stage and extra)
              const ty = OVH_FLAVORS[p.instanceType] || [0, 0], n = kind === "ovh-instance" ? 1 : Number(p.nodes || 2);
              const cap = [ty[0] * n, ty[1] * n], need = FULL.free, ok = cap[0] >= need[0] && cap[1] >= need[1];
              return <Callout tone={ok ? "info" : "warn"}>{(ok ? t.awsCapOk : t.awsCapLow)(`${cap[0]} vCPU · ${cap[1]} GB`, fmt(need, lang))}</Callout>;
            })()}
            <AutoInstallOptions lang={lang} kind={kind} />
            <Check checked={accept} onChange={setAccept}>{t.ovhAcceptCost}</Check>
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
              <p className="mb-3 text-xs text-slate-500">{t.ovhDeleteHint(p.region)}</p>
              <div className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_auto]">
                <Field label={lang === "es" ? "Tipo" : "Type"}><Select value={delKind} onChange={e => setDelKind(e.target.value)}><option value="ovh-instance">{lang === "es" ? "Instancia (k3s)" : "Instance (k3s)"}</option><option value="mks">MKS</option></Select></Field>
                <Field label={t.envName}><Input mono value={delName} onChange={e => setDelName(e.target.value.toLowerCase())} placeholder="dx-compose-poc" /></Field>
                <Button variant="danger" disabled={!credsOk || !NAME_RE.test(delName)} onClick={() => askDelete(delKind, delName)}><IconTrash className="h-4 w-4" />{t.deleteExisting}</Button>
              </div>
              <FindEnvs lang={lang} cloud="ovh" kind="ovh-instance" creds={creds} params={{region: p.region}} canList={credsOk} onDelete={askDelete} />
            </Card>
          )}
        </div>
      )}

      <Nav t={t} back={back} next={() => go("deploy")} nextDisabled={running ? !(auto.on && job?.action === "create" && auto.envJob === job?.id) : !env} />
    </div>
  );
}
