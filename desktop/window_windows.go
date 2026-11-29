//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"context"
	_ "embed"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"sync/atomic"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const desktopAvailable = true

//go:embed build/icons/appicon.png
var appIcon []byte

// Key of the single-instance channel between two launches (not a secret: it only scrambles the arguments sent).
var instanceKey = [32]byte{0x44, 0x58, 0x49, 0x57, 0x2d, 0x45, 0x55, 0x52, 0x4f, 0x50, 0x45, 0x53, 0x49, 0x50, 0x2d, 0x31,
	0x3c, 0x71, 0x9e, 0x05, 0xa2, 0x6b, 0x18, 0xd4, 0x5f, 0x83, 0x2a, 0xe7, 0x90, 0x0b, 0xc6, 0x34}

const docsURL = "https://github.com/europesip/hcl-dx-compose-installer/blob/main/docs/desktop.md"

// wailsUI: the native dialogs of the app window.
type wailsUI struct {
	app *application.App
	win func() *application.WebviewWindow
}

func cancelled(err error) bool {
	return err != nil && strings.Contains(strings.ToLower(err.Error()), "cancel")
}

func (u wailsUI) SaveFile(name string) (string, error) {
	d := u.app.Dialog.SaveFile().SetFilename(name).CanCreateDirectories(true)
	if w := u.win(); w != nil {
		d.AttachToWindow(w)
	}
	p, err := d.PromptForSingleSelection()
	if cancelled(err) {
		return "", nil
	}
	return p, err
}

func (u wailsUI) ChooseFolder(title string) (string, error) {
	d := u.app.Dialog.OpenFile().CanChooseDirectories(true).CanChooseFiles(false).CanCreateDirectories(true)
	if title != "" {
		d.SetTitle(title)
	}
	if w := u.win(); w != nil {
		d.AttachToWindow(w)
	}
	p, err := d.PromptForSingleSelection()
	if cancelled(err) {
		return "", nil
	}
	return p, err
}

func (u wailsUI) OpenURL(s string) error { return u.app.Browser.OpenURL(s) }

func (u wailsUI) Reveal(p string) error {
	fi, err := os.Stat(p)
	if err != nil {
		return err
	}
	return u.app.Env.OpenFileManager(p, !fi.IsDir())
}

func runWindow(startURL string, srv *server, bm *backend) error {
	var win *application.WebviewWindow
	getWin := func() *application.WebviewWindow { return win }
	app := application.New(application.Options{
		Name:        "DX Installer Wizard",
		Description: "DX Installer Wizard, by EUROPESIP (AGPL-3.0-only)",
		Icon:        appIcon,
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID:      "com.europesip.dx-installer-wizard",
			EncryptionKey: instanceKey,
			OnSecondInstanceLaunch: func(application.SecondInstanceData) {
				if win != nil {
					win.Restore()
					win.Show()
					win.Focus()
				}
			},
		},
		// the page comes from the local server of this run (see main.go): streaming answers (the job output) need it
		Assets: application.AssetOptions{Handler: http.NotFoundHandler()},
	})
	srv.native = wailsUI{app: app, win: getWin}
	srv.up.quit = func() { bm.Stop(); app.Quit() }

	m := app.NewMenu()
	file := m.AddSubmenu("File")
	file.Add("Quit").SetAccelerator("Alt+F4").OnClick(func(*application.Context) { win.Close() })
	view := m.AddSubmenu("View")
	view.Add("Reload").SetAccelerator("F5").OnClick(func(*application.Context) { win.Reload() })
	help := m.AddSubmenu("Help")
	help.Add("Documentation").SetAccelerator("F1").OnClick(func(*application.Context) { _ = app.Browser.OpenURL(docsURL) })
	help.Add("Show the log file").OnClick(func(*application.Context) { _ = srv.native.Reveal(srv.logPath) })
	help.Add("Check for updates…").OnClick(func(*application.Context) { go checkUpdatesDialog(app, getWin, srv.up) })
	help.AddSeparator()
	help.Add("About DX Installer Wizard").OnClick(func(*application.Context) {
		app.Dialog.Info().SetTitle("DX Installer Wizard").SetMessage(fmt.Sprintf(
			"DX Installer Wizard %s, by EUROPESIP\nCommit %s, built %s\nLicence: AGPL-3.0-only\n%s\n\nHCL, HCL DX and HCL Digital Experience are trademarks of HCL Technologies. This is not an HCL product.",
			Version, Commit, BuildDate, bm.aboutLine())).Show()
	})
	app.Menu.Set(m)

	win = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:               "main",
		Title:              "DX Installer Wizard " + Version,
		Width:              1320,
		Height:             880,
		MinWidth:           900,
		MinHeight:          600,
		URL:                startURL,
		BackgroundColour:   application.NewRGB(6, 14, 34),
		UseApplicationMenu: true,
		Windows:            application.WindowsWindow{Theme: application.SystemDefault},
	})
	// Closing with a cloud job running would stop it half-way (resources left in the cloud): ask first.
	var closing atomic.Bool
	win.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if closing.Load() {
			return
		}
		n := bm.runningJobs()
		if n == 0 {
			closing.Store(true)
			bm.Stop()
			return
		}
		e.Cancel()
		q := app.Dialog.Question().SetTitle("DX Installer Wizard").AttachToWindow(win).
			SetMessage(fmt.Sprintf("%d cloud job(s) still running. Closing the app stops them half-way and can leave resources in the cloud. Close anyway?", n))
		yes := q.AddButton("Close anyway")
		yes.OnClick(func() { closing.Store(true); bm.Stop(); win.Close() })
		no := q.AddButton("Keep the app open")
		no.SetAsCancel()
		q.SetDefaultButton(no)
		q.Show()
	})
	log.Printf("desktop app: native window (Wails v3)")
	return app.Run()
}

// checkUpdatesDialog: Help › Check for updates. It checks now and answers with a native dialog; with a new version, it
// offers to install it (the banner of the page offers the same).
func checkUpdatesDialog(app *application.App, win func() *application.WebviewWindow, up *updater) {
	s := up.check(context.Background())
	info := func(msg string) {
		d := app.Dialog.Info().SetTitle("DX Installer Wizard").SetMessage(msg)
		if w := win(); w != nil {
			d.AttachToWindow(w)
		}
		d.Show()
	}
	switch {
	case !s.Enabled:
		info("Updates are off in this copy: " + s.Why + ".")
	case s.Error != "" && !s.Available:
		info(s.Error)
	case !s.Available:
		info(fmt.Sprintf("You have the latest version (%s).", s.Current))
	case !s.CanInstall:
		info(fmt.Sprintf("Version %s is available (you have %s). Download it from %s", s.Version, s.Current, s.ReleaseURL))
	default:
		q := app.Dialog.Question().SetTitle("DX Installer Wizard").
			SetMessage(fmt.Sprintf("Version %s is available (you have %s).\n\nInstall it now? The app downloads it, checks its SHA-256 and its signature (%s), installs it and restarts. Your data and answers are kept.", s.Version, s.Current, trustedPublisher))
		if w := win(); w != nil {
			q.AttachToWindow(w)
		}
		yes := q.AddButton("Install and restart")
		yes.OnClick(func() {
			if err := up.install(); err != nil {
				info(err.Error())
			}
		})
		no := q.AddButton("Later")
		no.SetAsCancel()
		q.SetDefaultButton(yes)
		q.Show()
	}
}
