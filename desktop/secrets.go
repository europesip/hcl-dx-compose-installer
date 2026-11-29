// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"sync"
	"time"

	"github.com/zalando/go-keyring"
)

// The secrets of the default values of the page (#83): the HCL registry CLI secret, the wpsadmin password, the AI keys
// and the cloud credentials the user saves as defaults in the Configuration dialog. They live in the keyring of the
// operating system (Windows Credential Manager; the Secret Service on Linux, macOS Keychain), as in DX Transfer Studio,
// never in a file nor in the browser storage of the window. Where there is no keyring (a Linux server without a desktop
// session) they live only in memory, for this run. DXI_KEYRING=memory forces memory (tests, CI).
//
// The values travel as one JSON object, split in pieces of keyringChunk bytes: a credential of Windows holds at most
// 2560 bytes and a Google Cloud service account key is bigger. Credential names: dx-installer-wizard:defaults (the
// number of pieces) and dx-installer-wizard:defaults.<n>.

const (
	keyringService = "dx-installer-wizard"
	keyringUser    = "defaults"
	keyringChunk   = 2000
	secretsMaxKeys = 64
	secretsMaxVal  = 16 << 10
)

var secretKeyRe = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_.-]{0,79}$`)

// keyringAPI: go-keyring, or a fake in the tests.
type keyringAPI interface {
	Set(service, user, password string) error
	Get(service, user string) (string, error)
	Delete(service, user string) error
}

type osKeyring struct{}

func (osKeyring) Set(s, u, p string) error        { return keyring.Set(s, u, p) }
func (osKeyring) Get(s, u string) (string, error) { return keyring.Get(s, u) }
func (osKeyring) Delete(s, u string) error        { return keyring.Delete(s, u) }

type secretStore struct {
	mu     sync.Mutex
	kr     keyringAPI
	mode   string // "" (not probed yet), keyring or memory
	memory map[string]string
}

func newSecretStore() *secretStore {
	s := &secretStore{kr: osKeyring{}, memory: map[string]string{}}
	if os.Getenv("DXI_KEYRING") == "memory" {
		s.mode = "memory"
	}
	return s
}

// probe (with the lock held): the first use tells whether the keyring works; a Secret Service that does not answer
// must not hang the page, so the probe gives up after a few seconds.
func (s *secretStore) probe() {
	if s.mode != "" {
		return
	}
	done := make(chan error, 1)
	go func() {
		err := s.kr.Set(keyringService, "probe", "ok")
		if err == nil {
			_ = s.kr.Delete(keyringService, "probe")
		}
		done <- err
	}()
	select {
	case err := <-done:
		if err != nil {
			s.mode = "memory"
		} else {
			s.mode = "keyring"
		}
	case <-time.After(4 * time.Second):
		s.mode = "memory"
	}
}

// Mode: keyring or memory.
func (s *secretStore) Mode() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.probe()
	return s.mode
}

// All returns the saved secrets (an empty map when there are none or they cannot be read).
func (s *secretStore) All() (map[string]string, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.probe()
	if s.mode != "keyring" {
		out := make(map[string]string, len(s.memory))
		for k, v := range s.memory {
			out[k] = v
		}
		return out, s.mode
	}
	out := map[string]string{}
	head, err := s.kr.Get(keyringService, keyringUser)
	if err != nil {
		return out, s.mode
	}
	n, err := strconv.Atoi(head)
	if err != nil || n < 1 || n > 512 {
		return out, s.mode
	}
	var blob []byte
	for i := 0; i < n; i++ {
		part, err := s.kr.Get(keyringService, fmt.Sprintf("%s.%d", keyringUser, i))
		if err != nil {
			return map[string]string{}, s.mode
		}
		blob = append(blob, part...)
	}
	if json.Unmarshal(blob, &out) != nil {
		return map[string]string{}, s.mode
	}
	return out, s.mode
}

// checkSecrets: the names and sizes the page may store.
func checkSecrets(values map[string]string) error {
	if len(values) > secretsMaxKeys {
		return fmt.Errorf("too many secrets (at most %d)", secretsMaxKeys)
	}
	for k, v := range values {
		if !secretKeyRe.MatchString(k) {
			return fmt.Errorf("not a valid secret name: %q", k)
		}
		if len(v) > secretsMaxVal {
			return fmt.Errorf("the secret %s is too long", k)
		}
	}
	return nil
}

// Replace saves exactly these secrets (empty values are left out; an empty map deletes them all).
func (s *secretStore) Replace(values map[string]string) error {
	if err := checkSecrets(values); err != nil {
		return err
	}
	clean := map[string]string{}
	for k, v := range values {
		if v != "" {
			clean[k] = v
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.probe()
	if s.mode != "keyring" {
		s.memory = clean
		return nil
	}
	old := 0
	if head, err := s.kr.Get(keyringService, keyringUser); err == nil {
		old, _ = strconv.Atoi(head)
	}
	n := 0
	if len(clean) > 0 {
		blob, err := json.Marshal(clean)
		if err != nil {
			return err
		}
		for i := 0; i*keyringChunk < len(blob); i++ {
			end := min((i+1)*keyringChunk, len(blob))
			if err := s.kr.Set(keyringService, fmt.Sprintf("%s.%d", keyringUser, i), string(blob[i*keyringChunk:end])); err != nil {
				return fmt.Errorf("the keyring of the system (Windows Credential Manager): %w", err)
			}
			n++
		}
		if err := s.kr.Set(keyringService, keyringUser, strconv.Itoa(n)); err != nil {
			return fmt.Errorf("the keyring of the system (Windows Credential Manager): %w", err)
		}
	} else if err := s.kr.Delete(keyringService, keyringUser); err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return err
	}
	for i := n; i < old && i < 512; i++ { // pieces of a longer previous value
		_ = s.kr.Delete(keyringService, fmt.Sprintf("%s.%d", keyringUser, i))
	}
	return nil
}
