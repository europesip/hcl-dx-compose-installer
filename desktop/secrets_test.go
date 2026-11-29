// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/zalando/go-keyring"
)

// fakeKeyring: a keyring in memory with the size limit of a Windows credential (2560 bytes).
type fakeKeyring struct {
	items map[string]string
	fail  bool
}

func (f *fakeKeyring) Set(s, u, p string) error {
	if f.fail {
		return errors.New("no keyring")
	}
	if len(p) > 2560 {
		return keyring.ErrSetDataTooBig
	}
	f.items[s+":"+u] = p
	return nil
}
func (f *fakeKeyring) Get(s, u string) (string, error) {
	v, ok := f.items[s+":"+u]
	if !ok {
		return "", keyring.ErrNotFound
	}
	return v, nil
}
func (f *fakeKeyring) Delete(s, u string) error {
	if _, ok := f.items[s+":"+u]; !ok {
		return keyring.ErrNotFound
	}
	delete(f.items, s+":"+u)
	return nil
}

func TestSecretStoreKeyring(t *testing.T) {
	kr := &fakeKeyring{items: map[string]string{}}
	s := &secretStore{kr: kr, memory: map[string]string{}}
	if s.Mode() != "keyring" {
		t.Fatalf("mode %q", s.Mode())
	}
	if _, ok := kr.items["dx-installer-wizard:probe"]; ok {
		t.Fatal("the probe credential stayed")
	}
	big := strings.Repeat("k", 2300) // a Google Cloud key is bigger than one credential
	in := map[string]string{"answers.HCL_HARBOR_TOKEN": "tok", "cloud.gcp.key": big, "answers.LAB_PASSWORD": "", "cloud.aws.secretAccessKey": "x\"y"}
	if err := s.Replace(in); err != nil {
		t.Fatal(err)
	}
	if kr.items["dx-installer-wizard:defaults"] != "2" {
		t.Fatalf("pieces: %v", kr.items["dx-installer-wizard:defaults"])
	}
	got, mode := s.All()
	if mode != "keyring" || got["cloud.gcp.key"] != big || got["answers.HCL_HARBOR_TOKEN"] != "tok" || got["cloud.aws.secretAccessKey"] != "x\"y" {
		t.Fatalf("read back %v %q", len(got), mode)
	}
	if _, ok := got["answers.LAB_PASSWORD"]; ok {
		t.Fatal("an empty value is not stored")
	}
	// a shorter set removes the pieces it no longer needs; an empty set removes everything
	if err := s.Replace(map[string]string{"answers.HCL_HARBOR_TOKEN": "t2"}); err != nil {
		t.Fatal(err)
	}
	if _, ok := kr.items["dx-installer-wizard:defaults.1"]; ok {
		t.Fatal("a stale piece stayed")
	}
	if got, _ := s.All(); len(got) != 1 || got["answers.HCL_HARBOR_TOKEN"] != "t2" {
		t.Fatalf("after replace: %v", got)
	}
	if err := s.Replace(map[string]string{}); err != nil {
		t.Fatal(err)
	}
	if len(kr.items) != 0 {
		t.Fatalf("left behind: %v", kr.items)
	}
	if err := s.Replace(map[string]string{"bad name": "x"}); err == nil {
		t.Fatal("a bad name was accepted")
	}
}

func TestSecretStoreMemory(t *testing.T) {
	s := &secretStore{kr: &fakeKeyring{items: map[string]string{}, fail: true}, memory: map[string]string{}}
	if err := s.Replace(map[string]string{"answers.HCL_HARBOR_TOKEN": "tok"}); err != nil {
		t.Fatal(err)
	}
	if got, mode := s.All(); mode != "memory" || got["answers.HCL_HARBOR_TOKEN"] != "tok" {
		t.Fatalf("%v %q", got, mode)
	}
	t.Setenv("DXI_KEYRING", "memory")
	if newSecretStore().Mode() != "memory" {
		t.Fatal("DXI_KEYRING=memory")
	}
}

func TestSecretsAPI(t *testing.T) {
	t.Setenv("DXI_KEYRING", "memory")
	srv := newServer(newBackend(t.TempDir(), nil), "key")
	do := func(method, body string, cookie bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://127.0.0.1/api/desktop/secrets", strings.NewReader(body))
		if cookie {
			r.AddCookie(&http.Cookie{Name: cookieName, Value: "key"})
		}
		w := httptest.NewRecorder()
		srv.ServeHTTP(w, r)
		return w
	}
	if w := do("GET", "", false); w.Code != http.StatusForbidden {
		t.Fatalf("without the session key: %d", w.Code)
	}
	if w := do("PUT", `{"values": {"answers.HCL_HARBOR_TOKEN": "tok"}}`, true); w.Code != 200 {
		t.Fatalf("put: %d %s", w.Code, w.Body)
	}
	w := do("GET", "", true)
	var out struct {
		Mode   string
		Values map[string]string
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || out.Mode != "memory" || out.Values["answers.HCL_HARBOR_TOKEN"] != "tok" || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("get: %s", w.Body)
	}
	if w := do("PUT", `{"values": {"../x": "y"}}`, true); w.Code != 400 {
		t.Fatalf("bad name: %d", w.Code)
	}
}
