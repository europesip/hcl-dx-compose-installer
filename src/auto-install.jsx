// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Automatic DX installation right after the page creates a cloud environment (#96), and the environments the page
// created, found again days later to delete them.
//   - AutoInstallOptions: in the cloud screens, the opt-in ("install DX automatically when the environment is ready",
//     off by default, with the reasons to prefer two steps), the host name (automatic nip.io name, or an own name with
//     the DNS record that the user creates at their own DNS provider) and an optional Let's Encrypt certificate.
//   - IpNotice: the public IP as soon as the environment has it, with the DNS record to create (2.19.1: in parallel).
//   - AutoInstallPanel: in the last step, the installation itself (server/install.mjs): it starts on its own, waits for
//     the environment, shows every step of install.sh with its state (retry from a failed step), and with an own name
//     checks the DNS only at the end, before the certificate.
//   - FindEnvs: the environments of the account found by their dx-installer label, plus the ones created from here,
//     each with its Delete button.
// The settings are not answers of the installation (they are not exported nor written in the folder): they live in
// localStorage (dxi-auto, dxi-envs).
import {useEffect, useRef, useState} from "react";
import {Card, H2, Button, Field, Input, Check, Callout, Code, Segmented, Badge, Spinner, IconCheck, IconWarn, IconTrash, cx} from "./ui.jsx";
import {api} from "./aws.js";
import {zipBytes, secretValues} from "./bundle.js";

const HOST_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const LB_KINDS = ["eks", "aks", "mks", "gke"];   // the public IP is the load balancer of Traefik: known near the end
const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } };

// ---- settings (dxi-auto) --------------------------------------------------------------------------------------------
const DEF = {on: false, hostMode: "auto", host: "", le: false, email: "", envJob: "", cloud: "", envName: "", kind: "", installJob: ""};
export const loadAuto = () => ({...DEF, ...read("dxi-auto", {})});
export function saveAuto(patch){ const v = {...loadAuto(), ...patch}; write("dxi-auto", v); window.dispatchEvent(new Event("dxi-auto")); return v; }
export function useAuto(){
  const [a, setA] = useState(loadAuto);
  useEffect(() => { const on = () => setA(loadAuto()); window.addEventListener("dxi-auto", on); return () => window.removeEventListener("dxi-auto", on); }, []);
  return [a, saveAuto];
}
// the automatic installation is ready to go with these settings (the own name needs a valid name, keys and e-mail)
export function autoReady(a){
  if (!a.on || a.hostMode !== "own" || a.kind === "rosa") return true;
  return HOST_RE.test(a.host) && (!a.le || EMAIL_RE.test(a.email));
}
// the DX host of the installation: the own name, or the automatic name of the environment
const ownName = a => a.on && a.hostMode === "own" && a.kind !== "rosa";   // ROSA: always the name of the OpenShift router
export const autoHost = (a, envHost) => ownName(a) && HOST_RE.test(a.host) ? a.host : envHost;
// called by the cloud screens when they start creating an environment with the option on
export function autoStarted(cloud, job, kind){ return saveAuto({envJob: job.id, cloud, envName: job.name, kind, installJob: ""}); }

// ---- environments created from here (dxi-envs) ----------------------------------------------------------------------
export const knownEnvs = cloud => read("dxi-envs", []).filter(e => !cloud || e.cloud === cloud);
export function rememberEnv(e){ write("dxi-envs", [...read("dxi-envs", []).filter(x => !(x.cloud === e.cloud && x.name === e.name)), {...e, created: e.created || new Date().toISOString()}]); window.dispatchEvent(new Event("dxi-envs")); }
// after an environment is deleted: forget it
export async function envDeleted(cloud, name){
  write("dxi-envs", read("dxi-envs", []).filter(x => !(x.cloud === cloud && x.name === name))); window.dispatchEvent(new Event("dxi-envs"));
}

const TX = {
  en: {
    on: "Install DX automatically when the environment is ready",
    onHint: "Off by default. You keep answering the wizard while the environment is created; at the last step the installation starts on its own and shows every step.",
    two: "Possible, but we recommend two steps (create the environment, then install DX):",
    twoWhy: ["you check the new cluster first (nodes, storage, the RWX test) before DX is on it;",
      "you create the DNS record calmly, and install DX from the start with your final host name and its certificate;",
      "if something fails, you know in which stage."],
    hostAuto: "Automatic name (nip.io)", hostOwn: "My own name",
    hostAutoT: "dx-demo.<IP>.nip.io: nothing to configure. For tests and demos, not for production.",
    host: "Host name of DX", hostHint: "A name of a domain you manage, e.g. dx.example.com",
    ownT: "Create the DNS record yourself, at your DNS provider. As soon as the environment has its public IP (a few minutes before it is ready), this page shows the record to create. The installation does not wait for it: installing DX does not need the DNS; it is only checked at the end, before the certificate and to open the portal by its name.",
    dnsManualLb: "Managed Kubernetes: the public IP is the load balancer of the cluster, known near the end of its creation.",
    le: "Let's Encrypt certificate for this name", leHint: "cert-manager and a ClusterIssuer with the HTTP-01 challenge (port 80 must reach the cluster). Until it is ready, DX keeps its self-signed certificate.",
    email: "E-mail for Let's Encrypt", rosaNote: "ROSA: DX uses the automatic name of the OpenShift router.",
    ipNow: "Public IP of the environment", ipRecord: "Create this record at your DNS provider now, while DX is installed:",
    panel: "Automatic installation on", phases: ["Environment", "Install DX", "DNS", "Certificate", "Ready"],
    waitEnv: "Waiting for the environment", waitIp: "Waiting for the public IP of the environment to name DX",
    waitDns: (h, v) => `DX is installed. Waiting until ${h} resolves to ${v} to ask Let's Encrypt for the certificate`, until: m => `it keeps checking for ${m} more min, then it pauses`,
    paused: (h, v) => `DX is installed, but ${h} does not resolve to ${v} yet. Create the record at your DNS provider, then check again.`, cont: "Check again", skip: "Finish without certificate",
    noDns: (h, v) => `DX is installed, but ${h} does not resolve to ${v} yet: create the record at your DNS provider to open the portal by its name.`,
    start: "Install DX now", starting: "Starting…", cancel: "Cancel", retry: id => `Retry from ${id}`, discard: "Discard its folder",
    discardT: "The folder of a failed installation stays in the installer (it holds your answers) so it can be retried; discard it when you are done.",
    done: "DX is installed", open: "Open the portal", user: "Sign in as wpsadmin with the password you chose in step 4.",
    tlsLe: "Let's Encrypt certificate", tlsSelf: "self-signed certificate (the browser warns once)",
    failed: "The installation stopped", cancelled: "Cancelled", showLog: "Show the log", hideLog: "Hide the log",
    errs: "Fix the errors of the folder first (above).", envFailed: "The environment was not created: the installation cannot start.",
    envGone: "The environment of this installation is no longer known by the installer (it restarted?): download the folder and run install.sh.",
    steps: (d, n) => `${d} of ${n} steps`, skipped: "optional check, skipped", min: m => `${m} min`,
    find: "Find my environments", finding: "Looking…", found: n => `${n} environment(s) found by their dx-installer label`,
    none: "No environment of the installer found here.", known: "Created from this app", del: "Delete", region: "Region",
    findHint: "Read-only: it lists what carries the dx-installer label (or name) in this account, project or resource group.",
  },
  es: {
    on: "Instalar DX automáticamente cuando el entorno esté listo",
    onHint: "Desactivado por defecto. Sigues contestando el asistente mientras se crea el entorno; en el último paso la instalación empieza sola y muestra cada paso.",
    two: "Es posible, pero recomendamos dos pasos (crear el entorno y luego instalar DX):",
    twoWhy: ["compruebas antes el clúster nuevo (nodos, almacenamiento, la prueba RWX) sin DX encima;",
      "creas el registro DNS con calma e instalas DX desde el principio con tu nombre de host definitivo y su certificado;",
      "si algo falla, sabes en qué fase."],
    hostAuto: "Nombre automático (nip.io)", hostOwn: "Mi propio nombre",
    hostAutoT: "dx-demo.<IP>.nip.io: no hay que configurar nada. Para pruebas y demos, no para producción.",
    host: "Nombre de host de DX", hostHint: "Un nombre de un dominio que gestiones, p. ej. dx.example.com",
    ownT: "El registro DNS lo creas tú, en tu proveedor de DNS. En cuanto el entorno tenga su IP pública (unos minutos antes de estar listo), esta página muestra el registro que hay que crear. La instalación no lo espera: instalar DX no necesita el DNS; solo se comprueba al final, antes del certificado y para abrir el portal por su nombre.",
    dnsManualLb: "Kubernetes gestionado: la IP pública es el balanceador del clúster, que se conoce cerca del final de su creación.",
    le: "Certificado de Let's Encrypt para este nombre", leHint: "cert-manager y un ClusterIssuer con el reto HTTP-01 (el puerto 80 debe llegar al clúster). Hasta que esté listo, DX mantiene su certificado autofirmado.",
    email: "Correo para Let's Encrypt", rosaNote: "ROSA: DX usa el nombre automático del router de OpenShift.",
    ipNow: "IP pública del entorno", ipRecord: "Crea ahora este registro en tu proveedor de DNS, mientras se instala DX:",
    panel: "Instalación automática en", phases: ["Entorno", "Instalar DX", "DNS", "Certificado", "Listo"],
    waitEnv: "Esperando al entorno", waitIp: "Esperando a la IP pública del entorno para poner nombre a DX",
    waitDns: (h, v) => `DX está instalado. Esperando a que ${h} resuelva a ${v} para pedir el certificado a Let's Encrypt`, until: m => `sigue comprobando ${m} min más y después se pausa`,
    paused: (h, v) => `DX está instalado, pero ${h} todavía no resuelve a ${v}. Crea el registro en tu proveedor de DNS y vuelve a comprobar.`, cont: "Comprobar de nuevo", skip: "Terminar sin certificado",
    noDns: (h, v) => `DX está instalado, pero ${h} todavía no resuelve a ${v}: crea el registro en tu proveedor de DNS para abrir el portal por su nombre.`,
    start: "Instalar DX ahora", starting: "Empezando…", cancel: "Cancelar", retry: id => `Reintentar desde ${id}`, discard: "Descartar su carpeta",
    discardT: "La carpeta de una instalación fallida se queda en el instalador (tiene tus respuestas) para poder reintentar; descártala cuando termines.",
    done: "DX está instalado", open: "Abrir el portal", user: "Entra como wpsadmin con la contraseña que elegiste en el paso 4.",
    tlsLe: "certificado de Let's Encrypt", tlsSelf: "certificado autofirmado (el navegador avisa una vez)",
    failed: "La instalación se ha parado", cancelled: "Cancelada", showLog: "Ver el log", hideLog: "Ocultar el log",
    errs: "Corrige antes los errores de la carpeta (arriba).", envFailed: "El entorno no se ha creado: la instalación no puede empezar.",
    envGone: "El instalador ya no conoce el entorno de esta instalación (¿se reinició?): descarga la carpeta y ejecuta install.sh.",
    steps: (d, n) => `${d} de ${n} pasos`, skipped: "comprobación opcional, omitida", min: m => `${m} min`,
    find: "Buscar mis entornos", finding: "Buscando…", found: n => `${n} entorno(s) encontrados por su etiqueta dx-installer`,
    none: "No hay aquí ningún entorno del instalador.", known: "Creados desde esta app", del: "Borrar", region: "Región",
    findHint: "Solo lectura: lista lo que lleva la etiqueta (o el nombre) dx-installer en esta cuenta, proyecto o grupo de recursos.",
  },
};

// ---- the opt-in, in the cloud screens ----------------------------------------------------------------------------------
export function AutoInstallOptions({lang, kind}){
  const x = TX[lang] || TX.en, [a, set] = useAuto();
  const rosa = kind === "rosa";
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-navy-700" data-testid="auto-install">
      <Check checked={a.on} onChange={v => set({on: v})} hint={x.onHint}>{x.on}</Check>
      {a.on && <>
        <Callout tone="info"><b>{x.two}</b><ul className="mt-1 list-disc space-y-0.5 pl-5">{x.twoWhy.map(w => <li key={w}>{w}</li>)}</ul></Callout>
        {rosa ? <p className="text-xs text-slate-500">{x.rosaNote}</p> : <>
          <Segmented value={a.hostMode} onChange={v => set({hostMode: v})} options={[["auto", x.hostAuto], ["own", x.hostOwn]]} />
          {a.hostMode === "auto" ? <p className="text-xs text-slate-500">{x.hostAutoT}</p> : <>
            <Field label={x.host} hint={x.hostHint}><Input mono value={a.host} onChange={e => set({host: e.target.value.trim().toLowerCase()})} placeholder="dx.example.com" /></Field>
            {a.host && !HOST_RE.test(a.host) && <Callout tone="error">{x.hostHint}</Callout>}
            <p className="text-xs text-slate-500">{x.ownT}{LB_KINDS.includes(kind) ? " " + x.dnsManualLb : ""}</p>
            <Check checked={a.le} onChange={v => set({le: v})} hint={x.leHint}>{x.le}</Check>
            {a.le && <Field label={x.email}><Input value={a.email} onChange={e => set({email: e.target.value.trim()})} placeholder="admin@example.com" /></Field>}
          </>}
        </>}
      </>}
    </div>
  );
}

// ---- the public IP, as soon as the environment job has it --------------------------------------------------------------
export function IpNotice({lang, job}){
  const x = TX[lang] || TX.en, [a] = useAuto();
  if (!job?.ip || job.action !== "create" || !a.on || a.envJob !== job.id) return null;
  const own = ownName(a) && HOST_RE.test(a.host);
  const rec = job.lb ? `${a.host}.  CNAME  ${job.lb}` : `${a.host}.  A  ${job.ip}`;
  return (
    <Callout tone={own ? "warn" : "info"} className="mt-4" title={`${x.ipNow}: ${job.ip}`}>
      {own && <><div className="mb-1">{x.ipRecord}</div><Code>{rec}</Code></>}
    </Callout>
  );
}

// ---- the installation, in the last step ---------------------------------------------------------------------------------
const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

export function AutoInstallPanel({lang, form, set, gen}){
  const x = TX[lang] || TX.en, [a, save] = useAuto();
  const [env, setEnv] = useState(null), [inst, setInst] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [log, setLog] = useState(false);
  const es = useRef(null), started = useRef(false), logRef = useRef(null);
  const errors = gen.check.err;

  // the environment job (every 3 s until it ends) and the installation job (server-sent events)
  useEffect(() => {
    let alive = true, tm;
    const poll = async () => {
      try { const j = await api(`/api/jobs/${a.envJob}`); if (!alive) return; setEnv(j); if (j.status === "running") tm = setTimeout(poll, 3000); }
      catch { if (alive) setEnv({status: "gone"}); }
    };
    if (a.envJob) poll();
    return () => { alive = false; clearTimeout(tm); };
  }, [a.envJob]);
  useEffect(() => { if (a.installJob) follow(a.installJob); return () => es.current?.close(); }, []);
  // the environment is remembered for "Find my environments" even if its screen was left while it was created
  useEffect(() => { const r = env?.result; if (env?.status === "done" && r?.name && !knownEnvs(a.cloud).some(e => e.name === r.name))
    rememberEnv({cloud: a.cloud, kind: r.type, name: r.name, region: r.region, resourceGroup: r.resourceGroup, project: r.project}); }, [env?.status]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [inst?.lines?.length, log]);

  // the host of DX: the own name at once; the automatic one when the environment has its IP
  const ip = env?.ip || env?.result?.publicIp || "";
  const own = ownName(a);
  const host = own ? a.host : env?.result?.dxHost || (ip ? `dx-demo.${ip}.nip.io` : "");
  useEffect(() => {
    if (!host || inst) return;
    const patch = {DX_HOST: host};
    if (env?.status === "done" && env.result) Object.assign(patch, {platform: env.result.platform || form.platform, SC_RWO: env.result.scRwo || form.SC_RWO, SC_RWX: env.result.scRwx || form.SC_RWX});
    if (Object.entries(patch).some(([k, v]) => v && form[k] !== v)) set(patch);
  }, [host, env?.status]);
  // it starts on its own once the folder is right for this host
  const canStart = !inst && !errors.length && host && form.DX_HOST === host && env && env.status !== "failed" && env.status !== "cancelled" && env.status !== "gone" && autoReady(a);
  useEffect(() => { if (canStart && !a.installJob && !started.current) start(); }, [canStart]);

  function follow(id){
    es.current?.close();
    const src = new EventSource(`/api/installs/${id}/events`); es.current = src;
    setInst(j => ({...(j || {}), lines: []}));
    src.addEventListener("state", e => setInst(j => ({...j, ...JSON.parse(e.data)})));
    src.addEventListener("line", e => setInst(j => ({...j, lines: [...(j?.lines || []).slice(-1500), JSON.parse(e.data)]})));
    src.addEventListener("end", e => { setInst(j => ({...j, ...JSON.parse(e.data)})); src.close(); });
    src.onerror = () => { /* the browser retries */ };
  }
  async function start(){
    started.current = true; setBusy(true); setErr("");
    try {
      const entries = gen.entries.filter(e => e.name.startsWith("dx-install/"));
      const zip = b64(zipBytes(entries));
      const body = {env: a.envJob, host, hostMode: own ? "own" : "auto", zip, steps: gen.steps.map(s => ({id: s.id, stage: s.lab, title: s.title, opt: !!s.opt})),
        mask: secretValues(gen.s), dxNs: gen.s.DX_NS, dxRelease: gen.s.DX_RELEASE, ingressClass: gen.s.INGRESS_CLASS || "traefik",
        bindPassword: form.AD_BIND_PASSWORD || "", ...(own ? {letsencrypt: a.le, acmeEmail: a.email} : {})};
      const j = await api("/api/installs", {method: "POST", body});
      save({installJob: j.id}); setInst(j); follow(j.id);
    } catch (e) { setErr(e.message); started.current = false; } finally { setBusy(false); }
  }
  const post = async (what, body) => { try { const j = await api(`/api/installs/${inst.id}/${what}`, {method: "POST", body}); setInst(i => ({...i, ...j})); if (what === "retry") follow(inst.id); } catch (e) { setErr(e.message); } };

  const steps = inst?.steps || [], doneN = steps.filter(s => s.state === "done" || s.state === "skipped").length;
  const phaseIx = !inst ? 0 : {queued: 0, env: 0, install: 1, dns: 2, "dns-paused": 2, tls: 3, done: 4}[inst.phase] ?? 1;
  const tone = inst?.status === "failed" || inst?.status === "cancelled" ? "error" : inst?.status === "done" ? "ok" : "running";
  const groups = [...steps.reduce((m, s) => m.set(s.stage, [...(m.get(s.stage) || []), s]), new Map())];
  const mins = inst?.started ? Math.round(((inst.ended || Date.now()) - inst.started) / 60000) : 0;
  const target = env?.lb || ip;

  return (
    <Card className="mb-5 rise" data-testid="auto-install-panel">
      <div className="flex flex-wrap items-center gap-3">
        {tone === "running" ? <Spinner className="h-5 w-5 text-brand-blue" /> : tone === "ok" ? <IconCheck className="h-5 w-5 text-emerald-600" /> : <IconWarn className="h-5 w-5 text-rose-600" />}
        <H2 className="!mb-0">{x.panel} <span className="font-mono text-base">{a.envName}</span></H2>
        <span className="ml-auto text-xs text-slate-500">{host && <span className="font-mono">{host}</span>}{mins > 0 && ` · ${x.min(mins)}`}</span>
      </div>
      <ol className="mt-4 grid grid-cols-5 gap-2 text-center text-xs">
        {x.phases.map((p, i) => {
          const skip = (i === 2 && !own) || (i === 3 && !(own && a.le));
          const st = inst?.status === "done" || i < phaseIx ? "done" : i === phaseIx ? tone : "pending";
          return <li key={p} className={cx("rounded-lg border px-1 py-2", skip && "opacity-40", st === "done" ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
            : st === "running" ? "border-brand-blue bg-blue-50 font-semibold text-brand-blue dark:bg-blue-500/10 dark:text-blue-200" : st === "error" ? "border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200" : "border-slate-200 text-slate-500 dark:border-navy-700")}>{p}</li>;
        })}
      </ol>
      {errors.length > 0 && !inst && <Callout tone="error" className="mt-4">{x.errs}</Callout>}
      {env?.status === "failed" && !inst && <Callout tone="error" className="mt-4">{x.envFailed}</Callout>}
      {env?.status === "gone" && <Callout tone="warn" className="mt-4">{x.envGone}</Callout>}
      {!inst && env?.status === "running" && <p className="mt-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Spinner />{host ? x.waitEnv : x.waitIp}: {(env.steps || []).slice(-1)[0] || "…"}</p>}
      {inst?.phase === "env" && <p className="mt-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Spinner />{x.waitEnv}: {(env?.steps || []).slice(-1)[0] || "…"}</p>}
      {inst && (inst.phase === "dns" || inst.phase === "dns-paused") && inst.status === "running" && (
        <Callout tone={inst.phase === "dns-paused" ? "warn" : "info"} className="mt-4">
          {inst.phase === "dns-paused" ? x.paused(host, target) : <>{x.waitDns(host, target)} <span className="text-xs">({x.until(Math.max(0, Math.round((inst.dnsWaitUntil - Date.now()) / 60000)))})</span></>}
          {target && <Code>{env?.lb ? `${host}.  CNAME  ${env.lb}` : `${host}.  A  ${target}`}</Code>}
          <div className="mt-2 flex gap-2">
            {inst.phase === "dns-paused" && <Button onClick={() => post("continue")}>{x.cont}</Button>}
            <Button variant="secondary" onClick={() => post("skip")}>{x.skip}</Button>
          </div>
        </Callout>
      )}
      {err && <Callout tone="error" className="mt-4">{err}</Callout>}
      {own && target && (!inst || ["queued", "env", "install"].includes(inst.phase)) && inst?.status !== "failed" && (
        <Callout tone="warn" className="mt-4"><div className="mb-1">{x.ipRecord}</div><Code>{env?.lb ? `${host}.  CNAME  ${env.lb}` : `${host}.  A  ${target}`}</Code></Callout>
      )}
      {!inst && !a.installJob && <div className="mt-4"><Button onClick={start} disabled={!canStart || busy}>{busy ? <><Spinner />{x.starting}</> : x.start}</Button></div>}

      {steps.length > 0 && <>
        <div className="mt-4 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-navy-800">
            <div className={cx("h-2 rounded-full transition-all duration-700", tone === "error" ? "bg-rose-500" : "brand-gradient")} style={{width: `${Math.round(doneN / steps.length * 100)}%`}} />
          </div>
          <span className="text-xs">{x.steps(doneN, steps.length)}</span>
        </div>
        <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {groups.map(([stage, list]) => (
            <div key={stage}>
              <div className="mb-1 text-xs font-bold uppercase tracking-wider brand-text">{stage}</div>
              <ol className="space-y-1 text-sm">
                {list.map(s => (
                  <li key={s.id} className="flex items-center gap-2">
                    {s.state === "done" ? <IconCheck className="h-4 w-4 shrink-0 text-emerald-600" /> : s.state === "running" ? <Spinner className="h-3.5 w-3.5 shrink-0 text-brand-blue" />
                      : s.state === "failed" ? <IconWarn className="h-4 w-4 shrink-0 text-rose-600" /> : s.state === "skipped" ? <span className="grid h-4 w-4 shrink-0 place-items-center text-slate-400">–</span>
                      : <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300 dark:border-navy-600" />}
                    <span className="w-9 shrink-0 font-mono text-xs text-brand-blue dark:text-blue-300">{s.id}</span>
                    <span className={cx("truncate", s.state === "pending" || s.state === "skipped" ? "text-slate-400" : "text-slate-700 dark:text-slate-300", s.state === "running" && "font-semibold")}>{s.title}</span>
                    {s.state === "skipped" && <span className="ml-auto shrink-0 text-xs text-slate-400">{x.skipped}</span>}
                    {s.secs != null && <span className="ml-auto shrink-0 text-xs text-slate-400">{s.secs >= 60 ? `${Math.round(s.secs / 60)} min` : `${s.secs}s`}</span>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </>}

      {inst?.status === "done" && own && inst.dnsOk === false && <Callout tone="warn" className="mt-5">{x.noDns(host, target)}<Code>{env?.lb ? `${host}.  CNAME  ${env.lb}` : `${host}.  A  ${target}`}</Code></Callout>}
      {inst?.status === "done" && (
        <Callout tone="ok" className="mt-5" title={x.done}>
          <a href={inst.url} target="_blank" rel="noreferrer" className="break-all font-mono font-semibold underline">{inst.url}</a>
          <div className="mt-1">{x.user}</div>
          <div className="mt-1 text-xs">{inst.tls === "letsencrypt" ? x.tlsLe : x.tlsSelf}</div>
        </Callout>
      )}
      {(inst?.status === "failed" || inst?.status === "cancelled") && (
        <Callout tone="error" className="mt-5" title={inst.status === "cancelled" ? x.cancelled : x.failed}>
          <div className="break-words">{inst.error}</div>
          {inst.kept && <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => post("retry", {from: inst.current || undefined})}>{x.retry(inst.current || steps.find(s => s.state !== "done")?.id || "")}</Button>
            <Button variant="secondary" onClick={() => post("discard")}>{x.discard}</Button>
          </div>}
          {inst.kept && <p className="mt-2 text-xs">{x.discardT}</p>}
        </Callout>
      )}
      {inst?.status === "running" && <div className="mt-4"><Button variant="secondary" onClick={() => post("cancel")}>{x.cancel}</Button></div>}
      {inst && <>
        <button type="button" onClick={() => setLog(!log)} className="mt-4 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white">{log ? x.hideLog : x.showLog}</button>
        {log && <pre ref={logRef} className="mt-2 max-h-96 overflow-auto rounded-xl bg-navy-950 p-3 font-mono text-[11.5px] leading-relaxed text-slate-300">{(inst.lines || []).join("\n")}</pre>}
      </>}
    </Card>
  );
}

// ---- the environments of the account, to delete them days later --------------------------------------------------------
export function FindEnvs({lang, cloud, kind, creds, params, canList, onDelete}){
  const x = TX[lang] || TX.en, [job, setJob] = useState(null), [, bump] = useState(0), es = useRef(null);
  useEffect(() => { const on = () => bump(n => n + 1); window.addEventListener("dxi-envs", on); return () => { window.removeEventListener("dxi-envs", on); es.current?.close(); }; }, []);
  async function find(){
    try {
      const j = await api("/api/jobs", {method: "POST", body: {kind, action: "list", params: {...params, name: "list"}, creds}});
      setJob(j); es.current?.close();
      const src = new EventSource(`/api/jobs/${j.id}/events`); es.current = src;
      src.addEventListener("end", e => { setJob(JSON.parse(e.data)); src.close(); });
    } catch (e) { setJob({status: "failed", error: e.message}); }
  }
  const known = knownEnvs(cloud), found = job?.envs || [];
  const rows = [...found.map(e => ({...e, seen: true})), ...known.filter(k => !found.some(f => f.name === k.name && f.kind === k.kind)).map(k => ({...k, mine: true}))];
  return (
    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-navy-800" data-testid="find-envs">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={find} disabled={!canList || job?.status === "running"}>{job?.status === "running" ? <><Spinner />{x.finding}</> : x.find}</Button>
        <span className="text-xs text-slate-500">{x.findHint}</span>
      </div>
      {job?.status === "failed" && <Callout tone="error">{job.error}</Callout>}
      {job?.status === "done" && <p className="text-xs text-slate-500">{found.length ? x.found(found.length) : x.none}</p>}
      {rows.length > 0 && (
        <table className="w-full text-sm"><tbody>
          {rows.map(e => (
            <tr key={e.kind + e.name} className="border-b border-slate-100 last:border-0 dark:border-navy-800">
              <td className="py-2 pr-3 font-mono">{e.name}</td>
              <td className="py-2 pr-3 text-xs text-slate-500">{e.kind}{e.region ? ` · ${e.region}` : ""}{e.publicIp ? ` · ${e.publicIp}` : ""}{e.created ? ` · ${String(e.created).slice(0, 10)}` : ""}</td>
              <td className="py-2 pr-3">{e.mine && <Badge tone="blue">{x.known}</Badge>}</td>
              <td className="py-2 text-right"><Button variant="danger" onClick={() => onDelete(e.kind, e.name, e.region, e.resourceGroup)} disabled={!canList}><IconTrash className="h-4 w-4" />{x.del}</Button></td>
            </tr>
          ))}
        </tbody></table>
      )}
    </div>
  );
}
