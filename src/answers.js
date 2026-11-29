// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// The answers format of the wizard (#23, #66): its JSON Schema and its checks. Browser-safe (no Node modules), so
// the headless mode (src/headless.js) and the configuration export / import of the page (src/config-file.js) share it.
import {DEFAULTS, SECRET_KEYS} from "./state.js";
import {tzError} from "./dxconfig.js";

export const SCHEMA_VERSION = 1;
// Keys of an exported configuration file (#66) that are not answers: generate ignores them
export const FILE_KEYS = ["exported", "cloud", "encryptedSecrets", "defaults"];

const UI_ONLY = ["envConfirmed"];   // state of the pages, not an answer
const ENUMS = {
  envSource: ["", "own", "wsl", "linux", "aws", "azure", "ovh", "gcp"], awsKind: ["ec2", "eks", "rosa"], azureKind: ["vm", "aks"], ovhKind: ["instance", "mks"], gcpKind: ["vm", "gke"], platform: ["kubernetes", "openshift", "poc"],
  INGRESS_KIND: ["traefik", "nginx", "other"], TRAEFIK_SERVICE: ["LoadBalancer", "NodePort", "ClusterIP"], helm: ["3", "4"], preset: ["all", "custom", "webinar", "basic"],
  dir: ["openldap", "ldap", "ad", "none"], db: ["postgres", "oracle", "none"], IQ_LLM: ["claude", "qwen"],
  LLM_PROVIDER: ["openrouter", "bedrock", "anthropic"], openbaoMode: ["install", "existing"], DX_RUNTIME: ["compose", "core"],
  REGISTRY_SCOPE: ["hcl", "all"], REGISTRY_LAYOUT: ["host", "flat"], MIRROR_TOOL: ["auto", "skopeo", "crane", "oras"], MIRROR_PREFLIGHT: ["strict", "warn", "off"],
};
const DESCRIPTIONS = {
  preset: "all: every stage and extra · webinar: stages 0-5 as in the webinar (prepare.sh + demo.sh) · custom: what you choose · basic: a simple test portal as Lab 1 (Derby), only the DX namespace, for an unattended Job",
  IMAGE_PULL_SECRET: "basic: name of a kubernetes.io/dockerconfigjson Secret that already exists in DX_NS (no regcred, no personal HCL token); helm pull uses it too",
  TLS_ISSUER: "basic: cert-manager ClusterIssuer of the public certificate of the Ingress (Secret dx-tls-public)",
  BASIC_DAM: "basic: true (default) = Lab 1 complete (DAM, Content Composer, image processor and the persistence of DAM); false = the lightest portal, Web Engine with Derby, HAProxy and the Ring API only (about half the resources)",
  BASIC_PG: "basic: true = its own PostgreSQL (a CloudNativePG Cluster in DX_NS, made with the CNPG operator already in the cluster; never installs one) and the transfer from Derby (~15 min more); the setup SQL must be copied into lab-bbdd/ before install.sh, as in Lab 2B; false (default) = Derby",
  dir: "The directory of DX (#52): openldap (default) = the OpenLDAP of the labs with demo users, installed by the folder · ldap = an LDAP directory that already exists · ad = Microsoft Active Directory · none = only wpsadmin. With ldap and ad no OpenLDAP is installed: DX (native LDAP block of the chart), Keycloak and the Administrator role use your directory (DIR_* settings)",
  DIR_HOST: "ldap / ad: host name of the directory (e.g. ldap.example.com, dc01.example.com)",
  DIR_PORT: "ldap / ad: port; empty = 636 with DIR_SSL, 389 without",
  DIR_SSL: "ldap / ad: true (default) = LDAPS, with the CA of DIR_CA_FILE or DIR_CA_SECRET; false = plain LDAP (only inside the cluster)",
  DIR_CA_FILE: "ldap / ad: path, on the machine that runs install.sh, of the PEM file of the CA that signed the certificate of the directory (Secret dx-directory-ca)",
  DIR_CA_SECRET: "ldap / ad: instead of DIR_CA_FILE, a Secret that already exists in DX_NS (and SHARED_NS with Keycloak) with the CA certificate(s)",
  DIR_BASE_DN: "ldap / ad: base DN (suffix) of the directory, e.g. dc=example,dc=com",
  DIR_USER_BASE: "ldap / ad: where the users are searched; empty = DIR_BASE_DN",
  DIR_GROUP_BASE: "ldap / ad: where the groups are searched; empty = DIR_BASE_DN",
  DIR_BIND_DN: "ldap / ad: the read-only bind account (a DN, or user@domain in Active Directory). Its password is never in the folder: install.sh asks for it or reads DIR_BIND_PASSWORD (or OpenBao dx/<DX_NS>/ad bindPassword with the secrets manager)",
  DIR_BIND_SECRET: "ldap / ad: instead of DIR_BIND_DN, a Secret that already exists in DX_NS with bindUser and bindPassword (e.g. made by an ExternalSecret)",
  DIR_LOGIN_ATTR: "ldap / ad: the attribute users sign in with: uid, mail, sAMAccountName or userPrincipalName (or another one); empty = uid (ldap) or sAMAccountName (ad)",
  DIR_USER_CLASS: "ldap / ad: object class of the users; empty = inetOrgPerson (ldap) or user (ad)",
  DIR_GROUP_CLASS: "ldap / ad: object class of the groups; empty = groupOfUniqueNames (ldap) or group (ad)",
  DIR_MEMBER_ATTR: "ldap / ad: member attribute of the groups; empty = uniqueMember (ldap) or member (ad)",
  DIR_ADMIN_GROUP: "ldap / ad: DN of the group that gets the Administrator role of DX (XMLAccess, virtual resource PORTAL); empty = nobody of the directory",
  DIR_TEST_IMAGE: "ldap / ad: image with ldapsearch for the connection test before DX; empty = docker.io/jpgouin/openldap:2.6.9-fix (the one of the lab OpenLDAP)",
  ORBITA_DEMO_PEOPLE: "ldap / ad with ÓRBITA: who of your directory plays each role of the ÓRBITA demo, JSON {\"ventas-1\": {\"uid\": \"jdoe\"}}; empty = nobody (fictitious users, HR = wpsadmin)",
  AD_HOST: "Deprecated (#52): use dir ad with DIR_HOST; still read when DIR_HOST is empty (AD_PORT, AD_BASE_DN, AD_BIND_USER and AD_CA_FILE too)",
  AD_BIND_PASSWORD: "Deprecated (#52): no longer written in the folder; install.sh asks for the bind password (DIR_BIND_PASSWORD)",
  BASIC_LDAP_HOST: "basic: host of a directory that already exists (e.g. openldap.identity.svc.cluster.local); empty = no LDAP, only wpsadmin",
  BASIC_LDAP_PORT: "basic: port of that directory (389, no TLS)",
  BASIC_LDAP_SUFFIX: "basic: base DN of the searches (e.g. dc=example,dc=com)",
  BASIC_LDAP_SECRET: "basic: Secret that already exists in DX_NS with bindUser and bindPassword (e.g. made by an ExternalSecret)",
  DX_RUNTIME: "The DX server: compose (default) = DX Compose, the Web Engine on Open Liberty · core = DX Core, the traditional HCL DX 9.5 server on WebSphere Application Server (phase 1: base portal and DAM on Derby; only with the custom and basic presets; no LDAP, external database, IQ, Search, Leap or CI/CD options yet)",
  DX_TIMEZONE: "Time zone of every DX container (configuration.containerTimezone of hcl-dx-deployment, and the same in hcl-dx-search): an IANA name such as Europe/Madrid (default), Europe/London, America/New_York or UTC. With WCM syndication or DAM Staging, every DX environment must use the same time zone",
  prereqsChecker: "true (default, as the chart) = the HCL prerequisites checker: a sidecar (prereqs-checker) in the pods with volumes (DAM, Persistence Node) that checks them every day at 08:00 and writes the result to its log, never blocking a pod; false = no sidecar",
  INGRESS_KIND: "Ingress controller of DX, ÓRBITA and Keycloak: traefik (default), nginx (ingress-nginx, already in the cluster) or other (INGRESS_CLASS)",
  INGRESS_INSTALL: "true (default) = with INGRESS_KIND traefik on Kubernetes, the first step installs Traefik (chart traefik/traefik) when the cluster has no IngressClass traefik yet, and does nothing when it has one (k3s); false = never install it. Not for the PoC, OpenShift (Routes) or the basic preset",
  TRAEFIK_NS: "INGRESS_INSTALL: namespace of the Traefik release (default traefik)",
  TRAEFIK_SERVICE: "INGRESS_INSTALL: type of the Traefik Service: LoadBalancer (default), NodePort or ClusterIP",
  platform: "kubernetes (your cluster), openshift, or poc (k3s on one machine)",
  DX_HOST: "Host name of the portal (e.g. dx.example.com); poc defaults to dx-demo.127.0.0.1.nip.io",
  DX_NS: "Namespace of HCL DX", SHARED_NS: "Namespace of the third-party tools (OpenLDAP, PostgreSQL, LiteLLM...)",
  dxcLicense: "true = you accept the HCL DXClient licence (needed by the DX Delivery Operator)",
  REGISTRY_SCOPE: "With altRegistry: hcl (default) = only the HCL charts and images come from REGISTRY · all = every image and chart (air-gapped): inventory mirror/IMAGES.txt, mirror/mirror-images.sh, pull secrets in every namespace and a pre-flight in install.sh (docs/air-gapped.md)",
  REGISTRY_LAYOUT: "REGISTRY_SCOPE all: host (default) = <REGISTRY>/<original registry>/<path> (e.g. .../docker.io/library/postgres, .../hclcr.io/dx-compose/webengine) · flat = <REGISTRY>/<path>",
  REGISTRY_CHARTS_PATH: "REGISTRY_SCOPE all, layout flat: folder of the charts that come from Helm repositories that are not OCI (default charts: <REGISTRY>/charts/<chart>)",
  MIRROR_TOOL: "REGISTRY_SCOPE all: tool of mirror/mirror-images.sh for the images: auto (default, the first of skopeo, crane, oras), skopeo, crane or oras",
  MIRROR_PREFLIGHT: "REGISTRY_SCOPE all: pre-flight of install.sh (mirror/check-images.sh): strict (default) stops if an image or chart is missing · warn only reports · off skips it (MIRROR_PREFLIGHT in the environment overrides it)",
};

/** JSON Schema (draft 2020-12) of the answers: the keys of the wizard form, their types and allowed values. */
export function schema(){
  const properties = {schemaVersion: {const: SCHEMA_VERSION, description: "Version of this answers format"}};
  for (const [k, v] of Object.entries(DEFAULTS)) {
    if (UI_ONLY.includes(k)) continue;
    const p = ENUMS[k] ? {type: "string", enum: ENUMS[k]} : {type: typeof v === "boolean" ? "boolean" : "string"};
    p.default = v;
    if (DESCRIPTIONS[k]) p.description = DESCRIPTIONS[k];
    if (SECRET_KEYS.includes(k)) { p.writeOnly = true; p.description = (p.description ? p.description + ". " : "") + "Secret: refused unless secrets is \"include\""; }
    properties[k] = p;
  }
  // An exported configuration (#66, docs/config-file.md) may carry these too: they are not answers and generate ignores them
  properties.exported = {type: "object", description: "Exported configuration: which installer wrote the file and when ({by, at})"};
  properties.cloud = {type: "object", description: "Exported configuration: the settings of the page's cloud views, without credentials ({aws: {region, name}, azure: {resourceGroup, name}, ovh: {projectId, region, name}, gcp: {projectId, region, name}})"};
  properties.defaults = {type: "object", description: "Exported configuration (#83): the default values of the page's Configuration dialog, without secrets ({answers: {HCL_HARBOR_USER, DX_HOST, LLM_PROVIDER, ...}, cloud: {aws: {region, name}, ...}}); the secret defaults only inside encryptedSecrets"};
  properties.encryptedSecrets = {type: "object", description: "Exported configuration: the secrets, encrypted with a passphrase (AES-GCM, key from PBKDF2-SHA256); only the web page decrypts them"};
  return {$schema: "https://json-schema.org/draft/2020-12/schema", $id: `https://github.com/europesip/hcl-dx-compose-installer/headless/answers-v${SCHEMA_VERSION}.json`,
    title: "DX Installer Wizard answers", type: "object", additionalProperties: false, required: ["preset"], properties};
}

/** Checks the answers against schema(): returns a list of errors (empty = valid). */
export function validateAnswers(answers, {secrets = "omit"} = {}){
  const errs = [], props = schema().properties;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return ["answers must be an object"];
  for (const [k, v] of Object.entries(answers)) {
    const p = props[k];
    if (!p) { errs.push(`unknown answer: ${k}`); continue; }
    if (k === "schemaVersion") { if (v !== SCHEMA_VERSION) errs.push(`schemaVersion ${v} is not supported (this installer reads ${SCHEMA_VERSION})`); continue; }
    if (FILE_KEYS.includes(k)) { if (!v || typeof v !== "object" || Array.isArray(v)) errs.push(`${k} must be an object`); continue; }
    if (p.type === "boolean" && typeof v !== "boolean") errs.push(`${k} must be true or false`);
    if (p.type === "string" && typeof v !== "string") errs.push(`${k} must be a string`);
    if (p.enum && !p.enum.includes(v)) errs.push(`${k} must be one of: ${p.enum.filter(Boolean).join(", ")}`);
    if (secrets === "omit" && SECRET_KEYS.includes(k) && v) errs.push(`${k} is a secret: leave it out (it is asked for when the folder runs) or call with secrets: "include"`);
  }
  if (!answers.preset) errs.push("preset is required (all, webinar, custom or basic)");
  if (answers.preset !== "basic" && (answers.IMAGE_PULL_SECRET || answers.TLS_ISSUER || answers.BASIC_DAM !== undefined || answers.BASIC_LDAP_HOST || answers.BASIC_PG)) errs.push("IMAGE_PULL_SECRET, TLS_ISSUER, BASIC_DAM, BASIC_PG and BASIC_LDAP_* are only for the basic preset");
  { const ext = ["ldap", "ad"].includes(answers.dir), used = Object.keys(answers).filter(k => /^DIR_/.test(k) || k === "ORBITA_DEMO_PEOPLE");
    if (used.length && !ext) errs.push(`${used.join(", ")}: only with dir ldap or ad`);
    if (ext && answers.preset === "webinar") errs.push("dir ldap / ad is not available with the webinar preset (it shows the OpenLDAP of the labs)"); }
  if (answers.DX_RUNTIME === "core") {
    if (answers.preset === "all" || answers.preset === "webinar") errs.push("DX_RUNTIME core is only for the custom and basic presets (all and webinar need the Web Engine of DX Compose)");
    if (answers.BASIC_PG || answers.BASIC_LDAP_HOST) errs.push("BASIC_PG and BASIC_LDAP_* are not available with DX_RUNTIME core yet (phase 1: Derby, no LDAP)");
    const off = ["lab1b", "lab3", "lab3b", "iqdb", "iqrag", "lab4", "lab5", "cicdOpenbao", "cicdArgo", "cicdOperator", "keycloak"].filter(k => answers[k] === true);
    if (off.length) errs.push(`not available with DX_RUNTIME core yet: ${off.join(", ")}`);
    if (answers.dir && answers.dir !== "none") errs.push("dir must be none with DX_RUNTIME core (no LDAP yet)");
    if (answers.db && answers.db !== "none") errs.push("db must be none with DX_RUNTIME core (Derby only for now)");
  }
  if (typeof answers.DX_TIMEZONE === "string") { const e = tzError(answers); if (e) errs.push(`DX_TIMEZONE: ${e}`); }
  if (answers.BASIC_LDAP_HOST) {
    if (!/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i.test(answers.BASIC_LDAP_HOST)) errs.push("BASIC_LDAP_HOST must be a host name");
    if (!/^[0-9]{2,5}$/.test(answers.BASIC_LDAP_PORT ?? "389")) errs.push("BASIC_LDAP_PORT must be a port number");
    if (!/^[A-Za-z]+=[^\s"'\\]+$/.test(answers.BASIC_LDAP_SUFFIX ?? "")) errs.push("BASIC_LDAP_SUFFIX is required with BASIC_LDAP_HOST (a DN such as dc=example,dc=com)");
    if (!/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(answers.BASIC_LDAP_SECRET ?? "dx-ldap-bind")) errs.push("BASIC_LDAP_SECRET must be a Secret name");
  }
  return errs;
}

