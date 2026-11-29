// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// nativeUI: what only the app window can do (native dialogs, the default browser, the Explorer, a console with WSL).
// nil in browser mode: the page then downloads files as in any browser.
type nativeUI interface {
	SaveFile(name string) (string, error)      // "Save as": the chosen path, "" when cancelled
	ChooseFolder(title string) (string, error) // the chosen folder, "" when cancelled
	OpenURL(u string) error
	Reveal(p string) error
}

// The headers of the page served by server/index.mjs, so that the app serves it the same way, plus blob: in
// connect-src: the app reads the files the page builds (blob: URLs) to save them with the native dialog.
var security = map[string]string{
	"Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:; connect-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
	"X-Content-Type-Options":  "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
}

const cookieName = "dxi_k"

type server struct {
	token            string // the session key of this run: only the app window (or the URL printed in browser mode) has it
	ui               fs.FS
	static           http.Handler
	bm               *backend
	native           nativeUI
	dataDir, logPath string
	up               *updater     // the in-app update (update.go)
	lang             *uiLang      // the language of the menu bar and the native dialogs (i18n.go)
	secrets          *secretStore // the secrets of the default values of the page (#83, secrets.go)
}

func newServer(bm *backend, token string) *server {
	u := uiFS()
	return &server{token: token, ui: u, static: http.FileServerFS(u), bm: bm, lang: newUILang(bm.dir), secrets: newSecretStore()}
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	for k, v := range security {
		w.Header().Set(k, v)
	}
	if r.URL.Path == "/healthz" {
		_, _ = io.WriteString(w, "ok")
		return
	}
	// The window opens /?k=<key>: the key becomes a cookie of this origin and the URL loses it.
	if k := r.URL.Query().Get("k"); k != "" {
		if k != s.token {
			http.Error(w, "wrong key", http.StatusForbidden)
			return
		}
		http.SetCookie(w, &http.Cookie{Name: cookieName, Value: s.token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
		// readable by the page: it only tells it to ask /api/desktop/info (the web installer never sets it)
		http.SetCookie(w, &http.Cookie{Name: "dxi_desktop", Value: "1", Path: "/", SameSite: http.SameSiteStrictMode})
		http.Redirect(w, r, "/", http.StatusFound)
		return
	}
	if c, err := r.Cookie(cookieName); err != nil || c.Value != s.token {
		http.Error(w, "Open the DX Installer Wizard from its own window (or the URL it prints in browser mode).", http.StatusForbidden)
		return
	}
	// a page of another origin must not drive this API (the cookie is SameSite=Strict too)
	if o := r.Header.Get("Origin"); o != "" && o != "http://"+r.Host {
		http.Error(w, "forbidden origin", http.StatusForbidden)
		return
	}
	switch {
	case strings.HasPrefix(r.URL.Path, "/api/desktop/"):
		s.desktopAPI(w, r)
	case r.URL.Path == "/api/info":
		s.info(w, r)
	case strings.HasPrefix(r.URL.Path, "/api/"):
		target, token := s.bm.target()
		if target == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "the cloud functions are not started: they start when you click Check in a cloud screen (AWS, Azure, OVHcloud, Google Cloud)"})
			return
		}
		s.proxy(target, token).ServeHTTP(w, r)
	default:
		s.serveUI(w, r)
	}
}

// serveUI: the built page; any other path is the page itself (the page has no router, but keep it safe).
func (s *server) serveUI(w http.ResponseWriter, r *http.Request) {
	p := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if p == "" {
		p = "index.html"
	}
	if st, err := fs.Stat(s.ui, p); err != nil || st.IsDir() {
		r = r.Clone(r.Context())
		r.URL.Path = "/"
	}
	if strings.HasPrefix(p, "assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	s.static.ServeHTTP(w, r)
}

// proxy: /api/* to the server inside WSL, with its token; streams the job events (server-sent events) as they come.
func (s *server) proxy(target *url.URL, token string) http.Handler {
	return &httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			pr.Out.Host = target.Host
			pr.Out.Header.Del("Cookie")
			pr.Out.Header.Del("Origin")
			pr.Out.Header.Set("X-DXI-Token", token)
		},
		FlushInterval: -1,
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": "the cloud functions in WSL do not answer: " + err.Error()})
		},
	}
}

// info: /api/info of the server in WSL when it runs, plus "desktop"; without it, the cloud functions are off.
func (s *server) info(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{"version": Version, "aws": false, "azure": false, "ovh": false, "gcp": false}
	if target, token := s.bm.target(); target != nil {
		req, _ := http.NewRequestWithContext(r.Context(), "GET", target.String()+"/api/info", nil)
		req.Header.Set("X-DXI-Token", token)
		if res, err := http.DefaultClient.Do(req); err == nil {
			if res.StatusCode == 200 {
				_ = json.NewDecoder(res.Body).Decode(&out)
			}
			_ = res.Body.Close()
		}
	}
	out["desktop"] = true
	writeJSON(w, 200, out)
}

func (s *server) desktopAPI(w http.ResponseWriter, r *http.Request) {
	route := r.Method + " " + strings.TrimPrefix(r.URL.Path, "/api/desktop")
	switch route {
	case "GET /info":
		writeJSON(w, 200, map[string]any{"desktop": true, "version": Version, "commit": Commit, "built": BuildDate,
			"native": s.native != nil, "runtime": s.bm.rt.Name(), "backend": s.bm.snap(false), "lang": s.lang.get()})
	case "GET /lang":
		writeJSON(w, 200, map[string]any{"lang": s.lang.get()})
	case "POST /lang":
		// the EN/ES selection of the page: the menu bar and the native dialogs follow it (#85)
		var in struct{ Lang string }
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<10)).Decode(&in); err != nil {
			httpErr(w, errors.New("a language is required"))
			return
		}
		if err := s.lang.set(in.Lang); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"lang": s.lang.get()})
	case "GET /secrets":
		// the secrets of the default values (#83): only this page (the session key cookie, same origin) reads them
		values, mode := s.secrets.All()
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, 200, map[string]any{"mode": mode, "values": values})
	case "PUT /secrets":
		var in struct {
			Values map[string]string `json:"values"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&in); err != nil {
			httpErr(w, errors.New("a JSON object {values} is required"))
			return
		}
		if err := s.secrets.Replace(in.Values); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"mode": s.secrets.Mode(), "count": len(in.Values)})
	case "GET /update":
		if r.URL.Query().Get("check") == "1" {
			writeJSON(w, 200, s.up.check(r.Context()))
			return
		}
		writeJSON(w, 200, s.up.snapshot())
	case "POST /update/install":
		if err := s.up.install(); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, s.up.snapshot())
	case "GET /backend":
		writeJSON(w, 200, s.bm.snapshot())
	case "POST /wsl/check":
		s.bm.detect()
		writeJSON(w, 200, s.bm.snapshot())
	case "POST /backend/start":
		s.bm.Start()
		writeJSON(w, 200, s.bm.snapshot())
	case "POST /backend/stop":
		s.bm.Stop()
		writeJSON(w, 200, s.bm.snapshot())
	case "GET /azure/prereq":
		writeJSON(w, 200, s.bm.azurePrereqs())
	case "POST /azure/prereq/terminal":
		if err := s.bm.openVenvTerminal(); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "command": venvInstallCommand})
	case "POST /save":
		s.save(w, r)
	case "POST /save-folder":
		s.saveFolder(w, r)
	case "POST /open":
		var in struct{ URL string }
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in); err != nil || !(strings.HasPrefix(in.URL, "https://") || strings.HasPrefix(in.URL, "http://")) {
			httpErr(w, errors.New("an http(s) URL is required"))
			return
		}
		if s.native == nil {
			httpErr(w, errors.New("not available in browser mode"))
			return
		}
		if err := s.native.OpenURL(in.URL); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	case "POST /reveal":
		var in struct{ Path string }
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in); err != nil || in.Path == "" || s.native == nil {
			httpErr(w, errors.New("path required"))
			return
		}
		if err := s.native.Reveal(in.Path); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	case "POST /run-install":
		var in struct{ Path, Script string }
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in); err != nil || in.Path == "" {
			httpErr(w, errors.New("path required"))
			return
		}
		if err := s.bm.openConsole(in.Path, in.Script); err != nil {
			httpErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	case "POST /open-data":
		if s.native == nil {
			httpErr(w, errors.New("not available in browser mode"))
			return
		}
		_ = s.native.Reveal(s.logPath)
		writeJSON(w, 200, map[string]any{"ok": true})
	default:
		writeJSON(w, 404, map[string]any{"error": "not found"})
	}
}

// save: the body is the file; ?name= its suggested name. Native "Save as" dialog.
func (s *server) save(w http.ResponseWriter, r *http.Request) {
	if s.native == nil {
		writeJSON(w, http.StatusNotImplemented, map[string]any{"error": "not available in browser mode"})
		return
	}
	name := filepath.Base(strings.TrimSpace(r.URL.Query().Get("name")))
	if name == "." || name == "/" || name == "" {
		name = "download"
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 256<<20))
	if err != nil {
		httpErr(w, err)
		return
	}
	p, err := s.native.SaveFile(name)
	if err != nil {
		httpErr(w, err)
		return
	}
	if p == "" {
		writeJSON(w, 200, map[string]any{"cancelled": true})
		return
	}
	if err := os.WriteFile(p, body, 0o600); err != nil {
		httpErr(w, err)
		return
	}
	log.Printf("saved %s (%d bytes)", p, len(body))
	writeJSON(w, 200, map[string]any{"path": p})
}

// saveFolder: the body is the zip of the page (entries under dx-install/); it is unpacked into a folder the user picks.
func (s *server) saveFolder(w http.ResponseWriter, r *http.Request) {
	if s.native == nil {
		writeJSON(w, http.StatusNotImplemented, map[string]any{"error": "not available in browser mode"})
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 256<<20))
	if err != nil {
		httpErr(w, err)
		return
	}
	parent, err := s.native.ChooseFolder(r.URL.Query().Get("title"))
	if err != nil {
		httpErr(w, err)
		return
	}
	if parent == "" {
		writeJSON(w, 200, map[string]any{"cancelled": true})
		return
	}
	root, n, err := unzipInto(body, parent)
	if err != nil {
		httpErr(w, err)
		return
	}
	log.Printf("unpacked %d files into %s", n, root)
	writeJSON(w, 200, map[string]any{"path": root, "files": n})
}

// unzipInto unpacks the zip into parent and answers the top folder (parent/dx-install). It refuses entries that leave
// parent, and a top folder that already exists (never mixes a new installation with an old one).
func unzipInto(data []byte, parent string) (string, int, error) {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", 0, err
	}
	top := ""
	for _, f := range zr.File {
		first := strings.SplitN(strings.TrimPrefix(path.Clean("/"+f.Name), "/"), "/", 2)[0]
		if top == "" {
			top = first
		} else if top != first {
			top = "-"
		}
	}
	if top == "" || top == "-" || top == "." {
		return "", 0, errors.New("the zip has no single top folder")
	}
	root := filepath.Join(parent, top)
	if _, err := os.Stat(root); err == nil {
		return "", 0, fmt.Errorf("%s already exists: choose another folder, or rename or delete that one first", root)
	}
	abs, err := filepath.Abs(parent)
	if err != nil {
		return "", 0, err
	}
	n := 0
	for _, f := range zr.File {
		rel := filepath.FromSlash(strings.TrimPrefix(path.Clean("/"+f.Name), "/"))
		dst := filepath.Join(abs, rel)
		if !strings.HasPrefix(dst, abs+string(os.PathSeparator)) {
			return "", 0, fmt.Errorf("unsafe path in the zip: %s", f.Name)
		}
		if f.FileInfo().IsDir() || strings.HasSuffix(f.Name, "/") {
			if err := os.MkdirAll(dst, 0o755); err != nil {
				return "", 0, err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return "", 0, err
		}
		rc, err := f.Open()
		if err != nil {
			return "", 0, err
		}
		mode := os.FileMode(0o644)
		if f.Mode()&0o111 != 0 || strings.HasSuffix(f.Name, ".sh") {
			mode = 0o755
		}
		out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_EXCL, mode)
		if err == nil {
			_, err = io.Copy(out, io.LimitReader(rc, 256<<20))
			if cerr := out.Close(); err == nil {
				err = cerr
			}
		}
		_ = rc.Close()
		if err != nil {
			return "", 0, err
		}
		n++
	}
	return root, n, nil
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func httpErr(w http.ResponseWriter, err error) {
	writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
}
