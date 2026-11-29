//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"time"
)

// wslRuntime: the server of the cloud functions runs in the WSL 2 distribution, through wsl.exe.
type wslRuntime struct{}

func newRuntime() runtimeEnv { return wslRuntime{} }

func (wslRuntime) Name() string { return "wsl" }

const createNoWindow = 0x08000000

func hidden(c *exec.Cmd) *exec.Cmd {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	return c
}

func wslExe() (string, error) {
	if p, err := exec.LookPath("wsl.exe"); err == nil {
		return p, nil
	}
	p := os.ExpandEnv(`${SystemRoot}\System32\wsl.exe`)
	if _, err := os.Stat(p); err != nil {
		return "", err
	}
	return p, nil
}

func (wslRuntime) Detect() wslStatus {
	exe, err := wslExe()
	if err != nil {
		return wslStatus{Code: "no-wsl", Problem: "WSL is not installed: open PowerShell as administrator, run wsl --install, restart Windows and try again"}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	c := hidden(exec.CommandContext(ctx, exe, "--list", "--verbose"))
	c.Env = append(os.Environ(), "WSL_UTF8=1")
	out, err := c.CombinedOutput()
	ds := parseWslList(out)
	st := wslStatus{WslExe: true, Distros: ds}
	if len(ds) == 0 {
		st.Code, st.Problem = "no-distro", "WSL has no Linux distribution yet: run wsl --install (Ubuntu by default) and open it once to create your user"
		if err != nil && !strings.Contains(strings.ToLower(decodeWslOutput(out)), "distribu") {
			st.Code, st.Problem = "no-wsl", "WSL is not ready ("+strings.TrimSpace(decodeWslOutput(out))+"): run wsl --install and restart Windows"
		}
		return st
	}
	d, code := pickDistro(ds)
	if d == "" {
		st.Code = code
		st.Problem = "no WSL 2 distribution: convert yours with wsl --set-version <name> 2, or install Ubuntu with wsl --install"
		return st
	}
	st.Distro, st.Ready = d, true
	return st
}

func (wslRuntime) Command(distro string, env map[string]string, args ...string) *exec.Cmd {
	exe, _ := wslExe()
	c := hidden(exec.Command(exe, append([]string{"-d", distro, "--cd", "~", "--exec"}, args...)...))
	c.Env = append(os.Environ(), "WSL_UTF8=1")
	if len(env) > 0 {
		names := []string{}
		for k, v := range env {
			c.Env = append(c.Env, k+"="+v)
			names = append(names, k+"/u")
		}
		wslenv := os.Getenv("WSLENV")
		if wslenv != "" {
			wslenv += ":"
		}
		c.Env = append(c.Env, "WSLENV="+wslenv+strings.Join(names, ":"))
	}
	return c
}

func (r wslRuntime) LinuxPath(distro, p string) (string, error) {
	out, err := r.Command(distro, nil, "wslpath", "-a", p).Output()
	if err != nil {
		return "", fmt.Errorf("wslpath: %w", err)
	}
	return strings.TrimSpace(string(out)), nil
}

// Console: a new console window (Windows Terminal or the classic console) with WSL in the folder running the script;
// the shell stays open afterwards.
func (wslRuntime) Console(distro, dir, script string) error {
	exe, _ := wslExe()
	c := exec.Command("cmd.exe", "/c", "start", "DX Installer Wizard - "+script, exe, "-d", distro, "--cd", dir, "--exec", "bash", "-c", "./"+script+"; exec bash")
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Start()
}

// Terminal: a new console window with WSL in the home folder running the fixed command; the shell stays open.
func (wslRuntime) Terminal(distro, title, command string) error {
	exe, _ := wslExe()
	c := exec.Command("cmd.exe", "/c", "start", title, exe, "-d", distro, "--cd", "~", "--exec", "bash", "-c", command)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Start()
}

func openBrowser(u string) error {
	return hidden(exec.Command("rundll32", "url.dll,FileProtocolHandler", u)).Start()
}
