// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// The page inside the desktop app (#61, desktop/): the app answers /api/desktop/*. There, downloads go through the
// native "Save as" dialog, external links open in the default browser, and the cloud functions run in WSL 2 when the
// user starts them. In the browser (the container image, the Helm chart) none of this is active.
let state = null;   // null: not asked yet; false: a browser; {native, ...}: the desktop app

export async function desktopInfo(){
  if (state !== null) return state;
  if (!/(^|;\s*)dxi_desktop=1/.test(document.cookie)) return (state = false);   // set only by the desktop app
  try {
    const r = await fetch("/api/desktop/info");
    state = r.ok ? await r.json() : false;
  } catch { state = false; }
  if (state && state.native) installHooks();
  return state;
}

export const isDesktop = () => !!state;

export async function desktopCall(path, opts = {}){
  const r = await fetch("/api/desktop" + path, {method: opts.method || "GET", headers: opts.raw ? {} : {"Content-Type": "application/json"},
    body: opts.raw ?? (opts.body ? JSON.stringify(opts.body) : undefined)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

const notify = detail => window.dispatchEvent(new CustomEvent("dxi-desktop", {detail}));

async function bytesOf(href){
  const r = await fetch(href);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}

// Save a link (a blob: URL made by the page, or a file of the API) with the native dialog
export async function saveLink(href, name){
  try {
    const j = await desktopCall(`/save?name=${encodeURIComponent(name || "download")}`, {method: "POST", raw: await bytesOf(href)});
    if (j.path) notify({kind: "saved", path: j.path});
  } catch (e) { notify({kind: "error", message: String(e.message || e)}); }
}

// Unpack the zip of the installation into a folder chosen with the native dialog (dx-install/ inside it)
export async function saveFolder(href, title){
  const j = await desktopCall(`/save-folder?title=${encodeURIComponent(title || "")}`, {method: "POST", raw: await bytesOf(href)});
  if (j.path) notify({kind: "folder", path: j.path});
  return j;
}

function installHooks(){
  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button !== 0) return;
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    if (a.hasAttribute("download")) {
      e.preventDefault();
      saveLink(a.href, a.getAttribute("download") || a.href.split("/").pop());
      return;
    }
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) {
      e.preventDefault();
      desktopCall("/open", {method: "POST", body: {url: u.href}}).catch(() => {});
    }
  }, true);
}
