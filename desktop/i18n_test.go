// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// every native text exists in English and Spanish, with the same format verbs
func TestNativeTexts(t *testing.T) {
	en, es := nativeTexts["en"], nativeTexts["es"]
	if len(en) != len(es) {
		t.Fatalf("en has %d texts, es %d", len(en), len(es))
	}
	for k, v := range en {
		w, ok := es[k]
		if !ok || w == "" {
			t.Errorf("%s: no Spanish text", k)
			continue
		}
		if strings.Count(v, "%") != strings.Count(w, "%") {
			t.Errorf("%s: format verbs differ: %q / %q", k, v, w)
		}
	}
	if tr("es", "update.latest", "2.17.2") != "Tienes la última versión (2.17.2)." || tr("en", "update.latest", "2.17.2") != "You have the latest version (2.17.2)." {
		t.Fatal(tr("es", "update.latest", "2.17.2"))
	}
	if tr("es-ES", "menu.help") != "Ayuda" || tr("fr", "menu.help") != "Help" || tr("es", "no.such.key") != "" {
		t.Fatal("tr fallbacks")
	}
	for in, want := range map[string]string{"es": "es", "es-ES": "es", "es_MX.UTF-8": "es", "en-US": "en", "C.UTF-8": "en", "": "en", "de-DE": "en"} {
		if got := normLang(in); got != want {
			t.Errorf("normLang(%q) = %q", in, got)
		}
	}
	if !strings.HasSuffix(docsURLFor("es"), "desktop.es.md") || !strings.HasSuffix(docsURLFor("en"), "desktop.md") {
		t.Fatal("docs URL")
	}
}

// the language follows the page (POST /api/desktop/lang), is saved and read again on the next run; before any choice
// it is the system language
func TestUILangFollowsThePage(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Setenv("LC_ALL", "es_ES.UTF-8")
	}
	dir := t.TempDir()
	bm := newBackend(dir, newRuntime())
	s := newServer(bm, "secret-key")
	if runtime.GOOS != "windows" && s.lang.get() != "es" {
		t.Fatalf("system default: %q", s.lang.get())
	}
	var changes []string
	s.lang.onChange = func(l string) { changes = append(changes, l) }
	call := func(method, path, body string) (int, string) {
		r := httptest.NewRequest(method, "http://127.0.0.1:47861"+path, strings.NewReader(body))
		r.AddCookie(&http.Cookie{Name: cookieName, Value: "secret-key"})
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	if c, b := call("POST", "/api/desktop/lang", `{"lang":"en"}`); c != 200 || !strings.Contains(b, `"lang":"en"`) {
		t.Fatalf("set en: %d %s", c, b)
	}
	if c, b := call("POST", "/api/desktop/lang", `{"lang":"fr"}`); c == 200 {
		t.Fatalf("fr accepted: %s", b)
	}
	if _, b := call("GET", "/api/desktop/info", ""); !strings.Contains(b, `"lang":"en"`) {
		t.Fatalf("info: %s", b)
	}
	call("POST", "/api/desktop/lang", `{"lang":"es"}`)
	call("POST", "/api/desktop/lang", `{"lang":"es"}`) // the same again: no rebuild
	if strings.Join(changes, ",") != "en,es" && strings.Join(changes, ",") != "es" {
		t.Fatalf("changes %v", changes)
	}
	if runtime.GOOS != "windows" && strings.Join(changes, ",") != "en,es" {
		t.Fatalf("changes %v", changes)
	}
	if b, err := os.ReadFile(filepath.Join(dir, "settings.json")); err != nil || !strings.Contains(string(b), `"es"`) {
		t.Fatalf("settings.json: %s %v", b, err)
	}
	// the next run reads it, whatever the system language
	if runtime.GOOS != "windows" {
		t.Setenv("LC_ALL", "en_US.UTF-8")
	}
	if l := newUILang(dir); l.get() != "es" || !l.saved {
		t.Fatalf("next run: %q saved=%v", l.get(), l.saved)
	}
}

// View → Home (#87): in both languages, and the event the page listens to
func TestHomeMenu(t *testing.T) {
	if tr("en", "menu.home") != "Home" || tr("es", "menu.home") != "Inicio" {
		t.Fatalf("menu.home: %q %q", tr("en", "menu.home"), tr("es", "menu.home"))
	}
	if !strings.Contains(homeJS, `"dxi-home"`) {
		t.Fatal(homeJS)
	}
}
