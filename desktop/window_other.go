//go:build !windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import "errors"

// Outside Windows there is no app window (yet): browser mode, the page in the default browser.
const desktopAvailable = false

func runWindow(string, *server, *backend) error {
	return errors.New("no desktop window on this system")
}
