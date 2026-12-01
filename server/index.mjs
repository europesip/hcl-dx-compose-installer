// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// DX Installer Wizard · server: the web page (the build in dist/) and a small API that runs the
// AWS scripts of server/aws, the Azure scripts of server/azure, the OVHcloud scripts of server/ovh and the Google
// Cloud scripts of server/gcp (create or delete an environment) and streams their output to the page.
//
// The installation itself (files, steps, RUNBOOK.md, the zip and the Word script) is generated in the
// browser. The AWS credentials typed in the page are used only for the script they start: they go to
// that process's environment and are never written to disk or logged. An Azure service principal goes the
// same way; the Azure CLI keeps its sign-in in a folder of its own for that job, deleted when the job ends. The
// OVHcloud API keys go the same way as the AWS ones (the process environment of that job only). A Google Cloud service
// account key goes to the environment of its job too; gcloud keeps that sign-in in a configuration folder of its own
// for the job (CLOUDSDK_CONFIG), deleted when the job ends.
import http from "node:http";
import {spawn, execFile} from "node:child_process";
import {randomUUID, timingSafeEqual} from "node:crypto";
import {readFile, writeFile, stat, readdir, mkdir, rm} from "node:fs/promises";
import {createReadStream, existsSync} from "node:fs";
import {join, extname, resolve, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {zipBytes} from "../src/zip.js";
import {createInstalls} from "./install.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(process.env.DIST_DIR || join(HERE, "..", "dist"));
const AWS_DIR = join(HERE, "aws"), AZURE_DIR = join(HERE, "azure"), OVH_DIR = join(HERE, "ovh"), GCP_DIR = join(HERE, "gcp");
const WORK = resolve(process.env.WORK_DIR || "/tmp/dx-installer");
const PORT = Number(process.env.PORT || 8080);
// HOST: the address to listen on (all of them by default; 127.0.0.1 for the desktop app, #61). API_TOKEN: when set,
// every /api call needs it in the X-DXI-Token header (the desktop app adds it; the page never sees it).
const HOST = process.env.HOST || undefined, API_TOKEN = process.env.API_TOKEN || "";
const VERSION = process.env.APP_VERSION || JSON.parse(await readFile(join(HERE, "..", "package.json"), "utf8")).version;
const AWS_ENABLED = process.env.AWS_ENABLED !== "false";
const AZURE_ENABLED = process.env.AZURE_ENABLED !== "false";
// The Azure CLI login of the machine that runs the server (az login before starting it), instead of a service
// principal typed in the page. Off by default: anyone who can open the page could use that login.
const AZURE_CLI_LOGIN = AZURE_ENABLED && process.env.AZURE_CLI_LOGIN === "true";
const AZURE_CLI_DIR = process.env.AZURE_CONFIG_DIR || join(process.env.HOME || "/tmp", ".azure");
const OVH_ENABLED = process.env.OVH_ENABLED !== "false";
// The OVHcloud API keys of the machine that runs the server (its ~/.ovh.conf, or OVH_CONF), instead of keys typed in
// the page. Off by default: anyone who can open the page could use them.
const OVH_CONF_LOGIN = OVH_ENABLED && process.env.OVH_CONF_LOGIN === "true";
const OVH_CONF = process.env.OVH_CONF || join(process.env.HOME || "/tmp", ".ovh.conf");
const GCP_ENABLED = process.env.GCP_ENABLED !== "false";
// The gcloud login of the machine that runs the server (gcloud auth login before starting it), instead of a service
// account key pasted in the page. Off by default: anyone who can open the page could use that login.
const GCP_CLI_LOGIN = GCP_ENABLED && process.env.GCP_CLI_LOGIN === "true";
const GCP_CLI_DIR = process.env.CLOUDSDK_CONFIG || join(process.env.HOME || "/tmp", ".config", "gcloud");
const CLOUD = AWS_ENABLED || AZURE_ENABLED || OVH_ENABLED || GCP_ENABLED;   // without any of them, the server makes no outbound connection
// Route 53 records of the automatic installation (#96) with the AWS credentials of the machine that runs the server
// (its environment or profile), instead of keys typed in the page. Off by default: anyone who can open the page could use them.
const ROUTE53_SERVER = AWS_ENABLED && process.env.ROUTE53_SERVER_CREDENTIALS === "true";
const AUTH_USER = process.env.AUTH_USER || "", AUTH_PASSWORD = process.env.AUTH_PASSWORD || "";
await mkdir(WORK, {recursive: true});

// ssh needs the current uid in /etc/passwd. With an arbitrary uid (OpenShift, docker --user) it is not
// there and the root file system is read-only: nss_wrapper gives the AWS scripts a passwd file of their own.
const NSS = {};
try {
  const uid = process.getuid(), gid = process.getgid(), passwd = await readFile("/etc/passwd", "utf8");
  if (!passwd.split("\n").some(l => l.split(":")[2] === String(uid)) && existsSync("/usr/local/lib/libnss_wrapper.so")) {
    await writeFile(join(WORK, "passwd"), passwd.trimEnd() + `\ninstaller:x:${uid}:${gid}:installer:/tmp:/bin/sh\n`);
    Object.assign(NSS, {LD_PRELOAD: "/usr/local/lib/libnss_wrapper.so", NSS_WRAPPER_PASSWD: join(WORK, "passwd"), NSS_WRAPPER_GROUP: "/etc/group"});
  }
} catch { /* not Linux or no /etc/passwd */ }

const MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8"};
const SECURITY = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

// ---------------------------------------------------------------------------------------------
// Jobs: one AWS script run (create or delete), its output and its result
// ---------------------------------------------------------------------------------------------
const jobs = new Map();
const KINDS = {ec2: ["ec2-create.sh", "ec2-destroy.sh"], eks: ["eks-create.sh", "eks-destroy.sh"], rosa: ["rosa-create.sh", "rosa-destroy.sh"],
  "azure-vm": ["vm-create.sh", "vm-destroy.sh"], aks: ["aks-create.sh", "aks-destroy.sh"],
  "ovh-instance": ["instance-create.sh", "instance-destroy.sh"], mks: ["mks-create.sh", "mks-destroy.sh"],
  "gcp-vm": ["vm-create.sh", "vm-destroy.sh"], gke: ["gke-create.sh", "gke-destroy.sh"]};
// the environments the installer created in an account / project / resource group (read-only, #96)
const LIST = {aws: "envs-list.sh", azure: "envs-list.sh", ovh: "envs-list.sh", gcp: "envs-list.sh"};
const AZURE_KINDS = ["azure-vm", "aks"], OVH_KINDS = ["ovh-instance", "mks"], GCP_KINDS = ["gcp-vm", "gke"];
const RE = {
  name: /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/, region: /^[a-z]{2}(-[a-z]+)+-\d$/, type: /^[a-z][a-z0-9-]*\.[0-9]*[a-z0-9]+$/,
  cidr: /^((\d{1,3}\.){3}\d{1,3}\/\d{1,2})(,(\d{1,3}\.){3}\d{1,3}\/\d{1,2}){0,4}$/, int: /^\d{1,4}$/, key: /^[A-Z0-9]{16,128}$/, secret: /^[A-Za-z0-9/+=]{16,128}$/,
  guid: /^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/, azSecret: /^[\x21-\x7e]{8,256}$/, azSize: /^Standard_[A-Za-z0-9_]{2,40}$/,
  rg: /^[-\w.()]{0,89}[-\w()]$/, location: /^[a-z][a-z0-9]{2,40}$/,
  ovhKey: /^[A-Za-z0-9]{8,64}$/, ovhProject: /^[0-9a-f]{32}$/, ovhRegion: /^[A-Z][A-Z0-9-]{1,20}$/, ovhFlavor: /^[a-z][a-z0-9]*-\d{1,4}$/,
  gcpProject: /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, gcpRegion: /^[a-z]+-[a-z]+\d{1,2}$/, gcpType: /^[a-z][a-z0-9]{1,5}-[a-z]+-\d{1,3}$/,
  gcpEmail: /^[a-z0-9-]{1,63}@[a-z0-9-]{1,63}\.iam\.gserviceaccount\.com$/,
};

// A Google Cloud service account key (the JSON file Google gives, pasted in the page): checked, and returned as the
// compact JSON the scripts activate (GCP_SA_KEY), with the values to mask in the log
function gcpKey(text){
  let k; try { k = typeof text === "string" ? JSON.parse(text) : text; } catch { throw new Error("the service account key is not valid JSON"); }
  if (!k || k.type !== "service_account" || !RE.gcpEmail.test(k.client_email || "") || !/^-----BEGIN PRIVATE KEY-----/.test(k.private_key || "")
      || !/^[0-9a-f]{40}$/.test(k.private_key_id || "")) throw new Error("this is not a JSON key of a Google Cloud service account");
  const json = JSON.stringify(k);
  if (json.length > 8192) throw new Error("the service account key is too large");
  const mask = [k.private_key_id, ...k.private_key.split("\n").filter(l => l.length >= 16 && !l.startsWith("-----"))];
  return {json, email: k.client_email, mask};
}
const OVH_ENDPOINTS = ["ovh-eu", "ovh-ca", "ovh-us"];

// OVHcloud credentials of one script run: the API keys typed in the page, or, when the server allows it, the
// ~/.ovh.conf of the server's machine; and the Public Cloud project
function ovhEnv(creds){
  const env = {};
  if (creds.mode === "conf") {
    if (!OVH_CONF_LOGIN) throw new Error("this installer does not allow its own OVHcloud credentials: type the API keys");
    env.OVH_CONF = OVH_CONF;
  } else {
    if (!RE.ovhKey.test(creds.applicationKey || "") || !RE.ovhKey.test(creds.applicationSecret || "") || !RE.ovhKey.test(creds.consumerKey || "")) throw new Error("invalid OVHcloud API keys");
    Object.assign(env, {OVH_APPLICATION_KEY: creds.applicationKey, OVH_APPLICATION_SECRET: creds.applicationSecret, OVH_CONSUMER_KEY: creds.consumerKey});
  }
  const ep = creds.endpoint || "ovh-eu";
  if (!OVH_ENDPOINTS.includes(ep)) throw new Error("invalid OVHcloud endpoint");
  if (!RE.ovhProject.test(creds.projectId || "")) throw new Error("invalid Public Cloud project id");
  return {...env, OVH_ENDPOINT: ep, OVH_PROJECT_ID: creds.projectId};
}

// Azure sign-in of one script run: a service principal (in an AZURE_CONFIG_DIR of its own, deleted afterwards)
// or, when the server allows it, the Azure CLI login of the server's machine
function azureEnv(creds, dir){
  const env = {AZURE_CORE_COLLECT_TELEMETRY: "false", AZURE_CORE_ONLY_SHOW_ERRORS: "true"};
  if ((creds.mode || "sp") === "cli") {
    if (!AZURE_CLI_LOGIN) throw new Error("this installer does not allow its own Azure CLI login: use a service principal");
    env.AZURE_CONFIG_DIR = AZURE_CLI_DIR;
  } else {
    if (!RE.guid.test(creds.tenantId || "") || !RE.guid.test(creds.clientId || "") || !RE.azSecret.test(creds.clientSecret || "")) throw new Error("invalid Azure service principal");
    Object.assign(env, {AZURE_TENANT_ID: creds.tenantId, AZURE_CLIENT_ID: creds.clientId, AZURE_CLIENT_SECRET: creds.clientSecret, AZURE_CONFIG_DIR: dir});
  }
  if (creds.subscriptionId) { if (!RE.guid.test(creds.subscriptionId)) throw new Error("invalid subscription id"); env.AZURE_SUBSCRIPTION_ID = creds.subscriptionId; }
  return env;
}
// Google Cloud sign-in of one script run: a service account key (activated in a CLOUDSDK_CONFIG of its own, deleted
// afterwards) or, when the server allows it, the gcloud login of the server's machine; and the project
function gcpEnv(creds, dir){
  const env = {CLOUDSDK_CORE_DISABLE_PROMPTS: "1", CLOUDSDK_CORE_DISABLE_USAGE_REPORTING: "true", CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK: "true",
    ...(process.env.CLOUDSDK_PYTHON ? {CLOUDSDK_PYTHON: process.env.CLOUDSDK_PYTHON} : {})};   // the image's gcloud uses the system python3
  let mask = [];
  if ((creds.mode || "key") === "cli") {
    if (!GCP_CLI_LOGIN) throw new Error("this installer does not allow its own gcloud login: paste a service account key");
    env.CLOUDSDK_CONFIG = GCP_CLI_DIR;
  } else {
    const k = gcpKey(creds.key || "");
    Object.assign(env, {GCP_SA_KEY: k.json, CLOUDSDK_CONFIG: dir}); mask = k.mask;
  }
  if (!RE.gcpProject.test(creds.projectId || "")) throw new Error("invalid Google Cloud project id");
  return {env: {...env, GCP_PROJECT: creds.projectId}, mask};
}
const FILES = ["kubeconfig", "README.txt", "cluster-admin.txt"];   // + <name>.pem

function publicJob(j){
  return {id: j.id, kind: j.kind, action: j.action, name: j.name, region: j.region, status: j.status, steps: j.steps, device: j.device,
    result: j.result, error: j.error, started: j.started, ended: j.ended, files: j.files, ip: j.ip, lb: j.lb, envs: j.envs};
}

function startJob({kind, action, params = {}, creds = {}}){
  const scripts = KINDS[kind]; if (!scripts) throw new Error("unknown kind");
  const azure = AZURE_KINDS.includes(kind), ovh = OVH_KINDS.includes(kind), gcp = GCP_KINDS.includes(kind);
  if (!azure && !ovh && !gcp && !AWS_ENABLED) throw new Error("the AWS functions are disabled in this installer");
  if (gcp && !GCP_ENABLED) throw new Error("the Google Cloud functions are disabled in this installer");
  if (azure && !AZURE_ENABLED) throw new Error("the Azure functions are disabled in this installer");
  if (ovh && !OVH_ENABLED) throw new Error("the OVHcloud functions are disabled in this installer");
  if (!["create", "destroy", "list"].includes(action)) throw new Error("unknown action");
  if (action === "list" && kind === "rosa") throw new Error("ROSA clusters are not listed: use their name");
  const name = action === "list" ? "list" : String(params.name || ""), region = String(params.region || "");
  if (!RE.name.test(name)) throw new Error("invalid name");
  if (action !== "list") for (const j of jobs.values()) if (j.name === name && j.status === "running") throw new Error(`a job for ${name} is already running`);
  const id = randomUUID();
  const env = {PATH: process.env.PATH, HOME: join(WORK, "home"), USER: "installer", LANG: "C.UTF-8", NAME: name, OUT: join(WORK, "out", name), ...NSS};
  let mask = [];
  if (gcp) {
    if (!RE.gcpRegion.test(region)) throw new Error("invalid region");
    const g = gcpEnv(creds, join(WORK, "gcloud", id)); mask = g.mask;
    Object.assign(env, g.env, {REGION: region});
    if (params.instanceType) { if (!RE.gcpType.test(params.instanceType)) throw new Error("invalid machine type"); env.MACHINE_TYPE = params.instanceType; }
  } else if (azure) {
    const rg = String(params.resourceGroup || "");
    if (!RE.rg.test(rg)) throw new Error("invalid resource group");
    if (region && !RE.location.test(region)) throw new Error("invalid location");
    Object.assign(env, azureEnv(creds, join(WORK, "az", id)), {RESOURCE_GROUP: rg, ...(region ? {LOCATION: region} : {})});
    if (params.instanceType) { if (!RE.azSize.test(params.instanceType)) throw new Error("invalid VM size"); env.VM_SIZE = env.NODE_TYPE = params.instanceType; }
  } else if (ovh) {
    if (!RE.ovhRegion.test(region)) throw new Error("invalid region");
    Object.assign(env, ovhEnv(creds), {REGION: region});
    if (params.instanceType) { if (!RE.ovhFlavor.test(params.instanceType)) throw new Error("invalid flavor"); env.FLAVOR = params.instanceType; }
  } else {
    if (!RE.region.test(region)) throw new Error("invalid region");
    if (!RE.key.test(creds.accessKeyId || "") || !RE.secret.test(creds.secretAccessKey || "")) throw new Error("invalid AWS credentials");
    Object.assign(env, {AWS_ACCESS_KEY_ID: creds.accessKeyId, AWS_SECRET_ACCESS_KEY: creds.secretAccessKey, REGION: region});
    if (creds.sessionToken) env.AWS_SESSION_TOKEN = String(creds.sessionToken);
    if (params.instanceType) { if (!RE.type.test(params.instanceType)) throw new Error("invalid instance type"); env.INSTANCE_TYPE = env.NODE_TYPE = params.instanceType; }
  }
  if (params.nodes) { if (!RE.int.test(String(params.nodes))) throw new Error("invalid nodes"); env.NODES = String(params.nodes); }
  if (params.diskGb) { if (!RE.int.test(String(params.diskGb))) throw new Error("invalid disk"); env.DISK_GB = String(params.diskGb); }
  if (params.vpcMode) { if (!["name", "default"].includes(params.vpcMode)) throw new Error("invalid VPC mode"); env.VPC_MODE = params.vpcMode; }
  if (params.vpcName) { if (!/^[A-Za-z0-9._-]{1,64}$/.test(params.vpcName)) throw new Error("invalid VPC name"); env.VPC_NAME = params.vpcName; }
  if (params.allowedCidr) { if (!RE.cidr.test(params.allowedCidr)) throw new Error("invalid CIDR"); env.ALLOWED_CIDR = params.allowedCidr; }
  if (kind === "rosa") {     // Red Hat sign-in: service account, offline token or device code (see server/aws/lib.sh)
    const mode = creds.rhAuth || "token";
    if (mode === "sa") {
      if (!/^[A-Za-z0-9._@-]{8,256}$/.test(creds.rhClientId || "") || !/^[\x21-\x7e]{8,512}$/.test(creds.rhClientSecret || "")) throw new Error("invalid Red Hat service account");
      env.RHCS_CLIENT_ID = creds.rhClientId; env.RHCS_CLIENT_SECRET = creds.rhClientSecret;
    } else if (mode === "device") {
      env.RH_DEVICE_CODE = "1";
    } else {
      if (!/^[A-Za-z0-9._-]{20,4096}$/.test(creds.rhcsToken || "")) throw new Error("invalid Red Hat token");
      env.RHCS_TOKEN = creds.rhcsToken;
    }
  }

  const script = join(azure ? AZURE_DIR : ovh ? OVH_DIR : gcp ? GCP_DIR : AWS_DIR,
    action === "list" ? LIST[azure ? "azure" : ovh ? "ovh" : gcp ? "gcp" : "aws"] : scripts[action === "create" ? 0 : 1]);
  if (action === "list") env.OUT = join(WORK, "out", `list-${id}`);
  // The ROSA CLI keeps its Red Hat login in a file: one per job, deleted when the job ends
  if (kind === "rosa") env.OCM_CONFIG = join(WORK, "ocm", `${id}.json`);
  const j = {id, kind, action, name, region: region || env.RESOURCE_GROUP || "", status: "running", steps: [], lines: [], result: null, error: "", started: Date.now(), ended: 0, files: [], clients: new Set()};
  jobs.set(id, j);
  const secrets = [creds.secretAccessKey, creds.sessionToken, creds.rhcsToken, creds.rhClientSecret, env.AZURE_CLIENT_SECRET,
    env.OVH_APPLICATION_SECRET, env.OVH_CONSUMER_KEY, env.OVH_PROJECT_ID, env.GCP_SA_KEY, ...mask].filter(Boolean);
  const emit = (type, data) => { for (const c of j.clients) c.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); };
  const onLine = raw => {
    let line = raw; for (const s of secrets) line = line.split(s).join("********");
    if (line.startsWith("::step:: ")) { const st = line.slice(9); j.steps.push(st); emit("step", st); }
    else if (line.startsWith("::device-url:: ")) { j.device = {...(j.device || {}), url: line.slice(15).trim()}; emit("device", j.device); }
    else if (line.startsWith("::device-code:: ")) { j.device = {...(j.device || {}), code: line.slice(16).trim()}; emit("device", j.device); }
    else if (line.startsWith("::result:: ")) { try { j.result = JSON.parse(line.slice(11)); } catch { /* ignore */ } }
    else if (line.startsWith("::ip:: ")) { const ip = line.slice(7).trim(); if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { j.ip = ip; emit("ip", ip); } }
    else if (line.startsWith("::lb:: ")) { const lb = line.slice(7).trim(); if (/^[a-z0-9.-]{1,253}$/.test(lb)) j.lb = lb; }
    else if (line.startsWith("::env:: ")) { try { const e = JSON.parse(line.slice(8)); if (RE.name.test(e.name || "") && KINDS[e.kind]) (j.envs ||= []).push(e); } catch { /* ignore */ } }
    else { j.lines.push(line); if (j.lines.length > 5000) j.lines.splice(0, 1000); emit("line", line); }
  };
  const ownAz = env.AZURE_CONFIG_DIR && env.AZURE_CONFIG_DIR !== AZURE_CLI_DIR ? env.AZURE_CONFIG_DIR : "";
  const ownGcp = env.CLOUDSDK_CONFIG && env.CLOUDSDK_CONFIG !== GCP_CLI_DIR ? env.CLOUDSDK_CONFIG : "";
  Promise.all([mkdir(env.HOME, {recursive: true}), mkdir(join(WORK, "ocm"), {recursive: true}), ownAz && mkdir(ownAz, {recursive: true, mode: 0o700}),
    ownGcp && mkdir(ownGcp, {recursive: true, mode: 0o700})]).then(() => {
    const p = spawn("bash", [script], {env, cwd: WORK, detached: true, stdio: ["ignore", "pipe", "pipe"]});
    j.pid = p.pid;
    for (const s of [p.stdout, p.stderr]) {
      let buf = "";
      s.setEncoding("utf8");
      s.on("data", d => { buf += d; let k; while ((k = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, k)); buf = buf.slice(k + 1); } });
      s.on("end", () => { if (buf) onLine(buf); });
    }
    p.on("close", async code => {
      if (env.OCM_CONFIG) await rm(env.OCM_CONFIG, {force: true}).catch(() => {});
      if (ownAz) await rm(ownAz, {recursive: true, force: true}).catch(() => {});   // the service principal sign-in of this job
      if (ownGcp) await rm(ownGcp, {recursive: true, force: true}).catch(() => {});   // the service account sign-in of this job
      if (action === "list") await rm(env.OUT, {recursive: true, force: true}).catch(() => {});
      j.status = code === 0 ? "done" : (j.status === "cancelled" ? "cancelled" : "failed");
      if (code !== 0 && !j.error) j.error = j.lines.filter(l => /ERROR|error/.test(l)).slice(-1)[0] || `exit code ${code}`;
      j.ended = Date.now();
      try { j.files = (await readdir(env.OUT)).filter(f => FILES.includes(f) || f === `${name}.pem`); } catch { j.files = []; }
      emit("end", publicJob(j));
      for (const c of j.clients) c.end();
      j.clients.clear();
    });
  });
  return j;
}

// ---------------------------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------------------------
function send(res, code, body, headers = {}){
  const isObj = body !== null && typeof body === "object" && !(body instanceof Uint8Array);
  res.writeHead(code, {...SECURITY, "Cache-Control": "no-store", ...(isObj ? {"Content-Type": "application/json"} : {}), ...headers});
  res.end(isObj ? JSON.stringify(body) : body);
}
async function readJson(req, limit = 64 * 1024){
  let n = 0; const chunks = [];
  for await (const c of req) { n += c.length; if (n > limit) throw new Error("body too large"); chunks.push(c); }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}
function authorised(req){
  if (!AUTH_USER) return true;
  const h = req.headers.authorization || "";
  if (!h.startsWith("Basic ")) return false;
  const [u, ...rest] = Buffer.from(h.slice(6), "base64").toString("utf8").split(":");
  const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
  return eq(u, AUTH_USER) & eq(rest.join(":"), AUTH_PASSWORD);
}
function tokenOk(t){
  const x = Buffer.from(String(t || "")), y = Buffer.from(API_TOKEN);
  return x.length === y.length && timingSafeEqual(x, y);
}
// the automatic DX installation after a cloud environment (#96, server/install.mjs)
const baseEnv = () => ({PATH: process.env.PATH, HOME: join(WORK, "home"), USER: "installer", LANG: "C.UTF-8", ...NSS});
function awsCreds(c){   // AWS keys for the Route 53 record (only in the process environment of that script)
  if (!AWS_ENABLED) throw new Error("the AWS functions are disabled in this installer");
  if (c.mode === "server") {
    if (!ROUTE53_SERVER) throw new Error("this installer does not allow its own AWS credentials for Route 53: type the keys");
    return Object.fromEntries(["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "AWS_PROFILE", "AWS_CONFIG_FILE", "AWS_SHARED_CREDENTIALS_FILE"]
      .filter(k => process.env[k]).map(k => [k, process.env[k]]).concat(process.env.HOME ? [["HOME", process.env.HOME]] : []));
  }
  if (!RE.key.test(c.accessKeyId || "") || !RE.secret.test(c.secretAccessKey || "")) throw new Error("invalid AWS credentials for Route 53");
  return {AWS_ACCESS_KEY_ID: c.accessKeyId, AWS_SECRET_ACCESS_KEY: c.secretAccessKey, ...(c.sessionToken ? {AWS_SESSION_TOKEN: String(c.sessionToken)} : {})};
}
const installs = createInstalls({WORK, HERE, jobs, baseEnv, awsCreds});
const run = (cmd, args, env) => new Promise(ok => execFile(cmd, args, {env, timeout: 30000}, (err, stdout, stderr) => ok({err, stdout, stderr})));
let myIp = "";

async function api(req, res, url){
  const path = url.pathname;
  if (path === "/api/info") return send(res, 200, {version: VERSION, aws: AWS_ENABLED, azure: AZURE_ENABLED, azureCli: AZURE_CLI_LOGIN, ovh: OVH_ENABLED, ovhConf: OVH_CONF_LOGIN, gcp: GCP_ENABLED, gcpCli: GCP_CLI_LOGIN, route53Server: ROUTE53_SERVER});
  if (path === "/api/myip") {
    if (!CLOUD) return send(res, 404, {error: "disabled"});   // without any cloud function the server makes no outbound connection
    // The public IP of the browser (through the Ingress: X-Forwarded-For / X-Real-IP). When the page is
    // used on the same network or machine (a private address), the public IP of this server is the same one.
    const isPublic = ip => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && !/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);
    const seen = [...String(req.headers["x-forwarded-for"] || "").split(","), req.headers["x-real-ip"], req.socket.remoteAddress]
      .map(x => String(x || "").trim().replace(/^::ffff:/, ""));
    const client = seen.find(isPublic);
    if (!myIp) { const r = await run("curl", ["-s", "--max-time", "8", "https://checkip.amazonaws.com"], process.env); myIp = (r.stdout || "").trim(); }
    return send(res, 200, {ip: client || (/^[\d.]+$/.test(myIp) ? myIp : ""), server: /^[\d.]+$/.test(myIp) ? myIp : ""});
  }
  if (path === "/api/aws/check" && req.method === "POST") {
    if (!AWS_ENABLED) return send(res, 403, {error: "disabled"});
    const b = await readJson(req), c = b.creds || {};
    if (!RE.key.test(c.accessKeyId || "") || !RE.secret.test(c.secretAccessKey || "")) return send(res, 400, {error: "invalid AWS credentials"});
    if (!RE.region.test(b.region || "")) return send(res, 400, {error: "invalid region"});
    const env = {PATH: process.env.PATH, HOME: join(WORK, "home"), AWS_ACCESS_KEY_ID: c.accessKeyId, AWS_SECRET_ACCESS_KEY: c.secretAccessKey,
      ...(c.sessionToken ? {AWS_SESSION_TOKEN: c.sessionToken} : {}), AWS_REGION: b.region, AWS_PAGER: ""};
    const r = await run("aws", ["sts", "get-caller-identity", "--output", "json"], env);
    if (r.err) return send(res, 400, {error: (r.stderr || r.err.message).split("\n").filter(Boolean).slice(-1)[0]});
    const id = JSON.parse(r.stdout);
    const vpc = await run("aws", ["ec2", "describe-vpcs", "--filters", "Name=isDefault,Values=true", "--query", "Vpcs[0].VpcId", "--output", "text"], env);
    return send(res, 200, {account: id.Account, arn: id.Arn, defaultVpc: (vpc.stdout || "").trim().startsWith("vpc-")});
  }
  if (path === "/api/azure/check" && req.method === "POST") {
    if (!AZURE_ENABLED) return send(res, 403, {error: "disabled"});
    const b = await readJson(req), dir = join(WORK, "az", randomUUID());
    let env;
    try { env = {PATH: process.env.PATH, HOME: join(WORK, "home"), ...azureEnv(b.creds || {}, dir)}; } catch (e) { return send(res, 400, {error: e.message}); }
    const rg = String(b.resourceGroup || "");
    if (!RE.rg.test(rg)) return send(res, 400, {error: "invalid resource group"});
    const sub = env.AZURE_SUBSCRIPTION_ID ? ["--subscription", env.AZURE_SUBSCRIPTION_ID] : [];
    // the first ERROR line of the Azure CLI (the following lines only suggest running az login), without trace ids
    const last = r => { const ls = (r.stderr || r.err.message).split("\n").map(l => l.split(env.AZURE_CLIENT_SECRET || "\0").join("********")).filter(l => l.trim());
      return (ls.find(l => l.startsWith("ERROR")) || ls.slice(-1)[0] || "").replace(/^ERROR:\s*/, "").replace(/\s*Trace ID:.*$/, ""); };
    try {
      if (env.AZURE_CLIENT_ID) {
        await mkdir(dir, {recursive: true, mode: 0o700});
        const l = await run("az", ["login", "--service-principal", "--username", env.AZURE_CLIENT_ID, "--password", env.AZURE_CLIENT_SECRET,
          "--tenant", env.AZURE_TENANT_ID, "--allow-no-subscriptions", "-o", "none"], env);
        if (l.err) return send(res, 400, {error: last(l)});
      }
      const a = await run("az", ["account", "show", ...sub, "-o", "json"], env);
      if (a.err) return send(res, 400, {error: last(a)});
      const acc = JSON.parse(a.stdout);
      const g = await run("az", ["group", "show", "-n", rg, ...sub, "-o", "json"], env);
      if (g.err) return send(res, 400, {error: `resource group ${rg}: ${last(g)}`});
      return send(res, 200, {subscription: acc.name, subscriptionId: acc.id, tenantId: acc.tenantId, user: acc.user?.name || "", userType: acc.user?.type || "",
        resourceGroup: rg, location: JSON.parse(g.stdout).location});
    } finally { if (env.AZURE_CLIENT_ID) await rm(dir, {recursive: true, force: true}).catch(() => {}); }
  }
  if (path === "/api/ovh/check" && req.method === "POST") {
    if (!OVH_ENABLED) return send(res, 403, {error: "disabled"});
    const b = await readJson(req);
    let env;
    try { env = {PATH: process.env.PATH, HOME: join(WORK, "home"), LANG: "C.UTF-8", ...ovhEnv(b.creds || {})}; } catch (e) { return send(res, 400, {error: e.message}); }
    const py = join(OVH_DIR, "ovh.py");
    const last = r => (r.stderr || r.err.message).split("\n").filter(l => l.trim()).slice(-1)[0].replace(/^ERROR:\s*/, "");
    const p = await run("python3", [py, "-q", "[x.get('description') or '', x['status']]", "GET", "$P"], env);
    if (p.err) return send(res, 400, {error: last(p)});
    const [description, status] = p.stdout.trim().split("\n");
    const r = await run("python3", [py, "GET", "$P/region"], env);
    const k = await run("python3", [py, "GET", "$P/capabilities/kube/regions"], env);
    const list = x => (x.err ? "" : x.stdout || "").split("\n").map(l => l.trim()).filter(l => RE.ovhRegion.test(l));   // one region per line
    return send(res, 200, {project: description, projectId: env.OVH_PROJECT_ID, status, regions: list(r), mksRegions: list(k)});
  }
  if (path === "/api/gcp/check" && req.method === "POST") {
    if (!GCP_ENABLED) return send(res, 403, {error: "disabled"});
    const b = await readJson(req), dir = join(WORK, "gcloud", randomUUID());
    let g;
    try { g = gcpEnv(b.creds || {}, dir); } catch (e) { return send(res, 400, {error: e.message}); }
    const region = String(b.region || "europe-southwest1");
    if (!RE.gcpRegion.test(region)) return send(res, 400, {error: "invalid region"});
    const env = {PATH: process.env.PATH, HOME: join(WORK, "home"), LANG: "C.UTF-8", ...g.env};
    const P = ["--project", env.GCP_PROJECT, "--quiet", "--verbosity=error"];
    // the last ERROR line of gcloud, without the key
    const last = r => { const ls = (r.stderr || r.err.message).split("\n").map(l => { for (const m of g.mask) l = l.split(m).join("********"); return l; }).filter(l => l.trim());
      return (ls.find(l => l.startsWith("ERROR")) || ls.slice(-1)[0] || "").replace(/^ERROR:\s*(\([^)]*\)\s*)?/, ""); };
    try {
      if (env.GCP_SA_KEY) {
        await mkdir(dir, {recursive: true, mode: 0o700});
        const kf = join(dir, ".sa-key.json");
        await writeFile(kf, env.GCP_SA_KEY, {mode: 0o600});
        const l = await run("gcloud", ["auth", "activate-service-account", "--key-file", kf, "--quiet"], env);
        await rm(kf, {force: true});
        if (l.err) return send(res, 400, {error: last(l)});
      }
      const a = await run("gcloud", ["config", "get-value", "account"], env);
      const account = (a.stdout || "").trim();
      if (!account) return send(res, 400, {error: "not signed in to Google Cloud"});
      const p = await run("gcloud", ["projects", "describe", env.GCP_PROJECT, "--format=json", ...P], env);
      if (p.err) return send(res, 400, {error: `project ${env.GCP_PROJECT}: ${last(p)}`});
      const proj = JSON.parse(p.stdout);
      const r = await run("gcloud", ["compute", "regions", "describe", region, "--format=json(quotas)", ...P], env);
      if (r.err) return send(res, 400, {error: `Compute Engine (${region}): ${last(r)}`});
      const q = Object.fromEntries((JSON.parse(r.stdout).quotas || []).map(x => [x.metric, [x.usage, x.limit]]));
      const gq = await run("gcloud", ["compute", "project-info", "describe", "--format=json(quotas)", ...P], env);
      const all = gq.err ? null : (JSON.parse(gq.stdout).quotas || []).find(x => x.metric === "CPUS_ALL_REGIONS");
      const k = await run("gcloud", ["container", "get-server-config", "--region", region, "--format=value(defaultClusterVersion)", ...P], env);
      return send(res, 200, {project: proj.name, projectId: proj.projectId, projectNumber: proj.projectNumber, state: proj.lifecycleState, account,
        region, quota: {cpus: q.CPUS || null, cpusAll: all ? [all.usage, all.limit] : null, n2: q.N2_CPUS || null, e2: q.E2_CPUS || null, ssdGb: q.SSD_TOTAL_GB || null},
        gke: !k.err, gkeVersion: k.err ? "" : (k.stdout || "").trim(), gkeError: k.err ? last(k) : ""});
    } finally { if (env.GCP_SA_KEY) await rm(dir, {recursive: true, force: true}).catch(() => {}); }
  }
  if (path.startsWith("/api/installs") || path === "/api/dns/delete") {
    if (!CLOUD) return send(res, 404, {error: "disabled"});
    const r = await installs.route(req, res, path, {send, readJson});
    if (r !== false) return;
  }
  if (path === "/api/jobs" && req.method === "POST") {
    try { return send(res, 200, publicJob(startJob(await readJson(req)))); }
    catch (e) { return send(res, 400, {error: e.message}); }
  }
  if (path === "/api/jobs" && req.method === "GET") return send(res, 200, [...jobs.values()].map(publicJob));
  const m = path.match(/^\/api\/jobs\/([0-9a-f-]{36})(\/events|\/cancel|\/files\/([A-Za-z0-9._-]+))?$/);
  if (m) {
    const j = jobs.get(m[1]); if (!j) return send(res, 404, {error: "not found"});
    if (!m[2]) return send(res, 200, {...publicJob(j), lines: j.lines.slice(-500)});
    if (m[2] === "/events") {
      res.writeHead(200, {...SECURITY, "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no"});
      for (const s of j.steps) res.write(`event: step\ndata: ${JSON.stringify(s)}\n\n`);
      if (j.device) res.write(`event: device\ndata: ${JSON.stringify(j.device)}\n\n`);
      for (const l of j.lines.slice(-500)) res.write(`event: line\ndata: ${JSON.stringify(l)}\n\n`);
      if (j.status !== "running") { res.write(`event: end\ndata: ${JSON.stringify(publicJob(j))}\n\n`); return res.end(); }
      j.clients.add(res);
      const ping = setInterval(() => res.write(": ping\n\n"), 20000);
      req.on("close", () => { clearInterval(ping); j.clients.delete(res); });
      return;
    }
    if (m[2] === "/cancel" && req.method === "POST") {
      if (j.status === "running" && j.pid) { j.status = "cancelled"; try { process.kill(-j.pid, "SIGTERM"); } catch { /* gone */ } }
      return send(res, 200, publicJob(j));
    }
    if (m[3]) {
      const f = m[3];
      if (!(FILES.includes(f) || f === `${j.name}.pem`)) return send(res, 404, {error: "not found"});
      const p = join(WORK, "out", j.name, f);
      if (!existsSync(p)) return send(res, 404, {error: "not found"});
      return send(res, 200, await readFile(p), {"Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${f}"`});
    }
  }
  const zm = path.match(/^\/api\/(aws|azure|ovh|gcp)\/scripts\.zip$/);
  if (zm) {
    const cloud = zm[1], dir = {aws: AWS_DIR, azure: AZURE_DIR, ovh: OVH_DIR, gcp: GCP_DIR}[cloud];
    const names = (await readdir(dir)).filter(f => f.endsWith(".sh") || f.endsWith(".py")).sort();
    const files = await Promise.all(names.map(async n => ({name: `${cloud}/${n}`, text: await readFile(join(dir, n), "utf8"), mode: n === "lib.sh" || n.endsWith("-userdata.sh") ? 0o100644 : 0o100755})));
    return send(res, 200, zipBytes(files), {"Content-Type": "application/zip", "Content-Disposition": `attachment; filename="dx-compose-${cloud}-scripts.zip"`});
  }
  return send(res, 404, {error: "not found"});
}

async function serveStatic(req, res, url){
  let p = decodeURIComponent(url.pathname);
  if (p.includes("\0")) return send(res, 400, "bad request");
  let file = resolve(DIST, "." + p);
  if (!file.startsWith(DIST)) return send(res, 403, "forbidden");
  let st = await stat(file).catch(() => null);
  if (!st || st.isDirectory()) { file = join(DIST, "index.html"); st = await stat(file).catch(() => null); }
  if (!st) return send(res, 404, "not found");
  const cache = file.includes(`${DIST}/assets/`) ? "public, max-age=31536000, immutable" : "no-cache";
  res.writeHead(200, {...SECURITY, "Content-Type": MIME[extname(file)] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": cache});
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/healthz") return send(res, 200, "ok", {"Content-Type": "text/plain"});
  if (!authorised(req)) return send(res, 401, "authentication required", {"WWW-Authenticate": 'Basic realm="DX Installer Wizard"', "Content-Type": "text/plain"});
  try {
    if (url.pathname.startsWith("/api/")) {
      if (API_TOKEN && !tokenOk(req.headers["x-dxi-token"])) return send(res, 401, {error: "token required"});
      return await api(req, res, url);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "method not allowed");
    return await serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, {error: "internal error"});
  }
});
server.listen(PORT, HOST, () => console.log(`DX Installer Wizard ${VERSION} on ${HOST || ""}:${PORT} (AWS ${AWS_ENABLED ? "enabled" : "disabled"}, Azure ${AZURE_ENABLED ? (AZURE_CLI_LOGIN ? "enabled, with the server's az login" : "enabled") : "disabled"}, OVHcloud ${OVH_ENABLED ? (OVH_CONF_LOGIN ? "enabled, with the server's ovh.conf" : "enabled") : "disabled"}, Google Cloud ${GCP_ENABLED ? (GCP_CLI_LOGIN ? "enabled, with the server's gcloud login" : "enabled") : "disabled"})`));
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => {
  for (const j of jobs.values()) if (j.status === "running" && j.pid) try { process.kill(-j.pid, "SIGTERM"); } catch { /* gone */ }
  installs.shutdown().finally(() => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
});
