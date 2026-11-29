//go:build !windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf16"
)

func utf16le(s string) []byte {
	var b []byte
	for _, r := range utf16.Encode([]rune(s)) {
		b = append(b, byte(r), byte(r>>8))
	}
	return b
}

func TestParseWslList(t *testing.T) {
	out := "  NAME              STATE           VERSION\r\n* Ubuntu-24.04      Running         2\r\n  docker-desktop    Stopped         2\r\n  Legacy Debian     Stopped         1\r\n"
	for _, raw := range [][]byte{[]byte(out), utf16le(out), append([]byte{0xff, 0xfe}, utf16le(out)...)} {
		ds := parseWslList(raw)
		if len(ds) != 3 || ds[0].Name != "Ubuntu-24.04" || !ds[0].Default || ds[0].Version != 2 || ds[2].Name != "Legacy Debian" || ds[2].Version != 1 {
			t.Fatalf("parsed %+v", ds)
		}
	}
	if d, _ := pickDistro(parseWslList([]byte(out))); d != "Ubuntu-24.04" {
		t.Fatalf("picked %q", d)
	}
	// the default is Docker Desktop's own distribution: use the first other WSL 2 one
	if d, _ := pickDistro([]distro{{Name: "docker-desktop", Version: 2, Default: true}, {Name: "Debian", Version: 2}}); d != "Debian" {
		t.Fatalf("picked %q", d)
	}
	if d, code := pickDistro([]distro{{Name: "Ubuntu", Version: 1, Default: true}}); d != "" || code != "wsl1-only" {
		t.Fatalf("WSL 1 only: %q %q", d, code)
	}
	if _, code := pickDistro(nil); code != "no-distro" {
		t.Fatalf("no distro: %q", code)
	}
}

func makeZip(t *testing.T, names ...string) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, n := range names {
		w, err := zw.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte("#!/bin/bash\necho " + n + "\n"))
	}
	_ = zw.Close()
	return buf.Bytes()
}

func TestUnzipInto(t *testing.T) {
	dir := t.TempDir()
	root, n, err := unzipInto(makeZip(t, "dx-install/install.sh", "dx-install/lab-bbdd/README.md"), dir)
	if err != nil || n != 2 || root != filepath.Join(dir, "dx-install") {
		t.Fatalf("root %q n %d err %v", root, n, err)
	}
	if fi, err := os.Stat(filepath.Join(root, "install.sh")); err != nil || fi.Mode()&0o100 == 0 {
		t.Fatalf("install.sh should be executable: %v %v", fi, err)
	}
	// never over an existing installation folder
	if _, _, err := unzipInto(makeZip(t, "dx-install/install.sh"), dir); err == nil || !strings.Contains(err.Error(), "already exists") {
		t.Fatalf("expected 'already exists', got %v", err)
	}
	// a zip with entries outside one top folder is refused
	if _, _, err := unzipInto(makeZip(t, "a/x", "b/y"), t.TempDir()); err == nil {
		t.Fatal("two top folders should be refused")
	}
	// ../ in a name cannot leave the folder (path.Clean of "/../x" is "/x": it stays inside)
	d2 := t.TempDir()
	if _, _, err := unzipInto(makeZip(t, "../evil/x.sh"), d2); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(d2), "evil")); err == nil {
		t.Fatal("an entry escaped the folder")
	}
}

func TestServerKeyAndOrigin(t *testing.T) {
	s := newServer(newBackend(t.TempDir(), localRuntime{}), "secret-key")
	get := func(path string, cookie bool, origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "http://127.0.0.1:47861"+path, nil)
		if cookie {
			r.AddCookie(&http.Cookie{Name: cookieName, Value: "secret-key"})
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		return w
	}
	if w := get("/", false, ""); w.Code != 403 {
		t.Fatalf("no key: %d", w.Code)
	}
	if w := get("/?k=wrong", false, ""); w.Code != 403 {
		t.Fatalf("wrong key: %d", w.Code)
	}
	if w := get("/?k=secret-key", false, ""); w.Code != 302 || !strings.Contains(w.Header().Get("Set-Cookie"), "dxi_k=secret-key") {
		t.Fatalf("key: %d %q", w.Code, w.Header().Get("Set-Cookie"))
	}
	if w := get("/api/info", true, "http://evil.example"); w.Code != 403 {
		t.Fatalf("other origin: %d", w.Code)
	}
	w := get("/api/info", true, "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"desktop":true`) || !strings.Contains(w.Body.String(), `"aws":false`) {
		t.Fatalf("info without the backend: %d %s", w.Code, w.Body.String())
	}
	if w := get("/api/jobs", true, ""); w.Code != 503 {
		t.Fatalf("api without the backend: %d", w.Code)
	}
	if w := get("/healthz", false, ""); w.Code != 200 {
		t.Fatalf("healthz: %d", w.Code)
	}
}

func TestAzurePrereq(t *testing.T) {
	p := parseAzurePrereq("az=0\npython3=1\nvenv=0\napt=1\n")
	if p.Ready || p.Az || p.Venv || !p.Apt || p.Command != "sudo apt-get install -y python3-venv" || p.Problem == "" {
		t.Fatalf("Ubuntu 24.04 without python3-venv: %+v", p)
	}
	if p := parseAzurePrereq("az=0\r\npython3=1\r\nvenv=1\r\napt=1\r\n"); p.Ready || p.Problem != "" || p.Command != "" {
		t.Fatalf("venv present, the Azure CLI is installed when the cloud functions start: %+v", p)
	}
	if p := parseAzurePrereq("az=1\npython3=0\nvenv=0\napt=0\n"); !p.Ready || p.Problem != "" {
		t.Fatalf("az present: %+v", p)
	}
	if p := parseAzurePrereq("az=0\npython3=1\nvenv=0\napt=0\n"); p.Command != "" || p.Problem == "" {
		t.Fatalf("no apt-get: no one-click command: %+v", p)
	}
	// the script itself, with the local bash
	out, err := localRuntime{}.Command("", nil, "bash", "-c", azurePrereqScript).Output()
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"az=", "python3=", "venv=", "apt="} {
		if !strings.Contains(string(out), k) {
			t.Fatalf("script output %q has no %s", out, k)
		}
	}
	// the terminal command crosses cmd.exe and wsl.exe: no characters they would interpret
	if strings.ContainsAny(venvTerminalCommand, "\"'^%!<>") || strings.ContainsAny(azurePrereqScript, "\"") {
		t.Fatal("unsafe characters in the commands")
	}
}

// countingRuntime: the local runtime, counting the WSL detections.
type countingRuntime struct {
	localRuntime
	n *int
}

func (c countingRuntime) Detect() wslStatus { *c.n++; return c.localRuntime.Detect() }

// #82: the app does not check WSL when it starts (GET /api/desktop/info), only when a step asks (GET /backend);
// Help › About shows a status line without a call to action.
func TestWSLOnDemand(t *testing.T) {
	n := 0
	bm := newBackend(t.TempDir(), countingRuntime{n: &n})
	s := newServer(bm, "secret-key")
	get := func(path string) string {
		r := httptest.NewRequest("GET", "http://127.0.0.1:47861"+path, nil)
		r.AddCookie(&http.Cookie{Name: cookieName, Value: "secret-key"})
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
		}
		return w.Body.String()
	}
	if b := get("/api/desktop/info"); n != 0 || !strings.Contains(b, `"checked":false`) {
		t.Fatalf("info ran the WSL detection (%d): %s", n, b)
	}
	if l := bm.aboutLine(); !strings.Contains(l, "not started") {
		t.Fatalf("about: %q", l)
	}
	if b := get("/api/desktop/backend"); n != 1 || !strings.Contains(b, `"ready":true`) {
		t.Fatalf("backend did not detect (%d): %s", n, b)
	}
	t.Setenv("DXI_TEST_WSL", "no-wsl")
	if b := get("/api/desktop/info"); n != 1 {
		t.Fatalf("info detected again: %s", b)
	}
	bm.detect()
	if l := bm.aboutLine(); !strings.Contains(l, "not available") {
		t.Fatalf("about without WSL: %q", l)
	}
	if b := get("/api/desktop/backend"); !strings.Contains(b, `"code":"no-wsl"`) {
		t.Fatalf("fake no-wsl: %s", b)
	}
	if err := bm.openConsole(t.TempDir(), "install.sh"); err == nil || !strings.Contains(err.Error(), "WSL is not installed") {
		t.Fatalf("run without WSL: %v", err)
	}
}
