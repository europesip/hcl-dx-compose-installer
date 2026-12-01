// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Azure: estimate, sign-in (a service principal, or the Azure CLI login of the installer when it allows it), create
// the environment in a resource group (the installer server runs server/azure/*.sh and streams their output), use it
// and delete it. The same flow as the AWS page (aws-view.jsx), whose job panel and result card it reuses.
import {useEffect, useRef, useState} from "react";
import {Nav, Card, Title, H2, Choice, Button, Field, Input, Secret, Select, Check, Callout, Code, Segmented,
        IconServer, IconCloud, IconTrash, IconWarn, Spinner} from "./ui.jsx";
import {AZURE_KINDS, AZ_SIZES, estimateAzure} from "./azure.js";
import {money, api} from "./aws.js";
import {JobPanel, Ready} from "./aws-view.jsx";
import {FULL, fmt} from "./resources.js";
import {SecurityNote} from "./security.jsx";
import {setLiveCloudSecrets, takePendingCloudSecrets} from "./config-file.js";
import {cloudStart, cloudPatch, NAME_RE, GUID_RE} from "./defaults.js";
import {SaveAsDefault} from "./config-view.jsx";
import {CloudStatus, ensureCloud, AzurePrereqCard} from "./desktop-view.jsx";
import {AutoInstallOptions, IpNotice, FindEnvs, useAuto, loadAuto, autoStarted, autoReady, autoHost, rememberEnv, envDeleted} from "./auto-install.jsx";

const load = () => { try { return JSON.parse(localStorage.getItem("dxi-azure") || "{}"); } catch { return {}; } };
const save = v => { try { localStorage.setItem("dxi-azure", JSON.stringify(v)); } catch { /* */ } };
const GUID = GUID_RE;   // the checks are shared with the defaults (#83, src/defaults.js)
const RG_RE = /^[-\w.()]{0,89}[-\w()]$/;
const KIND = {vm: "azure-vm", aks: "aks"};
// a subscription id is not a secret, but it is not shown in full either (screenshots, screen sharing)
const short = id => id ? `${id.slice(0, 4)}…${id.slice(-4)}` : "";

export function EnvAzure({t, lang, form, set, go, back, info, defaults, saveAsDefault}){
  const saved = load(), init = cloudStart("azure", saved, defaults);   // the defaults of the Configuration dialog (#83)
  const [kind, setKind] = useState(KIND[form.azureKind] || "azure-vm");
  const cliAllowed = !!info?.azureCli;
  // credentials: only in memory; an imported configuration (#66) may hand some in, and the export may read them
  const [creds, setCreds] = useState(() => { const c = {mode: cliAllowed ? "cli" : "sp", tenantId: init.tenantId, clientId: init.clientId, clientSecret: init.clientSecret, subscriptionId: init.subscriptionId, ...takePendingCloudSecrets("azure")}; return c.mode === "cli" && !cliAllowed ? {...c, mode: "sp"} : c; });
  useEffect(() => { setLiveCloudSecrets("azure", creds); }, [creds]);
  const [rg, setRg] = useState(init.resourceGroup);
  const [who, setWho] = useState(null), [checking, setChecking] = useState(false), [checkErr, setCheckErr] = useState("");
  const [p, setP] = useState(() => ({name: init.name, ...AZURE_KINDS[kind].defaults, allowedCidr: ""}));
  const [accept, setAccept] = useState(false);
  const [job, setJob] = useState(null);
  const [env, setEnv] = useState(saved.env || null);
  const [showLog, setShowLog] = useState(false);
  const [manage, setManage] = useState(false), [delName, setDelName] = useState(""), [delKind, setDelKind] = useState("azure-vm");
  const es = useRef(null);
  const [auto] = useAuto();   // the automatic DX installation (#96)
  // in the desktop app the cloud functions start on demand, when Check is clicked (#82): the form is shown before
  const lazy = !!(info && info.desktop && info.azure === false);
  const noServer = !lazy && (info === false || (info && info.azure === false));
  const live = !!(info && info.azure);

  useEffect(() => { if (cliAllowed) setCreds(c => c.mode === "sp" && !c.clientId ? {...c, mode: "cli"} : c); }, [cliAllowed]);
  useEffect(() => { setP(x => ({...AZURE_KINDS[kind].defaults, name: x.name, allowedCidr: x.allowedCidr})); setAccept(false); set({azureKind: kind === "aks" ? "aks" : "vm"}); }, [kind]);
  useEffect(() => { if (live) api("/api/myip").then(r => r.ip && setP(x => x.allowedCidr ? x : {...x, allowedCidr: r.ip + "/32"})).catch(() => {}); }, [live]);
  useEffect(() => { save({resourceGroup: rg, name: p.name, env, jobId: job?.id}); }, [rg, p.name, env, job?.id]);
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
      if (fin.status === "done" && fin.action === "destroy") { setEnv(v => v && v.name === fin.name ? null : v); envDeleted("azure", fin.name); }
    });
    src.onerror = () => { /* the browser retries by itself */ };
  }
  function applyEnv(fin){
    const r = fin.result;
    setEnv({...r, jobId: fin.id, files: fin.files});
    set({envSource: "azure", azureKind: r.type === "aks" ? "aks" : "vm", platform: r.platform, DX_HOST: autoHost(loadAuto(), r.dxHost), INGRESS_KIND: "traefik",
         SC_RWO: r.scRwo, SC_RWX: r.scRwx, envConfirmed: true});
    rememberEnv({cloud: "azure", kind: r.type, name: r.name, region: r.region, resourceGroup: r.resourceGroup});
  }
  // the subscription that was checked is the one the jobs use
  const jobCreds = () => ({...creds, subscriptionId: creds.subscriptionId || who?.subscriptionId || ""});

  async function check(){
    setChecking(true); setCheckErr(""); setWho(null);
    try { if (info && info.desktop) await ensureCloud(); setWho(await api("/api/azure/check", {method: "POST", body: {creds, resourceGroup: rg}})); }
    catch (e) { if (!e.cloud) setCheckErr(e.message); } finally { setChecking(false); }
  }
  async function start(action, k = kind, name = p.name){
    const params = action === "create" ? {...p, resourceGroup: rg, region: who?.location || ""} : {name, resourceGroup: env?.resourceGroup || rg};
    try {
      const j = await api("/api/jobs", {method: "POST", body: {kind: k, action, params, creds: jobCreds()}});
      setJob(j); setShowLog(false); follow(j.id);
      if (action === "create" && loadAuto().on) {   // the rest of the wizard can go on while it is created (#96)
        autoStarted("azure", j, k);
        set({envSource: "azure", azureKind: k === "aks" ? "aks" : "vm", platform: "kubernetes", INGRESS_KIND: "traefik", SC_RWO: "dx-deploy-rwo", SC_RWX: "dx-deploy-rwx",
             ...(loadAuto().hostMode === "own" && k !== "rosa" ? {DX_HOST: loadAuto().host} : {}), envConfirmed: true});
      }
    } catch (e) { setJob({status: "failed", action, error: e.message, steps: [], lines: []}); }
  }
  const cancel = () => job?.id && api(`/api/jobs/${job.id}/cancel`, {method: "POST"}).catch(() => {});
  const askDelete = (k, name) => { const v = window.prompt(t.confirmDelete(name)); if (v === name) start("destroy", k, name); };

  const running = job?.status === "running";
  const est = estimateAzure(kind, p);
  const credsOk = !!who;
  const spOk = creds.mode === "cli" || (GUID.test(creds.tenantId) && GUID.test(creds.clientId) && creds.clientSecret.length >= 8 && (!creds.subscriptionId || GUID.test(creds.subscriptionId)));
  const canCheck = spOk && RG_RE.test(rg) && !checking;
  const canCreate = credsOk && NAME_RE.test(p.name) && accept && !running && autoReady(auto);
  const kinds = [["azure-vm", t.kAzVm, t.kAzVmT, <IconServer key="1" />], ["aks", t.kAks, t.kAksT, <IconCloud key="2" />]];
  const setC = patch => { setCreds({...creds, ...patch}); setWho(null); };

  const credsCard = (
    <Card className="space-y-4">
      <H2>{t.azCreds}</H2>
      <p className="text-xs text-slate-500">{t.azCredsHint}</p>
      <SecurityNote t={t} lang={lang} kind="azure" />
      {cliAllowed && <Segmented value={creds.mode} onChange={v => setC({mode: v})} options={[["sp", t.azSp], ["cli", t.azCli]]} />}
      {creds.mode === "cli" ? <p className="text-xs text-slate-600 dark:text-slate-400">{t.azCliHow}</p> : <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.azTenant}><Input mono value={creds.tenantId} onChange={e => setC({tenantId: e.target.value.trim()})} placeholder="00000000-0000-0000-0000-000000000000" /></Field>
          <Field label={t.azClientId}><Input mono value={creds.clientId} onChange={e => setC({clientId: e.target.value.trim()})} placeholder="00000000-0000-0000-0000-000000000000" /></Field>
        </div>
        <Field label={t.azClientSecret}><Secret value={creds.clientSecret} onChange={e => setC({clientSecret: e.target.value.trim()})} /></Field>
      </>}
      <Field label={`${t.azSubscription} (${t.optional})`} hint={t.azSubscriptionHint}><Input mono value={creds.subscriptionId} onChange={e => setC({subscriptionId: e.target.value.trim()})} placeholder="00000000-0000-0000-0000-000000000000" /></Field>
      <div className="flex items-end gap-3">
        <Field label={t.azRg} hint={t.azRgHint} className="flex-1"><Input mono value={rg} onChange={e => { setRg(e.target.value.trim()); setWho(null); }} placeholder="rg-dx-poc" /></Field>
        <Button variant="secondary" onClick={check} disabled={!canCheck}>{checking ? <><Spinner />{t.checking}</> : t.check}</Button>
      </div>
      {checkErr && <Callout tone="error">{checkErr}</Callout>}
      {who && <Callout tone="ok"><b>{t.azSubscription}:</b> {who.subscription} <span className="font-mono text-xs">({short(who.subscriptionId)})</span><br />
        <b>{t.azRg}:</b> <span className="font-mono">{who.resourceGroup}</span> · {who.location}<br /><span className="break-all text-xs">{who.user}</span></Callout>}
      <SaveAsDefault t={t} defaults={defaults} onSave={saveAsDefault} patch={cloudPatch("azure", {resourceGroup: rg, name: p.name, ...(creds.mode === "cli" ? {} : creds)})} />
    </Card>
  );

  return (
    <div>
      <Title>{t.azTitle}</Title>
      <Callout tone="warn" title={<span className="flex items-center gap-2"><IconWarn className="h-4 w-4" />{t.azWarnT}</span>} className="mb-6">{t.azWarn}</Callout>

      <div className="grid gap-5 lg:grid-cols-2">
        {kinds.map(([k, title, text, icon]) => {
          const e = estimateAzure(k, k === kind ? p : AZURE_KINDS[k].defaults);
          return (
            <Choice key={k} selected={kind === k} onClick={() => !running && setKind(k)} icon={icon} title={title} badge={k === "azure-vm" ? t.recommended : null}>
              {text}
              <span className="mt-4 block w-full rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
                <span className="flex items-baseline gap-1"><span className="text-2xl font-bold text-slate-900 dark:text-white">{money(e.hour, lang)}</span><span className="text-xs text-slate-500">{t.perHour}</span></span>
                <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500"><span>≈ {money(e.day, lang)}{t.perDay}</span><span>≈ {money(e.month, lang)}{t.perMonth}</span></span>
                <span className="mt-1 block text-xs text-slate-500">{t.created} {AZURE_KINDS[k].minutes} {t.minutes}</span>
              </span>
            </Choice>
          );
        })}
      </div>

      {info && info.desktop && <CloudStatus lang={lang} />}
      {info && info.desktop && <AzurePrereqCard lang={lang} />}

      {noServer ? (
        <Card className="mt-5">
          <Callout tone="info">{t.azNoBackend}</Callout>
          <Code {...{copyLabel: t.copy, copiedLabel: t.copied}}>{`git clone https://github.com/europesip/hcl-dx-compose-installer.git && cd hcl-dx-compose-installer/server/azure\naz login\nNAME=${p.name} RESOURCE_GROUP=${rg || "rg-dx-poc"} ./${kind === "aks" ? "aks" : "vm"}-create.sh\nNAME=${p.name} RESOURCE_GROUP=${rg || "rg-dx-poc"} ./${kind === "aks" ? "aks" : "vm"}-destroy.sh   # ${lang === "es" ? "al terminar" : "when you finish"}`}</Code>
        </Card>
      ) : env && !running ? (
        <>
          <Ready t={t} lang={lang} env={env} onDelete={() => askDelete(env.type, env.name)} job={job} canDelete={credsOk} cloud="azure" />
          {!credsOk && <div className="mt-5 max-w-xl">{credsCard}</div>}
        </>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {credsCard}
          <Card className="space-y-4">
            <H2>{t.params}</H2>
            <Field label={t.envName} hint={t.envNameHint}><Input mono value={p.name} onChange={e => setP({...p, name: e.target.value.toLowerCase()})} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={kind === "azure-vm" ? t.azVmSize : t.nodeType}>
                <Select value={p.instanceType} onChange={e => setP({...p, instanceType: e.target.value})}>
                  {Object.entries(AZ_SIZES).map(([k, [c, m]]) => <option key={k} value={k}>{k.replace("Standard_", "")} · {c} vCPU · {m} GiB</option>)}
                </Select>
              </Field>
              {kind === "azure-vm"
                ? <Field label={t.diskGb}><Input mono value={p.diskGb} onChange={e => setP({...p, diskGb: e.target.value.replace(/\D/g, "")})} /></Field>
                : <Field label={t.nodes}><Select value={p.nodes} onChange={e => setP({...p, nodes: Number(e.target.value)})}>{[2, 3, 4].map(n => <option key={n}>{n}</option>)}</Select></Field>}
            </div>
            <Field label={kind === "azure-vm" ? t.allowedCidr : t.azApiAllowed} hint={kind === "azure-vm" ? t.allowedHint : t.azApiAllowedHint}><Input mono value={p.allowedCidr} onChange={e => setP({...p, allowedCidr: e.target.value.trim()})} placeholder="203.0.113.10/32" /></Field>
            <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-navy-950">
              {est.lines.map(([l, v]) => <div key={l} className="flex justify-between gap-3 py-0.5 text-slate-600 dark:text-slate-400"><span>{l}</span><span className="font-mono">{money(v, lang)}{t.perHour}</span></div>)}
              <div className="mt-1 grid grid-cols-3 gap-2 border-t border-slate-200 pt-1.5 font-semibold text-slate-900 dark:border-navy-800 dark:text-white">
                <span>{money(est.hour, lang)}{t.perHour}</span><span className="text-center">≈ {money(est.day, lang)}{t.perDay}</span><span className="text-right">≈ {money(est.month, lang)}{t.perMonth}</span>
              </div>
            </div>
            {(() => {   // capacity of the chosen machines against the biggest installation (every stage and extra)
              const ty = AZ_SIZES[p.instanceType] || [0, 0], n = kind === "azure-vm" ? 1 : Number(p.nodes || 2);
              const cap = [ty[0] * n, ty[1] * n], need = FULL.free, ok = cap[0] >= need[0] && cap[1] >= need[1];
              return <Callout tone={ok ? "info" : "warn"}>{(ok ? t.awsCapOk : t.awsCapLow)(`${cap[0]} vCPU · ${cap[1]} GiB`, fmt(need, lang))}</Callout>;
            })()}
            <AutoInstallOptions lang={lang} kind={kind} />
            <Check checked={accept} onChange={setAccept}>{t.azAcceptCost}</Check>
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
              <p className="mb-3 text-xs text-slate-500">{t.azCredsHint}</p>
              <div className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_auto]">
                <Field label={lang === "es" ? "Tipo" : "Type"}><Select value={delKind} onChange={e => setDelKind(e.target.value)}><option value="azure-vm">VM (k3s)</option><option value="aks">AKS</option></Select></Field>
                <Field label={t.envName}><Input mono value={delName} onChange={e => setDelName(e.target.value.toLowerCase())} placeholder="dx-compose-poc" /></Field>
                <Button variant="danger" disabled={!credsOk || !NAME_RE.test(delName)} onClick={() => askDelete(delKind, delName)}><IconTrash className="h-4 w-4" />{t.deleteExisting}</Button>
              </div>
              <FindEnvs lang={lang} cloud="azure" kind="azure-vm" creds={creds} params={{resourceGroup: rg}} canList={credsOk} onDelete={askDelete} />
            </Card>
          )}
        </div>
      )}

      <Nav t={t} back={back} next={() => go("deploy")} nextDisabled={running ? !(auto.on && job?.action === "create" && auto.envJob === job?.id) : !env} />
    </div>
  );
}
