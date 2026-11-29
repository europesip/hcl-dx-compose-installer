//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"os"
	"strings"
	"testing"
	"time"
)

// With a real WSL (DXI_TEST_WSL=1): the Azure prerequisite script crosses wsl.exe intact, and a terminal command with
// the characters of venvTerminalCommand (|| ( ) && ; : .) crosses cmd.exe start and wsl.exe intact.
func TestWslAzurePrereqAndTerminal(t *testing.T) {
	if os.Getenv("DXI_TEST_WSL") != "1" {
		t.Skip("DXI_TEST_WSL not set")
	}
	b := newBackend(t.TempDir(), wslRuntime{})
	p := b.azurePrereqs()
	t.Logf("prereq: %+v", p)
	if !p.Checked || p.Distro == "" || !p.Python3 {
		t.Fatalf("prereq: %+v", p)
	}
	marker := "/tmp/dxi-terminal-test-" + time.Now().Format("150405")
	cmd := "echo DX Installer Wizard: test. Done; false || (true && touch " + marker + "); exit"
	if err := (wslRuntime{}).Terminal(p.Distro, "DX Installer Wizard - test", cmd); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 40; i++ {
		out, _ := (wslRuntime{}).Command(p.Distro, nil, "bash", "-c", "ls "+marker+" 2>/dev/null; rm -f "+marker).Output()
		if strings.Contains(string(out), marker) {
			return
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatal("the terminal command did not run as written")
}
