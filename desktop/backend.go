// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// distro: one WSL distribution (wsl.exe -l -v).
type distro struct {
	Name    string `json:"name"`
	State   string `json:"state"`
	Version int    `json:"version"`
	Default bool   `json:"default"`
}

// wslStatus: what the app found about WSL (or the local shell outside Windows).
type wslStatus struct {
	Checked bool     `json:"checked"`
	WslExe  bool     `json:"wslExe"`  // wsl.exe is there (Windows 10 2004+ and 11 have it)
	Distros []distro `json:"distros"` // the installed distributions
	Distro  string   `json:"distro"`  // the one the app uses: the default one when it is WSL 2, else the first WSL 2 one
	Ready   bool     `json:"ready"`   // a WSL 2 distribution to use
	Problem string   `json:"problem"` // why it is not ready, in English (the page shows its own text by code)
	Code    string   `json:"code"`    // "", "no-wsl", "no-distro", "wsl1-only", "error"
}

// runtimeEnv: where the server of the cloud functions runs: the WSL 2 distribution (Windows) or the local shell.
type runtimeEnv interface {
	Name() string
	Detect() wslStatus
	// Command runs a program of the Linux side (bash, wslpath...) in the chosen distribution, with extra environment
	// variables (names and values never logged).
	Command(distro string, env map[string]string, args ...string) *exec.Cmd
	// LinuxPath turns a path of this machine into the path the Linux side sees (C:\... -> /mnt/c/...).
	LinuxPath(distro, p string) (string, error)
	// Console opens a terminal window in the folder (a Linux path) running the script (install.sh...).
	Console(distro, dir, script string) error
	// Terminal opens a terminal window in the home folder running a fixed bash command (never user input), and keeps
	// the shell open afterwards. The user types there what the command asks (a sudo password): the app never sees it.
	Terminal(distro, title, command string) error
}

type backend struct {
	mu      sync.Mutex
	dir     string
	rt      runtimeEnv
	wsl     wslStatus
	state   string // stopped, preparing, starting, running, failed
	err     string
	lines   []string
	step    string
	port    int
	token   string
	appDir  string // the bundle inside the Linux side (~/.dx-installer-wizard/app/<version>)
	cmd     *exec.Cmd
	hb      string        // the heartbeat file: the app touches it every few seconds; start.sh stops the server without it
	exited  chan struct{} // closed when the process of cmd has ended
	started time.Time
	// fakePrereq: the Azure prerequisites in the tests (DXI_TEST_AZURE_PREREQ)
	fakePrereq string
}

func newBackend(dir string, rt runtimeEnv) *backend {
	return &backend{dir: dir, rt: rt, state: "stopped"}
}

type backendSnapshot struct {
	State   string    `json:"state"`
	Error   string    `json:"error,omitempty"`
	Step    string    `json:"step,omitempty"`
	Lines   []string  `json:"lines"`
	WSL     wslStatus `json:"wsl"`
	Runtime string    `json:"runtime"`
	Jobs    int       `json:"runningJobs"`
}

// snapshot: the state of the cloud functions; it detects WSL the first time (a cloud screen or Run install.sh asks).
func (b *backend) snapshot() backendSnapshot { return b.snap(true) }

// snap: with detect=false it never runs wsl.exe (GET /api/desktop/info, at start: WSL is checked only when a step
// needs it, #82).
func (b *backend) snap(detect bool) backendSnapshot {
	b.mu.Lock()
	if detect && !b.wsl.Checked {
		b.mu.Unlock()
		b.detect()
		b.mu.Lock()
	}
	defer b.mu.Unlock()
	lines := b.lines
	if len(lines) > 200 {
		lines = lines[len(lines)-200:]
	}
	return backendSnapshot{State: b.state, Error: b.err, Step: b.step, Lines: append([]string{}, lines...), WSL: b.wsl, Runtime: b.rt.Name(), Jobs: b.runningJobsLocked()}
}

func (b *backend) detect() {
	st := b.rt.Detect()
	if os.Getenv("DXI_TEST_WSL") == "no-wsl" { // the tests: a Windows without WSL
		st = wslStatus{Code: "no-wsl", Problem: "WSL is not installed: run wsl --install as administrator and restart Windows"}
	}
	st.Checked = true
	b.mu.Lock()
	b.wsl = st
	b.mu.Unlock()
	log.Printf("WSL: ready=%v distro=%q code=%q distros=%d", st.Ready, st.Distro, st.Code, len(st.Distros))
}

// aboutLine: the status of the cloud functions for Help › About (no detection, no call to action).
func (b *backend) aboutLine() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	switch {
	case b.state == "running":
		return fmt.Sprintf("Cloud functions: running in %s (WSL 2)", b.wsl.Distro)
	case b.state == "preparing" || b.state == "starting":
		return "Cloud functions: starting in WSL 2"
	case b.wsl.Checked && !b.wsl.Ready:
		return "Cloud functions: WSL 2 not available (" + b.wsl.Problem + ")"
	default:
		return "Cloud functions: not started (they start in WSL 2 when a cloud screen needs them)"
	}
}

// target: the URL and token of the running server, or nil.
func (b *backend) target() (*url.URL, string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.state != "running" {
		return nil, ""
	}
	return &url.URL{Scheme: "http", Host: fmt.Sprintf("127.0.0.1:%d", b.port)}, b.token
}

func (b *backend) addLine(l string) {
	l = strings.TrimRight(l, "\r")
	if b.token != "" {
		l = strings.ReplaceAll(l, b.token, "********")
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if strings.HasPrefix(l, "::step:: ") {
		b.step = strings.TrimPrefix(l, "::step:: ")
	}
	b.lines = append(b.lines, l)
	if len(b.lines) > 2000 {
		b.lines = b.lines[500:]
	}
}

func (b *backend) fail(err error) {
	b.mu.Lock()
	b.state, b.err = "failed", err.Error()
	b.mu.Unlock()
	log.Printf("cloud functions: %v", err)
}

// Start prepares the Linux side (copies the server bundle, installs the pinned tools that are missing) and starts the
// server on 127.0.0.1. It returns at once; the page follows /api/desktop/backend.
func (b *backend) Start() {
	b.mu.Lock()
	if b.state == "preparing" || b.state == "starting" || b.state == "running" {
		b.mu.Unlock()
		return
	}
	b.state, b.err, b.lines, b.step = "preparing", "", nil, ""
	b.mu.Unlock()
	go func() {
		if err := b.start(); err != nil {
			b.fail(err)
		}
	}()
}

func (b *backend) start() error {
	b.detect()
	b.mu.Lock()
	st := b.wsl
	b.mu.Unlock()
	if !st.Ready {
		return errors.New(st.Problem)
	}
	// 1. the bundle, written next to the app data (C:\Users\<you>\AppData\Roaming\dx-installer-wizard\backend\<version>)
	bundle := filepath.Join(b.dir, "backend", Version)
	_ = os.RemoveAll(bundle)
	if err := writeFS(backendFS(), bundle); err != nil {
		return fmt.Errorf("writing the server bundle: %w", err)
	}
	lp, err := b.rt.LinuxPath(st.Distro, bundle)
	if err != nil {
		return fmt.Errorf("WSL cannot see %s: %w", bundle, err)
	}
	// 2. install.sh: copy it into the Linux home and install the missing pinned tools (checksums in tools.lock)
	b.addLine("::step:: Preparing " + st.Distro)
	cmd := b.rt.Command(st.Distro, nil, "bash", lp+"/desktop/install.sh", lp, Version)
	appDir := ""
	if err := b.stream(cmd, func(l string) {
		if strings.HasPrefix(l, "::app-dir:: ") {
			appDir = strings.TrimSpace(strings.TrimPrefix(l, "::app-dir:: "))
		}
	}); err != nil {
		return fmt.Errorf("preparing WSL failed (%w): see Details in the cloud screen", err)
	}
	if appDir == "" {
		return errors.New("preparing WSL did not report the app folder")
	}
	// 3. start.sh: the server on 127.0.0.1:<port> with a token. It stops when the heartbeat file of the app gets old
	// (the app ended, or was killed) or disappears (Stop): this works whatever the WSL networking mode.
	port, err := freePort()
	if err != nil {
		return err
	}
	token := randomToken()
	b.mu.Lock()
	b.state, b.port, b.token, b.appDir = "starting", port, token, appDir
	b.mu.Unlock()
	b.addLine("::step:: Starting the server")
	hb := filepath.Join(bundle, "heartbeat")
	if err := os.WriteFile(hb, []byte(time.Now().UTC().Format(time.RFC3339)), 0o600); err != nil {
		return err
	}
	srv := b.rt.Command(st.Distro, map[string]string{"PORT": fmt.Sprint(port), "API_TOKEN": token, "APP_VERSION": Version,
		"DXI_HEARTBEAT": lp + "/heartbeat"}, "bash", appDir+"/desktop/start.sh")
	out, err := srv.StdoutPipe()
	if err != nil {
		return err
	}
	srv.Stderr = srv.Stdout
	if err := srv.Start(); err != nil {
		return err
	}
	b.mu.Lock()
	exited := make(chan struct{})
	b.cmd, b.hb, b.exited, b.started = srv, hb, exited, time.Now()
	b.mu.Unlock()
	go func() { // the heartbeat, while this server is the current one
		for range time.Tick(5 * time.Second) {
			b.mu.Lock()
			alive := b.cmd == srv
			b.mu.Unlock()
			if !alive {
				return
			}
			now := time.Now()
			_ = os.Chtimes(hb, now, now)
		}
	}()
	go b.readLines(out, nil)
	done := make(chan error, 1)
	go func() {
		err := srv.Wait()
		close(exited)
		done <- err
		b.mu.Lock()
		if b.cmd == srv {
			b.cmd = nil
			if b.state == "running" || b.state == "starting" {
				b.state, b.err = "failed", fmt.Sprintf("the server in WSL stopped (%v)", err)
				last := b.lines
				if len(last) > 8 {
					last = last[len(last)-8:]
				}
				log.Printf("cloud functions: the server stopped (%v); last lines:\n  %s", err, strings.Join(last, "\n  "))
			}
		}
		b.mu.Unlock()
	}()
	if err := waitHTTP(fmt.Sprintf("http://127.0.0.1:%d/healthz", port), 90*time.Second); err != nil {
		b.Stop()
		return fmt.Errorf("the server in WSL does not answer on 127.0.0.1:%d (%v)", port, err)
	}
	b.mu.Lock()
	if b.state == "starting" {
		b.state = "running"
	}
	b.mu.Unlock()
	b.addLine("::step:: Ready")
	log.Printf("cloud functions: running in %s on 127.0.0.1:%d", st.Distro, port)
	return nil
}

// StopWait: Stop, then wait up to d for the process of the server (wsl.exe on Windows) to end, killed after d. The
// in-app update ends the app with it, so that no process of this copy is left when the new setup copies its files.
func (b *backend) StopWait(d time.Duration) {
	b.mu.Lock()
	cmd, exited := b.cmd, b.exited
	b.mu.Unlock()
	b.Stop()
	if cmd == nil || cmd.Process == nil || exited == nil {
		return
	}
	select {
	case <-exited:
	case <-time.After(d):
		_ = cmd.Process.Kill()
		select {
		case <-exited:
		case <-time.After(time.Second):
		}
	}
}

// Stop ends the server: without its heartbeat file, start.sh stops node and the jobs it runs within seconds.
func (b *backend) Stop() {
	b.mu.Lock()
	cmd, hb := b.cmd, b.hb
	b.cmd, b.hb = nil, ""
	if b.state != "failed" {
		b.state = "stopped"
	}
	b.mu.Unlock()
	if hb != "" {
		_ = os.Remove(hb)
	}
	if cmd != nil && cmd.Process != nil {
		go func() { time.Sleep(5 * time.Second); _ = cmd.Process.Kill() }()
	}
}

// runningJobsLocked: the cloud jobs (create or delete an environment) still running, so the app can warn before closing.
func (b *backend) runningJobsLocked() int {
	if b.state != "running" {
		return 0
	}
	req, _ := http.NewRequest("GET", fmt.Sprintf("http://127.0.0.1:%d/api/jobs", b.port), nil)
	req.Header.Set("X-DXI-Token", b.token)
	c := &http.Client{Timeout: 2 * time.Second}
	res, err := c.Do(req)
	if err != nil {
		return 0
	}
	defer res.Body.Close() //nolint:errcheck
	var jobs []struct{ Status string }
	if json.NewDecoder(res.Body).Decode(&jobs) != nil {
		return 0
	}
	n := 0
	for _, j := range jobs {
		if j.Status == "running" {
			n++
		}
	}
	return n
}

func (b *backend) runningJobs() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.runningJobsLocked()
}

// openConsole opens a terminal in WSL in the folder (a path of this machine) running ./install.sh (or prepare.sh).
func (b *backend) openConsole(p, script string) error {
	if script == "" {
		script = "install.sh"
	}
	switch script {
	case "install.sh", "prepare.sh", "demo.sh":
	default:
		return errors.New("unknown script")
	}
	b.mu.Lock()
	if !b.wsl.Checked {
		b.mu.Unlock()
		b.detect()
		b.mu.Lock()
	}
	st := b.wsl
	b.mu.Unlock()
	if !st.Ready {
		return errors.New(st.Problem)
	}
	if fi, err := os.Stat(filepath.Join(p, script)); err != nil || fi.IsDir() {
		return fmt.Errorf("%s not found in %s", script, p)
	}
	lp, err := b.rt.LinuxPath(st.Distro, p)
	if err != nil {
		return err
	}
	return b.rt.Console(st.Distro, lp, script)
}

func (b *backend) stream(cmd *exec.Cmd, each func(string)) error {
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	cmd.Stderr = cmd.Stdout
	if err := cmd.Start(); err != nil {
		return err
	}
	b.readLines(out, each)
	return cmd.Wait()
}

func (b *backend) readLines(r io.Reader, each func(string)) {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		l := sc.Text()
		b.addLine(l)
		if each != nil {
			each(strings.TrimRight(l, "\r"))
		}
	}
}

// writeFS copies an fs.FS into a folder.
func writeFS(src fs.FS, dst string) error {
	return fs.WalkDir(src, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		t := filepath.Join(dst, filepath.FromSlash(p))
		if d.IsDir() {
			return os.MkdirAll(t, 0o755)
		}
		data, err := fs.ReadFile(src, p)
		if err != nil {
			return err
		}
		return os.WriteFile(t, data, 0o644)
	})
}

// freePort: a free port on 127.0.0.1 of this machine (WSL forwards localhost to its own 127.0.0.1).
func freePort() (int, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer ln.Close() //nolint:errcheck
	return ln.Addr().(*net.TCPAddr).Port, nil
}

// parseWslList reads the output of "wsl.exe -l -v" (UTF-16LE or, with WSL_UTF8=1, UTF-8).
func parseWslList(raw []byte) []distro {
	text := decodeWslOutput(raw)
	var out []distro
	first := true
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(strings.TrimRight(line, "\r"))
		if line == "" {
			continue
		}
		if first { // the header (NAME STATE VERSION, translated in other Windows languages)
			first = false
			continue
		}
		def := strings.HasPrefix(line, "*")
		f := strings.Fields(strings.TrimSpace(strings.TrimPrefix(line, "*")))
		if len(f) < 3 {
			continue
		}
		v := 0
		_, _ = fmt.Sscanf(f[len(f)-1], "%d", &v)
		out = append(out, distro{Name: strings.Join(f[:len(f)-2], " "), State: f[len(f)-2], Version: v, Default: def})
	}
	return out
}

// pickDistro: the default distribution when it is WSL 2, otherwise the first WSL 2 one (never Docker Desktop's own).
func pickDistro(ds []distro) (string, string) {
	usable := func(d distro) bool {
		return d.Version == 2 && !strings.HasPrefix(strings.ToLower(d.Name), "docker-desktop") && !strings.HasPrefix(strings.ToLower(d.Name), "podman-machine")
	}
	for _, d := range ds {
		if d.Default && usable(d) {
			return d.Name, ""
		}
	}
	for _, d := range ds {
		if usable(d) {
			return d.Name, ""
		}
	}
	if len(ds) > 0 {
		for _, d := range ds {
			if d.Version == 1 {
				return "", "wsl1-only"
			}
		}
	}
	return "", "no-distro"
}

func decodeWslOutput(raw []byte) string {
	if len(raw) >= 2 && (raw[0] == 0xff && raw[1] == 0xfe) {
		raw = raw[2:]
	}
	zeros := 0
	for i := 1; i < len(raw) && i < 200; i += 2 {
		if raw[i] == 0 {
			zeros++
		}
	}
	if zeros > 5 { // UTF-16LE
		u := make([]rune, 0, len(raw)/2)
		for i := 0; i+1 < len(raw); i += 2 {
			u = append(u, rune(uint16(raw[i])|uint16(raw[i+1])<<8))
		}
		return string(u)
	}
	return string(raw)
}

// azurePrereq: what the Azure functions need in the distribution. The Azure CLI has no single-file download: without
// it, setup-tools.sh installs it in a Python virtual environment, which needs python3-venv (not in the default Ubuntu
// 24.04 of WSL) and so sudo, which the app never uses.
type azurePrereq struct {
	Checked bool   `json:"checked"`
	Ready   bool   `json:"ready"`   // az is there (in the PATH or in ~/.dx-installer-wizard/tools)
	Az      bool   `json:"az"`      // the Azure CLI
	Venv    bool   `json:"venv"`    // python3 -m venv works (python3-venv): the Azure CLI can be installed without sudo
	Python3 bool   `json:"python3"` // python3
	Apt     bool   `json:"apt"`     // apt-get (Debian, Ubuntu): the one-click command applies
	Distro  string `json:"distro,omitempty"`
	Command string `json:"command,omitempty"` // what the user runs once (in the terminal the app opens)
	Problem string `json:"problem,omitempty"`
}

// azurePrereqScript prints az=, python3=, venv= and apt= (1 or 0). One line without double quotes: it crosses wsl.exe
// as one argument.
const azurePrereqScript = `export PATH=$HOME/.dx-installer-wizard/tools/bin:$PATH; ` +
	`for c in az python3 apt-get; do if command -v $c >/dev/null 2>&1; then echo ${c%%-get}=1; else echo ${c%%-get}=0; fi; done; ` +
	`if python3 -c 'import ensurepip, venv' >/dev/null 2>&1; then echo venv=1; else echo venv=0; fi`

// venvInstallCommand: what the user runs once to make the Azure CLI installable (Debian and Ubuntu).
const venvInstallCommand = "sudo apt-get install -y python3-venv"

// venvTerminalCommand: the fixed command of the terminal the app opens (only these characters: it crosses cmd.exe
// and wsl.exe). A stale package list is refreshed only when the first try fails.
const venvTerminalCommand = "echo DX Installer Wizard: installing python3-venv for the Azure CLI. Type your Linux password when sudo asks for it.; echo; " +
	venvInstallCommand + " || (sudo apt-get update && " + venvInstallCommand + "); echo; " +
	"echo Done: go back to DX Installer Wizard and click Check again. You can close this window.; exec bash"

func parseAzurePrereq(out string) azurePrereq {
	p := azurePrereq{Checked: true}
	for _, l := range strings.Split(out, "\n") {
		k, v, ok := strings.Cut(strings.TrimSpace(l), "=")
		if !ok {
			continue
		}
		on := v == "1"
		switch k {
		case "az":
			p.Az = on
		case "python3":
			p.Python3 = on
		case "venv":
			p.Venv = on
		case "apt":
			p.Apt = on
		}
	}
	p.Ready = p.Az
	if !p.Ready && !p.Venv {
		p.Problem = "no Azure CLI and no python3-venv in the WSL distribution: the Azure CLI cannot be installed without sudo"
		if p.Apt {
			p.Command = venvInstallCommand
		}
	}
	return p
}

// azurePrereqs checks the distribution (a second or two). DXI_TEST_AZURE_PREREQ fakes the answer in the tests:
// "no-venv" (until the terminal is opened, then "az") or "az".
func (b *backend) azurePrereqs() azurePrereq {
	if f := os.Getenv("DXI_TEST_AZURE_PREREQ"); f != "" {
		b.mu.Lock()
		if b.fakePrereq == "" {
			b.fakePrereq = f
		}
		f = b.fakePrereq
		b.mu.Unlock()
		if f == "az" {
			return parseAzurePrereq("az=1\npython3=1\nvenv=1\napt=1")
		}
		p := parseAzurePrereq("az=0\npython3=1\nvenv=0\napt=1")
		p.Distro = "test"
		return p
	}
	b.mu.Lock()
	if !b.wsl.Checked {
		b.mu.Unlock()
		b.detect()
		b.mu.Lock()
	}
	st := b.wsl
	b.mu.Unlock()
	if !st.Ready {
		return azurePrereq{Checked: true, Problem: st.Problem}
	}
	out, err := b.rt.Command(st.Distro, nil, "bash", "-c", azurePrereqScript).Output()
	if err != nil && len(out) == 0 {
		return azurePrereq{Checked: true, Distro: st.Distro, Problem: "could not check the WSL distribution: " + err.Error()}
	}
	p := parseAzurePrereq(string(out))
	p.Distro = st.Distro
	log.Printf("Azure prerequisites in %s: az=%v venv=%v apt=%v", st.Distro, p.Az, p.Venv, p.Apt)
	return p
}

// openVenvTerminal opens a WSL terminal running venvTerminalCommand: the user types their own sudo password there.
func (b *backend) openVenvTerminal() error {
	if os.Getenv("DXI_TEST_AZURE_PREREQ") != "" {
		log.Printf("test mode: terminal with %q", venvTerminalCommand)
		b.mu.Lock()
		b.fakePrereq = "az"
		b.mu.Unlock()
		return nil
	}
	b.mu.Lock()
	st := b.wsl
	b.mu.Unlock()
	if !st.Ready {
		return errors.New(st.Problem)
	}
	return b.rt.Terminal(st.Distro, "DX Installer Wizard - python3-venv", venvTerminalCommand)
}
