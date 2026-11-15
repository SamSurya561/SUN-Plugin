#!/usr/bin/env node
"use strict";
/**
 * Build the optional After Effects title templates (MOGRTs).
 *
 *   node tools/build-mogrts.js
 *
 * Needs Adobe After Effects installed. It runs tools/ae/build-mogrts.jsx,
 * which writes assets/mogrt/*.mogrt and index.json; `npm run pack` then
 * includes them in the asset pack under Titles.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const base = "C:\Program Files\Adobe";
const exe = (fs.existsSync(base) ? fs.readdirSync(base) : [])
  .filter((d) => /After Effects/i.test(d)).sort().reverse()
  .map((d) => path.join(base, d, "Support Files", "AfterFX.exe")).find((p) => fs.existsSync(p));
if (!exe) { console.error("After Effects is not installed, so the MOGRT titles cannot be built on this machine."); process.exit(1); }

const script = path.join(__dirname, "ae", "build-mogrts.jsx");
console.log("Running", exe);
spawnSync(exe, ["-r", script], { stdio: "inherit" });
const log = path.join(__dirname, "..", "assets", "mogrt", "build.log");
console.log(fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "No build log was written.");
