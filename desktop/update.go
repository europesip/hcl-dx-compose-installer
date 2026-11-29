// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

// In-app update, like DX Transfer Studio: every release publishes update.json (scripts/update-manifest.sh, written by
// the CI after signing, so its digests are the ones of the signed files). The app reads it at start and from
// Help › Check for updates; when there is a newer version the page shows a banner. Installing downloads the file of
// this platform, checks its size and SHA-256 against the manifest and, on Windows, its Authenticode signature and
// publisher (update_windows.go) before it runs the new installer (or replaces the portable .exe) and restarts. The app
// data (%APPDATA%\dx-installer-wizard, the answers of the page, the tools in WSL) is never touched.

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// updateManifestURL: update.json of the latest release (GitHub serves the asset of the release marked as latest).
// DXI_UPDATE_URL overrides it (tests, or a mirror of the releases).
const updateManifestURL = "https://github.com/europesip/hcl-dx-compose-installer/releases/latest/download/update.json"

// The publisher the Windows files must be signed by (the certificate of Azure Artifact Signing, see
// scripts/sign-windows.sh). Hard-coded on purpose: it never comes from the manifest.
const trustedPublisher = "Europe SIP Communications, S.L."

const maxUpdateSize = 300 << 20

// setupUpdateArgs: how the in-app update runs the new setup (installer.nsi): /S silent, into the folder of the current
// installation; /RELAUNCH starts the new version when it ends. The setup waits until this app has ended (it closes it
// after a while when it has not) before it copies the files.
var setupUpdateArgs = []string{"/S", "/RELAUNCH"}

type updateArtifact struct {
	URL        string `json:"url"`
	Filename   string `json:"filename"`
	Filetype   string `json:"filetype"` // "installer" (the NSIS setup) or "binary" (the portable executable)
	Size       int64  `json:"size"`
	Platform   string `json:"platform"`
	Arch       string `json:"arch"`
	SHA256     string `json:"sha256"`               // hex
	DigestAlgo string `json:"digestAlgo,omitempty"` // "sha256" (the Wails manifest fields, as in DX Transfer Studio)
	Digest     string `json:"digest,omitempty"`     // base64
}

type updateManifest struct {
	SchemaVersion int              `json:"schemaVersion"`
	Version       string           `json:"version"`
	Name          string           `json:"name"`
	Notes         string           `json:"notes"`
	ReleaseURL    string           `json:"releaseUrl"`
	PublishedAt   string           `json:"publishedAt"`
	Artifacts     []updateArtifact `json:"artifacts"`
}

// parseVersion: "2.17.0" (an optional "v" first) -> [2 17 0]; anything else (a development build, "2.17.0-rc1") fails.
func parseVersion(s string) ([3]int, bool) {
	var v [3]int
	p := strings.Split(strings.TrimPrefix(strings.TrimSpace(s), "v"), ".")
	if len(p) != 3 {
		return v, false
	}
	for i, x := range p {
		n, err := strconv.Atoi(x)
		if err != nil || n < 0 || x == "" {
			return v, false
		}
		v[i] = n
	}
	return v, true
}

// newerVersion: a is a release newer than b.
func newerVersion(a, b string) bool {
	x, ok1 := parseVersion(a)
	y, ok2 := parseVersion(b)
	if !ok1 || !ok2 {
		return false
	}
	for i := range x {
		if x[i] != y[i] {
			return x[i] > y[i]
		}
	}
	return false
}

// pick: the file to install for this platform and install mode ("installer" or "portable").
func (m *updateManifest) pick(goos, arch, mode string) *updateArtifact {
	want := "binary"
	if mode == "installer" {
		want = "installer"
	}
	for i, a := range m.Artifacts {
		if a.Platform == goos && a.Arch == arch && a.Filetype == want {
			return &m.Artifacts[i]
		}
	}
	return nil
}

func (m *updateManifest) validate() error {
	if m.SchemaVersion != 1 {
		return fmt.Errorf("unknown update manifest (schemaVersion %d)", m.SchemaVersion)
	}
	if _, ok := parseVersion(m.Version); !ok {
		return fmt.Errorf("the update manifest has an invalid version %q", m.Version)
	}
	for _, a := range m.Artifacts {
		if !strings.HasPrefix(a.URL, "https://") && !strings.HasPrefix(a.URL, "http://127.0.0.1") {
			return fmt.Errorf("the update manifest has a URL that is not https: %q", a.URL)
		}
		if len(a.SHA256) != 64 {
			return fmt.Errorf("the update manifest has no SHA-256 for %s", a.Filename)
		}
		if a.Filename == "" || a.Filename != filepath.Base(a.Filename) || strings.ContainsAny(a.Filename, `\/:`) {
			return fmt.Errorf("the update manifest has an invalid file name %q", a.Filename)
		}
	}
	return nil
}

// verifyFile checks the size and the SHA-256 (and the base64 digest of the Wails fields, when present).
func verifyFile(path string, a *updateArtifact) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close() //nolint:errcheck
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return err
	}
	if a.Size > 0 && n != a.Size {
		return fmt.Errorf("%s: %d bytes, the release says %d", a.Filename, n, a.Size)
	}
	sum := h.Sum(nil)
	if !strings.EqualFold(hex.EncodeToString(sum), a.SHA256) {
		return fmt.Errorf("%s: the SHA-256 does not match the release (the file is damaged or was changed)", a.Filename)
	}
	if a.Digest != "" && (a.DigestAlgo == "" || a.DigestAlgo == "sha256") && a.Digest != base64.StdEncoding.EncodeToString(sum) {
		return fmt.Errorf("%s: the digest does not match the release", a.Filename)
	}
	return nil
}

// updater: the state of the in-app update.
type updater struct {
	mu         sync.Mutex
	url        string
	current    string
	dir        string // where the downloads go (<data dir>/updates)
	enabled    bool
	why        string // why it is off
	checked    time.Time
	checking   bool
	man        *updateManifest
	err        string
	state      string // "", downloading, verifying, installing
	client     *http.Client
	mode       string                  // "installer", "portable" or "" (no in-app install on this system)
	verifySig  func(path string) error // the Authenticode check (Windows); nil: no install
	apply      func(file, mode string) error
	quit       func() // ends the app once the new version is launched
	busyReason func() string
}

func newUpdater(dataDir string) *updater {
	u := &updater{url: updateManifestURL, current: Version, dir: filepath.Join(dataDir, "updates"),
		client: &http.Client{Timeout: 10 * time.Minute}}
	if v := os.Getenv("DXI_UPDATE_URL"); v != "" {
		u.url = v
	}
	_, release := parseVersion(Version)
	switch {
	case os.Getenv("DXI_UPDATE") == "off":
		u.why = "turned off (DXI_UPDATE=off)"
	case !release && os.Getenv("DXI_UPDATE_URL") == "":
		u.why = "development build " + Version
	default:
		u.enabled = true
	}
	u.mode, u.verifySig, u.apply = platformUpdate()
	return u
}

type updateSnapshot struct {
	Enabled    bool   `json:"enabled"`
	Why        string `json:"why,omitempty"`
	Current    string `json:"current"`
	Checked    string `json:"checked,omitempty"`
	Checking   bool   `json:"checking"`
	Available  bool   `json:"available"`
	Version    string `json:"version,omitempty"`
	Notes      string `json:"notes,omitempty"`
	ReleaseURL string `json:"releaseUrl,omitempty"`
	CanInstall bool   `json:"canInstall"`
	Mode       string `json:"mode,omitempty"`
	State      string `json:"state,omitempty"`
	Error      string `json:"error,omitempty"`
}

func (u *updater) snapshot() updateSnapshot {
	u.mu.Lock()
	defer u.mu.Unlock()
	s := updateSnapshot{Enabled: u.enabled, Why: u.why, Current: u.current, Checking: u.checking, Mode: u.mode, State: u.state, Error: u.err}
	if !u.checked.IsZero() {
		s.Checked = u.checked.UTC().Format(time.RFC3339)
	}
	if m := u.man; m != nil && newerVersion(m.Version, u.current) {
		s.Available, s.Version, s.Notes, s.ReleaseURL = true, m.Version, m.Notes, m.ReleaseURL
		s.CanInstall = u.mode != "" && u.verifySig != nil && m.pick(runtime.GOOS, runtime.GOARCH, u.mode) != nil
	}
	return s
}

// check reads the manifest. It never fails the app: the error is kept for the page and the log.
func (u *updater) check(ctx context.Context) updateSnapshot {
	u.mu.Lock()
	if !u.enabled || u.checking {
		u.mu.Unlock()
		return u.snapshot()
	}
	u.checking = true
	u.mu.Unlock()
	m, err := u.fetch(ctx)
	u.mu.Lock()
	u.checking, u.checked = false, time.Now()
	if err != nil {
		u.err = "could not check for updates: " + err.Error()
		log.Printf("update: %v", err)
	} else {
		u.man = m
		if u.state == "" {
			u.err = ""
		}
		log.Printf("update: latest release %s (this is %s)", m.Version, u.current)
	}
	u.mu.Unlock()
	return u.snapshot()
}

func (u *updater) fetch(ctx context.Context) (*updateManifest, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", u.url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "dx-installer-wizard/"+u.current)
	res, err := u.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close() //nolint:errcheck
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("%s: HTTP %d", u.url, res.StatusCode)
	}
	var m updateManifest
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&m); err != nil {
		return nil, fmt.Errorf("the update manifest is not valid JSON: %w", err)
	}
	if err := m.validate(); err != nil {
		return nil, err
	}
	return &m, nil
}

// download fetches the artifact into the updates folder and verifies its size, SHA-256 and signature.
func (u *updater) download(ctx context.Context, a *updateArtifact, version string) (string, error) {
	dir := filepath.Join(u.dir, version)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	dst := filepath.Join(dir, a.Filename)
	if verifyFile(dst, a) != nil { // not downloaded yet (or a broken earlier download)
		req, err := http.NewRequestWithContext(ctx, "GET", a.URL, nil)
		if err != nil {
			return "", err
		}
		req.Header.Set("User-Agent", "dx-installer-wizard/"+u.current)
		res, err := u.client.Do(req)
		if err != nil {
			return "", err
		}
		defer res.Body.Close() //nolint:errcheck
		if res.StatusCode != 200 {
			return "", fmt.Errorf("%s: HTTP %d", a.URL, res.StatusCode)
		}
		tmp := dst + ".part"
		f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
		if err != nil {
			return "", err
		}
		_, err = io.Copy(f, io.LimitReader(res.Body, maxUpdateSize))
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		if err == nil {
			err = os.Rename(tmp, dst)
		}
		if err != nil {
			_ = os.Remove(tmp)
			return "", err
		}
	}
	u.setState("verifying")
	if err := verifyFile(dst, a); err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	if u.verifySig == nil {
		return "", errors.New("this system cannot check the signature of the update")
	}
	if err := u.verifySig(dst); err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	return dst, nil
}

func (u *updater) setState(s string) {
	u.mu.Lock()
	u.state = s
	u.mu.Unlock()
}

// install: download, verify, launch the new version and end this one. It returns at once; the page follows the state.
func (u *updater) install() error {
	u.mu.Lock()
	m := u.man
	switch {
	case m == nil || !newerVersion(m.Version, u.current):
		u.mu.Unlock()
		return errors.New("no update available: check for updates first")
	case u.state != "":
		u.mu.Unlock()
		return errors.New("the update is already being installed")
	case u.mode == "" || u.apply == nil || u.verifySig == nil:
		u.mu.Unlock()
		return errors.New("updates are installed from the app only in the Windows app: download the new version from the release page")
	}
	a := m.pick(runtime.GOOS, runtime.GOARCH, u.mode)
	if a == nil {
		u.mu.Unlock()
		return fmt.Errorf("the release %s has no file for this system (%s/%s, %s)", m.Version, runtime.GOOS, runtime.GOARCH, u.mode)
	}
	if u.busyReason != nil {
		if why := u.busyReason(); why != "" {
			u.mu.Unlock()
			return errors.New(why)
		}
	}
	u.state, u.err = "downloading", ""
	u.mu.Unlock()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
		defer cancel()
		log.Printf("update: downloading %s %s", m.Version, a.Filename)
		p, err := u.download(ctx, a, m.Version)
		if err == nil {
			u.setState("installing")
			log.Printf("update: %s verified (size, SHA-256, signature of %s); starting it", p, trustedPublisher)
			err = u.apply(p, u.mode)
		}
		if err != nil {
			log.Printf("update: %v", err)
			u.mu.Lock()
			u.state, u.err = "", "the update failed: "+err.Error()
			u.mu.Unlock()
			return
		}
		if u.quit != nil {
			time.Sleep(500 * time.Millisecond) // the page gets the "installing" state first
			u.quit()
		}
	}()
	return nil
}

// endForUpdate ends the app for the in-app update, once the new setup is running: the setup (installer.nsi) waits
// until this process has ended before it copies its files, so stop the WSL server and quit right away; when the app
// does not end within grace (a window that hangs), exit anyway, so that it never keeps its .exe locked.
func endForUpdate(stop, quit func(), exit func(int), grace time.Duration) {
	stop()
	go func() {
		time.Sleep(grace)
		log.Printf("update: the app did not end within %s: exiting", grace)
		exit(0)
	}()
	quit()
}

// checkLater: the check after start (a few seconds later, so that it never slows the window down).
func (u *updater) checkLater(d time.Duration) {
	if !u.enabled {
		log.Printf("update: off (%s)", u.why)
		return
	}
	go func() {
		time.Sleep(d)
		u.check(context.Background())
	}()
}
