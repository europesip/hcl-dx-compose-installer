// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestNewerVersion(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{{"2.17.0", "2.16.0", true}, {"v2.17.0", "2.16.9", true}, {"2.16.0", "2.16.0", false}, {"2.15.9", "2.16.0", false},
		{"10.0.0", "9.9.9", true}, {"2.17.0-rc1", "2.16.0", false}, {"2.17.0", "dev", false}, {"2.17", "2.16.0", false}} {
		if got := newerVersion(c.a, c.b); got != c.want {
			t.Errorf("newerVersion(%q, %q) = %v", c.a, c.b, got)
		}
	}
}

// a release server: update.json and one file per platform (the file content is the same for all)
func releaseServer(t *testing.T, version string, body []byte, sum string) *httptest.Server {
	t.Helper()
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/update.json" {
			d := sha256.Sum256(body)
			if sum == "" {
				sum = hex.EncodeToString(d[:])
			}
			arts := []updateArtifact{}
			for _, ft := range []string{"installer", "binary"} {
				arts = append(arts, updateArtifact{URL: srv.URL + "/file-" + ft, Filename: "file-" + ft + ".exe", Filetype: ft,
					Size: int64(len(body)), Platform: runtime.GOOS, Arch: runtime.GOARCH, SHA256: sum, DigestAlgo: "sha256",
					Digest: base64.StdEncoding.EncodeToString(d[:])})
			}
			_ = json.NewEncoder(w).Encode(updateManifest{SchemaVersion: 1, Version: version, ReleaseURL: "https://example.com/r", Artifacts: arts})
			return
		}
		if strings.HasPrefix(r.URL.Path, "/file-") {
			_, _ = w.Write(body)
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func testUpdater(t *testing.T, url string) *updater {
	t.Helper()
	u := &updater{url: url + "/update.json", current: "2.16.0", dir: t.TempDir(), enabled: true, client: http.DefaultClient}
	u.mode = "installer"
	return u
}

func waitState(t *testing.T, u *updater, cond func(updateSnapshot) bool) updateSnapshot {
	t.Helper()
	for i := 0; i < 100; i++ {
		if s := u.snapshot(); cond(s) {
			return s
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("timeout: %+v", u.snapshot())
	return updateSnapshot{}
}

func TestUpdateCheckAndInstall(t *testing.T) {
	body := []byte("the new installer")
	srv := releaseServer(t, "2.17.0", body, "")
	u := testUpdater(t, srv.URL)
	var verified, applied atomic.Value
	var quit atomic.Bool
	u.verifySig = func(p string) error { verified.Store(p); return nil }
	u.apply = func(p, mode string) error { applied.Store(p + "|" + mode); return nil }
	u.quit = func() { quit.Store(true) }
	s := u.check(context.Background())
	if !s.Available || s.Version != "2.17.0" || !s.CanInstall || s.Error != "" {
		t.Fatalf("check: %+v", s)
	}
	if err := u.install(); err != nil {
		t.Fatal(err)
	}
	waitState(t, u, func(updateSnapshot) bool { return quit.Load() })
	p, _ := applied.Load().(string)
	if !strings.HasSuffix(p, "file-installer.exe|installer") || verified.Load() == nil {
		t.Fatalf("applied %q, verified %v", p, verified.Load())
	}
	if b, _ := os.ReadFile(strings.Split(p, "|")[0]); string(b) != string(body) {
		t.Fatalf("downloaded %q", b)
	}
}

func TestUpdateRefusesBadFiles(t *testing.T) {
	// a SHA-256 that does not match the file: never applied
	srv := releaseServer(t, "2.17.0", []byte("changed on the way"), strings.Repeat("ab", 32))
	u := testUpdater(t, srv.URL)
	var applied atomic.Bool
	u.verifySig = func(string) error { return nil }
	u.apply = func(string, string) error { applied.Store(true); return nil }
	u.check(context.Background())
	if err := u.install(); err != nil {
		t.Fatal(err)
	}
	s := waitState(t, u, func(s updateSnapshot) bool { return s.Error != "" })
	if applied.Load() || !strings.Contains(s.Error, "SHA-256") {
		t.Fatalf("bad digest: applied=%v %+v", applied.Load(), s)
	}
	// a valid digest but a wrong signature: never applied
	srv2 := releaseServer(t, "2.17.0", []byte("unsigned"), "")
	u2 := testUpdater(t, srv2.URL)
	u2.verifySig = func(string) error { return errors.New("signed by someone else") }
	u2.apply = func(string, string) error { applied.Store(true); return nil }
	u2.check(context.Background())
	if err := u2.install(); err != nil {
		t.Fatal(err)
	}
	s = waitState(t, u2, func(s updateSnapshot) bool { return s.Error != "" })
	if applied.Load() || !strings.Contains(s.Error, "someone else") {
		t.Fatalf("bad signature: applied=%v %+v", applied.Load(), s)
	}
}

func TestUpdateNothingToDo(t *testing.T) {
	srv := releaseServer(t, "2.16.0", []byte("x"), "")
	u := testUpdater(t, srv.URL)
	u.verifySig, u.apply = func(string) error { return nil }, func(string, string) error { return nil }
	if s := u.check(context.Background()); s.Available {
		t.Fatalf("same version offered: %+v", s)
	}
	if err := u.install(); err == nil {
		t.Fatal("install without a newer version")
	}
	// no in-app install on this system (browser mode outside Windows): the banner only links the release
	srv2 := releaseServer(t, "2.17.0", []byte("x"), "")
	u2 := testUpdater(t, srv2.URL)
	u2.mode = ""
	if s := u2.check(context.Background()); !s.Available || s.CanInstall {
		t.Fatalf("no install mode: %+v", s)
	}
	if err := u2.install(); err == nil {
		t.Fatal("install without an install mode")
	}
	// cloud jobs running: wait until they end
	u3 := testUpdater(t, srv2.URL)
	u3.verifySig, u3.apply = func(string) error { return nil }, func(string, string) error { return nil }
	u3.busyReason = func() string { return "1 cloud job(s) still running" }
	u3.check(context.Background())
	if err := u3.install(); err == nil || !strings.Contains(err.Error(), "cloud job") {
		t.Fatalf("busy: %v", err)
	}
}

func TestUpdateManifestValidation(t *testing.T) {
	ok := updateArtifact{URL: "https://example.com/a.exe", Filename: "a.exe", SHA256: strings.Repeat("0", 64)}
	for name, m := range map[string]updateManifest{
		"schema":   {SchemaVersion: 2, Version: "2.17.0"},
		"version":  {SchemaVersion: 1, Version: "latest"},
		"http":     {SchemaVersion: 1, Version: "2.17.0", Artifacts: []updateArtifact{{URL: "http://example.com/a.exe", Filename: "a.exe", SHA256: ok.SHA256}}},
		"filename": {SchemaVersion: 1, Version: "2.17.0", Artifacts: []updateArtifact{{URL: ok.URL, Filename: `..\a.exe`, SHA256: ok.SHA256}}},
		"sha":      {SchemaVersion: 1, Version: "2.17.0", Artifacts: []updateArtifact{{URL: ok.URL, Filename: "a.exe"}}},
	} {
		if err := m.validate(); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	m := updateManifest{SchemaVersion: 1, Version: "2.17.0", Artifacts: []updateArtifact{ok}}
	if err := m.validate(); err != nil {
		t.Fatal(err)
	}
}
