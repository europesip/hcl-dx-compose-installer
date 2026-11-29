// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"embed"
	"io/fs"
)

// assets: the built page (assets/ui) and the server bundle for WSL (assets/backend), copied by scripts/prepare.sh.
//
//go:embed all:assets
var assets embed.FS

func uiFS() fs.FS {
	f, err := fs.Sub(assets, "assets/ui")
	if err != nil {
		panic(err)
	}
	return f
}

func backendFS() fs.FS {
	f, err := fs.Sub(assets, "assets/backend")
	if err != nil {
		panic(err)
	}
	return f
}
