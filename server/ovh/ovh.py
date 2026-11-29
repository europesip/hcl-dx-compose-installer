#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 EUROPESIP
"""Minimal client of the OVHcloud API and of the OpenStack APIs of a Public Cloud project, for the OVH scripts of the
DX Installer Wizard (standard library only: no SDK, no OpenStack CLI).

  ovh.py [-q EXPR] METHOD PATH [JSON]          a signed call to the OVHcloud API; in PATH, "$P" is
                                               /cloud/project/$OVH_PROJECT_ID
  ovh.py [-q EXPR] --os SERVICE METHOD PATH [JSON]
                                               a call to an OpenStack API of the project (SERVICE: network, compute,
                                               volumev3...) with the token of $OVH_OS_TOKEN (see "token")
  ovh.py token USER_ID                         an OpenStack token for the project user USER_ID (password in
                                               $OVH_OS_PASSWORD, region $REGION), written to $OVH_OS_TOKEN (mode 600)

-q EXPR prints a Python expression of the answer x (a list prints one value per line, a dict as JSON).
Exit code 4 when the object does not exist (HTTP 404), 1 for any other error (message on stderr, never the keys).

Credentials, in this order:
  OVH_APPLICATION_KEY + OVH_APPLICATION_SECRET + OVH_CONSUMER_KEY (+ OVH_ENDPOINT, default ovh-eu)
  the file $OVH_CONF, else ./ovh.conf or ~/.ovh.conf (the format of the official python-ovh client)
"""
import configparser, hashlib, json, os, sys, time, urllib.error, urllib.request

ENDPOINTS = {"ovh-eu": "https://eu.api.ovh.com/1.0", "ovh-ca": "https://ca.api.ovh.com/1.0",
             "ovh-us": "https://api.us.ovhcloud.com/1.0"}
UA = "dx-installer-wizard"


def die(msg, code=1):
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(code)


def creds():
    e = os.environ
    if e.get("OVH_APPLICATION_KEY"):
        ak, sk, ck = e.get("OVH_APPLICATION_KEY"), e.get("OVH_APPLICATION_SECRET"), e.get("OVH_CONSUMER_KEY")
        ep = e.get("OVH_ENDPOINT") or "ovh-eu"
    else:
        files = [e["OVH_CONF"]] if e.get("OVH_CONF") else ["ovh.conf", os.path.expanduser("~/.ovh.conf")]
        c = configparser.ConfigParser()
        if not c.read(files):
            die("no OVHcloud credentials: set OVH_APPLICATION_KEY, OVH_APPLICATION_SECRET and OVH_CONSUMER_KEY, or write ~/.ovh.conf")
        ep = e.get("OVH_ENDPOINT") or c.get("default", "endpoint", fallback="ovh-eu")
        if ep not in c:
            die(f"the section [{ep}] is not in the OVHcloud configuration file")
        ak, sk, ck = (c[ep].get(k) for k in ("application_key", "application_secret", "consumer_key"))
    if not (ak and sk and ck):
        die("incomplete OVHcloud credentials (application key, application secret and consumer key)")
    if ep not in ENDPOINTS:
        die(f"unknown OVH_ENDPOINT {ep} ({', '.join(ENDPOINTS)})")
    return ak, sk, ck, ENDPOINTS[ep]


def http(req, what):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                t = r.read().decode()
                return (json.loads(t) if t.strip() else None), r.headers
        except urllib.error.HTTPError as err:
            body = err.read().decode(errors="replace")
            try:
                msg = json.loads(body).get("message") or body
            except Exception:
                msg = body
            if err.code == 404:
                die(f"{what}: not found ({str(msg)[:200]})", 4)
            if err.code in (429, 500, 502, 503, 504) and attempt < 4:
                time.sleep(5 * (attempt + 1)); continue
            die(f"{what}: HTTP {err.code} {str(msg)[:400]}")
        except (urllib.error.URLError, TimeoutError) as err:
            if attempt < 4:
                time.sleep(5 * (attempt + 1)); continue
            die(f"{what}: {err}")


def ovh(method, path, body=None):
    ak, sk, ck, base = creds()
    pid = os.environ.get("OVH_PROJECT_ID", "")
    if "$P" in path:
        if not pid:
            die("OVH_PROJECT_ID is empty (the id of the Public Cloud project)")
        path = path.replace("$P", f"/cloud/project/{pid}")
    url, data = base + path, (json.dumps(body) if body is not None else "")
    with urllib.request.urlopen(urllib.request.Request(base + "/auth/time", headers={"User-Agent": UA}), timeout=30) as r:
        ts = r.read().decode().strip()
    sig = "$1$" + hashlib.sha1("+".join([sk, ck, method, url, data, ts]).encode()).hexdigest()
    req = urllib.request.Request(url, data=data.encode() if data else None, method=method, headers={
        "X-Ovh-Application": ak, "X-Ovh-Consumer": ck, "X-Ovh-Timestamp": ts, "X-Ovh-Signature": sig,
        "Content-Type": "application/json", "User-Agent": UA})
    # the project id is not a secret, but it does not go to the log either (screenshots, screen sharing)
    return http(req, f"{method} {path.replace(pid, '<project>') if pid else path}")[0]


def token(user_id):
    pw, region, out = os.environ.get("OVH_OS_PASSWORD"), os.environ.get("REGION"), os.environ.get("OVH_OS_TOKEN")
    if not (pw and region and out):
        die("token needs OVH_OS_PASSWORD, REGION and OVH_OS_TOKEN")
    t = ovh("POST", f"$P/user/{user_id}/token", {"password": pw})
    eps = {}
    for s in t["token"]["catalog"]:
        for ep in s["endpoints"]:
            if ep["interface"] == "public" and ep.get("region_id", ep.get("region")) == region:
                eps[s["type"]] = ep["url"].rstrip("/")
    if "network" not in eps:
        die(f"the OpenStack catalog has no network endpoint in {region}")
    fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump({"token": t["X-Auth-Token"], "endpoints": eps, "expires": t["token"].get("expires_at")}, f)
    return {"region": region, "services": sorted(eps)}


def openstack(service, method, path, body=None):
    f = os.environ.get("OVH_OS_TOKEN")
    if not f or not os.path.exists(f):
        die("no OpenStack token (ovh.py token USER_ID first)")
    t = json.load(open(f))
    if service not in t["endpoints"]:
        die(f"the OpenStack catalog has no {service} endpoint")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(t["endpoints"][service] + path, data=data, method=method, headers={
        "X-Auth-Token": t["token"], "Content-Type": "application/json", "Accept": "application/json", "User-Agent": UA})
    return http(req, f"{method} {service} {path}")[0]


def show(x, expr):
    if expr:
        x = eval(expr, {"__builtins__": {"len": len, "sorted": sorted, "str": str, "int": int, "any": any, "all": all,
                                           "min": min, "max": max, "sum": sum, "round": round}}, {"x": x})
    if x is None:
        return
    if isinstance(x, (list, tuple)):
        for v in x:
            print(json.dumps(v) if isinstance(v, (dict, list)) else v)
    elif isinstance(x, dict):
        print(json.dumps(x))
    else:
        print(x)


def main(argv):
    expr = None
    if argv[:1] == ["-q"]:
        expr, argv = argv[1], argv[2:]
    if not argv:
        die(__doc__.strip())
    if argv[0] == "token":
        return show(token(argv[1]), expr)
    if argv[0] == "--os":
        service, method, path = argv[1:4]
        return show(openstack(service, method, path, json.loads(argv[4]) if len(argv) > 4 else None), expr)
    method, path = argv[0].upper(), argv[1]
    show(ovh(method, path, json.loads(argv[2]) if len(argv) > 2 else None), expr)


if __name__ == "__main__":
    main(sys.argv[1:])
