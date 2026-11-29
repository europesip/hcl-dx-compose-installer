// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 EUROPESIP
// Renders public/favicon.svg (the EUROPESIP mark) into the icons of the desktop app: build/icons/appicon.png (512 px,
// window and taskbar) and build/icons/icon.ico (16-256 px, the .exe and the installer). Needs Playwright (Chromium).
//   node desktop/scripts/make-icons.mjs
import {chromium} from "playwright";
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const svg = readFileSync(root + "public/favicon.svg", "utf8");
const out = root + "desktop/build/icons/";
mkdirSync(out, {recursive: true});
const b = await chromium.launch(); const p = await b.newPage();
const render = async n => {
  await p.setViewportSize({width: n, height: n});
  // a white rounded tile behind the mark, so it reads on dark taskbars too
  await p.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${n}px;height:${n}px;border-radius:${Math.round(n * 0.2)}px;background:#fff;display:grid;place-items:center">
    <div style="width:${Math.round(n * 0.8)}px;height:${Math.round(n * 0.8)}px">${svg.replace("<svg ", '<svg style="width:100%;height:100%" ')}</div></div></body></html>`);
  return p.screenshot({omitBackground: true, clip: {x: 0, y: 0, width: n, height: n}});
};
writeFileSync(out + "appicon.png", await render(512));
const sizes = [16, 24, 32, 48, 64, 128, 256], pngs = [];
for (const n of sizes) pngs.push(await render(n));
await b.close();
// ICO with PNG images inside (Windows Vista and later)
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = head.length;
sizes.forEach((n, i) => { const e = 6 + 16 * i; head[e] = n >= 256 ? 0 : n; head[e + 1] = n >= 256 ? 0 : n; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(off, e + 12); off += pngs[i].length; });
writeFileSync(out + "icon.ico", Buffer.concat([head, ...pngs]));
console.log("icons written to", out);
