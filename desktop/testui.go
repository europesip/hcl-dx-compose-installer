// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"log"
	"os"
	"path/filepath"
)

// testUI replaces the native dialogs in browser mode when DXI_TEST_SAVE_DIR is set (automated tests only): "Save as"
// answers <dir>/<name>, "Choose a folder" answers <dir>, and links and the Explorer are only logged.
type testUI struct{ dir string }

func testNative() nativeUI {
	d := os.Getenv("DXI_TEST_SAVE_DIR")
	if d == "" {
		return nil
	}
	log.Printf("test mode: dialogs answer %s", d)
	return testUI{dir: d}
}

func (t testUI) SaveFile(name string) (string, error) { return filepath.Join(t.dir, name), nil }
func (t testUI) ChooseFolder(string) (string, error)  { return t.dir, nil }
func (testUI) OpenURL(u string) error                 { log.Printf("test mode: open %s", u); return nil }
func (testUI) Reveal(p string) error                  { log.Printf("test mode: reveal %s", p); return nil }
