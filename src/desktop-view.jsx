// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// The parts of the page that only the desktop app shows (#61): the banner of a new version (in-app update,
// desktop/update.go) and the save notes at the top; in the cloud screens, the status of the cloud functions (they run
// in the WSL 2 distribution and start on demand when the user clicks Check, #82); on the download page, "Save as a
// folder" and "Run install.sh in WSL". Nothing about WSL is shown or checked until a step needs it.
import {useEffect, useState} from "react";
import {Button, Callout, Card, Code, Badge, Spinner, cx} from "./ui.jsx";
import {desktopCall, saveFolder} from "./desktop.js";

const TX = {
  en: {
    retry: "Try again", check: "Check again", details: "Details", hide: "Hide", stop: "Stop",
    preparing: "Starting the cloud functions in WSL (the first time it downloads the tools, a few minutes)…", starting: "Starting the server in WSL…",
    running: d => d && d !== "local" ? `Cloud functions running in ${d} (WSL 2)` : "Cloud functions running",
    idle: "When you click Check, the app starts the cloud functions in WSL 2 (the first time it downloads the tools, a few minutes). They stop when you close the app.",
    failed: "The cloud functions could not start",
    wslT: "This step needs WSL 2",
    noWsl: "This step runs scripts in WSL 2, and WSL is not installed. The app installs nothing by itself: open PowerShell as administrator, run this command, restart Windows and click Check again.",
    noDistro: "WSL has no Linux distribution yet. Run this command, open Ubuntu once from the Start menu to create your user, then click Check again.",
    wsl1: "Your distribution uses WSL 1. This step needs WSL 2: convert it with this command (or install Ubuntu with wsl --install).",
    altCloud: "Without WSL you can still generate the installation here (Save as a folder works without it), or use the web installer in Docker on a machine with Docker (docker run --rm -p 8080:8080 ghcr.io/europesip/hcl-dx-compose-installer), which has the cloud functions built in.",
    altRun: "Without WSL: copy the dx-install folder to a Linux machine that reaches your cluster and run ./install.sh there (see RUNBOOK.md).",
    azNeedT: "The Azure CLI is missing in WSL",
    azNeed: d => `The Azure functions use the Azure CLI (az). It is not in your WSL distribution${d ? ` (${d})` : ""}, and the app cannot install it there: it goes into a Python virtual environment, which needs the python3-venv package, and installing a package needs sudo, which the app never uses. Run this command once in a WSL terminal: it asks for your Linux password (the one you chose when you created your WSL user), which you type in that terminal only. Then click Check again: the app installs the Azure CLI (a few minutes).`,
    azNeedOther: "Your distribution has no apt-get: install the Python venv module (or the Azure CLI) with its package manager, then click Check again.",
    azOpenTerm: c => `Open WSL terminal to run: ${c}`, azTermOpened: "Terminal opened: type your Linux password there, wait until it says Done, then click Check again.",
    azRecheck: "Check again", azInstalling: "Installing the Azure CLI in WSL (a few minutes): follow it in the status of the cloud functions above (Details).",
    azStillMissing: "python3-venv is still missing: run the command in the terminal and wait until it says Done.",
    saved: "Saved:", folderSaved: "Installation folder:", show: "Show in folder", dismiss: "Dismiss",
    saveFolder: "Save as a folder…", saveFolderT: "Unpacks dx-install/ into a folder you choose, ready to run in WSL or on a Linux machine.",
    run: s => `Run ${s} in WSL`, chooseFolder: "Choose where to create the dx-install folder",
    runNote: "Opens a WSL terminal in that folder. Keep the terminal open until the installation ends.",
    upAvail: (v, c) => `A new version of DX Installer Wizard is available: ${v} (you have ${c}).`,
    upHow: "The app downloads it, checks its SHA-256 and its signature (Europe SIP Communications, S.L.), installs it and restarts. Your data and answers are kept.",
    upInstall: "Install and restart", upNotes: "Release notes", upLater: "Later", upDownload: "Download it",
    upManual: "Install it from the release page (in-app installation is only available in the Windows app).",
    upState: {downloading: "Downloading the update…", verifying: "Checking the SHA-256 and the signature…", installing: "Installing: the app restarts in a moment…"},
  },
  es: {
    retry: "Reintentar", check: "Comprobar de nuevo", details: "Detalles", hide: "Ocultar", stop: "Detener",
    preparing: "Iniciando las funciones de la nube en WSL (la primera vez descarga las herramientas, unos minutos)…", starting: "Iniciando el servidor en WSL…",
    running: d => d && d !== "local" ? `Funciones de la nube en marcha en ${d} (WSL 2)` : "Funciones de la nube en marcha",
    idle: "Al pulsar Comprobar, la aplicación inicia las funciones de la nube en WSL 2 (la primera vez descarga las herramientas, unos minutos). Se detienen al cerrar la aplicación.",
    failed: "No se pudieron iniciar las funciones de la nube",
    wslT: "Este paso necesita WSL 2",
    noWsl: "Este paso ejecuta scripts en WSL 2, y WSL no está instalado. La aplicación no instala nada por su cuenta: abre PowerShell como administrador, ejecuta este comando, reinicia Windows y pulsa Comprobar de nuevo.",
    noDistro: "WSL aún no tiene ninguna distribución de Linux. Ejecuta este comando, abre Ubuntu una vez desde el menú Inicio para crear tu usuario y pulsa Comprobar de nuevo.",
    wsl1: "Tu distribución usa WSL 1. Este paso necesita WSL 2: conviértela con este comando (o instala Ubuntu con wsl --install).",
    altCloud: "Sin WSL puedes generar igualmente la instalación aquí (Guardar como carpeta funciona sin él), o usar el instalador web en Docker en una máquina con Docker (docker run --rm -p 8080:8080 ghcr.io/europesip/hcl-dx-compose-installer), que ya trae las funciones de la nube.",
    altRun: "Sin WSL: copia la carpeta dx-install a una máquina Linux que llegue a tu clúster y ejecuta allí ./install.sh (consulta RUNBOOK.md).",
    azNeedT: "Falta el Azure CLI en WSL",
    azNeed: d => `Las funciones de Azure usan el Azure CLI (az). No está en tu distribución de WSL${d ? ` (${d})` : ""} y la aplicación no puede instalarlo ahí: va en un entorno virtual de Python, que necesita el paquete python3-venv, e instalar un paquete necesita sudo, que la aplicación nunca usa. Ejecuta este comando una vez en un terminal de WSL: te pide tu contraseña de Linux (la que elegiste al crear tu usuario de WSL), que escribes solo en ese terminal. Después pulsa Comprobar de nuevo: la aplicación instala el Azure CLI (unos minutos).`,
    azNeedOther: "Tu distribución no tiene apt-get: instala el módulo venv de Python (o el Azure CLI) con su gestor de paquetes y pulsa Comprobar de nuevo.",
    azOpenTerm: c => `Abrir un terminal de WSL para ejecutar: ${c}`, azTermOpened: "Terminal abierto: escribe allí tu contraseña de Linux, espera a que diga Done y pulsa Comprobar de nuevo.",
    azRecheck: "Comprobar de nuevo", azInstalling: "Instalando el Azure CLI en WSL (unos minutos): síguelo en el estado de las funciones de la nube, arriba (Detalles).",
    azStillMissing: "Sigue faltando python3-venv: ejecuta el comando en el terminal y espera a que diga Done.",
    saved: "Guardado:", folderSaved: "Carpeta de la instalación:", show: "Mostrar en la carpeta", dismiss: "Cerrar",
    saveFolder: "Guardar como carpeta…", saveFolderT: "Descomprime dx-install/ en la carpeta que elijas, lista para ejecutarse en WSL o en una máquina Linux.",
    run: s => `Ejecutar ${s} en WSL`, chooseFolder: "Elige dónde crear la carpeta dx-install",
    runNote: "Abre un terminal de WSL en esa carpeta. Mantén el terminal abierto hasta que termine la instalación.",
    upAvail: (v, c) => `Hay una versión nueva de DX Installer Wizard: ${v} (tienes la ${c}).`,
    upHow: "La aplicación la descarga, comprueba su SHA-256 y su firma (Europe SIP Communications, S.L.), la instala y se reinicia. Tus datos y respuestas se mantienen.",
    upInstall: "Instalar y reiniciar", upNotes: "Notas de la versión", upLater: "Más tarde", upDownload: "Descargarla",
    upManual: "Instálala desde la página de la versión (la instalación desde la aplicación solo está en la aplicación de Windows).",
    upState: {downloading: "Descargando la actualización…", verifying: "Comprobando el SHA-256 y la firma…", installing: "Instalando: la aplicación se reinicia enseguida…"},
  },
};
const tx = lang => TX[lang] || TX.en;

// The state of the cloud functions (GET /api/desktop/backend), shared by the cloud screens and the download page.
// "dxi-cloud" tells the page (App.jsx) that it changed, so /api/info is read again (the cloud views turn on).
let snap = null, timer = null, waiting = 0;
const subs = new Set();
const busyState = s => s && (s.state === "preparing" || s.state === "starting");
export const wslMissing = s => !!(s && s.wsl && s.wsl.checked && !s.wsl.ready);
function emit(s){
  const prev = snap && snap.state;
  snap = s; subs.forEach(f => f(s));
  if (s.state !== prev) window.dispatchEvent(new CustomEvent("dxi-cloud", {detail: {state: s.state}}));
  clearTimeout(timer);   // follow it while it starts (every second) and while it runs and is shown (every 5 s)
  if (!waiting && subs.size && (busyState(s) || s.state === "running")) timer = setTimeout(() => cloudState(), busyState(s) ? 1000 : 5000);
}
// cloudState: the state now; the first call checks WSL (only when a step needs it).
export function cloudState(path = "/backend", method){
  return desktopCall(path, method ? {method} : {}).then(s => { emit(s); return s; })
    .catch(e => { const s = {...(snap || {}), state: "failed", error: String(e.message || e)}; emit(s); return s; });
}
const cloudErr = m => { const e = new Error(m); e.cloud = true; return e; };   // shown by <CloudStatus>, not by the screen

// ensureCloud: in the app, start the cloud functions when they are not running and wait until they answer. A cloud
// screen calls it on Check; when WSL is missing it throws (e.cloud) and <CloudStatus> shows what to do.
export async function ensureCloud(){
  waiting++;
  try {
    let s = await cloudState();
    if (wslMissing(s)) throw cloudErr(s.wsl.problem || "WSL 2 is not available");
    if (s.state === "running") return s;
    if (!busyState(s)) s = await cloudState("/backend/start", "POST");
    while (busyState(s)) { await new Promise(r => setTimeout(r, 1000)); s = await cloudState(); }
    if (s.state !== "running") throw cloudErr(s.error || "the cloud functions could not start");
    return s;
  } finally { waiting--; if (snap) emit(snap); }
}

function useCloud(check){
  const [s, setS] = useState(snap);
  useEffect(() => { subs.add(setS); if (check) cloudState(); else if (snap) emit(snap); return () => { subs.delete(setS); }; }, []);
  return s;
}

// What to do when WSL is missing: the command, Check again and the alternatives (cloud screens or Run install.sh).
function WslMissing({T, s, alt}){
  const w = s.wsl || {};
  const fix = {"no-wsl": ["wsl --install", T.noWsl], "no-distro": ["wsl --install -d Ubuntu-24.04", T.noDistro],
    "wsl1-only": [`wsl --set-version ${(w.distros || [])[0]?.name || "Ubuntu"} 2`, T.wsl1]}[w.code] || ["wsl --install", w.problem];
  return (
    <div data-testid="wsl-missing">
      <Callout tone="warn" title={T.wslT}>{fix[1]}</Callout>
      <Code lang="powershell">{fix[0]}</Code>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => cloudState("/wsl/check", "POST")}>{T.check}</Button>
      </div>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{alt}</p>
    </div>
  );
}

// In a cloud screen of the app: the status of the cloud functions. Opening the screen checks WSL; Check (in the
// screen) starts them through ensureCloud. No start button: they start when they are needed.
export function CloudStatus({lang}){
  const T = tx(lang);
  const s = useCloud(true);
  const [open, setOpen] = useState(false);
  if (!s) return null;
  const st = s.state, lines = s.lines || [];
  const details = lines.length > 0 && <Button variant="ghost" className="!px-3 !py-1" onClick={() => setOpen(o => !o)}>{open ? T.hide : T.details}</Button>;
  const log = open && <pre className="mt-3 max-h-56 overflow-auto rounded-xl bg-navy-950 p-3 font-mono text-[11.5px] leading-relaxed text-slate-200">{lines.slice(-60).join("\n")}</pre>;
  if (wslMissing(s) && st !== "running") return <Card className="mt-5" data-testid="cloud-functions"><WslMissing T={T} s={s} alt={T.altCloud} /></Card>;
  return (
    <div className="mt-5" data-testid="cloud-functions">
      {busyState(s) ? (
        <Callout tone="info"><div className="flex flex-wrap items-center gap-3"><Spinner /><span className="min-w-0 flex-1">{(s.step && s.step !== "") ? s.step : st === "preparing" ? T.preparing : T.starting}</span>{details}</div>{log}</Callout>
      ) : st === "failed" ? (
        <Callout tone="error" title={T.failed}>
          <div className="flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1 break-words">{s.error}</span>
            <Button variant="secondary" className="!px-3 !py-1" onClick={() => ensureCloud().catch(() => {})}>{T.retry}</Button>{details}</div>{log}
        </Callout>
      ) : st === "running" ? (
        <div className="flex flex-wrap items-center gap-3"><Badge tone="green">{T.running(s.wsl && s.wsl.distro)}</Badge>
          <Button variant="ghost" className="!px-3 !py-1" onClick={() => cloudState("/backend/stop", "POST")}>{T.stop}</Button>{details}{log && <div className="w-full">{log}</div>}</div>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-400">{T.idle}</p>
      )}
    </div>
  );
}

// The banner of a new version (the app checks update.json a few seconds after it starts, and from Help › Check for
// updates). "Later" hides it until the next start.
export function UpdateBanner({lang}){
  const T = tx(lang);
  const [u, setU] = useState(null), [hidden, setHidden] = useState(""), [err, setErr] = useState("");
  const refresh = () => desktopCall("/update").then(setU).catch(() => {});
  useEffect(() => { refresh(); }, []);
  // every 2 s while it installs, every 15 s until the first check, then every 10 min (Help › Check for updates)
  const busy = !!u?.state, waiting = u && u.enabled && !u.checked;
  useEffect(() => { if (!u || !u.enabled) return; const id = setInterval(refresh, busy ? 2000 : waiting ? 15000 : 600000); return () => clearInterval(id); }, [busy, waiting, u?.enabled]);
  if (!u || !u.available || hidden === u.version) return null;
  const install = async () => { setErr(""); try { setU(await desktopCall("/update/install", {method: "POST"})); } catch (e) { setErr(String(e.message || e)); } };
  return (
    <div data-testid="update-banner"><Callout tone="info">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1"><b>{T.upAvail(u.version, u.current)}</b> <span className="text-xs">{u.canInstall ? T.upHow : T.upManual}</span></span>
        {busy ? <span className="inline-flex items-center gap-2 text-xs"><Spinner />{T.upState[u.state] || u.state}</span> : <>
          {u.canInstall && <Button className="!px-3 !py-1" onClick={install}>{T.upInstall}</Button>}
          {u.releaseUrl && <a href={u.releaseUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold underline">{u.canInstall ? T.upNotes : T.upDownload}</a>}
          <Button variant="ghost" className="!px-3 !py-1" onClick={() => setHidden(u.version)}>{T.upLater}</Button>
        </>}
      </div>
      {(err || (!busy && u.error)) && <p className="mt-2 text-xs text-red-700 dark:text-red-300">{err || u.error}</p>}
    </Callout></div>
  );
}

// Under the header, in the app: only the banner of a new version and the notes of what was saved (no WSL, #82).
export function DesktopNotes({lang}){
  const T = tx(lang);
  const [note, setNote] = useState(null);
  useEffect(() => {
    const on = e => setNote(e.detail || null);
    window.addEventListener("dxi-desktop", on); return () => window.removeEventListener("dxi-desktop", on);
  }, []);
  const shown = note && (note.kind === "saved" || note.kind === "folder" || note.kind === "error");
  return (
    <div className="space-y-3 [&:not(:empty)]:mb-6" data-testid="desktop-notes">
      <UpdateBanner lang={lang} />
      {shown && (
        <Callout tone={note.kind === "error" ? "error" : "ok"}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1 break-all">{note.kind === "error" ? note.message : <>{note.kind === "folder" ? T.folderSaved : T.saved} <span className="font-mono">{note.path}</span></>}</span>
            {note.path && <Button variant="secondary" className="!px-3 !py-1" onClick={() => desktopCall("/reveal", {method: "POST", body: {path: note.path}}).catch(() => {})}>{T.show}</Button>}
            <Button variant="ghost" className="!px-3 !py-1" onClick={() => setNote(null)}>{T.dismiss}</Button>
          </div>
        </Callout>
      )}
    </div>
  );
}

// Azure screen in the app: the Azure CLI needs python3-venv in WSL (not in the default Ubuntu 24.04), which needs sudo.
// The app explains it, opens a WSL terminal with the fixed command (the user types their own password there) and,
// on Check again, (re)starts the cloud functions, which then install the Azure CLI without sudo.
export function AzurePrereqCard({lang}){
  const T = tx(lang);
  const [p, setP] = useState(null), [note, setNote] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [installing, setInstalling] = useState(false);
  const check = () => desktopCall("/azure/prereq").then(x => { setP(x); return x; }).catch(e => { setErr(String(e.message || e)); return null; });
  useEffect(() => { check(); }, []);
  // while the cloud functions install the Azure CLI, look again every 10 s
  useEffect(() => { if (!installing) return; const id = setInterval(() => check().then(x => x && x.ready && setInstalling(false)), 10000); return () => clearInterval(id); }, [installing]);
  // only when WSL is ready (otherwise the status of the cloud functions already says what is missing)
  if (!p || p.ready || !p.distro || (!p.problem && !installing)) return null;
  const terminal = async () => {
    setErr(""); setNote("");
    try { await desktopCall("/azure/prereq/terminal", {method: "POST"}); setNote(T.azTermOpened); } catch (e) { setErr(String(e.message || e)); }
  };
  const recheck = async () => {
    setErr(""); setNote(""); setBusy(true);
    const x = await check();
    if (x && !x.ready && x.venv) {   // python3-venv is there now: the cloud functions install the Azure CLI when they start
      const b = await cloudState();
      if (b.state === "running" || b.state === "failed") await cloudState("/backend/stop", "POST");
      ensureCloud().catch(() => {});
      setInstalling(true);
    } else if (x && !x.ready) setNote(T.azStillMissing);
    setBusy(false);
  };
  return (
    <Card className="mt-5" data-testid="azure-prereq">
      <Callout tone="warn" title={T.azNeedT}>{installing ? T.azInstalling : p.command ? T.azNeed(p.distro) : !p.apt ? T.azNeedOther : p.problem}</Callout>
      {p.command && !installing && <Code lang="bash">{p.command}</Code>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {p.command && !installing && <Button onClick={terminal}>{T.azOpenTerm(p.command)}</Button>}
        {installing ? <Spinner />
          : <Button variant="secondary" disabled={busy} onClick={recheck}>{busy && <Spinner />}{T.azRecheck}</Button>}
      </div>
      {note && <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{note}</p>}
      {err && <Callout tone="error" className="mt-3">{err}</Callout>}
    </Card>
  );
}

// Download page: unpack the zip into a folder (no WSL needed) and run the installation in WSL (checked on the click).
export function DesktopFolderActions({lang, href, webinar, disabled}){
  const T = tx(lang);
  const [folder, setFolder] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [asked, setAsked] = useState(false);
  const s = useCloud(false);
  const script = webinar ? "prepare.sh" : "install.sh";
  const save = async () => {
    setErr(""); setBusy(true);
    try { const j = await saveFolder(href, T.chooseFolder); if (j.path) setFolder(j.path); }
    catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  };
  const run = async () => {
    setErr(""); setAsked(true);
    const x = await cloudState();   // checks WSL now, the first time
    if (wslMissing(x)) return;
    desktopCall("/run-install", {method: "POST", body: {path: folder, script}}).catch(e => setErr(String(e.message || e)));
  };
  const noWsl = asked && wslMissing(s);
  return (
    <Card data-testid="desktop-folder">
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={disabled || !href || busy} onClick={save}>{busy && <Spinner />}{T.saveFolder}</Button>
        {folder && <Button variant="secondary" onClick={run}>{T.run(script)}</Button>}
      </div>
      <p className={cx("mt-2 text-sm text-slate-600 dark:text-slate-400")}>{folder ? <>{T.folderSaved} <span className="break-all font-mono">{folder}</span>. {T.runNote}</> : T.saveFolderT}</p>
      {noWsl && <div className="mt-4"><WslMissing T={T} s={s} alt={T.altRun} /></div>}
      {err && <Callout tone="error" className="mt-3">{err}</Callout>}
    </Card>
  );
}
