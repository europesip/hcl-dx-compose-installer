//go:build windows

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP

package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// platformUpdate: how this copy updates itself. Installed with the setup (uninstall.exe next to the .exe): the new
// setup runs silently over it (same folder, same Start menu entry) and starts the new version. A portable .exe: the
// new .exe replaces it (the running one is renamed to .old first, which Windows allows) and is started.
func platformUpdate() (string, func(string) error, func(string, string) error) {
	exe, err := os.Executable()
	if err != nil {
		return "", nil, nil
	}
	mode := "portable"
	if _, err := os.Stat(filepath.Join(filepath.Dir(exe), "uninstall.exe")); err == nil {
		mode = "installer"
	}
	return mode, verifyAuthenticode, applyWindowsUpdate
}

// verifyAuthenticode: the file has a valid Authenticode signature (WinVerifyTrust: a trusted chain, not revoked, the
// file unchanged since it was signed) and its signer is trustedPublisher.
func verifyAuthenticode(path string) error {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	data := &windows.WinTrustData{
		Size:             uint32(unsafe.Sizeof(windows.WinTrustData{})),
		UIChoice:         windows.WTD_UI_NONE,
		RevocationChecks: windows.WTD_REVOKE_WHOLECHAIN,
		UnionChoice:      windows.WTD_CHOICE_FILE,
		StateAction:      windows.WTD_STATEACTION_VERIFY,
		FileOrCatalogOrBlobOrSgnrOrCert: unsafe.Pointer(&windows.WinTrustFileInfo{
			Size:     uint32(unsafe.Sizeof(windows.WinTrustFileInfo{})),
			FilePath: p,
		}),
	}
	verr := windows.WinVerifyTrustEx(windows.InvalidHWND, &windows.WINTRUST_ACTION_GENERIC_VERIFY_V2, data)
	data.StateAction = windows.WTD_STATEACTION_CLOSE
	_ = windows.WinVerifyTrustEx(windows.InvalidHWND, &windows.WINTRUST_ACTION_GENERIC_VERIFY_V2, data)
	if verr != nil {
		return fmt.Errorf("%s has no valid Authenticode signature (%v)", filepath.Base(path), verr)
	}
	name, err := signerName(path)
	if err != nil {
		return fmt.Errorf("%s: cannot read the signer (%v)", filepath.Base(path), err)
	}
	if name != trustedPublisher {
		return fmt.Errorf("%s is signed by %q, not by %q", filepath.Base(path), name, trustedPublisher)
	}
	return nil
}

var (
	crypt32              = windows.NewLazySystemDLL("crypt32.dll")
	procCryptMsgGetParam = crypt32.NewProc("CryptMsgGetParam")
)

const cmsgSignerInfoParam = 6 // CMSG_SIGNER_INFO_PARAM

// cmsgSignerInfo: the first fields of CMSG_SIGNER_INFO (the rest is not read).
type cmsgSignerInfo struct {
	Version      uint32
	Issuer       windows.CertNameBlob
	SerialNumber windows.CryptIntegerBlob
}

// signerName: the simple name (CN) of the certificate that signed the file: the signer of the embedded PKCS #7, found
// by its issuer and serial number (not any certificate the signature happens to carry).
func signerName(path string) (string, error) {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return "", err
	}
	var enc, ctype, ftype uint32
	var store, msg windows.Handle
	if err := windows.CryptQueryObject(windows.CERT_QUERY_OBJECT_FILE, unsafe.Pointer(p),
		windows.CERT_QUERY_CONTENT_FLAG_PKCS7_SIGNED_EMBED, windows.CERT_QUERY_FORMAT_FLAG_BINARY, 0,
		&enc, &ctype, &ftype, &store, &msg, nil); err != nil {
		return "", err
	}
	defer windows.CertCloseStore(store, 0) //nolint:errcheck
	defer cryptMsgClose(msg)
	var size uint32
	if r, _, e := procCryptMsgGetParam.Call(uintptr(msg), cmsgSignerInfoParam, 0, 0, uintptr(unsafe.Pointer(&size))); r == 0 {
		return "", e
	}
	buf := make([]byte, size)
	if r, _, e := procCryptMsgGetParam.Call(uintptr(msg), cmsgSignerInfoParam, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size))); r == 0 {
		return "", e
	}
	si := (*cmsgSignerInfo)(unsafe.Pointer(&buf[0]))
	ci := windows.CertInfo{Issuer: si.Issuer, SerialNumber: si.SerialNumber}
	cert, err := windows.CertFindCertificateInStore(store, windows.X509_ASN_ENCODING|windows.PKCS_7_ASN_ENCODING, 0,
		windows.CERT_FIND_SUBJECT_CERT, unsafe.Pointer(&ci), nil)
	if err != nil {
		return "", err
	}
	defer windows.CertFreeCertificateContext(cert) //nolint:errcheck
	n := windows.CertGetNameString(cert, windows.CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nil, nil, 0)
	if n <= 1 {
		return "", errors.New("the signer certificate has no name")
	}
	name := make([]uint16, n)
	windows.CertGetNameString(cert, windows.CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nil, &name[0], n)
	return windows.UTF16ToString(name), nil
}

var procCryptMsgClose = crypt32.NewProc("CryptMsgClose")

func cryptMsgClose(h windows.Handle) { _, _, _ = procCryptMsgClose.Call(uintptr(h)) }

// applyWindowsUpdate starts the new version; the caller then ends this one.
func applyWindowsUpdate(file, mode string) error {
	if mode == "installer" {
		// setupUpdateArgs (update.go): silent, the same folder, the new version started at the end. The caller ends this
		// copy right after (endForUpdate); the setup waits until its .exe is released before it copies the files.
		c := exec.Command(file, setupUpdateArgs...)
		c.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NEW_PROCESS_GROUP | windows.DETACHED_PROCESS}
		return c.Start()
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	old := exe + ".old"
	_ = os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		return fmt.Errorf("cannot replace %s: %w", exe, err)
	}
	if err := copyFile(file, exe); err != nil {
		_ = os.Remove(exe)
		_ = os.Rename(old, exe)
		return fmt.Errorf("cannot write the new version to %s: %w", exe, err)
	}
	c := exec.Command(exe)
	c.Dir = filepath.Dir(exe)
	c.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NEW_PROCESS_GROUP | windows.DETACHED_PROCESS}
	if err := c.Start(); err != nil {
		return fmt.Errorf("the new version is in %s but did not start: %w", exe, err)
	}
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close() //nolint:errcheck
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

// cleanupOldExe removes the .old copy a portable update leaves behind (it was still running then).
func cleanupOldExe() {
	exe, err := os.Executable()
	if err != nil || !strings.HasSuffix(strings.ToLower(exe), ".exe") {
		return
	}
	if err := os.Remove(exe + ".old"); err == nil {
		log.Printf("update: removed the previous version %s.old", exe)
	}
}
