//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"context"
	_ "embed"
	"log"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const desktopAvailable = true

//go:embed build/icons/appicon.png
var appIcon []byte

// Key of the single-instance channel between two launches (not a secret: it only scrambles the arguments sent).
var instanceKey = [32]byte{0x44, 0x58, 0x49, 0x57, 0x2d, 0x45, 0x55, 0x52, 0x4f, 0x50, 0x45, 0x53, 0x49, 0x50, 0x2d, 0x31,
	0x3c, 0x71, 0x9e, 0x05, 0xa2, 0x6b, 0x18, 0xd4, 0x5f, 0x83, 0x2a, 0xe7, 0x90, 0x0b, 0xc6, 0x34}

// wailsUI: the native dialogs of the app window.
type wailsUI struct {
	app  *application.App
	win  func() *application.WebviewWindow
	lang func() string // the language of the page (#85)
}

func cancelled(err error) bool {
	return err != nil && strings.Contains(strings.ToLower(err.Error()), "cancel")
}

func (u wailsUI) SaveFile(name string) (string, error) {
	d := u.app.Dialog.SaveFile()
	d.SetOptions(&application.SaveFileDialogOptions{Title: tr(u.lang(), "dialog.save"), Filename: name, CanCreateDirectories: true})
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
	if title == "" {
		title = tr(u.lang(), "dialog.folder")
	}
	d.SetTitle(title)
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
	lang := srv.lang.get
	srv.native = wailsUI{app: app, win: getWin, lang: lang}
	// the in-app update: the setup is running and waits until this process has ended (installer.nsi): stop the WSL
	// server and quit now, and exit for sure if the window does not end in time
	srv.up.quit = func() { endForUpdate(func() { bm.StopWait(3 * time.Second) }, app.Quit, os.Exit, 10*time.Second) }

	// the menu bar, in the language of the page (#85): built again when the page changes it
	buildMenu := func(l string) *application.Menu {
		m := app.NewMenu()
		file := m.AddSubmenu(tr(l, "menu.file"))
		file.Add(tr(l, "menu.quit")).SetAccelerator("Alt+F4").OnClick(func(*application.Context) { win.Close() })
		view := m.AddSubmenu(tr(l, "menu.view"))
		// Home (#87): the page goes to its Home screen and keeps the unfinished process (resumable from there)
		view.Add(tr(l, "menu.home")).SetAccelerator("Alt+Home").OnClick(func(*application.Context) { win.ExecJS(homeJS) })
		view.Add(tr(l, "menu.reload")).SetAccelerator("F5").OnClick(func(*application.Context) { win.Reload() })
		help := m.AddSubmenu(tr(l, "menu.help"))
		help.Add(tr(l, "menu.docs")).SetAccelerator("F1").OnClick(func(*application.Context) { _ = app.Browser.OpenURL(docsURLFor(lang())) })
		help.Add(tr(l, "menu.log")).OnClick(func(*application.Context) { _ = srv.native.Reveal(srv.logPath) })
		help.Add(tr(l, "menu.updates")).OnClick(func(*application.Context) { go checkUpdatesDialog(app, getWin, srv.up, lang()) })
		help.AddSeparator()
		help.Add(tr(l, "menu.about")).OnClick(func(*application.Context) {
			d := app.Dialog.Info().SetTitle("DX Installer Wizard").SetMessage(tr(lang(), "about", Version, Commit, BuildDate, bm.aboutLine()))
			if w := getWin(); w != nil {
				d.AttachToWindow(w)
			}
			d.Show()
		})
		return m
	}
	app.Menu.Set(buildMenu(lang()))
	srv.lang.onChange = func(l string) {
		if w := getWin(); w != nil {
			w.SetMenu(buildMenu(l))
			log.Printf("desktop app: menu bar in %q", l)
		}
	}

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
		l := lang()
		q := app.Dialog.Question().SetTitle("DX Installer Wizard").AttachToWindow(win).SetMessage(tr(l, "close.jobs", n))
		yes := q.AddButton(tr(l, "close.anyway"))
		yes.OnClick(func() { closing.Store(true); bm.Stop(); win.Close() })
		no := q.AddButton(tr(l, "close.keep"))
		no.SetAsCancel()
		q.SetDefaultButton(no)
		q.Show()
	})
	log.Printf("desktop app: native window (Wails v3)")
	return app.Run()
}

// checkUpdatesDialog: Help › Check for updates. It checks now and answers with a native dialog; with a new version, it
// offers to install it (the banner of the page offers the same).
func checkUpdatesDialog(app *application.App, win func() *application.WebviewWindow, up *updater, l string) {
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
		info(tr(l, "update.off", s.Why))
	case s.Error != "" && !s.Available:
		info(tr(l, "update.failed", strings.TrimPrefix(s.Error, "could not check for updates: ")))
	case !s.Available:
		info(tr(l, "update.latest", s.Current))
	case !s.CanInstall:
		info(tr(l, "update.download", s.Version, s.Current, s.ReleaseURL))
	default:
		q := app.Dialog.Question().SetTitle("DX Installer Wizard").SetMessage(tr(l, "update.ask", s.Version, s.Current, trustedPublisher))
		if w := win(); w != nil {
			q.AttachToWindow(w)
		}
		yes := q.AddButton(tr(l, "update.install"))
		yes.OnClick(func() {
			if err := up.install(); err != nil {
				info(tr(l, "update.installError", err.Error()))
			}
		})
		no := q.AddButton(tr(l, "update.later"))
		no.SetAsCancel()
		q.SetDefaultButton(yes)
		q.Show()
	}
}
