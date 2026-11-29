//go:build !windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

// localRuntime: outside Windows the Linux side is this machine (development and browser mode): the same scripts,
// run by the local bash.
type localRuntime struct{}

func newRuntime() runtimeEnv { return localRuntime{} }

func (localRuntime) Name() string { return "local" }

func (localRuntime) Detect() wslStatus {
	if _, err := exec.LookPath("bash"); err != nil {
		return wslStatus{Code: "error", Problem: "bash not found"}
	}
	return wslStatus{Ready: true, Distro: "local"}
}

func (localRuntime) Command(_ string, env map[string]string, args ...string) *exec.Cmd {
	c := exec.Command(args[0], args[1:]...)
	c.Dir, _ = os.UserHomeDir()
	c.Env = os.Environ()
	for k, v := range env {
		c.Env = append(c.Env, k+"="+v)
	}
	return c
}

func (localRuntime) LinuxPath(_, p string) (string, error) { return filepath.Abs(p) }

func (localRuntime) Console(_, _, _ string) error {
	return errors.New("open a terminal in that folder and run the script there")
}

func (localRuntime) Terminal(_, _, command string) error {
	return errors.New("open a terminal and run: " + command)
}

func openBrowser(u string) error {
	if runtime.GOOS == "darwin" {
		return exec.Command("open", u).Start()
	}
	return exec.Command("xdg-open", u).Start()
}
