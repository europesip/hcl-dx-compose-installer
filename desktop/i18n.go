// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

// The language of the native parts of the app (the menu bar and the native dialogs), English or Spanish, so that they
// follow the page (issue #85). The page sends its EN/ES selection to POST /api/desktop/lang; the app keeps it in
// <data dir>/settings.json and rebuilds the menu bar. Until the page (or an earlier run) has chosen, it is the Windows
// display language (systemLang, i18n_windows.go), and the page starts in it when it has no choice of its own saved.

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// normLang: "es", "es-ES", "es_MX.UTF-8" -> "es"; anything else -> "en".
func normLang(s string) string {
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(s)), "es") {
		return "es"
	}
	return "en"
}

// uiLang: the language of the native parts, saved in the data folder.
type uiLang struct {
	mu       sync.Mutex
	lang     string
	saved    bool // chosen by the page (this run or an earlier one), not the system default
	path     string
	onChange func(lang string) // the window rebuilds its menu bar
}

func newUILang(dataDir string) *uiLang {
	l := &uiLang{lang: normLang(systemLang()), path: filepath.Join(dataDir, "settings.json")}
	if b, err := os.ReadFile(l.path); err == nil {
		var s struct{ Lang string }
		if json.Unmarshal(b, &s) == nil && (s.Lang == "en" || s.Lang == "es") {
			l.lang, l.saved = s.Lang, true
		}
	}
	return l
}

func (l *uiLang) get() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.lang
}

// set: "en" or "es", saved; onChange runs when it changes.
func (l *uiLang) set(v string) error {
	if v != "en" && v != "es" {
		return fmt.Errorf("unknown language %q (en or es)", v)
	}
	l.mu.Lock()
	changed := v != l.lang
	l.lang = v
	write := changed || !l.saved
	l.saved = true
	cb := l.onChange
	l.mu.Unlock()
	if write {
		b, _ := json.Marshal(map[string]string{"lang": v})
		if err := os.WriteFile(l.path, b, 0o600); err != nil {
			log.Printf("language: %v", err)
		}
	}
	if changed && cb != nil {
		cb(v)
	}
	return nil
}

// homeJS: what View → Home runs in the page (#87): src/App.jsx listens to the dxi-home event.
const homeJS = `window.dispatchEvent(new CustomEvent("dxi-home"))`

// nativeTexts: the strings of the menu bar and the native dialogs. Every key exists in both languages
// (TestNativeTexts).
var nativeTexts = map[string]map[string]string{
	"en": {
		"menu.file":           "File",
		"menu.quit":           "Quit",
		"menu.view":           "View",
		"menu.home":           "Home",
		"menu.reload":         "Reload",
		"menu.help":           "Help",
		"menu.docs":           "Documentation",
		"menu.log":            "Show the log file",
		"menu.updates":        "Check for updates…",
		"menu.about":          "About DX Installer Wizard",
		"about":               "DX Installer Wizard %s, by EUROPESIP\nCommit %s, built %s\nLicence: AGPL-3.0-only\n%s\n\nHCL, HCL DX and HCL Digital Experience are trademarks of HCL Technologies. This is not an HCL product.",
		"close.jobs":          "%d cloud job(s) still running. Closing the app stops them half-way and can leave resources in the cloud. Close anyway?",
		"close.anyway":        "Close anyway",
		"close.keep":          "Keep the app open",
		"update.off":          "Updates are off in this copy: %s.",
		"update.failed":       "Could not check for updates: %s",
		"update.latest":       "You have the latest version (%s).",
		"update.download":     "Version %s is available (you have %s). Download it from %s",
		"update.ask":          "Version %s is available (you have %s).\n\nInstall it now? The app downloads it, checks its SHA-256 and its signature (%s), installs it and restarts. Your data and answers are kept.",
		"update.install":      "Install and restart",
		"update.later":        "Later",
		"update.installError": "The update could not be installed: %s",
		"dialog.save":         "Save as",
		"dialog.folder":       "Choose a folder",
	},
	"es": {
		"menu.file":           "Archivo",
		"menu.quit":           "Salir",
		"menu.view":           "Ver",
		"menu.home":           "Inicio",
		"menu.reload":         "Recargar",
		"menu.help":           "Ayuda",
		"menu.docs":           "Documentación",
		"menu.log":            "Mostrar el archivo de registro",
		"menu.updates":        "Buscar actualizaciones…",
		"menu.about":          "Acerca de DX Installer Wizard",
		"about":               "DX Installer Wizard %s, by EUROPESIP\nCommit %s, compilado %s\nLicencia: AGPL-3.0-only\n%s\n\nHCL, HCL DX y HCL Digital Experience son marcas de HCL Technologies. Esto no es un producto de HCL.",
		"close.jobs":          "Hay %d trabajo(s) en la nube en curso. Si cierras la aplicación se detienen a medias y pueden quedar recursos en la nube. ¿Cerrar de todos modos?",
		"close.anyway":        "Cerrar de todos modos",
		"close.keep":          "Mantener abierta",
		"update.off":          "Las actualizaciones están desactivadas en esta copia: %s.",
		"update.failed":       "No se han podido buscar actualizaciones: %s",
		"update.latest":       "Tienes la última versión (%s).",
		"update.download":     "Hay una versión nueva, la %s (tienes la %s). Descárgala desde %s",
		"update.ask":          "Hay una versión nueva, la %s (tienes la %s).\n\n¿Instalarla ahora? La aplicación la descarga, comprueba su SHA-256 y su firma (%s), la instala y se reinicia. Tus datos y respuestas se conservan.",
		"update.install":      "Instalar y reiniciar",
		"update.later":        "Más tarde",
		"update.installError": "No se ha podido instalar la actualización: %s",
		"dialog.save":         "Guardar como",
		"dialog.folder":       "Elige una carpeta",
	},
}

// tr: the text of key in lang (English when missing), formatted with a.
func tr(lang, key string, a ...any) string {
	s, ok := nativeTexts[normLang(lang)][key]
	if !ok {
		s = nativeTexts["en"][key]
	}
	if len(a) > 0 {
		return fmt.Sprintf(s, a...)
	}
	return s
}

// docsURLFor: the guide of the desktop app in the language of the app.
func docsURLFor(lang string) string {
	if normLang(lang) == "es" {
		return "https://github.com/europesip/hcl-dx-compose-installer/blob/main/docs/desktop.es.md"
	}
	return "https://github.com/europesip/hcl-dx-compose-installer/blob/main/docs/desktop.md"
}
