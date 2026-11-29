// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
import {CORE_OFF} from "./runtime.js";
import {dirConfig, EXT_DIRS} from "./directory.js";

// Form values of the installer and how they map to the state object of the engine (core.js).
// The external dependencies (OpenLDAP, PostgreSQL, LiteLLM, EUROPESIP MCP) are not asked for: they
// follow from the stages that are chosen.

export const DEFAULTS = {
  // Environment
  envSource: "",                     // own | wsl | linux | aws | azure | ovh | gcp
  awsKind: "ec2",                    // ec2 | eks | rosa
  azureKind: "vm",                   // vm (one virtual machine with k3s) | aks
  ovhKind: "instance",               // instance (one Public Cloud instance with k3s) | mks
  gcpKind: "vm",                     // vm (one Compute Engine virtual machine with k3s) | gke
  envConfirmed: false,
  platform: "kubernetes",            // kubernetes | openshift | poc
  DX_HOST: "",
  INGRESS_KIND: "traefik",           // traefik | nginx | other
  INGRESS_CLASS: "",
  // Traefik is installed by the folder when the cluster has no IngressClass traefik (2.14.0, src/ingress.js): Kubernetes
  // only (not the PoC, OpenShift or the basic preset). false = never, the cluster brings its own controller
  INGRESS_INSTALL: true, TRAEFIK_NS: "traefik", TRAEFIK_SERVICE: "LoadBalancer",
  TLS_CERT: "", TLS_KEY: "",
  SC_RWO: "dx-deploy-rwo", SC_RWX: "dx-deploy-rwx",
  helm: "4",
  // Deployment
  preset: "",                        // all | custom | webinar
  lab1b: false, dir: "openldap", db: "postgres",   // dir: openldap (demo users, installed) | ldap (an existing LDAP) | ad (Active Directory) | none
  lab3: true, lab3b: false, iqdb: false, iqrag: false, IQ_LLM: "claude",
  lab4: true, lab5: false, dxcLicense: false,
  sops: false, SOPS_KEYS: "",        // webinar: encrypt the base secrets with SOPS (age); only PUBLIC keys, one per line (src/sops.js)
  // Advanced CI/CD (not on OpenShift, not in the webinar): OpenBao + External Secrets, Argo CD, the DX Delivery Operator
  cicdOpenbao: false, openbaoMode: "install", cicdArgo: false, cicdOperator: false, cicdSameNs: true, CICD_NS: "dx-cicd",
  useVault: false,                   // credentials from OpenBao: only the Harbor user is asked
  keycloak: false, kcTheme: false, KC_HOST: "",      // Keycloak (SSO) with the OpenLDAP users; independent of OpenBao
  // Credentials
  HCL_HARBOR_USER: "", HCL_HARBOR_TOKEN: "",
  altRegistry: false, REGISTRY: "", REGISTRY_USER: "", REGISTRY_PASSWORD: "", HCL_EMAIL: "",   // own image registry instead of hclcr.io
  // Own registry, scope (#51, src/mirror.js): hcl = only the HCL images and charts (as before) · all = every image and chart
  // (air-gapped). With "all": the path layout (host = <registry>/<original host>/<path>, flat = <registry>/<path>), the
  // folder of the non-OCI Helm charts with the flat layout, the tool of mirror-images.sh and the pre-flight of install.sh
  REGISTRY_SCOPE: "hcl", REGISTRY_LAYOUT: "host", REGISTRY_CHARTS_PATH: "charts", MIRROR_TOOL: "auto", MIRROR_PREFLIGHT: "strict",
  OPENROUTER_API_KEY: "", LAB_PASSWORD: "EuropeS1P",
  demoSame: true, DEMO_PASSWORD: "",
  LLM_PROVIDER: "openrouter", BEDROCK_API_KEY: "", BEDROCK_REGION: "us-east-1", ANTHROPIC_API_KEY: "",   // the AI: OpenRouter (recommended), AWS Bedrock or Claude directly (Anthropic API)   // password of the demo users of the LDAP (by default, the same as wpsadmin)
  // An existing directory (#52, src/directory.js), dir ldap or ad: every empty value takes the default of its kind
  // (ldap: uid, inetOrgPerson, groupOfUniqueNames/uniqueMember · ad: sAMAccountName, user, group/member). The bind
  // password is never stored: install.sh asks for it (or DIR_BIND_PASSWORD), or it comes from OpenBao or DIR_BIND_SECRET
  DIR_HOST: "", DIR_PORT: "", DIR_SSL: true, DIR_CA_FILE: "", DIR_CA_SECRET: "", DIR_BASE_DN: "", DIR_USER_BASE: "", DIR_GROUP_BASE: "",
  DIR_BIND_DN: "", DIR_BIND_SECRET: "", DIR_LOGIN_ATTR: "", DIR_USER_CLASS: "", DIR_GROUP_CLASS: "", DIR_MEMBER_ATTR: "",
  DIR_ADMIN_GROUP: "", DIR_TEST_IMAGE: "", ORBITA_DEMO_PEOPLE: "",
  // Before #52 (still read when the DIR_* values are empty): the Active Directory of the wizard
  AD_HOST: "", AD_PORT: "389", AD_BASE_DN: "", AD_BIND_USER: "", AD_BIND_PASSWORD: "", AD_CA_FILE: "",
  ORACLE_JDBC_URL: "", ORACLE_DX_USER: "wpsuser", ORACLE_DX_PASSWORD: "", ORACLE_CA_FILE: "",
  // Basic preset (headless, #32): an existing pull secret in DX_NS instead of regcred, and a cert-manager ClusterIssuer
  IMAGE_PULL_SECRET: "", TLS_ISSUER: "", BASIC_DAM: true,
  BASIC_PG: false,
  BASIC_LDAP_HOST: "", BASIC_LDAP_PORT: "389", BASIC_LDAP_SUFFIX: "", BASIC_LDAP_SECRET: "dx-ldap-bind",
  // The DX server (#38): compose = DX Compose, the Web Engine (default) · core = DX Core, the traditional server on WebSphere
  DX_RUNTIME: "compose",
  // DX settings (#3, src/dxconfig.js): time zone of the DX containers (IANA, configuration.containerTimezone, also in
  // Search) and the HCL prerequisites checker sidecar (configuration.prereqsChecker.enabled, the chart default)
  DX_TIMEZONE: "Europe/Madrid", prereqsChecker: true,
  // Names
  DX_NS: "dx-demo", SHARED_NS: "dx-shared", DX_RELEASE: "dx-deployment", IQ_RELEASE: "dx-iq",
  SEARCH_RELEASE: "dx-search", LDAP_RELEASE: "openldap", LITELLM_RELEASE: "litellm", PG_CLUSTER: "dx-pg",
};

export const NAME_KEYS = ["DX_NS", "SHARED_NS", "DX_RELEASE", "IQ_RELEASE", "SEARCH_RELEASE", "LDAP_RELEASE", "LITELLM_RELEASE", "PG_CLUSTER"];
export const SECRET_KEYS = ["HCL_HARBOR_TOKEN", "REGISTRY_PASSWORD", "OPENROUTER_API_KEY", "BEDROCK_API_KEY", "ANTHROPIC_API_KEY", "LAB_PASSWORD", "DEMO_PASSWORD", "AD_BIND_PASSWORD", "ORACLE_DX_PASSWORD"];
// Values that are never stored in the browser
export const NO_STORE = [...SECRET_KEYS, "envConfirmed"];
export const POC_HOST = "dx-demo.127.0.0.1.nip.io";

// The quick deployments ("custom" keeps the current choices)
export const PRESETS = {
  all: {lab1b: true, dir: "openldap", db: "postgres", lab3: true, lab3b: true, iqdb: true, iqrag: true, lab4: true, lab5: true},
  // Webinar / showroom (HCL feedback): stages 0 to 5, no extras
  webinar: {lab1b: false, dir: "openldap", db: "postgres", lab3: true, lab3b: false, iqdb: false, iqrag: false, lab4: true, lab5: false, IQ_LLM: "claude"},
  // Basic (headless only, #32): a simple test portal as Lab 1 (DX Compose with Derby), for an unattended Job (src/basic.js)
  basic: {lab1b: false, dir: "none", db: "none", lab3: false, lab3b: false, iqdb: false, iqrag: false, lab4: false, lab5: false},
};
export function applyPreset(f, preset){
  // DX Core only with "custom" (and "basic", headless): "all" and the webinar need the Web Engine
  const rt = preset === "all" || preset === "webinar" ? {DX_RUNTIME: "compose"} : {};
  const dir = preset === "basic" && EXT_DIRS.includes(f.dir) ? {dir: f.dir} : {};   // basic: an existing directory stays (#52)
  return normalise({...f, preset, ...(PRESETS[preset] || {}), ...rt, ...dir});
}

// Dependencies between the options: an option without what it needs is switched off
export function gates(f){
  const cicd = f.platform === "openshift" ? "noOpenshift" : null;
  return {cicd, lab3b: f.lab3 ? null : "needAi", iqdb: f.lab3 ? null : "needAi", iqrag: (f.LLM_PROVIDER || "openrouter") !== "openrouter" ? "noBedrock" : f.lab3 && f.iqdb ? null : "needIqdb"};
}
export function normalise(f){
  const n = {...f};
  if (n.preset === "webinar") Object.assign(n, PRESETS.webinar);
  if (n.preset === "all" || n.preset === "webinar" || !n.DX_RUNTIME) n.DX_RUNTIME = "compose";
  if (n.preset === "basic") {
    // an existing directory stays (DIR_*, or BASIC_LDAP_* from #35): src/directory.js puts it in lab-base
    const dir = EXT_DIRS.includes(n.dir) ? n.dir : String(n.BASIC_LDAP_HOST || "").trim() ? "ldap" : "none";
    Object.assign(n, PRESETS.basic, {dir, cicdOpenbao: false, cicdArgo: false, cicdOperator: false, keycloak: false, sops: false});
    // BASIC_PG (#35): its own PostgreSQL, a CloudNativePG Cluster in the DX namespace (the labs' shared namespace IS the
    // DX namespace), made with the CNPG operator that is already in the cluster (src/basic.js removes its install)
    if (n.BASIC_PG) Object.assign(n, {db: "postgres", SHARED_NS: n.DX_NS});
  }
  // DX Core, phase 1 (#38): the base portal (and DAM) on Derby; what needs the Web Engine is switched off (src/runtime.js)
  if (n.DX_RUNTIME === "core") Object.assign(n, CORE_OFF);
  if (!n.lab3) { n.lab3b = false; n.iqdb = false; }
  if ((n.LLM_PROVIDER || "openrouter") !== "openrouter") { n.IQ_LLM = "claude"; n.iqrag = false; }   // Bedrock / Anthropic: only Claude, and no BGE-M3 for the RAG
  if (!n.iqdb) n.iqrag = false;
  if (n.platform === "poc" && n.INGRESS_KIND === "nginx") n.INGRESS_KIND = "traefik";
  if (n.platform === "openshift" || n.preset === "webinar") Object.assign(n, {cicdOpenbao: false, cicdArgo: false, cicdOperator: false, keycloak: false});   // not tested enough on OpenShift
  if (!n.cicdOpenbao) n.useVault = false;
  return n;
}

// The external dependencies that the chosen stages need
export function depsOf(f){
  const kc = !!f.keycloak && (f.dir === "openldap" || EXT_DIRS.includes(f.dir)) && f.platform !== "openshift" && f.preset !== "webinar" && f.preset !== "basic";   // Keycloak keeps its database in PostgreSQL
  return {ldap: f.dir === "openldap", pg: f.db === "postgres" || !!f.iqdb || !!f.lab5 || kc, llm: !!f.lab3, mcp: !!f.lab3b};
}

const trim = v => String(v ?? "").trim();

export function toEngineState(f){
  const platform = f.platform;
  const s = {
    platform, poc: platform === "poc", openshift: platform === "openshift",
    DX_HOST: trim(f.DX_HOST) || (platform === "poc" ? POC_HOST : ""),
    INGRESS_CLASS: f.INGRESS_KIND === "other" ? trim(f.INGRESS_CLASS) : f.INGRESS_KIND,
    TLS_CERT: trim(f.TLS_CERT), TLS_KEY: trim(f.TLS_KEY),
    SC_RWO: trim(f.SC_RWO), SC_RWX: trim(f.SC_RWX),
    // the engine knows OpenLDAP, Active Directory (its stage 2 slot, also used for an existing LDAP) and none; the
    // basic preset installs DX once, with the directory in lab-base (src/directory.js)
    dir: f.preset === "basic" ? "none" : f.dir === "ldap" ? "ad" : f.dir, db: f.db,
    dirExt: dirConfig(f),
    lab3: !!f.lab3, lab3b: !!f.lab3b, iqdb: !!f.iqdb, iqrag: !!f.iqrag, lab4: !!f.lab4,
    IQ_LLM: f.IQ_LLM,
    deps: depsOf(f),
    lab1b: !!f.lab1b, lab5: !!f.lab5, dxcLicense: !!f.dxcLicense,
    fast: false,
    HCL_HARBOR_USER: trim(f.HCL_HARBOR_USER), HCL_HARBOR_TOKEN: trim(f.HCL_HARBOR_TOKEN),
    OPENROUTER_API_KEY: trim(f.OPENROUTER_API_KEY), LAB_PASSWORD: f.LAB_PASSWORD ?? "",
    LLM_PROVIDER: f.LLM_PROVIDER || "openrouter", BEDROCK_API_KEY: trim(f.BEDROCK_API_KEY), BEDROCK_REGION: f.BEDROCK_REGION || "us-east-1", ANTHROPIC_API_KEY: trim(f.ANTHROPIC_API_KEY),
    DEMO_PASSWORD: f.demoSame === false && f.DEMO_PASSWORD ? f.DEMO_PASSWORD : (f.LAB_PASSWORD ?? ""),
    AD_HOST: trim(f.AD_HOST), AD_PORT: f.AD_PORT, AD_BASE_DN: trim(f.AD_BASE_DN),
    AD_BIND_USER: trim(f.AD_BIND_USER), AD_BIND_PASSWORD: f.AD_BIND_PASSWORD ?? "", AD_CA_FILE: trim(f.AD_CA_FILE),
    ORACLE_JDBC_URL: trim(f.ORACLE_JDBC_URL), ORACLE_DX_USER: trim(f.ORACLE_DX_USER) || "wpsuser",
    ORACLE_DX_PASSWORD: f.ORACLE_DX_PASSWORD ?? "", ORACLE_CA_FILE: trim(f.ORACLE_CA_FILE),
    helm: f.helm,
  };
  for (const k of NAME_KEYS) s[k] = trim(f[k]);
  s.PG_HOST = `${s.PG_CLUSTER}-rw.${s.SHARED_NS}.svc.cluster.local`;
  s.LDAP_HOST = `${s.LDAP_RELEASE}.${s.SHARED_NS}.svc.cluster.local`;
  s.LITELLM_URL = `http://${s.LITELLM_RELEASE}.${s.SHARED_NS}.svc.cluster.local:4000`;
  return s;
}
