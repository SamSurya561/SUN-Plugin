#!/usr/bin/env node
"use strict";
/**
 * Add each bundled font's PostScript names to assets/fonts/fonts.json.
 *
 *   node tools/font-names.js
 *
 * Premiere names a font by its PostScript name (e.g. "Montserrat-Bold") in
 * its own text graphics, so SUN live text needs it to pick the same font the
 * panel previews with. Static files give their name table entry 6; variable
 * files give one name per named instance (fvar), keyed by weight and style:
 *   "ps": { "400": "Montserrat-Regular", "700": "Montserrat-Bold", "700i": ... }
 */
const fs = require("fs");
const path = require("path");

const DIR = path.resolve(__dirname, "..", "assets", "fonts");
const manifestFile = path.join(DIR, "fonts.json");

function tables(buf) {
  const n = buf.readUInt16BE(4), out = {};
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    out[buf.toString("latin1", o, o + 4)] = { off: buf.readUInt32BE(o + 8), len: buf.readUInt32BE(o + 12) };
  }
  return out;
}

function names(buf, t) {
  const base = t.name.off, count = buf.readUInt16BE(base + 2), strs = base + buf.readUInt16BE(base + 4), out = {};
  for (let i = 0; i < count; i++) {
    const r = base + 6 + i * 12;
    const plat = buf.readUInt16BE(r), lang = buf.readUInt16BE(r + 4), id = buf.readUInt16BE(r + 6);
    const len = buf.readUInt16BE(r + 8), off = strs + buf.readUInt16BE(r + 10);
    let s;
    if (plat === 3) { if (lang !== 0x409) continue; s = ""; for (let k = 0; k < len; k += 2) s += String.fromCharCode(buf.readUInt16BE(off + k)); }
    else if (plat === 1 && lang === 0) s = buf.toString("latin1", off, off + len);
    else continue;
    if (out[id] === undefined || plat === 3) out[id] = s;
  }
  return out;
}

function instances(buf, t, nm) {
  if (!t.fvar) return null;
  const b = t.fvar.off;
  const axesOff = buf.readUInt16BE(b + 4), axisCount = buf.readUInt16BE(b + 8), axisSize = buf.readUInt16BE(b + 10);
  const instCount = buf.readUInt16BE(b + 12), instSize = buf.readUInt16BE(b + 14);
  const axes = [];
  for (let a = 0; a < axisCount; a++) axes.push(buf.toString("latin1", b + axesOff + a * axisSize, b + axesOff + a * axisSize + 4));
  const out = [];
  const instBase = b + axesOff + axisCount * axisSize;
  // PostScript prefix: name 25 when present, else the family name without spaces
  const prefix = (nm[25] || nm[16] || nm[1] || "").replace(/[^A-Za-z0-9]/g, "");
  for (let i = 0; i < instCount; i++) {
    const o = instBase + i * instSize;
    const sub = nm[buf.readUInt16BE(o)] || "";
    const coords = {};
    axes.forEach((tag, a) => { coords[tag] = buf.readInt32BE(o + 4 + a * 4) / 65536; });
    let ps = null;
    if (instSize >= 6 + axisCount * 4) { const id = buf.readUInt16BE(o + 4 + axisCount * 4); if (id !== 0xffff && nm[id]) ps = nm[id]; }
    if (!ps) ps = prefix + "-" + sub.replace(/[^A-Za-z0-9]/g, "");
    out.push({ sub, coords, ps });
  }
  return out;
}

const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
let done = 0;
for (const fam of manifest.families) {
  for (const f of fam.files) {
    const buf = fs.readFileSync(path.join(DIR, f.file));
    const t = tables(buf), nm = names(buf, t);
    const inst = instances(buf, t, nm);
    if (inst && inst.length) {
      const ps = {};
      for (const it of inst) {
        const w = Math.round(it.coords.wght || 400);
        const italic = f.style === "italic" || /italic/i.test(it.sub);
        ps[w + (italic ? "i" : "")] = it.ps;
      }
      f.ps = ps;
    } else f.ps = nm[6] || null;
    done++;
  }
}
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + "\n");
console.log(`Wrote PostScript names for ${done} font files.`);
