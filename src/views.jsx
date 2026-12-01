// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// The views of the installer, one per screen
import {useEffect, useMemo, useState} from "react";
import {Modal, Nav, Card, Title, H2, Choice, Button, Field, Input, Textarea, Secret, Select, Check, Toggle, Segmented, Callout, Code, Badge, EuFlag, cx,
        IconServer, IconPlus, IconLaptop, IconLinux, IconCloud, IconLayers, IconSliders, IconPresent, IconDownload, IconDoc, IconZip, IconSpark, IconCheck, Spinner} from "./ui.jsx";
import {applyPreset, gates, normalise, NAME_KEYS, depsOf} from "./state.js";
import {ownChecks, wslCmds, linuxCmds, LAB0_GUIDE} from "./guides.js";
import {generate, zipBytes, download, ZIP_NAME, ZIP_NAME_WEBINAR, WORD_NAME_EN, WORD_NAME_ES} from "./bundle.js";
import {stageLabel} from "./engine/stages.js";
import {SecurityNote} from "./security.jsx";
import {kcHost} from "./cicd.js";
import {parseSopsKeys} from "./sops.js";
import {resources, fmt} from "./resources.js";
import {DISCLAIMER, LICENSE_URL} from "./disclaimer.js";
import {WEBINAR} from "./webinar.js";
import {tzError, tzSuggestions, TZ_DEFAULT} from "./dxconfig.js";
import {DIR_DEFAULTS, LOGIN_ATTRS, TEST_IMAGE} from "./directory.js";
import {DesktopFolderActions} from "./desktop-view.jsx";
import {SaveAsDefault} from "./config-view.jsx";
import {defaultsFromForm} from "./defaults.js";
import {AutoInstallPanel, useAuto} from "./auto-install.jsx";

const C = t => ({copyLabel: t.copy, copiedLabel: t.copied});
const Bullet = ({children}) => <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-blue" /><span>{children}</span></li>;
function KV({rows}){
  return (
    <dl className="divide-y divide-slate-100 text-sm dark:divide-navy-800">
      {rows.map(([k, v]) => <div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]"><dt className="font-medium text-slate-900 dark:text-white">{k}</dt><dd className="text-slate-600 dark:text-slate-400">{v}</dd></div>)}
    </dl>
  );
}

// The hosts file, for a DX host name that is not published in DNS
function HostsHelp({t, host}){
  const [open, setOpen] = useState(false);
  const h = (host || "").trim() || "dx-demo.example.com";
  return (
    <div className="mt-2 text-xs">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="font-semibold text-brand-blue hover:underline dark:text-blue-300">{open ? "▾" : "▸"} {t.hostsQ}</button>
      {open && (
        <div className="mt-2 space-y-1.5 rounded-xl bg-slate-50 p-3 text-slate-600 dark:bg-navy-950 dark:text-slate-400 rise">
          <p>{t.hostsA}</p>
          <p>· {t.hostsWin}<br />· {t.hostsUnix}</p>
          <p>{t.hostsIp}</p>
          <Code copyLabel={t.copy} copiedLabel={t.copied}>{"kubectl get svc -A | grep -i -E \"ingress|traefik\""}</Code>
          <p>{t.hostsLine}</p>
          <Code lang="hosts" copyLabel={t.copy} copiedLabel={t.copied}>{`192.168.1.50   ${h}     # ${t.hostsIp.replace(/:$/, "")}`}</Code>
          <p>{t.hostsNip}</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The scope disclaimer (#5): asked every time the wizard starts; Continue only after ticking the box
function Disclaimer({open, lang, onCancel, onAccept}){
  const d = DISCLAIMER[lang] || DISCLAIMER.en;
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    setOk(false);
    const id = setTimeout(() => document.getElementById("dxi-disclaimer-accept")?.focus(), 0);
    const esc = e => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", esc);
    return () => { clearTimeout(id); window.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <Modal open={open} title={d.title} onClose={onCancel}
      actions={<><Button variant="secondary" onClick={onCancel}>{d.cancel}</Button><Button onClick={onAccept} disabled={!ok}>{d.cont}</Button></>}>
      <ul className="space-y-2.5">{d.items.map(([h, p]) => <li key={h}><b className="text-slate-900 dark:text-white">{h}.</b> {p}</li>)}</ul>
      <p><a href={LICENSE_URL} target="_blank" rel="noreferrer" className="font-semibold text-brand-blue hover:underline dark:text-blue-300">{d.licence}</a></p>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 dark:bg-navy-950">
        <input id="dxi-disclaimer-accept" type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#0040ff]" checked={ok} onChange={e => setOk(e.target.checked)} />
        <span className="font-medium text-slate-900 dark:text-white">{d.accept}</span>
      </label>
    </Modal>
  );
}

export function Welcome({t, lang, go, resume, onResume, onDiscard}){
  const [noOpen, setNoOpen] = useState(false);
  const [discOpen, setDiscOpen] = useState(false);
  const cards = [[t.w1t, t.w1, <IconLayers key="a" />], [t.w2t, t.w2, <IconServer key="b" />], [t.w3t, t.w3, <IconSpark key="c" />]];
  return (
    <div>
      {resume && <Card className="mb-5 flex flex-col gap-4 border-brand-blue/40 sm:flex-row sm:items-center rise" data-testid="resume-card">
        <div className="min-w-0 flex-1">
          <H2 className="mb-1">{t.resumeCardT}</H2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{[resume.process, resume.step, resume.at].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={onDiscard}>{t.discardBtn}</Button>
          <Button onClick={onResume}>{t.resumeGo}</Button>
        </div>
      </Card>}
      <section className="relative overflow-hidden rounded-3xl bg-navy-900 px-6 py-12 text-white shadow-xl sm:px-12 sm:py-16 rise">
        <div className="brand-gradient absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-40 blur-3xl" aria-hidden="true" />
        <div className="brand-gradient absolute -bottom-32 -left-20 h-72 w-72 rounded-full opacity-25 blur-3xl" aria-hidden="true" />
        <div className="relative max-w-3xl">
          <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide ring-1 ring-white/20">HCL DX Compose · CF239</span>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">{t.heroTitle}</h1>
          <p className="mt-4 text-base text-slate-300 sm:text-lg">{t.heroSubA}<button type="button" onClick={() => setNoOpen(true)}
            className="font-semibold text-white underline decoration-brand-pink decoration-2 underline-offset-4 hover:text-pink-200">{t.heroSubLink}</button>{t.heroSubB}</p>
          <Button onClick={() => setDiscOpen(true)} className="mt-8 px-7 py-3 text-base">{t.start}</Button>
        </div>
      </section>
      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {cards.map(([h, p, icon], i) => (
          <Card key={h} className="rise" style={{animationDelay: `${80 * (i + 1)}ms`}}>
            <span className="brand-gradient mb-4 grid h-11 w-11 place-items-center rounded-xl text-white">{icon}</span>
            <H2>{h}</H2><p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{p}</p>
          </Card>
        ))}
      </div>
      <Card className="mt-5 rise">
        <H2>{t.wWhat}</H2>
        <ul className="grid gap-2 text-sm text-slate-700 dark:text-slate-300 md:grid-cols-3">{t.wNeed.map(x => <Bullet key={x}>{x}</Bullet>)}</ul>
        <p className="mt-4 text-xs text-slate-500">{t.wNote}</p>
      </Card>
      <Modal open={noOpen} title={t.noTitle} onClose={() => setNoOpen(false)} actions={<Button onClick={() => setNoOpen(false)}>{t.noOk}</Button>}>
        {t.noBody.map(x => <p key={x}>{x}</p>)}
      </Modal>
      <Disclaimer open={discOpen} lang={lang} onCancel={() => setDiscOpen(false)} onAccept={() => { setDiscOpen(false); go("env"); }} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
export function EnvQuestion({t, go, back, envPick, setEnvPick}){
  return (
    <div>
      <Title sub={t.envQSub}>{t.envQ}</Title>
      <div className="grid gap-5 md:grid-cols-2">
        <Choice selected={envPick === "own"} onClick={() => setEnvPick("own")} icon={<IconServer />} title={t.envYes}>{t.envYesT}</Choice>
        <Choice selected={envPick === "create"} onClick={() => setEnvPick("create")} icon={<IconPlus />} title={t.envNo}>{t.envNoT}</Choice>
      </div>
      <Nav t={t} back={back} next={() => go(envPick === "own" ? "env-own" : "env-create")} nextDisabled={!envPick} />
    </div>
  );
}

export function EnvOwn({t, form, set, go, back}){
  const checks = ownChecks(form);
  const oc = form.platform === "openshift";
  const ok = form.envConfirmed && form.SC_RWO && form.SC_RWX;
  return (
    <div>
      <Title sub={t.checkSub}>{t.checkTitle}</Title>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card>
            <H2>{t.platform}</H2>
            <Segmented value={oc ? "openshift" : "kubernetes"} onChange={v => set({platform: v, envSource: "own"})} options={[["kubernetes", t.pK8s], ["openshift", t.pOcp]]} />
            <H2 className="mt-6">{t.reqTitle}</H2>
            <KV rows={t.req} />
          </Card>
          <Card className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.scRwo}><Input mono value={form.SC_RWO} onChange={e => set({SC_RWO: e.target.value})} /></Field>
              <Field label={t.scRwx}><Input mono value={form.SC_RWX} onChange={e => set({SC_RWX: e.target.value})} /></Field>
            </div>
            {!oc && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t.ingress}>
                  <Select value={form.INGRESS_KIND} onChange={e => set({INGRESS_KIND: e.target.value})}>
                    <option value="traefik">Traefik</option><option value="nginx">nginx (ingress-nginx)</option><option value="other">{t.ingressOther}</option>
                  </Select>
                </Field>
                {form.INGRESS_KIND === "other" && <Field label={t.ingressClass}><Input mono value={form.INGRESS_CLASS} onChange={e => set({INGRESS_CLASS: e.target.value})} /></Field>}
              </div>
            )}
            {!oc && form.INGRESS_KIND === "traefik" && <Check checked={form.INGRESS_INSTALL !== false} onChange={v => set({INGRESS_INSTALL: v})} hint={t.ingressInstallHint}>{t.ingressInstall}</Check>}
            <Field label={t.dxHost} hint={t.dxHostHint}><Input mono placeholder="dx-demo.example.com" value={form.DX_HOST} onChange={e => set({DX_HOST: e.target.value})} /></Field>
            <HostsHelp t={t} host={form.DX_HOST} />
          </Card>
        </div>
        <Card>
          <H2>{t.cmdTitle}</H2>
          <ol className="space-y-5">
            {checks.map((c, i) => (
              <li key={i}>
                <div className="flex items-baseline gap-2"><span className="brand-text text-sm font-bold">{i + 1}</span><span className="text-sm font-semibold text-slate-900 dark:text-white">{t.cmds[i][0]}</span></div>
                <p className="text-sm text-slate-600 dark:text-slate-400">{t.cmds[i][1]}</p>
                <Code {...C(t)}>{c}</Code>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <Card className="mt-5"><Check checked={form.envConfirmed} onChange={v => set({envConfirmed: v, envSource: "own"})}>{t.confirmOwn}</Check></Card>
      <Nav t={t} back={back} next={() => { set({envSource: "own"}); go("deploy"); }} nextDisabled={!ok} />
    </div>
  );
}

export function EnvCreate({t, form, set, go, back}){
  const pick = form.envSource === "own" ? "" : form.envSource;
  return (
    <div>
      <Title sub={t.createSub}>{t.createTitle}</Title>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Choice selected={pick === "wsl"} onClick={() => set({envSource: "wsl"})} icon={<IconLaptop />} title={t.cWsl} badge={t.recommended}>{t.cWslT}</Choice>
        <Choice selected={pick === "linux"} onClick={() => set({envSource: "linux"})} icon={<IconLinux />} title={t.cLinux}>{t.cLinuxT}</Choice>
        <Choice selected={pick === "aws"} onClick={() => set({envSource: "aws"})} icon={<IconCloud />} title={t.cAws}>{t.cAwsT}</Choice>
        <Choice selected={pick === "azure"} onClick={() => set({envSource: "azure"})} icon={<IconCloud />} title={t.cAzure}>{t.cAzureT}</Choice>
        <Choice selected={pick === "gcp"} onClick={() => set({envSource: "gcp"})} icon={<IconCloud />} title={t.cGcp}>{t.cGcpT}</Choice>
        <Choice selected={pick === "ovh"} onClick={() => set({envSource: "ovh"})} icon={<IconCloud />} title={t.cOvh}>
          {t.cOvhT}
          <span className="mt-3 block" title={t.ovhSovT}><Badge tone="blue"><EuFlag className="mr-1.5 h-3 w-[1.125rem]" />{t.ovhSovBadge}</Badge></span>
          <span className="mt-1.5 block text-xs text-slate-500 dark:text-slate-400">{t.ovhSovT}</span>
        </Choice>
      </div>
      <Nav t={t} back={back} next={() => go("env-" + pick)} nextDisabled={!pick} />
    </div>
  );
}

export function EnvLocal({t, lang, form, set, go, back, view}){
  const wsl = view === "env-wsl";
  const cmds = wsl ? wslCmds : linuxCmds, steps = wsl ? t.wslSteps : t.linuxSteps;
  return (
    <div>
      <Title>{wsl ? t.wslTitle : t.linuxTitle}</Title>
      <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        <div className="space-y-5">
          <Card><H2>{t.reqTitle}</H2><KV rows={wsl ? t.wslReq : t.linuxReq} /></Card>
          <Callout tone="info">{t.pocNote}</Callout>
          {wsl && <a className="inline-flex items-center gap-2 text-sm font-semibold text-brand-blue hover:underline dark:text-blue-300" href={LAB0_GUIDE[lang]} target="_blank" rel="noreferrer">{t.fullGuide} ↗</a>}
        </div>
        <Card>
          <ol className="space-y-6">
            {steps.map(([h, p], i) => (
              <li key={h} className="relative pl-10">
                <span className="brand-gradient absolute left-0 top-0 grid h-7 w-7 place-items-center rounded-full text-xs font-bold text-white">{i + 1}</span>
                <div className="font-semibold text-slate-900 dark:text-white">{h}</div>
                <p className="text-sm text-slate-600 dark:text-slate-400">{p}</p>
                <Code lang={cmds[i].lang} {...C(t)}>{cmds[i].cmd}</Code>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <Card className="mt-5"><Check checked={form.envConfirmed} onChange={v => set({envConfirmed: v})}>{t.confirmPoc}</Check></Card>
      <Nav t={t} back={back} nextDisabled={!form.envConfirmed}
        next={() => { set({platform: "poc", envSource: wsl ? "wsl" : "linux", INGRESS_KIND: "traefik", SC_RWO: "dx-deploy-rwo", SC_RWX: "dx-deploy-rwx", DX_HOST: ""}); go("deploy"); }} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
const STAGES_OF = {all: [0, 1, 2, 3, 4, 5, 6], webinar: [0, 1, 2, 3, 4, 5]};
export function Deploy({t, lang, form, set, go, back}){
  const opts = [
    ["all", t.dAll, t.dAllT, <IconLayers key="a" />],
    ["custom", t.dCustom, t.dCustomT, <IconSliders key="b" />],
    ["webinar", t.dWeb, t.dWebT, <IconPresent key="c" />],
  ];
  return (
    <div>
      <Title sub={t.deploySub}>{t.deployQ}</Title>
      <div className="grid gap-5 lg:grid-cols-3">
        {opts.map(([k, title, text, icon]) => (
          <Choice key={k} selected={form.preset === k} onClick={() => set(f => applyPreset(f, k))} icon={icon} title={title}>
            {text}
            {STAGES_OF[k] && (
              <span className="mt-4 flex flex-wrap gap-1.5">
                {STAGES_OF[k].map(n => <Badge key={n} tone={form.preset === k ? "blue" : "slate"}>{n} · {t.stage[n]}</Badge>)}
              </span>
            )}
          </Choice>
        ))}
      </div>
      {form.preset === "webinar" && (
        <div className="mt-5 grid gap-5 md:grid-cols-2 rise">
          {[[t.webP1t, t.webP1, "1"], [t.webP2t, t.webP2, "2"]].map(([h, p, n]) => (
            <Card key={n} className="flex gap-4">
              <span className="brand-gradient grid h-10 w-10 shrink-0 place-items-center rounded-xl font-bold text-white">{n}</span>
              <div><div className="font-semibold text-slate-900 dark:text-white">{h}</div><p className="text-sm text-slate-600 dark:text-slate-400">{p}</p></div>
            </Card>
          ))}
          <Card className="md:col-span-2">
            <div className="font-semibold text-slate-900 dark:text-white">{t.webLinksT}</div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {[[t.webVideo, WEBINAR.video], [t.webLabs, WEBINAR.labs]].map(([label, url]) => (
                <li key={url}><a href={url} target="_blank" rel="noreferrer" className="font-semibold text-brand-blue hover:underline dark:text-blue-300">{label} ↗</a></li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t.webLabsMore}</p>
          </Card>
        </div>
      )}
      {form.preset && form.preset !== "custom" && <ResourceCard t={t} lang={lang} form={form} className="mt-5" />}
      <Nav t={t} back={back} next={() => go(form.preset === "custom" ? "deploy-custom" : "details")} nextDisabled={!form.preset} />
    </div>
  );
}

function StageCard({n, t, on, onToggle, always, showOptions, children}){
  return (
    <Card className={cx("transition", on === false && "opacity-70")}>
      <div className="flex items-start gap-4">
        <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold", on !== false ? "brand-gradient text-white" : "bg-slate-200 text-slate-500 dark:bg-navy-800")}>{n}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <div className="font-semibold text-slate-900 dark:text-white">{t.stage[n]}</div>
            {always ? <Badge>{t.always}</Badge> : onToggle && <Toggle checked={on} onChange={onToggle} label={t.stage[n]} />}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.stageT[n]}</p>
          {children && (on !== false || showOptions) && <div className="mt-4 space-y-3">{children}</div>}
        </div>
      </div>
    </Card>
  );
}

function McpText({t}){ return <>{t.mcpBody.map(x => <p key={x}>{x}</p>)}</>; }

export function DeployCustom({t, lang, form, set, go, back}){
  const g = gates(form), core = form.DX_RUNTIME === "core";
  const [mcpAsk, setMcpAsk] = useState(false), [mcpRead, setMcpRead] = useState(false);
  return (
    <div>
      <Title sub={t.dCustomT}>{t.customTitle}</Title>
      <Card className="mb-4 space-y-2">
        <H2 className="mb-0">{t.rtTitle}</H2>
        <Segmented value={form.DX_RUNTIME || "compose"} onChange={v => set(f => normalise({...f, DX_RUNTIME: v}))} options={[["compose", t.rtCompose], ["core", t.rtCore]]} />
        <p className={cx("text-sm", core ? "text-amber-700 dark:text-amber-300" : "text-slate-600 dark:text-slate-400")}>{core ? t.rtCoreT : t.rtComposeT}</p>
      </Card>
      {core ? <div className="grid gap-4 lg:grid-cols-2">
        <StageCard n={0} t={t} always />
        <StageCard n={1} t={t} always />
        {[2, 3, 4, 5, 6].map(n => <StageCard key={n} n={n} t={t} on={false} showOptions><p className="text-xs text-slate-500">{t.rtCoreOff}</p></StageCard>)}
      </div> : <div className="grid gap-4 lg:grid-cols-2">
        <StageCard n={0} t={t} always />
        <StageCard n={1} t={t} always>
          <Check checked={form.lab1b} onChange={v => set({lab1b: v})}><Badge tone="amber">{t.extras}</Badge> {t.xScriptApp}</Check>
        </StageCard>
        <StageCard n={2} t={t} on={form.dir !== "none"} showOptions>
          <Segmented value={form.dir} onChange={v => set({dir: v})} options={[["openldap", t.dirOpenldap], ["ldap", t.dirLdap], ["ad", t.dirAd], ["none", t.dirNone]]} />
          {(form.dir === "ldap" || form.dir === "ad") && <p className="text-xs text-slate-500">{t.dirExtNote}</p>}
        </StageCard>
        <StageCard n={3} t={t} on={form.db !== "none"} showOptions>
          <Segmented value={form.db} onChange={v => set({db: v})} options={[["postgres", t.dbPg], ["oracle", t.dbOra], ["none", t.dbNone]]} />
          {form.db === "postgres" && <p className="text-xs text-amber-700 dark:text-amber-300">{t.pgWarn}</p>}
          {form.db === "oracle" && <p className="text-xs text-amber-700 dark:text-amber-300">{t.oraNote}</p>}
        </StageCard>
        <StageCard n={4} t={t} on={form.lab3} onToggle={v => set({lab3: v})}>
          <Field label={t.llm} hint={(form.LLM_PROVIDER || "openrouter") !== "openrouter" ? `Qwen: ${t.noBedrock}` : ""}><Segmented value={form.IQ_LLM} onChange={v => set({IQ_LLM: v})} options={form.LLM_PROVIDER === "bedrock" ? [["claude", "Claude (AWS Bedrock)"]] : form.LLM_PROVIDER === "anthropic" ? [["claude", "Claude (Anthropic)"]] : [["claude", t.llmClaude], ["qwen", t.llmQwen]]} /></Field>
          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">{t.extras}</div>
            <Check checked={form.lab3b} disabled={!!g.lab3b} onChange={v => v ? setMcpAsk(true) : set({lab3b: false})}>{t.xMcp}</Check>
            <button type="button" onClick={() => setMcpRead(true)} className="ml-8 text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300"><span className="mr-1 inline-grid h-4 w-4 place-items-center rounded-full border border-current text-[10px] font-bold align-middle">i</span>{t.mcpInfo}</button>
            <Check checked={form.iqdb} disabled={!!g.iqdb} onChange={v => set({iqdb: v})}>{t.xIqdb}</Check>
            <Check checked={form.iqrag} disabled={!!g.iqrag} onChange={v => set({iqrag: v})} hint={g.iqrag === "noBedrock" ? t.noBedrock : g.iqrag ? t.needIqdb : t.ragWarn}>{t.xRag}</Check>
          </div>
        </StageCard>
        <StageCard n={5} t={t} on={form.lab4} onToggle={v => set({lab4: v})} />
        <StageCard n={6} t={t} on={form.lab5} onToggle={v => set({lab5: v})} />
      </div>}
      {!core && <CicdCard t={t} form={form} set={set} />}
      <ResourceCard t={t} lang={lang} form={form} className="mt-5" />
      <Nav t={t} back={back} next={() => go("details")} />
      <Modal open={mcpAsk} title={t.mcpTitle} onClose={() => setMcpAsk(false)}
        actions={<><Button variant="secondary" onClick={() => setMcpAsk(false)}>{t.cancel2}</Button><Button onClick={() => { set({lab3b: true}); setMcpAsk(false); }}>{t.mcpOk}</Button></>}>
        <McpText t={t} />
      </Modal>
      <Modal open={mcpRead} title={t.mcpTitle} onClose={() => setMcpRead(false)} actions={<Button onClick={() => setMcpRead(false)}>{t.pgOk}</Button>}>
        <McpText t={t} />
      </Modal>
    </div>
  );
}


// What the chosen installation asks the cluster for, live as the options change (src/resources.js)
export function ResourceCard({t, lang, form, className}){
  const r = resources(form);
  const max = Math.max(r.total[1], 1);
  const rows = [["hcl", t.resHcl, "bg-brand-blue"], ["pre", t.resPre, "bg-amber-500"], ["ext", t.resExt, "bg-pink-500"]];
  return (
    <Card className={cx("space-y-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <H2 className="mb-0">{t.resTitle}</H2>
        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white">{fmt(r.total, lang)}</span>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-navy-800">
        {rows.map(([k, , c]) => r.groups[k][1] > 0 && <div key={k} className={c} style={{width: `${100 * r.groups[k][1] / max}%`}} />)}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {rows.map(([k, label, c]) => (
          <div key={k} className="text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200"><span className={cx("h-2.5 w-2.5 rounded-full", c)} />{label}</div>
            <div className="font-mono">{r.groups[k][1] > 0 ? fmt(r.groups[k], lang) : "—"}</div>
            <div>{r.items[k].map(([, n]) => n).join(" · ")}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">{t.resNote(fmt(r.free, lang))}</p>
    </Card>
  );
}

// Advanced CI/CD (src/cicd.js): optional, off by default, not on OpenShift yet
function Info({children}){
  return <p className="ml-8 mt-1 flex gap-1.5 text-xs text-slate-500 dark:text-slate-400"><span className="mt-0.5 inline-grid h-4 w-4 shrink-0 place-items-center rounded-full border border-current text-[10px] font-bold">i</span><span>{children}</span></p>;
}
function CicdCard({t, form, set}){
  const os = form.platform === "openshift";
  const any = form.cicdOpenbao || form.cicdArgo || form.cicdOperator;
  const noLdap = !["openldap", "ldap", "ad"].includes(form.dir);
  return (
    <Card className="mt-5 border-dashed">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-900 text-xs font-bold text-white dark:bg-white dark:text-navy-950">CI/CD</span>
          <div><div className="font-semibold text-slate-900 dark:text-white">{t.cicdTitle}</div><p className="text-sm text-slate-600 dark:text-slate-400">{t.cicdSub}</p></div>
        </div>
        <Badge tone="amber">{t.optional}</Badge>
      </div>
      {os && <Callout tone="warn" className="mt-4">{t.cicdNoOs}</Callout>}
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <Check checked={!!form.cicdOpenbao} disabled={os} onChange={v => set({cicdOpenbao: v})}><b>OpenBao</b> · {t.cicdBao}</Check>
          <Info>{t.cicdBaoI}</Info>
          {form.cicdOpenbao && <div className="ml-8 mt-2"><Segmented value={form.openbaoMode || "install"} onChange={v => set({openbaoMode: v})} options={[["install", t.cicdBaoNew], ["existing", t.cicdBaoOld]]} /></div>}
        </div>
        <div>
          <Check checked={!!form.cicdArgo} disabled={os} onChange={v => set({cicdArgo: v})}><b>Argo CD</b> · {t.cicdArgo}</Check>
          <Info>{t.cicdArgoI}</Info>
        </div>
        <div>
          <Check checked={!!form.cicdOperator} disabled={os} onChange={v => set({cicdOperator: v})}><b>{t.cicdOp}</b> <Badge tone="amber">{t.optional}</Badge></Check>
          <Info>{t.cicdOpI}</Info>
        </div>
        <div>
          <Check checked={!!form.keycloak && !noLdap} disabled={os || noLdap} onChange={v => set({keycloak: v})} hint={noLdap && !os ? t.kcNeedLdap : undefined}><b>Keycloak</b> · {t.kcWhat}</Check>
          <Info>{t.kcI}</Info>
          {form.keycloak && !noLdap && !os && <div className="ml-8 mt-2"><Check checked={!!form.kcTheme} onChange={v => set({kcTheme: v})} hint={t.kcThemeHint}>{t.kcTheme}</Check></div>}
        </div>
      </div>
      {any && !os && (
        <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 dark:border-navy-800">
          <Check checked={form.cicdSameNs !== false} onChange={v => set({cicdSameNs: v})}>{t.cicdSameNs(form.SHARED_NS)}</Check>
          {form.cicdSameNs === false && <Field label={t.cicdNs} className="ml-8 max-w-xs"><Input mono value={form.CICD_NS} onChange={e => set({CICD_NS: e.target.value})} placeholder="dx-cicd" /></Field>}
        </div>
      )}
    </Card>
  );
}

const PG_OK = /@(europesip\.com|hcl-software\.com|hcl\.com)$/i;   // the same rule as the engine (pgSqlFor)
function PgText({t}){
  return <>
    {t.pgBody.map(x => <p key={x}>{x}</p>)}
    <p className="pt-2 font-semibold text-slate-900 dark:text-white">{t.pgAltTitle}</p>
    <ul className="list-disc space-y-1 pl-5"><li>{t.pgAltDerby}</li><li>{t.pgAltOra}</li></ul>
  </>;
}

// An existing LDAP / Active Directory (#52, src/directory.js): empty values take the default of the kind (placeholders)
function DirectoryCard({t, form, set, vault, F}){
  const [more, setMore] = useState(false);
  const D = DIR_DEFAULTS[form.dir], ad = form.dir === "ad", ssl = form.DIR_SSL !== false;
  const login = form.DIR_LOGIN_ATTR || D.login;
  return (
    <Card className="space-y-4 lg:col-span-2">
      <H2>{ad ? t.dirAdTitle : t.dirLdapTitle}</H2>
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        {F("DIR_HOST", t.dirHost, {mono: true, placeholder: ad ? "dc01.example.com" : "ldap.example.com"})}
        {F("DIR_PORT", t.dirPort, {mono: true, placeholder: ssl ? "636" : "389"})}
      </div>
      <Check checked={ssl} onChange={v => set({DIR_SSL: v})} hint={t.dirSslHint}>{t.dirSsl}</Check>
      {ssl && F("DIR_CA_FILE", t.dirCa, {mono: true, placeholder: "/path/to/directory-ca.crt", hint: t.dirCaHint})}
      <div className="grid gap-4 sm:grid-cols-3">
        {F("DIR_BASE_DN", t.dirBase, {mono: true, placeholder: ad ? "DC=example,DC=com" : "dc=example,dc=com"})}
        {F("DIR_USER_BASE", t.dirUsers, {mono: true, placeholder: t.dirSameBase})}
        {F("DIR_GROUP_BASE", t.dirGroups, {mono: true, placeholder: t.dirSameBase})}
      </div>
      {F("DIR_BIND_DN", t.dirBind, {mono: true, placeholder: ad ? "CN=svc-dx,OU=Service Accounts,DC=example,DC=com" : "cn=dx-bind,ou=services,dc=example,dc=com"})}
      <Info>{vault ? t.dirBindVault : t.dirBindPw}</Info>
      <Field label={t.dirLogin}><Segmented value={LOGIN_ATTRS.includes(login) ? login : ""} onChange={v => set({DIR_LOGIN_ATTR: v})} options={LOGIN_ATTRS.map(a => [a, a])} /></Field>
      {F("DIR_ADMIN_GROUP", t.dirAdmin, {mono: true, placeholder: ad ? "CN=DX Admins,OU=Groups,DC=example,DC=com" : "cn=dxadmins,ou=groups,dc=example,dc=com", hint: t.dirAdminHint})}
      <button type="button" onClick={() => setMore(!more)} className="text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">{more ? "▾" : "▸"} {t.dirMore}</button>
      {more && <div className="grid gap-4 sm:grid-cols-3">
        {F("DIR_USER_CLASS", t.dirUserClass, {mono: true, placeholder: D.userClass})}
        {F("DIR_GROUP_CLASS", t.dirGroupClass, {mono: true, placeholder: D.groupClass})}
        {F("DIR_MEMBER_ATTR", t.dirMember, {mono: true, placeholder: D.member})}
        {F("DIR_LOGIN_ATTR", t.dirLoginOther, {mono: true, placeholder: D.login})}
        {F("DIR_BIND_SECRET", t.dirBindSecret, {mono: true, placeholder: "dx-ldap-bind", hint: t.dirBindSecretHint})}
        {F("DIR_CA_SECRET", t.dirCaSecret, {mono: true, hint: t.dirCaSecretHint})}
        {F("DIR_TEST_IMAGE", t.dirImage, {mono: true, placeholder: TEST_IMAGE, className: "sm:col-span-2"})}
        {form.lab5 && F("ORBITA_DEMO_PEOPLE", t.dirOrbita, {mono: true, placeholder: '{"ventas-1": {"uid": "jdoe"}}', hint: t.dirOrbitaHint})}
      </div>}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
export function Details({t, lang, form, set, go, back, defaults, saveAsDefault}){
  const [adv, setAdv] = useState(false), [pgAsk, setPgAsk] = useState(false), [aiAsk, setAiAsk] = useState(false);
  const [harborAsk, setHarborAsk] = useState(false), [airAsk, setAirAsk] = useState(false), [altRead, setAltRead] = useState(false);
  const [dxInfo, setDxInfo] = useState(""), tzErr = tzError(form, lang), tzList = useMemo(tzSuggestions, []);   // DX settings (#3, src/dxconfig.js)
  const iBtn = (label, onClick) => <button type="button" onClick={onClick} className="text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300"><span className="mr-1 inline-grid h-4 w-4 place-items-center rounded-full border border-current text-[10px] font-bold align-middle">i</span>{label}</button>;
  const needsHost = form.platform !== "poc";
  const canVault = !!form.cicdOpenbao && form.platform !== "openshift" && form.preset !== "webinar", vault = canVault && !!form.useVault;
  const pgMissing = form.db === "postgres" && !PG_OK.test(((form.altRegistry ? form.HCL_EMAIL : form.HCL_HARBOR_USER) || "").trim());
  const F = (k, label, o = {}) => (
    <Field label={label} hint={o.hint} className={o.className}>
      {o.secret ? <Secret value={form[k]} onChange={e => set({[k]: e.target.value})} placeholder={o.placeholder} />
                : <Input mono={o.mono} value={form[k]} onChange={e => set({[k]: e.target.value})} placeholder={o.placeholder} />}
    </Field>
  );
  return (
    <div>
      <Title sub={t.detailsSub}>{t.detailsTitle}</Title>
      <SaveAsDefault t={t} defaults={defaults} onSave={saveAsDefault} patch={defaultsFromForm(form)} className="-mt-3 mb-5" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <H2 className="mb-0">{form.altRegistry ? t.altCard : t.harbor}</H2>
            <button type="button" onClick={() => setHarborAsk(true)} className="text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300"><span className="mr-1 inline-grid h-4 w-4 place-items-center rounded-full border border-current text-[10px] font-bold align-middle">i</span>{t.harborWhat}</button>
          </div>
          {canVault && <div className="rounded-xl bg-blue-50 p-3 dark:bg-navy-800/60">
            <Check checked={vault} onChange={v => set({useVault: v})}><b>{t.vaultUse}</b></Check>
            <Info>{vault ? t.vaultOn : t.vaultI}</Info>
          </div>}
          {!form.altRegistry && <>
            {F("HCL_HARBOR_USER", t.harborUser, {placeholder: "name@company.com", hint: vault ? t.vaultHarbor : undefined})}
            {!vault && F("HCL_HARBOR_TOKEN", t.harborToken, {secret: true})}
          </>}
          <Check checked={!!form.altRegistry} onChange={v => v ? setAirAsk(true) : set({altRegistry: false})}>{t.altReg}</Check>
          <button type="button" onClick={() => setAltRead(true)} className="ml-8 text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300"><span className="mr-1 inline-grid h-4 w-4 place-items-center rounded-full border border-current text-[10px] font-bold align-middle">i</span>{t.altWhat}</button>
          {form.altRegistry && <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-navy-800">
            {F("REGISTRY", t.altHost, {mono: true, placeholder: "harbor.company.com/hcl", hint: t.altHostHint})}
            <div className="grid gap-4 sm:grid-cols-2">{F("REGISTRY_USER", t.altUser, {mono: true, hint: t.altUserHint})}{!vault && F("REGISTRY_PASSWORD", t.altPw, {secret: true})}</div>
            {F("HCL_EMAIL", t.altEmail, {placeholder: "name@company.com", hint: t.altEmailHint})}
            <Field label={t.altScope} hint={form.REGISTRY_SCOPE === "all" ? t.altScopeAllT : t.altScopeHclT}>
              <Segmented value={form.REGISTRY_SCOPE === "all" ? "all" : "hcl"} onChange={v => set({REGISTRY_SCOPE: v})} options={[["hcl", t.altScopeHcl], ["all", t.altScopeAll]]} />
            </Field>
            {form.REGISTRY_SCOPE === "all" && <Field label={t.altLayout} hint={form.REGISTRY_LAYOUT === "flat" ? t.altLayoutFlatT : t.altLayoutHostT}>
              <Segmented value={form.REGISTRY_LAYOUT === "flat" ? "flat" : "host"} onChange={v => set({REGISTRY_LAYOUT: v})} options={[["host", t.altLayoutHost], ["flat", t.altLayoutFlat]]} />
            </Field>}
          </div>}
          {!form.altRegistry && <SecurityNote t={t} lang={lang} kind="harbor" />}
        </Card>
        <Card className="space-y-4">
          <H2>{t.access}</H2>
          {needsHost && <>{F("DX_HOST", t.dxHost, {mono: true, hint: t.dxHostHint, placeholder: "dx-demo.example.com"})}<HostsHelp t={t} host={form.DX_HOST} /></>}
          {!vault && F("LAB_PASSWORD", t.labPassword, {secret: true})}
          {!vault && form.dir === "openldap" && <>
            <Check checked={form.demoSame !== false} onChange={v => set({demoSame: v})}>{t.demoSame}</Check>
            {form.demoSame === false && F("DEMO_PASSWORD", t.demoPassword, {secret: true})}
          </>}
        </Card>
        {form.lab3 && (
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <H2 className="mb-0">{t.aiProvider}</H2>
              <button type="button" onClick={() => setAiAsk(true)} className="text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300"><span className="mr-1 inline-grid h-4 w-4 place-items-center rounded-full border border-current text-[10px] font-bold align-middle">i</span>{t.aiWhich}</button>
            </div>
            <Segmented value={form.LLM_PROVIDER || "openrouter"} onChange={v => set({LLM_PROVIDER: v})} options={[["openrouter", t.aiOpenRouter], ["bedrock", t.aiBedrock], ["anthropic", t.aiAnthropic]]} />
            <p className="text-xs text-slate-500">{t.aiNeed}</p>
            {vault ? <Info>{t.vaultAi}</Info> : form.LLM_PROVIDER === "bedrock" ? <>
              {F("BEDROCK_API_KEY", t.bedrockKey, {secret: true, hint: t.bedrockKeyHint})}
              <Field label={t.bedrockRegion}><Segmented value={form.BEDROCK_REGION || "us-east-1"} onChange={v => set({BEDROCK_REGION: v})} options={[["us-east-1", t.bedrockUs], ["eu-west-1", t.bedrockEu]]} /></Field>
              <SecurityNote t={t} lang={lang} kind="aws" />
            </> : form.LLM_PROVIDER === "anthropic" ? <>
              {F("ANTHROPIC_API_KEY", t.anthropicKey, {secret: true, hint: t.anthropicKeyHint, placeholder: "sk-ant-…"})}
              <SecurityNote t={t} lang={lang} kind="openrouter" />
            </> : <>
              {F("OPENROUTER_API_KEY", t.openrouter, {secret: true, hint: t.openrouterHint, placeholder: "sk-or-v1-…"})}
              <SecurityNote t={t} lang={lang} kind="openrouter" />
            </>}
          </Card>
        )}
        {(form.dir === "ldap" || form.dir === "ad") && <DirectoryCard t={t} form={form} set={set} vault={vault} F={F} />}
        {form.db === "oracle" && (
          <Card className="space-y-4">
            <H2>{t.oracle}</H2>
            {F("ORACLE_JDBC_URL", t.oraUrl, {mono: true, placeholder: "jdbc:oracle:thin:@//host:1521/SERVICE"})}
            <div className="grid gap-4 sm:grid-cols-2">{F("ORACLE_DX_USER", t.oraUser, {mono: true})}{!vault && F("ORACLE_DX_PASSWORD", t.oraPw, {secret: true})}</div>
            {F("ORACLE_CA_FILE", t.oraCa, {mono: true})}
          </Card>
        )}
        {form.preset === "webinar" && <Card className="space-y-4">
          <H2>{t.sopsTitle}</H2>
          <Check checked={!!form.sops} onChange={v => set({sops: v})}>{t.sopsUse}</Check>
          {form.sops && <>
            <Field label={t.sopsKeys} hint={t.sopsHint}>
              <Textarea mono className="min-h-24" value={form.SOPS_KEYS || ""} onChange={e => set({SOPS_KEYS: e.target.value})}
                placeholder={"andres  age1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqs3h0lx\ngerman  age1…"} />
            </Field>
            {(() => { const k = parseSopsKeys(form.SOPS_KEYS); return k.privateKey ? <Callout tone="error">{t.sopsPrivate}</Callout>
              : k.keys.length ? <p className="text-xs text-emerald-700 dark:text-emerald-300">{t.sopsCount(k.keys.length)}</p> : null; })()}
            <p className="text-xs text-slate-500">{t.sopsInfo}</p>
          </>}
        </Card>}
      </div>
      {(form.lab1b || form.lab5 || (form.cicdOperator && form.platform !== "openshift" && form.preset !== "webinar")) && <Card className="mt-5"><Check checked={form.dxcLicense} onChange={v => set({dxcLicense: v})}>{t.dxcLicense}</Check></Card>}
      <div className="mt-5">
        <button type="button" onClick={() => setAdv(!adv)} className="text-sm font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">{adv || tzErr ? "▾" : "▸"} {t.advanced}</button>
        {(adv || !!tzErr) && (
          <Card className="mt-3 space-y-5 rise">
            <div><H2>{t.dxSettings}</H2><div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Field label={t.tz} hint={t.tzHint}>
                  <Input mono list="dx-tz-list" value={form.DX_TIMEZONE ?? TZ_DEFAULT} onChange={e => set({DX_TIMEZONE: e.target.value})} placeholder={TZ_DEFAULT} aria-invalid={!!tzErr} />
                  <datalist id="dx-tz-list">{tzList.map(z => <option key={z} value={z} />)}</datalist>
                </Field>
                {iBtn(t.tzWhat, () => setDxInfo("tz"))}
                {tzErr && <Callout tone="error">{tzErr}</Callout>}
              </div>
              <div className="space-y-1 sm:pt-7">
                <Check checked={form.prereqsChecker !== false} onChange={v => set({prereqsChecker: v})}>{t.prereqs}</Check>
                <div className="ml-8">{iBtn(t.prereqsWhat, () => setDxInfo("prereqs"))}</div>
              </div>
            </div></div>
            <div><H2>{t.names}</H2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{NAME_KEYS.map(k => F(k, k, {mono: true}))}
              {form.keycloak && form.dir !== "none" && form.platform !== "openshift" && F("KC_HOST", t.kcHost, {mono: true, placeholder: kcHost(form), hint: t.kcHostHint})}</div></div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t.helm}><Segmented value={form.helm} onChange={v => set({helm: v})} options={[["4", "Helm 4"], ["3", "Helm 3"]]} /></Field>
              {F("TLS_CERT", t.tlsCert, {mono: true, hint: t.tlsHint})}
              {F("TLS_KEY", t.tlsKey, {mono: true})}
            </div>
          </Card>
        )}
      </div>
      <Nav t={t} back={back} nextDisabled={!!tzErr} next={() => pgMissing ? setPgAsk(true) : go("download")} />
      <Modal open={!!dxInfo} title={dxInfo === "tz" ? t.tzTitle : t.prereqsTitle} onClose={() => setDxInfo("")} actions={<Button onClick={() => setDxInfo("")}>{t.pgOk}</Button>}>
        {(dxInfo === "tz" ? t.tzBody : t.prereqsBody).map(x => <p key={x}>{x}</p>)}
        {dxInfo === "tz" && <Callout tone="warn" className="mt-3">{t.tzWarn}</Callout>}
      </Modal>
      <Modal open={harborAsk} title={t.harborTitle} onClose={() => setHarborAsk(false)} actions={<Button onClick={() => setHarborAsk(false)}>{t.pgOk}</Button>}>
        {t.harborBody.map(x => <p key={x}>{x}</p>)}
        <p>{t.harborHow}</p>
        <p className="flex flex-wrap gap-4">
          <a href="https://hclcr.io" target="_blank" rel="noreferrer" className="font-semibold text-brand-blue underline dark:text-blue-300">{t.harborLink1} ↗</a>
          <a href="https://my.hcltechsw.com" target="_blank" rel="noreferrer" className="font-semibold text-brand-blue underline dark:text-blue-300">{t.harborLink2} ↗</a>
        </p>
        <Callout tone="info">{t.harborAir}</Callout>
      </Modal>
      <Modal open={airAsk || altRead} title={t.altTitle} onClose={() => { setAirAsk(false); setAltRead(false); }}
        actions={airAsk ? <><Button variant="secondary" onClick={() => setAirAsk(false)}>{t.cancel2}</Button><Button onClick={() => { set({altRegistry: true}); setAirAsk(false); }}>{t.altOk}</Button></>
                        : <Button onClick={() => setAltRead(false)}>{t.pgOk}</Button>}>
        {t.altBody.map(x => <p key={x}>{x}</p>)}
        <p className="pt-2 font-semibold text-slate-900 dark:text-white">{t.altNeedT}</p>
        <ul className="list-disc space-y-1 pl-5">{t.altNeed.map(x => <li key={x}>{x}</li>)}</ul>
        <p className="pt-2">{t.altAllI}</p>
        <Callout tone="warn" className="mt-3">{t.altWarn}</Callout>
      </Modal>
      <Modal open={aiAsk} title={t.aiTitle} onClose={() => setAiAsk(false)} actions={<Button onClick={() => setAiAsk(false)}>{t.pgOk}</Button>}>
        <p className="font-semibold text-slate-900 dark:text-white">{t.aiPre}</p>
        <p className="pt-2 font-semibold text-slate-900 dark:text-white">{t.aiOrT}</p>
        <ul className="list-disc space-y-1 pl-5">{t.aiOr.map(x => <li key={x}>{x}</li>)}</ul>
        <p className="pt-2 font-semibold text-slate-900 dark:text-white">{t.aiBrT}</p>
        <ul className="list-disc space-y-1 pl-5">{t.aiBr.map(x => <li key={x}>{x}</li>)}</ul>
        <p className="pt-2 font-semibold text-slate-900 dark:text-white">{t.aiAnT}</p>
        <ul className="list-disc space-y-1 pl-5">{t.aiAn.map(x => <li key={x}>{x}</li>)}</ul>
        <Callout tone="warn" className="mt-3">{t.aiKeys}</Callout>
      </Modal>
      <Modal open={pgAsk} title={t.pgTitle} onClose={() => setPgAsk(false)}
        actions={<><Button variant="secondary" onClick={() => { setPgAsk(false); set({preset: "custom"}); go("deploy-custom"); }}>{t.pgChange}</Button>
                   <Button onClick={() => { setPgAsk(false); go("download"); }}>{t.pgOk}</Button></>}>
        <PgText t={t} />
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
export function Download({t, lang, form, set, back, restart, desktop}){
  const gen = useMemo(() => generate(form, lang), [form, lang]);
  const [auto] = useAuto();   // the automatic installation on the environment the page created (#96)
  const [mask, setMask] = useState(true);
  const [open, setOpen] = useState({});
  const {err, warn} = gen.check;
  const webinar = gen.webinar;
  const wordName = lang === "es" ? WORD_NAME_ES : WORD_NAME_EN;
  const summary = summaryRows(t, form, gen, lang);

  const pdfName = wordName.replace(/\.docx$/, ".pdf");
  const logos = async () => {   // the EUROPESIP and HCL logos of the script (served by the installer itself)
    const get = async u => { try { const r = await fetch(u); return r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined; } catch { return undefined; } };
    return {europesip: await get("/brand/europesip.png"), hcl: await get("/brand/hcl-software.png"),
      shots: {welcome: await get(`/brand/shots/welcome.${lang}.jpg`), deployment: await get(`/brand/shots/deployment.${lang}.jpg`)}};
  };
  const word = async (as, m) => { const {buildWord} = await import("./word.js"); return buildWord(gen, lang, summary, {mask: m, as, logos: await logos()}); };
  const pdf = async m => { const {buildPdf} = await import("./pdf.js"); return buildPdf(gen, lang, summary, {mask: m, logos: await logos()}); };
  // Build the files as soon as the page opens (and again when the choices change), then offer them as links
  const [files, setFiles] = useState({}), [prepErr, setPrepErr] = useState("");
  const sig = JSON.stringify([form, lang]);
  useEffect(() => {
    if (err.length) return;
    let alive = true;
    const url = blob => URL.createObjectURL(blob);
    setFiles(f => ({runbook: f.runbook})); setPrepErr("");
    (async () => {
      try {
        const out = {runbook: url(new Blob([gen.runbook], {type: "text/markdown"}))};
        if (alive) setFiles(f => ({...f, runbook: out.runbook}));
        const entries = [...gen.entries];
        if (webinar) {
          const [w, p2] = await Promise.all([word("blob", false), pdf(false)]);
          entries.push({name: "dx-install/" + wordName, data: new Uint8Array(await w.arrayBuffer())});
          entries.push({name: "dx-install/" + pdfName, data: new Uint8Array(await p2.arrayBuffer())});
        }
        out.zip = url(new Blob([zipBytes(entries)], {type: "application/zip"}));
        if (alive) setFiles(f => ({...f, zip: out.zip}));
      } catch (e) { console.error(e); if (alive) setPrepErr(String(e && e.message || e)); }
    })();
    return () => { alive = false; };
  }, [sig]);
  // The Word and PDF scripts depend on the "hide credentials" choice too
  useEffect(() => {
    if (err.length || !webinar) return;
    let alive = true;
    setFiles(f => ({...f, word: undefined, pdf: undefined}));
    (async () => {
      try {
        const [w, p2] = await Promise.all([word("blob", mask), pdf(mask)]);
        if (alive) setFiles(f => ({...f, word: URL.createObjectURL(w), pdf: URL.createObjectURL(p2)}));
      } catch (e) { console.error(e); if (alive) setPrepErr(String(e && e.message || e)); }
    })();
    return () => { alive = false; };
  }, [sig, mask]);
  const groups = webinar ? [[t.webP1t, gen.prep], [t.webP2t, gen.demo]] : [[null, gen.steps]];

  return (
    <div>
      <Title sub={t.dlSub}>{t.dlTitle}</Title>
      {auto.on && auto.envJob && ["aws", "azure", "ovh", "gcp"].includes(form.envSource) && <AutoInstallPanel lang={lang} form={form} set={set} gen={gen} />}
      {err.length > 0 && <Callout tone="error" title={t.errors} className="mb-5"><ul className="list-disc space-y-1 pl-5">{err.map(e => <li key={e}>{e}</li>)}</ul></Callout>}
      {prepErr && <Callout tone="error" title={t.prepFailed} className="mb-5">{prepErr}</Callout>}
      {(warn.length > 0 || gen.pgMissing || form.lab3b) && <Callout tone="warn" title={t.warnings} className="mb-5"><ul className="list-disc space-y-1 pl-5">
        {gen.pgMissing && <li>{t.pgNote}</li>}
        {form.lab3b && <li>{t.mcpNote}</li>}
        {form.lab3 && (form.LLM_PROVIDER || "openrouter") !== "openrouter" && form.preset === "all" && <li>{t.ragBedrockNote}</li>}
        {warn.map(e => <li key={e}>{e}</li>)}</ul></Callout>}
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5">
          <Card>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {summary.slice(0, 4).map(([k, v]) => <div key={k}><dt className="text-xs uppercase tracking-wider text-slate-500">{k}</dt><dd className="mt-0.5 break-all font-medium text-slate-900 dark:text-white">{v}</dd></div>)}
            </dl>
          </Card>
          <ResourceCard t={t} lang={lang} form={form} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DownloadCard icon={<IconZip />} title={t.dlZip} text={webinar ? t.dlZipWebT : t.dlZipT} href={files.zip} name={webinar ? ZIP_NAME_WEBINAR : ZIP_NAME} disabled={err.length > 0} t={t} primary />
            <DownloadCard icon={<IconDoc />} title={t.dlRunbook} text={t.dlRunbookT} href={files.runbook} name="RUNBOOK.md" disabled={err.length > 0} t={t} />
            {webinar && (
              <div className="sm:col-span-2">
                <div className="grid gap-4 sm:grid-cols-2">
                  <DownloadCard icon={<IconPresent />} title={t.dlWord} text={t.dlWordT} href={files.word} name={wordName} disabled={err.length > 0} t={t} />
                  <DownloadCard icon={<IconDoc />} title={t.dlPdf} text={t.dlPdfT} href={files.pdf} name={pdfName} disabled={err.length > 0} t={t} />
                </div>
                <div className="mb-1 mt-4 pl-2"><Check checked={mask} onChange={setMask}>{t.maskCreds}</Check></div>
              </div>
            )}
          </div>
          {desktop && desktop.native && <DesktopFolderActions lang={lang} href={files.zip} webinar={webinar} disabled={err.length > 0} />}
          <Card>
            <H2>{t.afterTitle}</H2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{webinar ? t.afterWeb : t.afterAll}</p>
            <Code {...C(t)}>{webinar
              ? `unzip ${ZIP_NAME_WEBINAR} && cd dx-install\n./prepare.sh      # ${lang === "es" ? "fase 1, antes de la sesión" : "phase 1, before the session"}\n./demo.sh         # ${lang === "es" ? "fase 2, el día de la demo" : "phase 2, the day of the demo"}\n./uninstall.sh    # ${lang === "es" ? "al terminar" : "when you finish"}`
              : `unzip ${ZIP_NAME} && cd dx-install\n./install.sh\n./install.sh --list\n./uninstall.sh`}</Code>
          </Card>
        </div>
        <Card>
          <H2>{t.preview}</H2>
          {groups.map(([head, steps], gi) => (
            <div key={gi} className="mb-4">
              {head && <div className="mb-2 mt-2 text-xs font-bold uppercase tracking-wider brand-text">{head}</div>}
              {stagesOf(steps).map(([lab, list]) => (
                <div key={lab} className="border-b border-slate-100 last:border-0 dark:border-navy-800">
                  <button type="button" onClick={() => setOpen(o => ({...o, [gi + lab]: !o[gi + lab]}))} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{lab}</span>
                    <span className="flex items-center gap-2 text-xs text-slate-500">{t.stepsCount(list.length)} <span>{open[gi + lab] ? "▾" : "▸"}</span></span>
                  </button>
                  {webinar && gi === 1 && WEBINAR.labVideos[list[0].stage] && (   // the demo: the video of each lab
                    <a href={WEBINAR.labVideos[list[0].stage]} target="_blank" rel="noreferrer" className="-mt-1 mb-2.5 inline-block text-xs font-semibold text-brand-blue hover:underline dark:text-blue-300">{t.labVideo}</a>
                  )}
                  {open[gi + lab] && (
                    <ol className="mb-3 space-y-1.5 pl-1 text-sm">
                      {list.map(st => <li key={st.id} className="flex gap-2"><span className="w-9 shrink-0 font-mono text-xs leading-5 text-brand-blue dark:text-blue-300">{st.id}</span><span className={cx("text-slate-700 dark:text-slate-300", st.opt && "text-slate-400 dark:text-slate-500")}>{st.title}</span></li>)}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          ))}
        </Card>
      </div>
      <Nav t={t} back={back} extra={<Button variant="secondary" onClick={restart}>{t.restart}</Button>} />
    </div>
  );
}

function stagesOf(steps){
  const m = new Map();
  for (const st of steps) { if (!m.has(st.lab)) m.set(st.lab, []); m.get(st.lab).push(st); }
  return [...m.entries()];
}

function DownloadCard({icon, title, text, href, name, disabled, primary, t}){
  const ready = !!href && !disabled;
  const cls = cx("flex h-full w-full items-start gap-4 rounded-2xl border-2 p-5 text-left transition",
    primary ? "border-transparent brand-gradient text-white shadow-lg shadow-brand-blue/20" : "border-slate-200 bg-white dark:border-navy-700 dark:bg-navy-900",
    ready ? (primary ? "hover:brightness-110" : "hover:border-brand-blue") : "cursor-wait opacity-60");
  const body = (<>
    <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-xl", primary ? "bg-white/20" : "bg-slate-100 text-brand-blue dark:bg-navy-800 dark:text-blue-300")}>{ready || disabled ? icon : <Spinner className="h-5 w-5" />}</span>
    <span>
      <span className="flex items-center gap-2 font-semibold">{title} <IconDownload className="h-4 w-4 opacity-70" /></span>
      <span className={cx("mt-1 block text-sm", primary ? "text-white/85" : "text-slate-600 dark:text-slate-400")}>{ready || disabled ? text : t.building}</span>
    </span>
  </>);
  return ready ? <a href={href} download={name} className={cls}>{body}</a> : <div className={cls} aria-busy={!disabled}>{body}</div>;
}

export function summaryRows(t, form, gen, lang){
  const s = gen.s, d = depsOf(form);
  const stages = [...new Set((gen.webinar ? gen.demo : gen.steps).map(x => x.stage))].map(n => stageLabel(n, lang));
  return [
    [t.sumEnv, (t.envNames[form.envSource] || "—") + (form.envSource === "aws" ? ` (${form.awsKind.toUpperCase()})` : form.envSource === "azure" ? ` (${form.azureKind === "aks" ? "AKS" : "VM + k3s"})` : form.envSource === "ovh" ? ` (${form.ovhKind === "mks" ? "MKS" : "instance + k3s"})` : form.envSource === "gcp" ? ` (${form.gcpKind === "gke" ? "GKE" : "VM + k3s"})` : "")],
    [t.sumDeploy, t.deployNames[form.preset] || "—"],
    [t.rtTitle, form.DX_RUNTIME === "core" ? t.rtCore : t.rtCompose],
    [t.sumHost, `https://${s.DX_HOST || "—"}`],
    [t.sumPlatform, `${s.platform}${s.openshift ? "" : ` · Ingress ${s.INGRESS_CLASS}`} · ${s.SC_RWO} / ${s.SC_RWX}`],
    ...stages.map((x, i) => [i === 0 ? (lang === "es" ? "Etapas" : "Stages") : "", x]),
    ["Namespaces", `${s.DX_NS} · ${s.SHARED_NS}`],
    [lang === "es" ? "Dependencias" : "Dependencies", Object.entries(d).filter(([, v]) => v).map(([k]) => ({ldap: "OpenLDAP", pg: "PostgreSQL", llm: "LiteLLM", mcp: "EUROPESIP MCP"})[k]).join(", ") || "—"],
    ["HCL registry", s.HCL_HARBOR_USER || "—"],
  ];
}
