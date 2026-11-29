//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import "golang.org/x/sys/windows"

// systemLang: the Windows display language of the user ("es-ES", "en-US"...).
func systemLang() string {
	if l, err := windows.GetUserPreferredUILanguages(windows.MUI_LANGUAGE_NAME); err == nil && len(l) > 0 {
		return l[0]
	}
	return "en"
}
