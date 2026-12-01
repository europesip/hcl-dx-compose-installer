// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Automatic DX installation right after the page creates a cloud environment (#96). One "install" job:
//   1. waits for the environment job (its kubeconfig and public IP);
//   2. the host name: the automatic one (nip.io, chosen by the page once the IP is known), or the user's own name: an
//      optional Route 53 record (server/common/dns-route53.sh), then a wait until the name resolves to the environment
//      (public resolvers, with a timeout that pauses the job instead of failing it: Continue / Cancel);
//   3. writes the dx-install/ folder the page generated (a zip, kept in a private folder of the job) and runs
//      install.sh --yes against the environment, reading its "━━━ [n/m] stage · id · title" and "✔ id (Ns)" lines;
//   4. optionally a Let's Encrypt certificate for the own name (server/common/letsencrypt.sh).
// A failed step can be retried from that step (install.sh --from). The folder holds the answers of the installation
// (passwords, the HCL token...): it is deleted when the installation ends well or when the user discards the job, and
// the values the page marks as secret are masked in the log.
import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdir, rm, writeFile, chmod} from "node:fs/promises";
import {existsSync} from "node:fs";
import {join, resolve, dirname} from "node:path";
import {Resolver} from "node:dns/promises";
import {inflateRawSync} from "node:zlib";

const HOST_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const STEP_RE = /^━━━ \[(\d+)\/(\d+)\] (.*?) · (\S+) · (.*?)(?:\s+\(\+\d+ min\))?$/, DONE_RE = /^✔ (\S+) \((\d+)s\)$/;
const ANSI = /\x1b\[[0-9;]*m/g;
const DNS_TIMEOUT = Number(process.env.DNS_WAIT_MINUTES || 30) * 60000;

// A zip made by the page (src/zip.js: stored entries; deflated ones are read too): {name: Uint8Array}, and the modes
export function unzip(buf){
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), out = [];
  let end = buf.length - 22;
  while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const n = dv.getUint16(end + 10, true); let p = dv.getUint32(end + 16, true);
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("bad zip");
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), attr = dv.getUint32(p + 38, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = buf.subarray(start, start + csize);
    out.push({name, mode: (attr >>> 16) & 0o777, data: method === 8 ? new Uint8Array(inflateRawSync(data)) : data});
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

export function createInstalls({WORK, HERE, jobs, baseEnv, awsCreds}){
  const installs = new Map();
  const COMMON = join(HERE, "common");

  const pub = j => ({id: j.id, type: "install", env: j.env, name: j.name, status: j.status, phase: j.phase, host: j.host, hostMode: j.hostMode,
    ip: j.ip, dns: j.dns, dnsWaitUntil: j.dnsWaitUntil, steps: j.steps, current: j.current, error: j.error, url: j.url, tls: j.tls,
    started: j.started, ended: j.ended, kept: existsSync(j.dir)});

  function emit(j, type, data){ for (const c of j.clients) c.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); }
  function line(j, raw){
    let l = raw.replace(ANSI, "").replace(/\r/g, "");
    for (const s of j.mask) l = l.split(s).join("********");
    j.lines.push(l); if (j.lines.length > 5000) j.lines.splice(0, 1000);
    emit(j, "line", l);
    return l;
  }
  const update = j => emit(j, "state", pub(j));
  function fail(j, msg){ j.status = "failed"; j.error = msg; j.ended = Date.now(); line(j, "ERROR: " + msg); update(j); end(j); }
  function end(j){ if (j.status === "running") return; emit(j, "end", pub(j)); }

  // runs a script; every output line goes to the log (::step:: and ::dns:: are read)
  function run(j, cmd, args, env, cwd, onLine){
    return new Promise(ok => {
      const p = spawn(cmd, args, {env, cwd, detached: true, stdio: ["ignore", "pipe", "pipe"]});
      j.pid = p.pid;
      for (const s of [p.stdout, p.stderr]) {
        let buf = ""; s.setEncoding("utf8");
        const each = r => { const l = line(j, r); onLine?.(l); };
        s.on("data", d => { buf += d; let k; while ((k = buf.indexOf("\n")) >= 0) { each(buf.slice(0, k)); buf = buf.slice(k + 1); } });
        s.on("end", () => { if (buf) each(buf); });
      }
      p.on("close", code => { j.pid = 0; ok(code); });
    });
  }

  async function waitEnv(j){
    j.phase = "env"; update(j);
    for (;;) {
      if (j.status !== "running") return null;
      const e = jobs.get(j.env);
      if (!e) { fail(j, "the environment job is gone (the installer restarted?): download the folder and run install.sh yourself"); return null; }
      if (e.ip && !j.ip) { j.ip = e.ip; j.lb = e.lb || ""; update(j); }
      if (j.ip && j.dnsAuto && !j.record) j.record = record(j);   // the DNS record at once: it propagates while the cluster is built
      if (e.status === "done") {
        const kc = join(WORK, "out", e.name, "kubeconfig");
        if (!existsSync(kc)) { fail(j, "the environment has no kubeconfig"); return null; }
        j.ip = e.result?.publicIp || j.ip; update(j);
        return kc;
      }
      if (e.status !== "running") { fail(j, `the environment was not created (${e.status}): ${e.error || ""}`); return null; }
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  async function resolves(host, ip, lb){
    const r = new Resolver(); r.setServers(["1.1.1.1", "8.8.8.8"]);
    try {
      const a = await r.resolve4(host);
      if (ip && a.includes(ip)) return true;
      if (lb) { const b = await r.resolve4(lb).catch(() => []); return a.some(x => b.includes(x)); }
    } catch { /* not yet */ }
    return false;
  }

  // the Route 53 record (its own process: the environment job keeps running meanwhile); true when it was created
  async function record(j){
    const env = {...baseEnv(), ...awsCreds(j.creds || {}), ACTION: "upsert", DX_HOST: j.host, RECORD_TYPE: j.lb ? "CNAME" : "A", RECORD_VALUE: j.lb || j.ip};
    const tmp = {lines: j.lines, mask: j.mask, clients: j.clients};
    const code = await run(tmp, "bash", [join(COMMON, "dns-route53.sh")], env, WORK, l => {
      if (l.startsWith("::dns:: ")) try { j.dns = JSON.parse(l.slice(8)); update(j); } catch { /* */ }
    });
    return code === 0;
  }

  async function dns(j){
    if (j.hostMode !== "own") return true;
    j.phase = "dns"; update(j);
    if (j.dnsAuto) {
      if (!j.record) j.record = record(j);
      if (!(await j.record)) { fail(j, "the DNS record could not be created in Route 53 (see the log): create it by hand, then retry"); j.record = null; return false; }
    }
    line(j, `Waiting until ${j.host} resolves to ${j.lb || j.ip} (public resolvers 1.1.1.1 and 8.8.8.8)…`);
    j.dnsWaitUntil = Date.now() + DNS_TIMEOUT; update(j);
    for (;;) {
      if (j.status !== "running") return false;
      if (j.skipDns || await resolves(j.host, j.ip, j.lb)) { line(j, j.skipDns ? "DNS check skipped by the user" : `${j.host} resolves to the environment`); return true; }
      if (Date.now() > j.dnsWaitUntil) {
        j.phase = "dns-paused"; line(j, `${j.host} does not resolve to ${j.lb || j.ip} yet: create the record, then Continue (or Cancel)`); update(j);
        while (j.phase === "dns-paused" && j.status === "running") await new Promise(r => setTimeout(r, 1000));
        if (j.status !== "running") return false;
        j.phase = "dns"; j.dnsWaitUntil = Date.now() + DNS_TIMEOUT; update(j);
      }
      for (let i = 0; i < 10 && !j.skipDns && j.status === "running"; i++) await new Promise(r => setTimeout(r, 1000));
    }
  }

  async function unpack(j, zip){
    await mkdir(j.dir, {recursive: true, mode: 0o700});
    for (const f of unzip(zip)) {
      const p = resolve(j.dir, f.name);
      if (!p.startsWith(j.dir + "/")) throw new Error("bad path in the folder");
      if (f.name.endsWith("/")) { await mkdir(p, {recursive: true, mode: 0o700}); continue; }
      await mkdir(dirname(p), {recursive: true, mode: 0o700});
      await writeFile(p, f.data, {mode: 0o600});
      if (f.mode & 0o100) await chmod(p, 0o700);
    }
    if (!existsSync(join(j.dir, "dx-install", "install.sh"))) throw new Error("the folder has no dx-install/install.sh");
  }

  async function install(j, from){
    j.phase = "install"; j.error = ""; update(j);
    const env = {...baseEnv(), KUBECONFIG: j.kubeconfig, HOME: join(j.dir, "home"), TERM: "dumb", DIR_BIND_PASSWORD: j.bindPassword || ""};
    await mkdir(env.HOME, {recursive: true, mode: 0o700});
    const cwd = join(j.dir, "dx-install");
    if (from) { let on = false; for (const s of j.steps) { if (s.id === from) on = true; if (on) { s.state = "pending"; delete s.secs; } } }
    const args = ["install.sh", "--yes", ...(j.verify ? ["--verify"] : []), ...(from ? ["--from", from] : [])];
    line(j, `$ ./${args.join(" ")}`);
    const code = await run(j, "bash", args, env, cwd, l => {
      let m = l.match(STEP_RE);
      if (m) {
        const i = j.steps.findIndex(x => x.id === m[4]), s = j.steps[i];
        if (s && s.state !== "running") {
          for (const x of j.steps.slice(0, i)) if (x.state === "pending" && x.opt) x.state = "skipped";   // optional checks without --verify
          s.state = "running"; s.t0 = Date.now(); j.current = s.id; update(j);
        }
        return;
      }
      m = l.match(DONE_RE);
      if (m) { const s = j.steps.find(x => x.id === m[1]); if (s) { s.state = "done"; s.secs = Number(m[2]); delete s.t0; update(j); } }
    });
    if (j.status !== "running") return false;
    if (code !== 0) {
      const s = j.steps.find(x => x.id === j.current && x.state === "running"); if (s) { s.state = "failed"; delete s.t0; }
      fail(j, `install.sh stopped at step ${j.current || "?"} (exit code ${code}): fix the cause and retry from that step`);
      return false;
    }
    for (const x of j.steps) if (x.state === "pending" && x.opt) x.state = "skipped";
    j.current = ""; update(j); return true;
  }

  async function tls(j){
    if (!(j.hostMode === "own" && j.acmeEmail)) return;
    j.phase = "tls"; update(j);
    const env = {...baseEnv(), KUBECONFIG: j.kubeconfig, HOME: join(j.dir, "home"), DX_HOST: j.host, DX_NS: j.dxNs, DX_RELEASE: j.dxRelease,
      ACME_EMAIL: j.acmeEmail, INGRESS_CLASS: j.ingressClass};
    const code = await run(j, "bash", [join(COMMON, "letsencrypt.sh")], env, WORK);
    j.tls = code === 0 ? "letsencrypt" : "self-signed";
    if (code !== 0) line(j, "WARNING: no Let's Encrypt certificate (see above): DX keeps its self-signed certificate");
  }

  async function finish(j){
    j.status = "done"; j.phase = "done"; j.ended = Date.now(); j.url = `https://${j.host}/wps/portal`;
    await rm(j.dir, {recursive: true, force: true}).catch(() => {});   // the answers of the installation (secrets)
    line(j, `Installation finished: ${j.url}`); update(j); end(j);
  }

  async function flow(j, {zip, from}){
    try {
      if (zip) await unpack(j, zip);
      if (!j.kubeconfig) { j.kubeconfig = await waitEnv(j); if (!j.kubeconfig) return; }
      if (!from && !j.dnsChecked) { if (!(await dns(j))) return; j.dnsChecked = true; }
      if (!(await install(j, from))) return;
      await tls(j);
      await finish(j);
    } catch (e) { fail(j, e.message); }
  }

  function start(b){
    const e = jobs.get(String(b.env || ""));
    if (!e || e.action !== "create") throw new Error("unknown environment job");
    for (const x of installs.values()) if (x.env === e.id && ["running"].includes(x.status)) throw new Error("this environment is already being installed");
    const host = String(b.host || "").toLowerCase(), hostMode = b.hostMode === "own" ? "own" : "auto";
    if (!HOST_RE.test(host)) throw new Error("invalid host name");
    const acmeEmail = hostMode === "own" && b.letsencrypt ? String(b.acmeEmail || "") : "";
    if (acmeEmail && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(acmeEmail)) throw new Error("invalid e-mail for Let's Encrypt");
    const dnsAuto = hostMode === "own" && b.dns === "route53";
    if (dnsAuto) awsCreds(b.creds || {});   // checked now
    const zip = Buffer.from(String(b.zip || ""), "base64");
    if (zip.length < 100) throw new Error("the installation folder is missing");
    const id = randomUUID();
    const j = {id, env: e.id, name: e.name, status: "running", phase: "queued", host, hostMode, dnsAuto, acmeEmail, ip: e.ip || "", lb: e.lb || "",
      verify: !!b.verify, dxNs: /^[a-z0-9-]{1,63}$/.test(b.dxNs || "") ? b.dxNs : "digital-experience",
      dxRelease: /^[a-z0-9-]{1,53}$/.test(b.dxRelease || "") ? b.dxRelease : "dx-deployment",
      ingressClass: /^[a-z0-9-]{1,63}$/.test(b.ingressClass || "") ? b.ingressClass : "traefik",
      bindPassword: typeof b.bindPassword === "string" ? b.bindPassword : "",
      mask: (Array.isArray(b.mask) ? b.mask : []).map(String).filter(s => s.length >= 6).slice(0, 200),
      dir: join(WORK, "installs", id), lines: [], clients: new Set(), started: Date.now(), ended: 0, error: "", url: "", tls: ""};
    if (j.bindPassword) j.mask.push(j.bindPassword);
    j.creds = dnsAuto ? b.creds : null;   // only in memory, for the Route 53 record
    if (j.creds) j.mask.push(...[j.creds.secretAccessKey, j.creds.sessionToken].filter(Boolean));
    j.steps = (Array.isArray(b.steps) ? b.steps : []).slice(0, 500).map(s => ({id: String(s.id || "").slice(0, 16), stage: String(s.stage || "").slice(0, 120),
      title: String(s.title || "").slice(0, 200), opt: !!s.opt, state: "pending"})).filter(s => /^[A-Za-z0-9.-]{1,16}$/.test(s.id));
    installs.set(id, j);
    flow(j, {zip});
    return j;
  }

  async function route(req, res, path, {send, readJson}){
    if (path === "/api/installs" && req.method === "POST") {
      try { return send(res, 200, pub(start(await readJson(req, 64 * 1024 * 1024)))); } catch (e) { return send(res, 400, {error: e.message}); }
    }
    if (path === "/api/installs" && req.method === "GET") return send(res, 200, [...installs.values()].map(pub));
    if (path === "/api/dns/delete" && req.method === "POST") {   // the record the installer created, when the environment is deleted
      const b = await readJson(req), r = b.record || {};
      if (r.provider !== "route53" || !HOST_RE.test(r.name || "") || !/^(A|CNAME)$/.test(r.type || "") || !/^[a-z0-9.-]{1,253}$/.test(r.value || "")) return send(res, 400, {error: "invalid record"});
      let env; try { env = {...baseEnv(), ...awsCreds(b.creds || {}), ACTION: "delete", DX_HOST: r.name, RECORD_TYPE: r.type, RECORD_VALUE: r.value}; } catch (e) { return send(res, 400, {error: e.message}); }
      const tmp = {lines: [], mask: [], clients: new Set()}; let out = "";
      const code = await run(tmp, "bash", [join(COMMON, "dns-route53.sh")], env, WORK, l => { out += l + "\n"; });
      return send(res, code === 0 ? 200 : 400, code === 0 ? {ok: true, log: out} : {error: out.split("\n").filter(l => l.startsWith("ERROR")).pop() || "failed"});
    }
    const m = path.match(/^\/api\/installs\/([0-9a-f-]{36})(\/events|\/cancel|\/continue|\/retry|\/discard)?$/);
    if (!m) return false;
    const j = installs.get(m[1]); if (!j) return send(res, 404, {error: "not found"});
    if (!m[2]) return send(res, 200, {...pub(j), lines: j.lines.slice(-500)});
    if (m[2] === "/events") {
      res.writeHead(200, {"Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no"});
      res.write(`event: state\ndata: ${JSON.stringify(pub(j))}\n\n`);
      for (const l of j.lines.slice(-500)) res.write(`event: line\ndata: ${JSON.stringify(l)}\n\n`);
      if (j.status !== "running") { res.write(`event: end\ndata: ${JSON.stringify(pub(j))}\n\n`); return res.end(); }
      j.clients.add(res);
      const ping = setInterval(() => res.write(": ping\n\n"), 20000);
      req.on("close", () => { clearInterval(ping); j.clients.delete(res); });
      return;
    }
    if (req.method !== "POST") return send(res, 405, {error: "method not allowed"});
    if (m[2] === "/continue") { if (j.phase === "dns-paused" || j.phase === "dns") { j.skipDns = true; j.phase = "dns"; update(j); } return send(res, 200, pub(j)); }
    if (m[2] === "/cancel") {
      if (j.status === "running") { j.status = "cancelled"; j.ended = Date.now(); if (j.pid) try { process.kill(-j.pid, "SIGTERM"); } catch { /* gone */ } line(j, "Cancelled"); update(j); end(j); }
      return send(res, 200, pub(j));
    }
    if (m[2] === "/discard") {
      if (j.status === "running") return send(res, 409, {error: "the job is running"});
      await rm(j.dir, {recursive: true, force: true}).catch(() => {}); update(j);
      return send(res, 200, pub(j));
    }
    if (m[2] === "/retry") {
      const b = await readJson(req);
      if (j.status === "running") return send(res, 409, {error: "the job is running"});
      if (!existsSync(join(j.dir, "dx-install", "install.sh"))) return send(res, 409, {error: "the folder of this installation was discarded"});
      const from = String(b.from || j.current || "");
      if (from && !j.steps.some(s => s.id === from)) return send(res, 400, {error: "unknown step"});
      j.status = "running"; j.ended = 0; j.error = ""; update(j);
      if (b.creds) j.creds = b.creds;
      flow(j, {from: from || undefined});
      return send(res, 200, pub(j));
    }
    return send(res, 404, {error: "not found"});
  }

  // on exit: stop the running installations and delete their folders (they hold secrets)
  async function shutdown(){
    for (const j of installs.values()) { if (j.pid) try { process.kill(-j.pid, "SIGTERM"); } catch { /* */ } }
    await rm(join(WORK, "installs"), {recursive: true, force: true}).catch(() => {});
  }
  return {route, shutdown, installs};
}
