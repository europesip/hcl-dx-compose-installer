// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// DX Installer Wizard: a guided flow in five phases (welcome, environment, deployment, details,
// download), one view at a time, with a progress bar.
// Version and build time, set by vite.config.js at build time
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const BUILD_TIME = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : new Date().toISOString();
import {useEffect, useMemo, useState} from "react";
import {TEXTS, detectLang} from "./i18n.js";
import {DEFAULTS, NO_STORE, normalise} from "./state.js";
import {cx, IconCheck, IconHome, Modal, Button} from "./ui.jsx";
import {Welcome, EnvQuestion, EnvOwn, EnvCreate, EnvLocal, Deploy, DeployCustom, Details, Download} from "./views.jsx";
import {EnvAws} from "./aws-view.jsx";
import {EnvAzure} from "./azure-view.jsx";
import {EnvOvh} from "./ovh-view.jsx";
import {EnvGcp} from "./gcp-view.jsx";
import {ConfigButton} from "./config-view.jsx";
import {desktopInfo, desktopCall} from "./desktop.js";
import {emptyDefaults, fillPatch, loadDefaults, saveDefaults, mergeDefaults} from "./defaults.js";
import {DesktopNotes} from "./desktop-view.jsx";

const PHASE = {welcome: 0, env: 1, "env-own": 1, "env-create": 1, "env-wsl": 1, "env-linux": 1, "env-aws": 1, "env-azure": 1, "env-ovh": 1, "env-gcp": 1, deploy: 2, "deploy-custom": 2, details: 3, download: 4};
// the EN/ES choice saved before this page load (the effect below saves the detected one at once)
const SAVED_LANG = (() => { try { return localStorage.getItem("dxi-lang"); } catch { return null; } })();
// #87: the views of the environment step, for the label of an unfinished process
const ENV_OF = {"env-own": "own", "env-wsl": "wsl", "env-linux": "linux", "env-aws": "aws", "env-azure": "azure", "env-ovh": "ovh", "env-gcp": "gcp"};
const store = {
  get(k, d){ try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } },
};

export default function App(){
  const [lang, setLangState] = useState(detectLang);
  const t = TEXTS[lang];
  const [form, setForm] = useState(() => normalise({...DEFAULTS, ...store.get("dxi-form", {})}));
  // #87: the app always opens on Home; an unfinished process (the screen it was on, saved in dxi-view, or the one kept
  // when the user went Home, dxi-resume) is offered to continue, and stays resumable from Home
  const [view, setView] = useState("welcome");
  const [history, setHistory] = useState([]);
  const [envPick, setEnvPick] = useState(() => store.get("dxi-envpick", ""));
  const [resume, setResume] = useState(() => {
    const v = store.get("dxi-view", "welcome");
    if (v && v !== "welcome" && v in PHASE) return {view: v, history: store.get("dxi-history", []), envPick: store.get("dxi-envpick", ""), at: (store.get("dxi-resume", null) || {}).at || null};
    const r = store.get("dxi-resume", null);
    return r && r.view in PHASE && r.view !== "welcome" ? r : null;
  });
  const [askResume, setAskResume] = useState(() => !!resume), [askDiscard, setAskDiscard] = useState(false);
  // the default values of the Configuration dialog (#83): loaded before the views (the cloud screens start from them)
  const [defaults, setDefaults] = useState(emptyDefaults), [defStore, setDefStore] = useState("session"), [defReady, setDefReady] = useState(false);
  const [info, setInfo] = useState(null);   // the server (null: not asked yet, false: no server)
  const [imported, setImported] = useState(0);   // bumped by a configuration import (#66): the view opens again with it

  useEffect(() => { document.documentElement.lang = lang; document.title = t.app; try { localStorage.setItem("dxi-lang", lang); } catch { /* */ } }, [lang]);
  useEffect(() => { const keep = {...form}; for (const k of NO_STORE) delete keep[k]; store.set("dxi-form", keep); }, [form]);
  useEffect(() => {
    store.set("dxi-view", view); store.set("dxi-history", history); store.set("dxi-envpick", envPick);
    if (view !== "welcome") setResume({view, history, envPick, at: new Date().toISOString()});
  }, [view, history, envPick]);
  useEffect(() => { store.set("dxi-resume", resume); }, [resume]);
  const [desktop, setDesktop] = useState(false);   // the desktop app (#61): its /api/desktop/info, or false in a browser
  const loadInfo = () => fetch("/api/info").then(r => r.ok ? r.json() : false).then(setInfo).catch(() => setInfo(false));
  useEffect(() => { loadInfo(); desktopInfo().then(d => { if (d && !SAVED_LANG && (d.lang === "en" || d.lang === "es")) setLangState(d.lang); setDesktop(d); }); }, []);
  // the defaults fill the values that still have their factory value (never what the user typed)
  useEffect(() => {
    desktopInfo().then(d => loadDefaults(d ? desktopCall : null)).then(r => {
      setDefaults(r.defaults); setDefStore(r.store);
      setForm(f => normalise({...f, ...fillPatch(f, r.defaults)}));
    }).catch(() => {}).finally(() => setDefReady(true));
  }, []);
  // the desktop app (#85): without a choice saved in the page, it starts in the language of the app (the Windows display
  // language, or the last choice); then the menu bar and the native dialogs follow the EN/ES of the page
  useEffect(() => { if (desktop) desktopCall("/lang", {method: "POST", body: {lang}}).catch(() => {}); }, [lang, desktop]);
  // the cloud functions of the app (#82) started or stopped: the cloud views read /api/info again
  useEffect(() => { const on = () => loadInfo(); window.addEventListener("dxi-cloud", on); return () => window.removeEventListener("dxi-cloud", on); }, []);
  useEffect(() => { window.scrollTo({top: 0, behavior: "smooth"}); }, [view]);
  if (!(view in PHASE)) setView("welcome");

  const set = patch => setForm(f => normalise({...f, ...(typeof patch === "function" ? patch(f) : patch)}));
  const go = v => { setHistory(h => [...h, view]); setView(v); };
  const back = () => setHistory(h => { const p = h[h.length - 1]; if (p) setView(p); return h.slice(0, -1); });
  // a new process: the answers go back to the factory values plus the defaults (#83); always asked first (#87)
  const restart = () => {
    setHistory([]); setView("welcome"); setEnvPick(""); setForm(normalise({...DEFAULTS, ...fillPatch(DEFAULTS, defaults)}));
    setResume(null); setAskResume(false);
  };
  // Home (#87): the process stays as it is (answers, screen, history) and can be resumed from Home
  const goHome = () => { setAskResume(false); if (view === "welcome") return; setView("welcome"); setHistory([]); };
  const doResume = () => { if (!resume) return; setAskResume(false); setEnvPick(resume.envPick || ""); setHistory(resume.history || []); setView(resume.view); };
  useEffect(() => { const on = () => goHome(); window.addEventListener("dxi-home", on); return () => window.removeEventListener("dxi-home", on); });   // View → Home of the app menu
  const onSaveDefaults = async (d, {remember}) => {
    const r = await saveDefaults(d, {desktop: desktop ? desktopCall : null, remember});
    setDefaults(r.defaults); setDefStore(r.store);
    setForm(f => normalise({...f, ...fillPatch(f, r.defaults)}));
    return r;
  };
  // "Save as default" of step 4 and the cloud screens: an explicit click, merged into the saved defaults
  const saveAsDefault = patch => onSaveDefaults(mergeDefaults(defaults, patch), {remember: defStore === "device"});
  const resumeInfo = resume && {
    process: [ENV_OF[resume.view] ? t.envNames[ENV_OF[resume.view]] : form.envSource ? t.envNames[form.envSource] : "", ({all: t.dAll, custom: t.dCustom, webinar: t.dWeb})[form.preset] || ""].filter(Boolean).join(" · "),
    step: t.phases[PHASE[resume.view] ?? 0], at: resume.at ? new Date(resume.at).toLocaleString(lang === "es" ? "es-ES" : "en-GB", {dateStyle: "medium", timeStyle: "short"}) : "",
  };

  const ctx = {t, lang, form, set, go, back, info, envPick, setEnvPick, restart: () => setAskDiscard(true), desktop, defaults, saveAsDefault,
    resume: resumeInfo, onResume: doResume, onDiscard: () => setAskDiscard(true)};
  const phase = PHASE[view] ?? 0;

  const View = useMemo(() => ({welcome: Welcome, env: EnvQuestion, "env-own": EnvOwn, "env-create": EnvCreate, "env-wsl": EnvLocal, "env-linux": EnvLocal,
    "env-aws": EnvAws, "env-azure": EnvAzure, "env-ovh": EnvOvh, "env-gcp": EnvGcp, deploy: Deploy, "deploy-custom": DeployCustom, details: Details, download: Download})[view] || Welcome, [view]);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur dark:border-navy-800 dark:bg-navy-950/85">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <button type="button" onClick={goHome} className="flex shrink-0 items-center gap-3" aria-label={t.home}>
            <img src="/europesip-logo.svg" alt="EUROPESIP" className="logo-light h-6 sm:h-7" />
            <img src="/europesip-logo-white.svg" alt="EUROPESIP" className="logo-dark h-6 sm:h-7" />
          </button>
          <span className="hidden h-6 w-px bg-slate-200 dark:bg-navy-700 sm:block" />
          <span className="hidden truncate text-sm font-semibold text-slate-700 dark:text-slate-200 sm:block">{t.app}</span>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={goHome} title={t.home} aria-label={t.home} data-testid="home"
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:border-navy-700 dark:text-slate-300 dark:hover:text-white">
              <IconHome className="h-4 w-4" /><span className="hidden sm:inline">{t.home}</span>
            </button>
            <ConfigButton t={t} form={form} set={set} version={APP_VERSION} onImported={() => setImported(n => n + 1)}
              defaults={defaults} defStore={defStore} onSaveDefaults={onSaveDefaults} />
          </div>
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs font-semibold dark:border-navy-700" role="group" aria-label="Language">
            {["en", "es"].map(l => (
              <button key={l} type="button" onClick={() => setLangState(l)} aria-pressed={lang === l}
                className={cx("rounded-md px-2.5 py-1 uppercase", lang === l ? "brand-gradient text-white" : "text-slate-500 hover:text-slate-900 dark:hover:text-white")}>{l}</button>
            ))}
          </div>
        </div>
        <Progress phases={t.phases} phase={phase} t={t} />
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {desktop && <DesktopNotes lang={lang} />}
        {view !== "welcome" && (
          <nav aria-label={t.breadcrumb} className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500" data-testid="breadcrumb">
            <button type="button" onClick={goHome} className="font-semibold text-brand-blue hover:underline dark:text-blue-300">{t.home}</button>
            <span aria-hidden="true">›</span><span>{t.phases[phase]}</span>
            {ENV_OF[view] && <><span aria-hidden="true">›</span><span>{t.envNames[ENV_OF[view]]}</span></>}
          </nav>
        )}
        {(defReady || view === "welcome") && <View key={`${view}-${imported}`} {...ctx} view={view} />}
        <Modal open={askResume && !!resume && view === "welcome"} title={t.resumeTitle} onClose={() => setAskResume(false)}
          actions={<><Button variant="secondary" onClick={() => setAskResume(false)}>{t.resumeHome}</Button><Button onClick={doResume}>{t.resumeGo}</Button></>}>
          <p>{t.resumeP}</p>
          {resumeInfo && <ResumeFacts t={t} r={resumeInfo} />}
          <p className="text-xs text-slate-500">{t.resumeKept}</p>
        </Modal>
        <Modal open={askDiscard} title={t.discardTitle} onClose={() => setAskDiscard(false)}
          actions={<><Button variant="secondary" onClick={() => setAskDiscard(false)}>{t.cancel2}</Button><Button variant="danger" onClick={() => { setAskDiscard(false); restart(); }}>{t.discardOk}</Button></>}>
          <p>{t.discardP}</p>
        </Modal>
      </main>

      <footer className="border-t border-slate-200 py-6 text-xs text-slate-500 dark:border-navy-800 dark:text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>EUROPESIP · {t.footer} · <a className="underline hover:text-slate-800 dark:hover:text-slate-300" href="https://github.com/europesip/hcl-dx-compose-installer" target="_blank" rel="noreferrer">GitHub</a></span>
          <span title={`${t.builtAt} ${BUILD_TIME}`} className="font-mono text-xs">v{APP_VERSION} · {t.builtAt} {BUILD_TIME.slice(0, 16).replace("T", " ")} UTC{info && info.version && info.version !== APP_VERSION ? ` · server ${info.version}` : ""}</span>
          <span className="max-w-xl sm:text-right">{t.footerHcl}</span>
        </div>
      </footer>
    </div>
  );
}

export function ResumeFacts({t, r}){
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-3 text-sm dark:bg-navy-950" data-testid="resume-facts">
      {r.process && <><dt className="text-slate-500">{t.resumeProcess}</dt><dd className="font-semibold text-slate-900 dark:text-white">{r.process}</dd></>}
      <dt className="text-slate-500">{t.resumeStep}</dt><dd className="font-semibold text-slate-900 dark:text-white">{r.step}</dd>
      {r.at && <><dt className="text-slate-500">{t.resumeWhen}</dt><dd>{r.at}</dd></>}
    </dl>
  );
}

function Progress({phases, phase, t}){
  const pct = (phase / (phases.length - 1)) * 100;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-3 sm:px-6">
      {/* phone: a compact bar */}
      <div className="sm:hidden">
        <div className="mb-1.5 flex justify-between text-xs font-medium"><span className="text-slate-900 dark:text-white">{phases[phase]}</span><span className="text-slate-500">{t.stepOf(phase + 1, phases.length)}</span></div>
        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-navy-800"><div className="brand-gradient h-1.5 rounded-full transition-all duration-500" style={{width: `${Math.max(pct, 6)}%`}} /></div>
      </div>
      {/* wider: the phases with their marks */}
      <ol className="relative hidden items-center justify-between sm:flex">
        <div className="absolute left-4 right-4 top-4 h-1 rounded-full bg-slate-200 dark:bg-navy-800" aria-hidden="true" />
        <div className="brand-gradient absolute left-4 top-4 h-1 rounded-full transition-all duration-500" style={{width: `calc((100% - 2rem) * ${pct / 100})`}} aria-hidden="true" />
        {phases.map((p, i) => (
          <li key={p} className="relative z-10 flex flex-col items-center gap-1.5" aria-current={i === phase ? "step" : undefined}>
            <span className={cx("grid h-9 w-9 place-items-center rounded-full border-2 text-sm font-bold transition-all",
              i < phase ? "brand-gradient border-transparent text-white" : i === phase ? "border-brand-blue bg-white text-brand-blue ring-4 ring-brand-blue/15 dark:bg-navy-950 dark:text-blue-300" : "border-slate-300 bg-white text-slate-400 dark:border-navy-700 dark:bg-navy-950")}>
              {i < phase ? <IconCheck className="h-4 w-4" /> : i + 1}
            </span>
            <span className={cx("text-xs font-medium", i === phase ? "text-slate-900 dark:text-white" : "text-slate-500")}>{p}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

