// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

// DX Installer Wizard, by EUROPESIP: the desktop app (issue #61). The page and the generation of the dx-install folder
// run inside the app (the same React page and JS engine as the web installer, served from the executable). Creating
// cloud infrastructure (AWS, Azure, OVHcloud) runs the existing server (server/index.mjs and its bash scripts) inside
// the WSL 2 distribution of Windows, started on demand and reached through 127.0.0.1. Nothing is installed in Windows:
// when WSL is missing, the app shows the command to install it.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

// Set by the build (-ldflags -X main.Version=...): the version of the installer the app is built from.
var (
	Version   = "dev"
	Commit    = ""
	BuildDate = ""
)

// preferredPort: a fixed local port keeps the page origin (and so its saved answers in localStorage) between runs.
const preferredPort = 47861

func main() {
	browser := flag.Bool("browser", false, "browser mode: open the page in the default browser instead of the app window")
	noBrowser := flag.Bool("no-browser", false, "browser mode without opening the browser (prints the URL)")
	port := flag.Int("port", 0, "port on 127.0.0.1 (0: "+fmt.Sprint(preferredPort)+", or a free one)")
	version := flag.Bool("version", false, "print the version")
	flag.Parse()
	if *version {
		attachConsole()
		fmt.Println("dx-installer-wizard", Version, Commit, BuildDate)
		return
	}
	dir, err := dataDir()
	if err != nil {
		log.Fatal(err)
	}
	logPath := filepath.Join(dir, "dx-installer-wizard.log")
	if lf, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600); err == nil {
		log.SetOutput(io.MultiWriter(lf, os.Stderr)) // the file first: a GUI app on Windows has no stderr
	}
	log.Printf("DX Installer Wizard %s started (commit %s, built %s)", Version, Commit, BuildDate)

	ln, err := listen(*port)
	if err != nil {
		log.Fatal(err)
	}
	bm := newBackend(dir, newRuntime())
	srv := newServer(bm, randomToken()) // also reads the language of the native parts (settings.json, i18n.go)
	srv.dataDir, srv.logPath = dir, logPath
	go func() { log.Printf("desktop app: secrets of the default values in %s", srv.secrets.Mode()) }() // probe the keyring now, not when the page asks (#83)
	cleanupOldExe()
	srv.up = newUpdater(dir)
	srv.up.busyReason = func() string {
		if n := bm.runningJobs(); n > 0 {
			return fmt.Sprintf("%d cloud job(s) still running: install the update when they end", n)
		}
		return ""
	}
	srv.up.quit = func() { bm.StopWait(3 * time.Second); os.Exit(0) } // the window replaces it (endForUpdate)
	srv.up.checkLater(8 * time.Second)
	go func() { _ = http.Serve(ln, srv) }()
	url := fmt.Sprintf("http://%s/?k=%s", ln.Addr().String(), srv.token)
	log.Printf("page on http://%s/", ln.Addr().String())
	defer bm.Stop()

	if desktopAvailable && !*browser && !*noBrowser {
		if err := runWindow(url, srv, bm); err != nil {
			log.Printf("desktop window: %v", err)
		}
		return
	}
	srv.native = testNative() // nil: the page downloads files as in any browser
	attachConsole()
	fmt.Printf("DX Installer Wizard %s: %s\n(Ctrl+C to stop)\n", Version, url)
	if !*noBrowser {
		_ = openBrowser(url)
	}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	<-sig
}

func listen(port int) (net.Listener, error) {
	if port != 0 {
		return net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	}
	if ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", preferredPort)); err == nil {
		return ln, nil
	}
	return net.Listen("tcp", "127.0.0.1:0") // the preferred port is taken (a second copy, another program)
}

// dataDir: %APPDATA%\dx-installer-wizard on Windows, ~/.config/dx-installer-wizard on Linux (DXI_HOME overrides it).
func dataDir() (string, error) {
	d := os.Getenv("DXI_HOME")
	if d == "" {
		c, err := os.UserConfigDir()
		if err != nil {
			return "", err
		}
		d = filepath.Join(c, "dx-installer-wizard")
	}
	return d, os.MkdirAll(d, 0o700)
}

func randomToken() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

// waitHTTP waits until url answers 200, up to d.
func waitHTTP(url string, d time.Duration) error {
	c := &http.Client{Timeout: 2 * time.Second}
	end := time.Now().Add(d)
	for {
		r, err := c.Get(url)
		if err == nil {
			_ = r.Body.Close()
			if r.StatusCode == 200 {
				return nil
			}
		}
		if time.Now().After(end) {
			if err == nil {
				err = fmt.Errorf("status %d", r.StatusCode)
			}
			return err
		}
		time.Sleep(500 * time.Millisecond)
	}
}
