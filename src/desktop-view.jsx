// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// The parts of the page that only the desktop app shows (#61): the WSL panel (the cloud functions run in the WSL 2
// distribution, started on demand), the banner of a new version (in-app update, desktop/update.go) and, on the
// download page, "Save as a folder" and "Run install.sh in WSL".
import {useEffect, useState} from "react";
import {Button, Callout, Card, Code, Badge, Spinner, cx} from "./ui.jsx";
import {desktopCall, saveFolder} from "./desktop.js";

const TX = {
  en: {
    title: "Cloud functions (WSL 2)",
    off: "Not started. Generating the installation needs nothing else; to create an environment in AWS, Azure, OVHcloud or Google Cloud, start them.",
    start: "Start the cloud functions", stop: "Stop", retry: "Try again", check: "Check again", details: "Details", hide: "Hide",
    preparing: "Preparing WSL (the first time it downloads the tools, a few minutes)…", starting: "Starting the server in WSL…",
    running: d => `Running in ${d}`, failed: "Could not start",
    distro: d => `Distribution: ${d} (WSL 2)`,
    noWsl: "WSL is not installed. The app installs nothing by itself: open PowerShell as administrator, run this command, restart Windows and click Check again.",
    noDistro: "WSL has no Linux distribution yet. Run this command, open Ubuntu once from the Start menu to create your user, then click Check again.",
    wsl1: "Your distribution uses WSL 1. The cloud functions need WSL 2: convert it with this command (or install Ubuntu with wsl --install).",
    cloudHint: "In the desktop app this runs in WSL 2. Start the cloud functions to use it; they stop when you close the app.",
    azNeedT: "The Azure CLI is missing in WSL",
    azNeed: d => `The Azure functions use the Azure CLI (az). It is not in your WSL distribution${d ? ` (${d})` : ""}, and the app cannot install it there: it goes into a Python virtual environment, which needs the python3-venv package, and installing a package needs sudo, which the app never uses. Run this command once in a WSL terminal: it asks for your Linux password (the one you chose when you created your WSL user), which you type in that terminal only. Then click Check again: the app installs the Azure CLI (a few minutes).`,
    azNeedOther: "Your distribution has no apt-get: install the Python venv module (or the Azure CLI) with its package manager, then click Check again.",
    azOpenTerm: c => `Open WSL terminal to run: ${c}`, azTermOpened: "Terminal opened: type your Linux password there, wait until it says Done, then click Check again.",
    azRecheck: "Check again", azInstalling: "Installing the Azure CLI in WSL (a few minutes): follow it in the Cloud functions panel at the top.",
    azStillMissing: "python3-venv is still missing: run the command in the terminal and wait until it says Done.",
    saved: "Saved:", folderSaved: "Installation folder:", show: "Show in folder", dismiss: "Dismiss",
    saveFolder: "Save as a folder…", saveFolderT: "Unpacks dx-install/ into a folder you choose, ready to run with WSL.",
    run: s => `Run ${s} in WSL`, chooseFolder: "Choose where to create the dx-install folder",
    runNote: "Opens a WSL terminal in that folder. Keep the terminal open until the installation ends.",
    upAvail: (v, c) => `A new version of DX Installer Wizard is available: ${v} (you have ${c}).`,
    upHow: "The app downloads it, checks its SHA-256 and its signature (Europe SIP Communications, S.L.), installs it and restarts. Your data and answers are kept.",
    upInstall: "Install and restart", upNotes: "Release notes", upLater: "Later", upDownload: "Download it",
    upManual: "Install it from the release page (in-app installation is only available in the Windows app).",
    upState: {downloading: "Downloading the update…", verifying: "Checking the SHA-256 and the signature…", installing: "Installing: the app restarts in a moment…"},
  },
  es: {
    title: "Funciones de la nube (WSL 2)",
    off: "Sin iniciar. Para generar la instalación no hace falta nada más; para crear un entorno en AWS, Azure, OVHcloud o Google Cloud, inícialas.",
    start: "Iniciar las funciones de la nube", stop: "Detener", retry: "Reintentar", check: "Comprobar de nuevo", details: "Detalles", hide: "Ocultar",
    preparing: "Preparando WSL (la primera vez descarga las herramientas, unos minutos)…", starting: "Iniciando el servidor en WSL…",
    running: d => `En marcha en ${d}`, failed: "No se pudo iniciar",
    distro: d => `Distribución: ${d} (WSL 2)`,
    noWsl: "WSL no está instalado. La aplicación no instala nada por su cuenta: abre PowerShell como administrador, ejecuta este comando, reinicia Windows y pulsa Comprobar de nuevo.",
    noDistro: "WSL aún no tiene ninguna distribución de Linux. Ejecuta este comando, abre Ubuntu una vez desde el menú Inicio para crear tu usuario y pulsa Comprobar de nuevo.",
    wsl1: "Tu distribución usa WSL 1. Las funciones de la nube necesitan WSL 2: conviértela con este comando (o instala Ubuntu con wsl --install).",
    cloudHint: "En la aplicación de escritorio esto se ejecuta en WSL 2. Inicia las funciones de la nube para usarlo; se detienen al cerrar la aplicación.",
    azNeedT: "Falta el Azure CLI en WSL",
    azNeed: d => `Las funciones de Azure usan el Azure CLI (az). No está en tu distribución de WSL${d ? ` (${d})` : ""} y la aplicación no puede instalarlo ahí: va en un entorno virtual de Python, que necesita el paquete python3-venv, e instalar un paquete necesita sudo, que la aplicación nunca usa. Ejecuta este comando una vez en un terminal de WSL: te pide tu contraseña de Linux (la que elegiste al crear tu usuario de WSL), que escribes solo en ese terminal. Después pulsa Comprobar de nuevo: la aplicación instala el Azure CLI (unos minutos).`,
    azNeedOther: "Tu distribución no tiene apt-get: instala el módulo venv de Python (o el Azure CLI) con su gestor de paquetes y pulsa Comprobar de nuevo.",
    azOpenTerm: c => `Abrir un terminal de WSL para ejecutar: ${c}`, azTermOpened: "Terminal abierto: escribe allí tu contraseña de Linux, espera a que diga Done y pulsa Comprobar de nuevo.",
    azRecheck: "Comprobar de nuevo", azInstalling: "Instalando el Azure CLI en WSL (unos minutos): síguelo en el panel Funciones de la nube, arriba.",
    azStillMissing: "Sigue faltando python3-venv: ejecuta el comando en el terminal y espera a que diga Done.",
    saved: "Guardado:", folderSaved: "Carpeta de la instalación:", show: "Mostrar en la carpeta", dismiss: "Cerrar",
    saveFolder: "Guardar como carpeta…", saveFolderT: "Descomprime dx-install/ en la carpeta que elijas, lista para ejecutarse con WSL.",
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

const go = path => desktopCall(path, {method: "POST"}).catch(e => ({state: "failed", error: String(e.message || e)}));
export const startCloud = () => { window.dispatchEvent(new CustomEvent("dxi-desktop", {detail: {kind: "start"}})); return go("/backend/start"); };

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

// The WSL panel, under the header. onReady: the server answers, so /api/info changes (the cloud views turn on).
export function DesktopPanel({lang, onChange}){
  const T = tx(lang);
  const [b, setB] = useState(null), [open, setOpen] = useState(false), [note, setNote] = useState(null);
  const refresh = () => desktopCall("/backend").then(setB).catch(() => {});
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    const on = e => { const d = e.detail || {}; if (d.kind === "start") setTimeout(refresh, 300); else setNote(d); };
    window.addEventListener("dxi-desktop", on); return () => window.removeEventListener("dxi-desktop", on);
  }, []);
  const busy = b && (b.state === "preparing" || b.state === "starting");
  // every second while it starts; every 5 s while it runs (to notice that it stopped)
  useEffect(() => { if (!busy && b?.state !== "running") return; const id = setInterval(refresh, busy ? 1000 : 5000); return () => clearInterval(id); }, [busy, b?.state]);
  const st = b && b.state;
  useEffect(() => { if (st) onChange && onChange(st); }, [st]);
  if (!b) return null;
  const w = b.wsl || {};
  const act = async p => { setB(await go(p)); setTimeout(refresh, 300); };
  const missing = !w.ready && w.checked && b.runtime === "wsl";
  const fix = {"no-wsl": ["wsl --install", T.noWsl], "no-distro": ["wsl --install -d Ubuntu-24.04", T.noDistro],
    "wsl1-only": [`wsl --set-version ${(w.distros || [])[0]?.name || "Ubuntu"} 2`, T.wsl1]}[w.code] || ["wsl --install", w.problem];
  const status = missing ? <Badge tone="amber">WSL</Badge>
    : st === "running" ? <Badge tone="green">{T.running(w.distro)}</Badge>
    : busy ? <span className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><Spinner />{b.step || (st === "preparing" ? T.preparing : T.starting)}</span>
    : st === "failed" ? <Badge tone="amber">{T.failed}</Badge> : <span className="text-xs text-slate-500">{T.off}</span>;
  return (
    <div className="mb-6 space-y-3" data-testid="desktop-panel">
      <UpdateBanner lang={lang} />
      <Card className="!p-3 sm:!p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">{T.title}</span>
          {w.ready && b.runtime === "wsl" && <span className="text-xs text-slate-500">{T.distro(w.distro)}</span>}
          <span className="min-w-0 flex-1">{status}</span>
          {missing ? <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => act("/wsl/check")}>{T.check}</Button>
            : st === "running" ? <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => act("/backend/stop")}>{T.stop}</Button>
            : !busy && <Button className="!px-3 !py-1.5" onClick={() => act("/backend/start")}>{st === "failed" ? T.retry : T.start}</Button>}
          {!missing && (b.lines || []).length > 0 && <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setOpen(o => !o)}>{open ? T.hide : T.details}</Button>}
        </div>
        {missing && <div className="mt-3"><Callout tone="warn">{fix[1]}</Callout><Code lang="powershell">{fix[0]}</Code></div>}
        {st === "failed" && b.error && <Callout tone="error" className="mt-3">{b.error}</Callout>}
        {open && <pre className="mt-3 max-h-56 overflow-auto rounded-xl bg-navy-950 p-3 font-mono text-[11.5px] leading-relaxed text-slate-200">{(b.lines || []).slice(-60).join("\n")}</pre>}
      </Card>
      {note && (note.kind === "saved" || note.kind === "folder" || note.kind === "error") && (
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

// In a cloud screen without the server: in the app, start the cloud functions instead of downloading the scripts.
export function DesktopCloudCard({lang}){
  const T = tx(lang);
  const [busy, setBusy] = useState(false);
  return (
    <Card className="mt-5">
      <Callout tone="info">{T.cloudHint}</Callout>
      <Button className="mt-4" disabled={busy} onClick={async () => { setBusy(true); await startCloud(); }}>{busy ? <Spinner /> : null}{T.start}</Button>
    </Card>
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
  // only when WSL is ready (otherwise the panel at the top already says what is missing)
  if (!p || p.ready || !p.distro || (!p.problem && !installing)) return null;
  const terminal = async () => {
    setErr(""); setNote("");
    try { await desktopCall("/azure/prereq/terminal", {method: "POST"}); setNote(T.azTermOpened); } catch (e) { setErr(String(e.message || e)); }
  };
  const recheck = async () => {
    setErr(""); setNote(""); setBusy(true);
    const x = await check();
    if (x && !x.ready && x.venv) {   // python3-venv is there now: the cloud functions install the Azure CLI when they start
      const b = await desktopCall("/backend").catch(() => ({}));
      if (b.state === "running" || b.state === "failed") await desktopCall("/backend/stop", {method: "POST"}).catch(() => {});
      await startCloud();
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
      {note && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{note}</p>}
      {err && <Callout tone="error" className="mt-3">{err}</Callout>}
    </Card>
  );
}

// Download page: unpack the zip into a folder and run the installation in WSL.
export function DesktopFolderActions({lang, href, webinar, disabled}){
  const T = tx(lang);
  const [folder, setFolder] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const script = webinar ? "prepare.sh" : "install.sh";
  const save = async () => {
    setErr(""); setBusy(true);
    try { const j = await saveFolder(href, T.chooseFolder); if (j.path) setFolder(j.path); }
    catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  };
  const run = () => desktopCall("/run-install", {method: "POST", body: {path: folder, script}}).catch(e => setErr(String(e.message || e)));
  return (
    <Card data-testid="desktop-folder">
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={disabled || !href || busy} onClick={save}>{busy && <Spinner />}{T.saveFolder}</Button>
        {folder && <Button variant="secondary" onClick={run}>{T.run(script)}</Button>}
      </div>
      <p className={cx("mt-2 text-sm text-slate-600 dark:text-slate-400")}>{folder ? <>{T.folderSaved} <span className="break-all font-mono">{folder}</span>. {T.runNote}</> : T.saveFolderT}</p>
      {err && <Callout tone="error" className="mt-3">{err}</Callout>}
    </Card>
  );
}
