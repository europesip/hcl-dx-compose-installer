//go:build !windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

// Outside Windows (browser mode, development) the app only says that there is a new version: the release page has it.
func platformUpdate() (string, func(string) error, func(string, string) error) { return "", nil, nil }

func cleanupOldExe() {}
