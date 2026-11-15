#!/usr/bin/env node
"use strict";
/**
 * Generate the bundled SUN asset pack into ./pack
 *
 *   node tools/generate-pack.js                 everything
 *   node tools/generate-pack.js --only=sfx,luts  some stages (sfx, luts, stills, anims, grain, mogrt)
 *   node tools/generate-pack.js --filter=wipe    only visual items whose id contains the text
 *
 * All assets are created by code (synthesis + Canvas drawing), so the pack is
 * original and can be redistributed with the installer. Needs ffmpeg on PATH
 * (or vendor/bin/ffmpeg.exe) and Chrome/Edge for the Canvas stages.
 */

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "pack");
const THUMBS = path.join(OUT, "_thumbs");
const PREVIEWS = path.join(OUT, "_previews");
const MANIFEST = path.join(OUT, "pack.json");
const PACK_VERSION = require(path.join(ROOT, "package.json")).version;

const args = process.argv.slice(2);
const argVal = (k) => { const a = args.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const only = argVal("only") ? argVal("only").split(",") : null;
const filter = argVal("filter");
const stage = (name) => !only || only.includes(name);

const FOLDER = { sfx: "SFX", overlay: "Overlays", transition: "Transitions", element: "Elements", background: "Backgrounds", lut: "LUTs", mogrt: "Titles" };

function ffmpegPath() {
  const local = path.join(ROOT, "vendor", "bin", "ffmpeg.exe");
  return fs.existsSync(local) ? local : "ffmpeg";
}
const FFMPEG = ffmpegPath();

const ensure = (d) => { fs.mkdirSync(d, { recursive: true }); return d; };
const fileSafe = (s) => s.replace(/[<>:"/\\|?*]+/g, "").trim();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const rel = (abs) => path.relative(OUT, abs).split(path.sep).join("/");
const dataUrlBytes = (u) => Buffer.from(u.slice(u.indexOf(",") + 1), "base64");

/* Manifest is merged by id so partial runs (--only / --filter) keep the rest. */
let items = new Map();
if (fs.existsSync(MANIFEST)) {
  try { for (const it of JSON.parse(fs.readFileSync(MANIFEST, "utf8")).items) items.set(it.id, it); } catch (e) { /* rebuilt */ }
}
function put(item) { items.set(item.id, item); }
function saveManifest() {
  const order = ["mogrt", "sfx", "element", "overlay", "transition", "background", "lut"];
  const list = [...items.values()].filter((it) => fs.existsSync(path.join(OUT, it.file)))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  fs.writeFileSync(MANIFEST, JSON.stringify({ name: "SUN Essentials", version: PACK_VERSION, count: list.length, items: list }));
  return list;
}

/* ─────────────────────────────────── SFX ────────────────────────────────── */

function buildSFX() {
  const { encodeWAV } = require(path.join(ROOT, "src", "core", "util", "wav.js"));
  const sfx = require("./pack/sfx.js");
  let count = 0;

  const write = (cat, name, samples, tags) => {
    const dir = ensure(path.join(OUT, FOLDER.sfx, cat));
    const file = path.join(dir, fileSafe(name) + ".wav");
    fs.writeFileSync(file, Buffer.from(encodeWAV([samples], sfx.SR)));
    put({ id: slug("sfx-" + cat + "-" + name), name, type: "sfx", cat, file: rel(file), dur: Math.round((samples.length / sfx.SR) * 100) / 100, peaks: sfx.peaks(samples), tags });
    count++;
  };

  for (const e of sfx.catalogue()) write(e.cat, e.name, sfx.render(e), e.tags);

  // Curated picks from the parametric engine: an even spread across each
  // family rather than hundreds of near-identical takes.
  const legacy = require(path.join(ROOT, "src", "dev-ingestor", "generator", "audio.js"));
  const want = { whoosh: ["Whooshes", 40], impact: ["Impacts", 22], riser: ["Risers", 12], downer: ["Downers", 10], ui: ["UI Clicks", 22], glitch: ["Glitch", 14], transition: ["Whoosh Hits", 18], foley: ["Foley", 12], ambience: ["Ambience", 6] };
  const byFamily = {};
  for (const e of legacy.catalogue()) {
    if (/ \d\d$/.test(e.name) && !/ 01$/.test(e.name)) continue; // first take only
    (byFamily[e.family] = byFamily[e.family] || []).push(e);
  }
  for (const fam of Object.keys(want)) {
    const [cat, n] = want[fam], list = byFamily[fam] || [];
    const stride = Math.max(1, list.length / n);
    const seen = new Set();
    for (let i = 0; i < n && i * stride < list.length; i++) {
      const e = list[Math.floor(i * stride)];
      const name = e.name.replace(/ 01$/, "");
      if (seen.has(name)) continue; seen.add(name);
      const samples = legacy.FAMILIES[e.family](legacy.mulberry32(legacy.seedFrom(e.name)), e.params);
      write(cat, name, samples, e.tags);
    }
  }
  console.log(`  sfx: ${count}`);
}

/* ─────────────────────────────────── LUTs ───────────────────────────────── */

function buildLUTs() {
  const luts = require(path.join(ROOT, "src", "dev-ingestor", "generator", "luts.js"));
  const { encodePNG } = require(path.join(ROOT, "src", "core", "util", "png.js"));
  ensure(THUMBS);
  let count = 0;

  // A tiny synthetic scene (sky, sun, foliage, skin tones) so each LUT's
  // thumbnail shows what it does to familiar colours.
  const TW = 96, TH = 128;
  function scene(x, y) {
    const u = x / TW, v = y / TH;
    if (v < 0.55) {
      const k = v / 0.55; let r = 0.25 + 0.55 * k, g = 0.5 + 0.35 * k, b = 0.92 - 0.1 * k;
      const d = Math.hypot(u - 0.72, (v - 0.3) * 1.3), sun = Math.max(0, 1 - d / 0.2);
      r += sun * 0.9; g += sun * 0.6; b += sun * 0.1; return [r, g, b];
    }
    if (v < 0.78) { const k = (v - 0.55) / 0.23, n = 0.06 * Math.sin(u * 40) * Math.cos(v * 60); return [0.16 + 0.1 * k + n, 0.42 - 0.12 * k + n, 0.14 + n]; }
    const tones = [[0.96, 0.8, 0.69], [0.87, 0.67, 0.53], [0.72, 0.5, 0.36], [0.5, 0.33, 0.23], [0.3, 0.2, 0.15], [0.9, 0.9, 0.9], [0.5, 0.5, 0.5], [0.1, 0.1, 0.1]];
    return tones[Math.min(tones.length - 1, Math.floor(u * tones.length))];
  }

  for (const family of luts.FAMILIES) {
    if (family.id === "utility") continue;
    for (const variant of family.variants) {
      const fn = family.make(variant);
      const name = `${family.label} ${variant.name}`;
      const cat = family.label;
      const dir = ensure(path.join(OUT, FOLDER.lut, fileSafe(cat)));
      const file = path.join(dir, fileSafe(name) + ".cube");
      fs.writeFileSync(file, luts.writeCube(name, fn, 25));

      const id = slug("lut-" + name);
      const rgba = new Uint8Array(TW * TH * 4);
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
        const c = scene(x, y).map((q) => Math.max(0, Math.min(1, q)));
        const o = fn(c[0], c[1], c[2]), i = (y * TW + x) * 4;
        rgba[i] = Math.max(0, Math.min(255, o[0] * 255)); rgba[i + 1] = Math.max(0, Math.min(255, o[1] * 255)); rgba[i + 2] = Math.max(0, Math.min(255, o[2] * 255)); rgba[i + 3] = 255;
      }
      const thumb = path.join(THUMBS, id + ".png");
      fs.writeFileSync(thumb, Buffer.from(encodePNG(rgba, TW, TH)));
      put({ id, name, type: "lut", cat, file: rel(file), thumb: rel(thumb), tags: ["lut", "color", "grade", family.id] });
      count++;
    }
  }
  console.log(`  luts: ${count}`);
}

/* ───────────────────────────── Canvas stages ────────────────────────────── */

function runFF(argv, input) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...argv], { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error("ffmpeg failed: " + err.slice(-600)))));
    p.on("error", reject);
    if (input) input(p.stdin); else p.stdin.end();
  });
}

async function buildVisuals() {
  const cdp = require("./lib/cdp.js");
  const page = await cdp.launch({ width: 800, height: 600 });
  try {
    await page.evaluate(fs.readFileSync(path.join(__dirname, "pack", "visuals.js"), "utf8") + "; 'ok'");
    const list = await page.evaluate("SunPack.list()");
    ensure(THUMBS); ensure(PREVIEWS);

    if (stage("stills")) {
      let n = 0;
      for (let i = 0; i < list.stills.length; i++) {
        const s = list.stills[i];
        if (filter && !s.id.includes(filter)) continue;
        const res = await page.evaluate(`SunPack.renderStill(${i})`);
        const dir = ensure(path.join(OUT, FOLDER[s.type], fileSafe(s.cat)));
        const file = path.join(dir, fileSafe(s.name) + (s.alpha ? ".png" : ".jpg"));
        fs.writeFileSync(file, dataUrlBytes(res.data));
        const thumb = path.join(THUMBS, s.id + (s.alpha ? ".png" : ".jpg"));
        fs.writeFileSync(thumb, dataUrlBytes(res.thumb));
        put({ id: s.id, name: s.name, type: s.type, cat: s.cat, file: rel(file), thumb: rel(thumb), w: s.w, h: s.h, alpha: s.alpha, fit: s.fit, tags: s.tags || [] });
        n++;
      }
      console.log(`  stills: ${n}`);
    }

    if (stage("anims")) {
      let n = 0;
      for (let i = 0; i < list.anims.length; i++) {
        const a = list.anims[i];
        if (filter && !a.id.includes(filter)) continue;
        const frames = await page.evaluate(`SunPack.startAnim(${i})`);
        const dir = ensure(path.join(OUT, FOLDER[a.type], fileSafe(a.cat)));
        const outW = a.outW || a.w, outH = a.outH || a.h;
        const file = path.join(dir, fileSafe(a.name) + (a.alpha ? ".mov" : ".mp4"));
        const thumbFrame = Math.floor(frames * (a.type === "transition" ? 0.38 : a.cat === "Animated" && a.type === "element" ? 0.6 : 0.5));
        let thumbData = null;

        const scale = `scale=${outW}:${outH}:flags=bicubic`;
        const argv = a.alpha
          ? ["-f", "image2pipe", "-framerate", String(a.fps), "-c:v", "png", "-i", "-", "-vf", scale, "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-q:v", "9", "-vendor", "apl0", "-an", file]
          : ["-f", "image2pipe", "-framerate", String(a.fps), "-c:v", "mjpeg", "-i", "-", "-vf", scale + ",noise=alls=3:allf=t,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-movflags", "+faststart", "-an", file];

        let failure = null;
        await runFF(argv, async (stdin) => {
          stdin.on("error", () => { /* surfaced through the ffmpeg exit code */ });
          try {
            for (let f = 0; f < frames; f++) {
              const res = await page.evaluate(`SunPack.renderFrame(${f}, ${f === thumbFrame})`);
              if (res.thumb) thumbData = res.thumb;
              if (!stdin.write(dataUrlBytes(res.data))) await new Promise((r) => stdin.once("drain", r));
            }
          } catch (e) { failure = e; }
          stdin.end();
        });
        if (failure) throw failure;

        const thumb = path.join(THUMBS, a.id + (a.alpha ? ".png" : ".jpg"));
        fs.writeFileSync(thumb, dataUrlBytes(thumbData));
        const item = { id: a.id, name: a.name, type: a.type, cat: a.cat, file: rel(file), thumb: rel(thumb), w: outW, h: outH, dur: a.dur, alpha: a.alpha, blend: a.blend, fit: a.fit, center: a.center, tags: a.tags || [] };

        if (a.alpha) {
          // ProRes does not play in the panel's Chromium, so ship a tiny VP9+alpha preview.
          const prev = path.join(PREVIEWS, a.id + ".webm");
          await runFF(["-i", file, "-vf", `scale=${outW >= outH ? 320 : -2}:${outW >= outH ? -2 : 320}`, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "38", "-an", prev]);
          item.preview = rel(prev);
        }
        put(item);
        n++;
        if (n % 10 === 0) { console.log(`    ...${n} clips`); saveManifest(); }
      }
      console.log(`  anims: ${n}`);
    }
  } finally {
    await page.close();
  }
}

/* ─────────────────────────────────── grain ──────────────────────────────── */

async function buildGrain() {
  ensure(THUMBS);
  const dir = ensure(path.join(OUT, FOLDER.overlay, "Film Grain"));
  const kinds = [["Fine", 18, 540, 960], ["Medium", 30, 432, 768], ["Heavy 16mm", 46, 360, 640]];
  for (const [n, amount, w, h] of kinds) {
    const name = `Film Grain ${n}`, id = slug("overlay-film-grain-" + name), file = path.join(dir, name + ".mp4");
    await runFF(["-f", "lavfi", "-i", `color=c=gray:s=${w}x${h}:r=30:d=4`, "-vf", `noise=alls=${amount}:allf=t+u,scale=1080:1920:flags=bicubic,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-movflags", "+faststart", "-an", file]);
    const thumb = path.join(THUMBS, id + ".jpg");
    await runFF(["-ss", "1", "-i", file, "-frames:v", "1", "-vf", "scale=180:320", "-q:v", "4", thumb]);
    put({ id, name, type: "overlay", cat: "Film Grain", file: rel(file), thumb: rel(thumb), w: 1080, h: 1920, dur: 4, blend: "overlay", fit: "fill", tags: ["grain", "film", "noise", "texture"] });
  }
  console.log("  grain: " + kinds.length);
}

/* ─────────────────────────── After Effects titles ───────────────────────── */

function buildMogrt() {
  const src = path.join(ROOT, "assets", "mogrt");
  const indexFile = path.join(src, "index.json");
  if (!fs.existsSync(indexFile)) { console.log("  mogrt: none (assets/mogrt/index.json not found)"); return; }
  const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  ensure(THUMBS);
  let n = 0;
  for (const m of index) {
    const from = path.join(src, m.file);
    if (!fs.existsSync(from)) continue;
    const dir = ensure(path.join(OUT, FOLDER.mogrt, fileSafe(m.cat || "Titles")));
    const file = path.join(dir, path.basename(m.file));
    fs.copyFileSync(from, file);
    const id = slug("mogrt-" + m.name);
    const item = { id, name: m.name, type: "mogrt", cat: m.cat || "Titles", file: rel(file), dur: m.dur || 5, tags: m.tags || ["title", "text", "mogrt"] };
    const thumbFrom = path.join(src, m.thumb || "");
    if (m.thumb && fs.existsSync(thumbFrom)) { const t = path.join(THUMBS, id + path.extname(m.thumb)); fs.copyFileSync(thumbFrom, t); item.thumb = rel(t); }
    put(item); n++;
  }
  console.log(`  mogrt: ${n}`);
}

/* ──────────────────────────────────── main ──────────────────────────────── */

(async () => {
  const t0 = Date.now();
  console.log(`Generating SUN pack v${PACK_VERSION} -> ${OUT}`);
  ensure(OUT);
  if (stage("sfx")) buildSFX();
  if (stage("luts")) buildLUTs();
  if (stage("mogrt")) buildMogrt();
  saveManifest();
  if (stage("grain")) await buildGrain();
  if (stage("stills") || stage("anims")) await buildVisuals();
  const list = saveManifest();

  const byType = {};
  let bytes = 0;
  for (const it of list) { byType[it.type] = (byType[it.type] || 0) + 1; bytes += fs.statSync(path.join(OUT, it.file)).size; }
  console.log(`\nPack ready: ${list.length} assets, ${(bytes / 1048576).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log(byType);
})().catch((e) => { console.error(e); process.exit(1); });
