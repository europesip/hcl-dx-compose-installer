//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"context"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
)

// The Authenticode check on a real Windows: DXI_TEST_SIGNED_FILE is a file signed by EUROPESIP (for example the
// installer of a release). An unsigned file, a changed signed file and a file of another publisher are refused.
func TestVerifyAuthenticode(t *testing.T) {
	unsigned := filepath.Join(t.TempDir(), "unsigned.exe")
	exe, _ := os.Executable()
	b, err := os.ReadFile(exe) // the test binary itself: not signed
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(unsigned, b, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := verifyAuthenticode(unsigned); err == nil {
		t.Fatal("an unsigned file passed")
	}
	if p := os.Getenv("DXI_TEST_OTHER_SIGNED_FILE"); p != "" {
		err := verifyAuthenticode(p)
		t.Logf("other publisher: %v", err)
		if err == nil {
			t.Fatal("a file of another publisher passed")
		}
	}
	p := os.Getenv("DXI_TEST_SIGNED_FILE")
	if p == "" {
		t.Skip("DXI_TEST_SIGNED_FILE not set")
	}
	if err := verifyAuthenticode(p); err != nil {
		t.Fatalf("the signed file did not pass: %v", err)
	}
	n, err := signerName(p)
	t.Logf("signer: %q %v", n, err)
	b, err = os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	b[len(b)/3]++
	changed := filepath.Join(t.TempDir(), "changed.exe")
	if err := os.WriteFile(changed, b, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := verifyAuthenticode(changed); err == nil {
		t.Fatal("a changed signed file passed")
	} else {
		t.Logf("changed: %v", err)
	}
}

// The whole in-app update on a real Windows, without running anything: a release whose installer is
// DXI_TEST_SIGNED_FILE is downloaded, verified and handed to apply; the same release with an unsigned file is refused.
func TestUpdateWindowsEndToEnd(t *testing.T) {
	signed := os.Getenv("DXI_TEST_SIGNED_FILE")
	if signed == "" {
		t.Skip("DXI_TEST_SIGNED_FILE not set")
	}
	exe, _ := os.Executable()
	for _, c := range []struct {
		file string
		ok   bool
	}{{signed, true}, {exe, false}} {
		body, err := os.ReadFile(c.file)
		if err != nil {
			t.Fatal(err)
		}
		srv := releaseServer(t, "2.99.0", body, "")
		u := testUpdater(t, srv.URL)
		u.verifySig = verifyAuthenticode
		var applied atomic.Value
		u.apply = func(p, mode string) error { applied.Store(p); return nil }
		done := make(chan bool, 1)
		u.quit = func() { done <- true }
		u.check(context.Background())
		if err := u.install(); err != nil {
			t.Fatal(err)
		}
		s := waitState(t, u, func(s updateSnapshot) bool { return s.Error != "" || len(done) > 0 })
		t.Logf("%s: applied=%v error=%q", filepath.Base(c.file), applied.Load(), s.Error)
		if c.ok != (applied.Load() != nil) {
			t.Fatalf("%s: expected ok=%v", c.file, c.ok)
		}
	}
}
