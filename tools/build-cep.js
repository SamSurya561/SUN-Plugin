#!/usr/bin/env node
"use strict";
/**
 * Assemble the CEP extension.
 *
 *   node tools/build-cep.js              build/com.sun.plugin (run `vite build` after, or use `npm run build`)
 *   node tools/build-cep.js --install    copy the build into Premiere's extensions folder and
 *                                        unpack the asset pack into Documents/Sun Plugin/Library
 *   node tools/build-cep.js --installer  compile installer/SunPlugin.iss with Inno Setup
 *   --skip-build                         reuse the existing build folder
 *
 * The extension folder holds the panel, the host scripts and the two helper
 * programs (ffmpeg, yt-dlp). The asset pack is NOT copied into the extension:
 * the installer (and --install) put it straight into the user's Documents so
 * projects keep working when the plugin is updated.
 */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const BUILD = path.join(ROOT, "build", "com.sun.plugin");
const PACK = path.join(ROOT, "pack");
const EXTENSION_ID = "com.sun.plugin";
const args = process.argv.slice(2);

const clean = (dir) => { if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true }); };
const ensureDir = (dir) => fs.mkdirSync(dir, { recursive: true });
function copyDir(src, dest) {
    ensureDir(dest);
    let n = 0;
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name), d = path.join(dest, entry.name);
        if (entry.isDirectory()) n += copyDir(s, d);
        else { fs.copyFileSync(s, d); n++; }
    }
    return n;
}

/** ffmpeg is copied from the machine doing the build; yt-dlp is fetched once into vendor/bin. */
function locateFfmpeg() {
    const local = path.join(ROOT, "vendor", "bin", "ffmpeg.exe");
    if (fs.existsSync(local)) return local;
    try {
        const found = execSync(process.platform === "win32" ? "where ffmpeg" : "which ffmpeg", { stdio: ["ignore", "pipe", "ignore"] }).toString().split(/\r?\n/)[0].trim();
        if (found && fs.existsSync(found)) return found;
    } catch (e) { /* not on PATH */ }
    return null;
}

if (!args.includes("--skip-build")) {
    console.log("=== SUN Plugin build ===\n");
    // Keep the Vite output if it is already there; everything else is refreshed.
    const keep = ["sun-app.js", "sun-app.css"].map((f) => [f, fs.existsSync(path.join(BUILD, f)) ? fs.readFileSync(path.join(BUILD, f)) : null]);
    clean(BUILD);
    ensureDir(BUILD);
    for (const [f, data] of keep) if (data) fs.writeFileSync(path.join(BUILD, f), data);

    console.log("1. Panel shell, manifest and host scripts");
    copyDir(path.join(ROOT, "cep"), BUILD);
    fs.copyFileSync(path.join(ROOT, "package.json"), path.join(BUILD, "package.json"));

    console.log("2. Icons");
    const icons = path.join(ROOT, "assets", "branding", "icons");
    ensureDir(path.join(BUILD, "icons"));
    for (const f of fs.readdirSync(icons)) if (f.endsWith(".png")) fs.copyFileSync(path.join(icons, f), path.join(BUILD, "icons", f));

    console.log("3. Helper programs (ffmpeg, yt-dlp)");
    const bin = path.join(BUILD, "bin");
    ensureDir(bin);
    const ff = locateFfmpeg();
    if (ff) fs.copyFileSync(ff, path.join(bin, "ffmpeg.exe")); else console.warn("   ! ffmpeg not found: text rendering will need ffmpeg on PATH");
    const yt = path.join(ROOT, "vendor", "bin", "yt-dlp.exe");
    if (fs.existsSync(yt)) fs.copyFileSync(yt, path.join(bin, "yt-dlp.exe")); else console.warn("   ! vendor/bin/yt-dlp.exe not found: the downloader will be disabled");

    const templates = path.join(ROOT, "assets", "templates");
    if (fs.existsSync(templates)) { console.log("4. Project templates"); copyDir(templates, path.join(BUILD, "templates")); }

    // Bundled font library (tools/fetch-fonts.js). The panel registers these for text
    // renders and can install them into Windows so Premiere sees them too.
    const fonts = path.join(ROOT, "assets", "fonts");
    if (fs.existsSync(path.join(fonts, "fonts.json"))) { console.log("5. Fonts"); console.log(`   ${copyDir(fonts, path.join(BUILD, "fonts"))} files`); }
    else console.warn("   ! assets/fonts missing: run `node tools/fetch-fonts.js` to bundle the font library");

    console.log("\nBuild folder ready: build/com.sun.plugin\n");
}

if (args.includes("--install")) {
    const cepDir = path.join(process.env.APPDATA || "", "Adobe", "CEP", "extensions", EXTENSION_ID);
    console.log(`Installing extension to ${cepDir}`);
    clean(cepDir);
    copyDir(BUILD, cepDir);

    if (fs.existsSync(path.join(PACK, "pack.json"))) {
        const lib = path.join(require("os").homedir(), "Documents", "Sun Plugin", "Library");
        console.log(`Unpacking asset pack to ${lib}`);
        clean(lib);
        console.log(`   ${copyDir(PACK, lib)} files`);
    } else console.warn("No pack found. Run `npm run pack` first.");

    for (const v of [9, 10, 11, 12]) {
        try { execSync(`reg add "HKCU\\Software\\Adobe\\CSXS.${v}" /v PlayerDebugMode /t REG_SZ /d 1 /f`, { stdio: "pipe" }); } catch (e) { /* version not present */ }
    }
    console.log("Installed. Restart Premiere Pro, then open Window > Extensions > SUN Plugin.\n");
}

if (args.includes("--installer")) {
    const iss = path.join(ROOT, "installer", "SunPlugin.iss");
    const iscc = ["C:\\Program Files (x86)\\Inno Setup 7\\ISCC.exe", "C:\\Program Files\\Inno Setup 7\\ISCC.exe", "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe", "C:\\Program Files\\Inno Setup 6\\ISCC.exe"].find((p) => fs.existsSync(p));
    if (!iscc) { console.error("Inno Setup not found. Install it from https://jrsoftware.org/isinfo.php"); process.exit(1); }
    if (!fs.existsSync(path.join(PACK, "pack.json"))) { console.error("No asset pack. Run `npm run pack` first."); process.exit(1); }
    console.log(`Compiling installer with ${iscc}\n`);
    try { execSync(`"${iscc}" "${iss}"`, { stdio: "inherit", cwd: ROOT }); }
    catch (e) { console.error("Inno Setup failed."); process.exit(1); }
    for (const f of fs.readdirSync(path.join(ROOT, "installer", "Output"))) if (f.endsWith(".exe")) console.log(`\nInstaller: installer/Output/${f}`);
}
