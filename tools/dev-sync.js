#!/usr/bin/env node
"use strict";
/**
 * Developer shortcut: push the host scripts and UI bundle into the installed
 * extension and re-evaluate the ExtendScript in the running Premiere.
 *   node tools/dev-sync.js          (run `npx vite build` first for UI changes)
 */
const fs = require("fs");
const path = require("path");
const cdp = require("./lib/cdp.js");
const ROOT = path.resolve(__dirname, "..");
const EXT = path.join(process.env.APPDATA, "Adobe", "CEP", "extensions", "com.sun.plugin");
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
copy(path.join(ROOT, "cep", "jsx", "premiere.jsx"), path.join(EXT, "jsx", "premiere.jsx"));
copy(path.join(ROOT, "cep", "host-bridge.js"), path.join(EXT, "host-bridge.js"));
for (const f of ["sun-app.js", "sun-app.css"]) if (fs.existsSync(path.join(ROOT, "build", "com.sun.plugin", f))) copy(path.join(ROOT, "build", "com.sun.plugin", f), path.join(EXT, f));
const t = path.join(ROOT, "assets", "templates");
if (fs.existsSync(t)) for (const f of fs.readdirSync(t)) copy(path.join(t, f), path.join(EXT, "templates", f));
(async () => {
  const page = await cdp.attach(8088);
  const jsx = path.join(EXT, "jsx", "premiere.jsx").split(path.sep).join("/");
  const r = await page.evaluate(`new Promise(function (r) { new CSInterface().evalScript('$.evalFile(${JSON.stringify(jsx)}); sunPing()', r); })`);
  page.close();
  console.log("ExtendScript reloaded:", r);
  console.log("Bridge and UI files are copied; close and reopen the panel (or restart Premiere) to load them.");
  console.log("Do not location.reload() a CEP panel: Node child-process callbacks stop firing afterwards.");
})().catch((e) => { console.error("Copied files, but the panel is not running:", e.message); });
