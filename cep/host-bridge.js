/**
 * SUN Plugin — CEP host bridge.
 *
 * Runs in the panel's Node-enabled Chromium. Exposes window.sunHost, the one
 * object the React UI talks to. It owns everything the browser sandbox cannot
 * do: the asset library on disk, ffmpeg rendering, yt-dlp downloads, and the
 * ExtendScript calls into Premiere Pro (cep/jsx/premiere.jsx).
 *
 * Loaded after CSInterface.js and before the UI bundle. Outside CEP (the Vite
 * preview) this file bails out and the UI falls back to its mock host.
 */
(function () {
    "use strict";

    var cs;
    try { cs = new CSInterface(); } catch (e) { return; }
    var extPath = cs.getSystemPath(SystemPath.EXTENSION);
    // Node globals vanish from the page after a panel reload; CEP keeps them on cep_node.
    var G = window, CN = G.cep_node || {};
    var require = typeof G.require === "function" ? G.require : CN.require;
    var process = G.process || CN.process;
    var Buffer = G.Buffer || CN.Buffer;
    if (!extPath || typeof require !== "function") return;

    var path = require("path");
    var fs = require("fs");
    var os = require("os");
    var cp = require("child_process");
    var https = require("https");
    var http = require("http");

    extPath = path.normalize(extPath);

    /* ─────────────────────────────── paths ─────────────────────────────── */

    var ROOT = path.join(os.homedir(), "Documents", "Sun Plugin");
    var DIR = {
        root: ROOT,
        library: path.join(ROOT, "Library"),      // bundled pack, unpacked here
        user: path.join(ROOT, "My Assets"),       // the user's own imports
        renders: path.join(ROOT, "Renders"),      // text clips rendered by the plugin
        guides: path.join(ROOT, "Guides"),
        downloads: path.join(ROOT, "Downloads"),
        speech: path.join(ROOT, "Speech"),        // whisper.cpp engine + models for auto captions
        captions: path.join(ROOT, "Captions"),    // transcripts and .srt files
    };
    var STATE_FILE = path.join(ROOT, "state.json");
    var BIN = path.join(extPath, "bin");
    var EXE = process.platform === "win32" ? ".exe" : "";

    function mkdir(d) { try { fs.mkdirSync(d, { recursive: true }); } catch (e) {} return d; }
    Object.keys(DIR).forEach(function (k) { mkdir(DIR[k]); });

    function tool(name) {
        var local = path.join(BIN, name + EXE);
        return fs.existsSync(local) ? local : name;   // fall back to PATH
    }
    function fileUrl(abs) {
        return "file:///" + encodeURI(abs.replace(/\\/g, "/")).replace(/#/g, "%23").replace(/\?/g, "%3F");
    }
    function safeName(s) {
        return String(s || "untitled").replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "untitled";
    }

    /* ─────────────────────────────── state ─────────────────────────────── */

    var state = { favorites: [], recent: [], user: [], prefs: {}, textPresets: [], curves: [], fonts: null };
    try { state = Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, "utf8"))); } catch (e) {}
    var saveTimer = null;
    function save() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
            try { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1)); } catch (e) { console.warn("[SUN] state save failed", e); }
        }, 150);
    }

    /* ───────────────────────────── ExtendScript ─────────────────────────── */

    // U+2028 / U+2029 are legal in JSON strings but end a line in ES3 source.
    var LINE_SEPARATORS = new RegExp("[" + String.fromCharCode(0x2028, 0x2029) + "]", "g");

    /** Call a sun* function in premiere.jsx; arguments are passed as literals. */
    function jsx(fn) {
        var args = Array.prototype.slice.call(arguments, 1).map(function (a) {
            if (a === undefined || a === null) return "null";
            if (typeof a === "string") return JSON.stringify(a).replace(LINE_SEPARATORS, " ");
            return String(a);
        });
        return new Promise(function (resolve) {
            cs.evalScript(fn + "(" + args.join(",") + ")", function (raw) {
                if (!raw || raw === "EvalScript error.") return resolve({ ok: false, error: "Premiere did not respond to " + fn + "." });
                try { resolve(JSON.parse(raw)); } catch (e) { resolve({ ok: false, error: "Unexpected reply from Premiere: " + String(raw).slice(0, 140) }); }
            });
        });
    }

    /* ─────────────────────────── bundled pack ──────────────────────────── */

    var packCache = null;

    function readPack(dir) {
        try { return JSON.parse(fs.readFileSync(path.join(dir, "pack.json"), "utf8")); } catch (e) { return null; }
    }
    function copyTree(src, dest, onFile) {
        mkdir(dest);
        var entries = fs.readdirSync(src, { withFileTypes: true });
        return entries.reduce(function (chain, ent) {
            return chain.then(function () {
                var s = path.join(src, ent.name), d = path.join(dest, ent.name);
                if (ent.isDirectory()) return copyTree(s, d, onFile);
                return new Promise(function (resolve) { fs.copyFile(s, d, function () { if (onFile) onFile(); resolve(); }); });
            });
        }, Promise.resolve());
    }
    /**
     * The installer unpacks the pack straight into Documents. When the
     * extension was copied by hand (or updated) the pack travels inside the
     * extension folder instead, and is unpacked here on first launch.
     */
    function ensurePack(onProgress) {
        var shipped = path.join(extPath, "pack");
        var have = readPack(DIR.library), ship = readPack(shipped);
        if (!ship || (have && have.version === ship.version && have.count === ship.count)) return Promise.resolve({ unpacked: false });
        var total = ship.count * 2 || 1, done = 0;
        return copyTree(shipped, DIR.library, function () { done++; if (onProgress && done % 20 === 0) onProgress(Math.min(1, done / total)); })
            .then(function () { packCache = null; return { unpacked: true, count: ship.count }; });
    }

    var KIND_BY_EXT = {
        ".wav": "audio", ".mp3": "audio", ".m4a": "audio", ".aif": "audio", ".aiff": "audio", ".flac": "audio", ".ogg": "audio",
        ".mp4": "video", ".mov": "video", ".mxf": "video", ".avi": "video", ".mkv": "video", ".webm": "video", ".m4v": "video",
        ".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image", ".tif": "image", ".tiff": "image", ".psd": "image", ".webp": "image",
        ".mogrt": "mogrt", ".cube": "lut",
    };
    function kindOf(file) { return KIND_BY_EXT[path.extname(file).toLowerCase()] || null; }

    function library() {
        if (!packCache) {
            var pack = readPack(DIR.library) || { items: [], version: null };
            packCache = { version: pack.version, items: pack.items.map(function (it) {
                var abs = path.join(DIR.library, it.file.split("/").join(path.sep));
                return Object.assign({}, it, {
                    path: abs,
                    kind: kindOf(abs),
                    thumbUrl: it.thumb ? fileUrl(path.join(DIR.library, it.thumb)) : null,
                    previewUrl: it.preview ? fileUrl(path.join(DIR.library, it.preview)) : (/\.mp4$/i.test(it.file) ? fileUrl(abs) : null),
                    audioUrl: it.type === "sfx" ? fileUrl(abs) : null,
                });
            }) };
        }
        var fav = {};
        state.favorites.forEach(function (id) { fav[id] = true; });
        var user = state.user.filter(function (u) { return fs.existsSync(u.path); }).map(function (u) {
            return Object.assign({}, u, {
                type: "user",
                thumbUrl: u.kind === "image" ? fileUrl(u.path) : null,
                previewUrl: u.kind === "video" && /\.(mp4|webm|m4v)$/i.test(u.path) ? fileUrl(u.path) : null,
                audioUrl: u.kind === "audio" && /\.(wav|mp3|m4a|ogg|flac)$/i.test(u.path) ? fileUrl(u.path) : null,
            });
        });
        return {
            version: packCache.version,
            items: packCache.items.concat(user).map(function (it) { return Object.assign({}, it, { favorite: !!fav[it.id] }); }),
            recent: state.recent.slice(0, 40),
        };
    }

    function markUsed(id) {
        state.recent = [id].concat(state.recent.filter(function (x) { return x !== id; })).slice(0, 60);
        save();
    }

    /** Options for sunPlace, by asset type. */
    function placeOptions(it) {
        var kind = it.kind || kindOf(it.path);
        if (it.type === "sfx" || kind === "audio") return { kind: "audio" };
        if (it.type === "mogrt" || kind === "mogrt") return { kind: "mogrt", dur: it.dur || 6 };
        var o = { kind: "video", w: it.w, h: it.h, bin: it.type === "user" ? "My Assets" : "Library" };
        if (kind === "image") o.dur = 5;
        if (it.type === "user" && kind === "video") o.kind = "av";
        if (it.fit) o.fit = it.fit;
        if (it.blend) o.blend = it.blend;
        if (it.center) o.center = true;
        if (it.type === "background") o.onTop = false;
        if (it.dur && kind === "video") o.dur = it.dur;
        return o;
    }

    /* ───────────────────────────── user assets ─────────────────────────── */

    function addFiles(files, category) {
        var cat = safeName(category || "General"), dir = mkdir(path.join(DIR.user, cat)), added = 0, skipped = 0;
        files.forEach(function (src) {
            var kind = kindOf(src);
            if (!kind) { skipped++; return; }
            var base = path.basename(src), dest = path.join(dir, base), n = 1;
            while (fs.existsSync(dest) && path.resolve(dest) !== path.resolve(src)) {
                dest = path.join(dir, path.basename(base, path.extname(base)) + " (" + (++n) + ")" + path.extname(base));
            }
            try {
                if (path.resolve(dest) !== path.resolve(src)) fs.copyFileSync(src, dest);
                state.user.push({
                    id: "user-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
                    name: path.basename(dest, path.extname(dest)).replace(/[_-]+/g, " "),
                    cat: cat, kind: kind, path: dest, tags: [cat.toLowerCase(), kind],
                });
                added++;
            } catch (e) { skipped++; }
        });
        save();
        return { ok: added > 0, added: added, skipped: skipped, error: added ? null : "None of the selected files are a supported media type." };
    }
    function listDir(dir, out, depth) {
        if (depth > 6) return out;
        fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
            var p = path.join(dir, ent.name);
            if (ent.isDirectory()) listDir(p, out, depth + 1);
            else if (kindOf(p)) out.push(p);
        });
        return out;
    }
    function pick(multi, folder, title, types) {
        if (!window.cep || !window.cep.fs) return null;
        var res = window.cep.fs.showOpenDialog(!!multi, !!folder, title, state.prefs.lastPickDir || "", types || []);
        if (!res || res.err !== 0 || !res.data || !res.data.length) return null;
        state.prefs.lastPickDir = folder ? res.data[0] : path.dirname(res.data[0]);
        save();
        return res.data;
    }

    /**
     * Run a program and collect its output, like execFile. CEP's Node does not
     * reliably emit "close" for a finished child, so this settles on "exit"
     * (after a short grace period for the last output) and also polls.
     */
    function runProc(exe, args, cb) {
        var p, out = "", err = "", done = false;
        try { p = cp.spawn(exe, args, { windowsHide: true }); }
        catch (e) { setTimeout(function () { cb(e, "", ""); }, 0); return null; }
        if (p.stdout) p.stdout.on("data", function (d) { out += d; });
        if (p.stderr) p.stderr.on("data", function (d) { err += d; });
        var finish = function (code) {
            if (done || code === null || code === undefined) return;
            done = true; clearInterval(poll);
            setTimeout(function () { cb(code === 0 ? null : new Error((err.trim() || "exit code " + code).slice(-300)), out, err); }, 120);
        };
        var poll = setInterval(function () { if (p.exitCode !== null && p.exitCode !== undefined) finish(p.exitCode); }, 400);
        p.on("error", function (e) { if (!done) { done = true; clearInterval(poll); cb(e, out, err); } });
        p.on("exit", finish);
        p.on("close", finish);
        return p;
    }

    /* ─────────────────────────────── fonts ─────────────────────────────── */

    function fonts() {
        if (state.fonts && state.fonts.list && Date.now() - state.fonts.at < 6 * 3600 * 1000) return Promise.resolve(state.fonts.list);
        if (process.platform !== "win32") return Promise.resolve([]);
        return new Promise(function (resolve) {
            var ps = "Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }";
            runProc("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], function (err, out) {
                if (err) return resolve((state.fonts && state.fonts.list) || []);
                var list = String(out).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
                state.fonts = { list: list, at: Date.now() };
                save();
                resolve(list);
            });
        });
    }

    /**
     * Install the bundled font library into Windows for the current user, so
     * Premiere's own titles can use the same fonts as SUN's renders.
     * Per-user fonts live in %LOCALAPPDATA%\Microsoft\Windows\Fonts and are
     * registered under HKCU, so no admin rights are needed. Files that are
     * already installed are skipped. Premiere picks them up after a restart.
     */
    function installFonts() {
        return new Promise(function (resolve) {
            if (process.platform !== "win32") return resolve({ ok: false, error: "Installing fonts is only supported on Windows." });
            var src = path.join(extPath, "fonts");
            var manifest;
            try { manifest = JSON.parse(fs.readFileSync(path.join(src, "fonts.json"), "utf8")); }
            catch (e) { return resolve({ ok: false, error: "The SUN font library is missing from this install." }); }
            var local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
            var dest = mkdir(path.join(local, "Microsoft", "Windows", "Fonts"));
            var entries = [], installed = 0, skipped = 0;
            manifest.families.forEach(function (fam) {
                fam.files.forEach(function (f) {
                    var from = path.join(src, f.file), base = path.basename(f.file), to = path.join(dest, base);
                    try {
                        var size = fs.statSync(from).size;
                        if (fs.existsSync(to) && fs.statSync(to).size === size) skipped++;
                        else { fs.copyFileSync(from, to); installed++; }
                        entries.push([base.replace(/\.(ttf|otf)$/i, "") + (/\.otf$/i.test(base) ? " (OpenType)" : " (TrueType)"), to]);
                    } catch (e) { /* skip a file that will not copy; carry on with the rest */ }
                });
            });
            if (!entries.length) return resolve({ ok: false, error: "No font files could be copied." });
            // One .reg import registers every file in a single step.
            var esc = function (s) { return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"'); };
            var reg = "Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts]\r\n" +
                entries.map(function (e) { return '"' + esc(e[0]) + '"="' + esc(e[1]) + '"'; }).join("\r\n") + "\r\n";
            var regFile = path.join(os.tmpdir(), "sun-fonts-" + Date.now() + ".reg");
            try { fs.writeFileSync(regFile, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(reg, "utf16le")])); }
            catch (e) { return resolve({ ok: false, error: "Could not prepare the font registration: " + e.message }); }
            runProc("reg.exe", ["import", regFile], function (err) {
                try { fs.unlinkSync(regFile); } catch (e) {}
                if (err) return resolve({ ok: false, error: "Windows refused the font registration: " + (err.message || err) });
                state.fonts = null;   // refresh the installed-font list next time
                save();
                resolve({ ok: true, installed: installed, skipped: skipped, families: manifest.families.length });
            });
        });
    }

    /* ───────────────────────────── auto captions ────────────────────────── */

    // whisper.cpp (MIT) runs speech recognition locally; nothing is uploaded.
    // Pinned to one official release build so every install gets the same engine.
    var WHISPER_ZIP = "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip";
    var WHISPER_MODELS = {
        base: { url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin", mb: 148 },
        small: { url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin", mb: 488 },
    };

    function findFile(dir, names, depth) {
        if (depth > 4 || !fs.existsSync(dir)) return null;
        var ents = fs.readdirSync(dir, { withFileTypes: true }), i;
        for (i = 0; i < ents.length; i++) if (ents[i].isFile() && names.indexOf(ents[i].name.toLowerCase()) >= 0) return path.join(dir, ents[i].name);
        for (i = 0; i < ents.length; i++) if (ents[i].isDirectory()) { var hit = findFile(path.join(dir, ents[i].name), names, depth + 1); if (hit) return hit; }
        return null;
    }
    function whisperExe() {
        // whisper-cli.exe is the real tool; newer builds keep main.exe only as a stub that prints a warning
        var dir = path.join(DIR.speech, "engine");
        return findFile(dir, ["whisper-cli.exe"], 0) || findFile(dir, ["main.exe"], 0);
    }
    function modelPath(name) { return path.join(DIR.speech, "ggml-" + name + ".bin"); }

    /**
     * Download to a .part file, renamed when complete. Runs Windows' own curl.exe
     * in its own process: inside Premiere the panel's network calls can stall
     * (proxy / firewall rules on Premiere itself), while a child process is not
     * affected. approxBytes drives the progress bar by watching the file grow.
     */
    function downloadTo(url, dest, onPct, approxBytes) {
        return new Promise(function (resolve, reject) {
            var tmp = dest + ".part";
            try { fs.unlinkSync(tmp); } catch (e) {}
            var curl = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "curl.exe");
            if (!fs.existsSync(curl)) curl = "curl";
            var p;
            try {
                p = cp.spawn(curl, ["-L", "--fail", "--silent", "--show-error", "--ssl-revoke-best-effort", "--retry", "2",
                    "--connect-timeout", "20", "-A", "SUN-Plugin", "-o", tmp, url], { windowsHide: true });
            } catch (e) { return reject(new Error("Could not start the downloader: " + e.message)); }
            jobs.setup = p;
            var err = "", done = false;
            p.stderr.on("data", function (d) { err += d; });
            if (p.stdout) p.stdout.on("data", function () {});
            var poll = setInterval(function () {
                try { var got = fs.statSync(tmp).size; if (approxBytes && onPct) onPct(Math.min(0.99, got / approxBytes)); } catch (e) {}
            }, 500);
            var fin = function (code) {
                if (done || code === null || code === undefined) return;
                done = true; clearInterval(poll); delete jobs.setup;
                if (code === 0) { try { fs.renameSync(tmp, dest); resolve(dest); } catch (e) { reject(e); } }
                else { try { fs.unlinkSync(tmp); } catch (e) {} reject(new Error(p.killed ? "Download stopped." : "Download failed: " + (err.trim().split(String.fromCharCode(10)).pop() || "curl exit " + code))); }
            };
            p.on("error", function (e) { if (!done) { done = true; clearInterval(poll); delete jobs.setup; reject(new Error("Could not start the downloader: " + e.message)); } });
            p.on("exit", fin);
            p.on("close", fin);
        });
    }

    function captionsStatus() {
        var models = Object.keys(WHISPER_MODELS).filter(function (m) { return fs.existsSync(modelPath(m)); });
        return { engine: !!whisperExe(), models: models, sizes: { base: WHISPER_MODELS.base.mb, small: WHISPER_MODELS.small.mb } };
    }

    /** Fetch the engine (if missing) and a model. onEvent({ type: "progress", pct, label } | { type: "done" } | { type: "error", message }). */
    function setupCaptions(model, onEvent) {
        var m = WHISPER_MODELS[model] ? model : "base";
        var chain = Promise.resolve();
        if (!whisperExe()) {
            var zip = path.join(DIR.speech, "whisper.zip"), eng = mkdir(path.join(DIR.speech, "engine"));
            chain = chain.then(function () { onEvent({ type: "progress", pct: 0.5, label: "Connecting…" }); return downloadTo(WHISPER_ZIP, zip, function (p) { onEvent({ type: "progress", pct: p * 10, label: "Downloading the speech engine…" }); }, 9.4e6); })
                .then(function () {
                    onEvent({ type: "progress", pct: 10, label: "Unpacking…" });
                    return new Promise(function (resolve, reject) {
                        runProc("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Expand-Archive -LiteralPath '" + zip.replace(/'/g, "''") + "' -DestinationPath '" + eng.replace(/'/g, "''") + "' -Force"], function (err) {
                            try { fs.unlinkSync(zip); } catch (e) {}
                            if (err || !whisperExe()) return reject(new Error("Could not unpack the speech engine."));
                            resolve();
                        });
                    });
                });
        }
        if (!fs.existsSync(modelPath(m))) {
            chain = chain.then(function () { return downloadTo(WHISPER_MODELS[m].url, modelPath(m), function (p) { onEvent({ type: "progress", pct: 10 + p * 90, label: "Downloading the " + (m === "small" ? "accurate" : "fast") + " speech model: " + Math.round(p * WHISPER_MODELS[m].mb) + " of " + WHISPER_MODELS[m].mb + " MB" }); }, WHISPER_MODELS[m].mb * 1048576 * 1.0); });
        }
        chain.then(function () { onEvent({ type: "done" }); }, function (e) { onEvent({ type: "error", message: e.message || String(e) }); });
    }

    /**
     * Transcribe the selected timeline clip. Resolves with
     * { ok, words: [{ w, s, e }] (seconds from the clip's start on the timeline), source }.
     */
    function transcribe(opts, onEvent) {
        opts = opts || {};
        return jsx("sunCaptionSource").then(function (src) {
            if (!src || !src.ok) return src || { ok: false, error: "Could not read the selected clip." };
            var exe = whisperExe(), model = modelPath(opts.model || "base");
            if (!exe || !fs.existsSync(model)) return { ok: false, error: "Set up the speech engine first." };
            var base = path.join(os.tmpdir(), "sun-cap-" + Date.now()), wav = base + ".wav";
            var len = src.duration * (src.speed || 1);
            onEvent({ type: "progress", pct: 2, label: "Extracting the audio…" });
            return new Promise(function (resolve) {
                var ff = cp.spawn(tool("ffmpeg"), ["-y", "-v", "error", "-ss", String(src.inPoint), "-t", String(len), "-i", src.path, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav], { windowsHide: true });
                var ferr = "";
                ff.stderr.on("data", function (d) { ferr += d; });
                ff.on("error", function (e) { resolve({ ok: false, error: "ffmpeg could not start: " + e.message }); });
                ff.on("exit", function (code) {
                    if (code !== 0 || !fs.existsSync(wav)) return resolve({ ok: false, error: "Could not read audio from this clip. " + ferr.slice(-200) });
                    onEvent({ type: "progress", pct: 5, label: "Listening…" });
                    var args = ["-m", model, "-f", wav, "-l", opts.lang || "auto", "-ml", "1", "-sow", "-oj", "-of", base, "-pp", "-t", String(Math.max(2, Math.min(8, (os.cpus() || []).length - 1)))];
                    if (opts.translate) args.push("-tr");
                    var wp = cp.spawn(exe, args, { windowsHide: true, cwd: path.dirname(exe) }), werr = "";
                    jobs.captions = wp;
                    var onOut = function (d) {
                        werr += d;
                        var m = String(d).match(/progress\s*=\s*(\d+)%/g);
                        if (m) onEvent({ type: "progress", pct: 5 + Number(m[m.length - 1].replace(/\D/g, "")) * 0.95, label: "Listening…" });
                    };
                    wp.stderr.on("data", onOut); wp.stdout.on("data", onOut);
                    wp.on("error", function (e) { resolve({ ok: false, error: "The speech engine could not start: " + e.message }); });
                    wp.on("exit", function (code2) {
                        delete jobs.captions;
                        try { fs.unlinkSync(wav); } catch (e) {}
                        var jf = base + ".json", data = null;
                        try { data = JSON.parse(fs.readFileSync(jf, "utf8")); fs.unlinkSync(jf); } catch (e) {}
                        if (!data) return resolve({ ok: false, cancelled: code2 === null, error: code2 === null ? "Stopped." : "Transcription failed. " + werr.slice(-240) });
                        var k = 1 / (src.speed || 1);
                        var words = (data.transcription || []).map(function (seg) {
                            return { w: seg.text, s: (seg.offsets.from / 1000) * k, e: (seg.offsets.to / 1000) * k };
                        });
                        resolve({ ok: true, words: words, source: src, language: (data.result && data.result.language) || opts.lang });
                    });
                });
            });
        });
    }

    function saveSRT(text, name) {
        var file = path.join(DIR.captions, safeName(name || "Captions") + " " + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".srt");
        fs.writeFileSync(file, "﻿" + text, "utf8");
        return file;
    }

    /* ───────────────────────────── ffmpeg encoder ───────────────────────── */

    /**
     * Stream raw RGBA frames into ffmpeg and get a ProRes 4444 clip with a
     * real alpha channel, which Premiere composites over the timeline.
     */
    function createEncoder(o) {
        var args = ["-hide_banner", "-loglevel", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgba", "-s", o.width + "x" + o.height, "-r", String(o.fps), "-i", "-",
            "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-alpha_bits", "16", "-q:v", "11", "-vendor", "apl0", "-an"];
        // An exact frame count lets ffmpeg finish by itself; in CEP the stdin pipe does not always deliver end-of-file.
        if (o.frames) args.push("-frames:v", String(o.frames));
        args.push(o.file);
        var proc, err = "", closed = null;
        try { proc = cp.spawn(tool("ffmpeg"), args, { windowsHide: true }); }
        catch (e) { return { write: function () { return Promise.reject(e); }, finish: function () { return Promise.reject(e); }, abort: function () {} }; }
        proc.stderr.on("data", function (d) { err += d; });
        proc.stdin.on("error", function () {});
        if (proc.stdout) proc.stdout.on("data", function () {});   // drain it, or "close" may never come
        closed = new Promise(function (resolve, reject) {
            var done = false;
            var settle = function (code) {
                if (done || code === null || code === undefined) return;
                done = true;
                code === 0 ? resolve(o.file) : reject(new Error("ffmpeg failed: " + (err.slice(-300) || "exit " + code)));
            };
            proc.on("error", function (e) { if (!done) { done = true; reject(new Error("ffmpeg could not start: " + e.message)); } });
            // CEP's Node does not always emit "close" for a finished child; "exit" plus a poll covers it.
            proc.on("exit", settle);
            proc.on("close", settle);
            var poll = setInterval(function () { if (done) clearInterval(poll); else if (proc.exitCode !== null && proc.exitCode !== undefined) { clearInterval(poll); settle(proc.exitCode); } }, 500);
        });
        return {
            write: function (rgba) {
                return new Promise(function (resolve) {
                    var buf = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
                    if (proc.stdin.write(buf)) resolve(); else proc.stdin.once("drain", resolve);
                });
            },
            finish: function () {
                try { proc.stdin.end(); } catch (e) {}
                setTimeout(function () { try { proc.stdin.destroy(); } catch (e) {} }, 1500);
                return closed;
            },
            abort: function () { try { proc.kill(); } catch (e) {} closed.catch(function () {}); },
        };
    }

    /* ───────────────────────────── downloader ──────────────────────────── */

    var jobs = {};

    function fetchHead(url, redirects) {
        return new Promise(function (resolve) {
            var lib = /^https:/i.test(url) ? https : http, done = false;
            var finish = function (v) { if (!done) { done = true; resolve(v); } };
            try {
                var req = lib.request(url, { method: "GET", headers: { "User-Agent": "Mozilla/5.0", Range: "bytes=0-0" } }, function (res) {
                    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && (redirects || 0) < 4) {
                        res.resume();
                        return fetchHead(new URL(res.headers.location, url).href, (redirects || 0) + 1).then(finish);
                    }
                    res.destroy();
                    finish({ url: url, type: String(res.headers["content-type"] || "") });
                });
                req.setTimeout(8000, function () { req.destroy(); finish(null); });
                req.on("error", function () { finish(null); });
                req.end();
            } catch (e) { finish(null); }
        });
    }
    function saveDirect(url, dir, onEvent) {
        return new Promise(function (resolve, reject) {
            var lib = /^https:/i.test(url) ? https : http;
            lib.get(url, { headers: { "User-Agent": "Mozilla/5.0" } }, function (res) {
                if (res.statusCode !== 200) { res.resume(); return reject(new Error("Server answered " + res.statusCode)); }
                var type = String(res.headers["content-type"] || ""), ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" }[type.split(";")[0]] || path.extname(new URL(url).pathname) || ".jpg";
                var base = safeName(decodeURIComponent(path.basename(new URL(url).pathname, path.extname(new URL(url).pathname))) || "image");
                var file = path.join(dir, base + ext), n = 1;
                while (fs.existsSync(file)) file = path.join(dir, base + " (" + (++n) + ")" + ext);
                var total = Number(res.headers["content-length"]) || 0, got = 0, out = fs.createWriteStream(file);
                res.on("data", function (c) { got += c.length; if (total) onEvent({ type: "progress", pct: (got / total) * 100 }); });
                res.pipe(out);
                out.on("finish", function () { resolve(file); });
                out.on("error", reject);
            }).on("error", reject);
        });
    }

    /**
     * opts: { url, mode: "video"|"audio"|"image", quality, audioFormat, dir }
     * onEvent: { type: "progress", pct } | { type: "status", text } | { type: "done", files } | { type: "error", message }
     */
    function download(opts, onEvent) {
        var id = "dl-" + Date.now().toString(36);
        var dir = mkdir(opts.dir || DIR.downloads);
        var url = String(opts.url || "").trim();
        if (!/^https?:\/\//i.test(url)) { onEvent({ type: "error", message: "Paste a full link starting with http:// or https://" }); return id; }

        function runYtDlp() {
            var exe = tool("yt-dlp");
            var args = [url, "-P", dir, "-o", "%(title).80B [%(id)s].%(ext)s", "--no-playlist", "--windows-filenames", "--no-mtime",
                "--ffmpeg-location", fs.existsSync(path.join(BIN, "ffmpeg" + EXE)) ? BIN : path.dirname(tool("ffmpeg")),
                "--newline", "--progress", "--no-simulate", "--print", "after_move:SUNFILE:%(filepath)s"];
            if (opts.mode === "audio") {
                args.push("-x", "--audio-format", opts.audioFormat || "mp3", "--audio-quality", "0");
            } else if (opts.mode === "image") {
                args.push("--skip-download", "--write-thumbnail", "--convert-thumbnails", "jpg", "--print", "SUNTHUMB:%(title).80B [%(id)s]");
            } else {
                // H.264 + AAC in MP4 is what Premiere imports without transcoding.
                var res = opts.quality && opts.quality !== "best" ? ",res:" + opts.quality : "";
                args.push("-S", "vcodec:h264" + res + ",acodec:m4a", "--merge-output-format", "mp4");
            }
            if (opts.cookiesFrom) args.push("--cookies-from-browser", opts.cookiesFrom);

            var files = [], errText = "", proc;
            try { proc = cp.spawn(exe, args, { windowsHide: true }); }
            catch (e) { onEvent({ type: "error", message: "yt-dlp is missing from the plugin's bin folder." }); return; }
            jobs[id] = proc;
            onEvent({ type: "status", text: "Connecting…" });
            var onLine = function (line) {
                line = line.trim();
                if (!line) return;
                var m;
                if (line.indexOf("SUNFILE:") === 0) files.push(line.slice(8));
                else if (line.indexOf("SUNTHUMB:") === 0) { var t = path.join(dir, line.slice(9) + ".jpg"); files.push(t); }
                else if ((m = /\[download\]\s+(\d+(?:\.\d+)?)%/.exec(line))) onEvent({ type: "progress", pct: Number(m[1]), text: line.replace("[download]", "").trim() });
                else if (/^\[(Merger|ExtractAudio|VideoConvertor|ThumbnailsConvertor|FixupM3u8)\]/.test(line)) onEvent({ type: "status", text: "Processing…" });
            };
            var buf = "";
            proc.stdout.on("data", function (d) { buf += d; var parts = buf.split(/\r?\n/); buf = parts.pop(); parts.forEach(onLine); });
            proc.stderr.on("data", function (d) { errText += d; });
            proc.on("error", function (e) { delete jobs[id]; onEvent({ type: "error", message: "Could not start yt-dlp: " + e.message }); });
            proc.on("close", function (code) {
                delete jobs[id];
                if (buf) onLine(buf);
                files = files.filter(function (f) { return fs.existsSync(f); });
                if (code === 0 && files.length) return onEvent({ type: "done", files: files });
                if (code === null) return onEvent({ type: "error", message: "Cancelled." });
                var last = errText.split(/\r?\n/).filter(function (l) { return /ERROR/.test(l); }).pop() || errText.trim().split(/\r?\n/).pop() || "The download failed.";
                onEvent({ type: "error", message: last.replace(/^ERROR:\s*/, "").slice(0, 260) });
            });
        }

        if (opts.mode === "image") {
            onEvent({ type: "status", text: "Checking link…" });
            fetchHead(url).then(function (head) {
                if (head && /^image\//i.test(head.type)) {
                    return saveDirect(head.url, dir, onEvent).then(function (f) { onEvent({ type: "done", files: [f] }); }, function (e) { onEvent({ type: "error", message: e.message }); });
                }
                runYtDlp();
            });
        } else runYtDlp();
        return id;
    }

    /* ─────────────────────────────── API ───────────────────────────────── */

    var info = { extPath: extPath, root: ROOT, dirs: DIR, version: "0.0.0", preview: false };
    try { info.version = JSON.parse(fs.readFileSync(path.join(extPath, "package.json"), "utf8")).version; } catch (e) {}
    // Shipped with the plugin when available; otherwise saved the first time the user makes one.
    var ADJ_SHIPPED = path.join(extPath, "templates", "SUN Adjustment Layer.prproj");
    var ADJ_SAVED = path.join(ROOT, "Templates", "SUN Adjustment Layer.prproj");

    window.sunHost = {
        info: info,

        /* library */
        ensurePack: ensurePack,
        library: function () { return Promise.resolve(library()); },
        toggleFavorite: function (id) {
            var i = state.favorites.indexOf(id);
            if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(id);
            save();
            return i < 0;
        },
        insert: function (it) {
            if (!fs.existsSync(it.path)) return Promise.resolve({ ok: false, error: "File is missing: " + it.path });
            markUsed(it.id);
            if (it.type === "lut" || it.kind === "lut") return jsx("sunApplyLut", it.path);
            return jsx("sunPlace", it.path, JSON.stringify(placeOptions(it)));
        },
        addUserFiles: function (category) {
            var files = pick(true, false, "Add your assets to SUN", ["mp4", "mov", "mxf", "avi", "png", "jpg", "jpeg", "gif", "psd", "tif", "wav", "mp3", "m4a", "aif", "mogrt", "cube"]);
            return Promise.resolve(files ? addFiles(files, category) : { ok: false, cancelled: true });
        },
        addUserFolder: function (category) {
            var dir = pick(false, true, "Add a folder of assets to SUN");
            if (!dir) return Promise.resolve({ ok: false, cancelled: true });
            var files = listDir(dir[0], [], 0);
            return Promise.resolve(files.length ? addFiles(files, category || path.basename(dir[0])) : { ok: false, error: "That folder has no supported media files." });
        },
        removeUserAsset: function (id) {
            var hit = state.user.filter(function (u) { return u.id === id; })[0];
            state.user = state.user.filter(function (u) { return u.id !== id; });
            // Only delete the plugin's own copy inside "My Assets", never the user's original.
            if (hit && path.resolve(hit.path).indexOf(path.resolve(DIR.user)) === 0) { try { fs.unlinkSync(hit.path); } catch (e) {} }
            save();
            return Promise.resolve({ ok: true });
        },

        /* premiere */
        status: function () { return jsx("sunStatus"); },
        adjustmentLayer: function (mode) {
            var have = fs.existsSync(ADJ_SAVED) ? ADJ_SAVED : fs.existsSync(ADJ_SHIPPED) ? ADJ_SHIPPED : "";
            return jsx("sunAdjustmentLayer", mode, have, have ? "" : ADJ_SAVED);
        },
        nest: function () { return jsx("sunNest", ""); },
        unnest: function () { return jsx("sunUnnest"); },
        clipOp: function (op) { return jsx("sunClipOp", op); },
        applyMotion: function (data) { return jsx("sunApplyMotion", JSON.stringify(data)); },
        clearMotion: function () { return jsx("sunClearMotion"); },
        transition: function (data) { return jsx("sunTransition", JSON.stringify(data)); },
        easeKeys: function (samples) { return jsx("sunEaseKeys", JSON.stringify({ samples: samples })); },
        mogrtParams: function () { return jsx("sunGetMogrtParams"); },
        setMogrtParam: function (index, value) { return jsx("sunSetMogrtParam", index, JSON.stringify(value)); },

        /* text */
        fonts: fonts,
        installFonts: installFonts,
        captionsStatus: captionsStatus,
        setupCaptions: setupCaptions,
        transcribe: transcribe,
        cancelSetup: function () { if (jobs.setup) { try { jobs.setup.kill(); } catch (e) {} } },
        cancelTranscribe: function () { if (jobs.captions) { try { jobs.captions.kill(); } catch (e) {} } },
        saveSRT: saveSRT,
        importCaptions: function (file, start) { return jsx("sunImportCaptions", file, Number(start) || 0); },
        /** Pick a logo image and return it as a data URL (keeps the canvas untainted for renders). */
        pickLogo: function () {
            var f = pick(false, false, "Choose your logo", ["png", "jpg", "jpeg", "webp", "svg"]);
            if (!f) return Promise.resolve(null);
            try {
                var st = fs.statSync(f[0]);
                if (st.size > 3 * 1024 * 1024) return Promise.resolve({ error: "That image is over 3 MB. Use a smaller PNG." });
                var ext = path.extname(f[0]).slice(1).toLowerCase(), mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : "image/" + ext;
                return Promise.resolve({ src: "data:" + mime + ";base64," + fs.readFileSync(f[0]).toString("base64"), name: path.basename(f[0]) });
            } catch (e) { return Promise.resolve({ error: e.message }); }
        },
        createEncoder: createEncoder,
        newRenderPath: function (name) {
            var stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(2, 14);
            return path.join(DIR.renders, "SUN Text - " + safeName(name).slice(0, 40) + " " + stamp + ".mov");
        },
        saveTextSpec: function (file, spec) { try { fs.writeFileSync(file + ".sun.json", JSON.stringify(spec)); } catch (e) {} },
        loadTextSpec: function (file) { try { return JSON.parse(fs.readFileSync(file + ".sun.json", "utf8")); } catch (e) { return null; } },
        placeClip: function (file, o) { return jsx("sunPlace", file, JSON.stringify(Object.assign({ kind: "video", bin: "Text" }, o || {}))); },
        selectedMedia: function () { return jsx("sunSelectedMedia"); },
        replaceMedia: function (oldPath, newPath) { return jsx("sunReplaceMedia", oldPath, newPath); },
        textPresets: function () { return state.textPresets; },
        saveTextPreset: function (name, spec) {
            state.textPresets = state.textPresets.filter(function (p) { return p.name !== name; });
            state.textPresets.unshift({ name: name, cat: "My Styles", spec: spec, custom: true });
            save();
            return state.textPresets;
        },
        deleteTextPreset: function (name) { state.textPresets = state.textPresets.filter(function (p) { return p.name !== name; }); save(); return state.textPresets; },
        curves: function () { return state.curves; },
        saveCurve: function (name, p) { state.curves = state.curves.filter(function (c) { return c.name !== name; }); state.curves.unshift({ name: name, p: p }); save(); return state.curves; },
        deleteCurve: function (name) { state.curves = state.curves.filter(function (c) { return c.name !== name; }); save(); return state.curves; },

        /* guides */
        saveGuide: function (dataUrl, name) {
            var file = path.join(DIR.guides, safeName(name) + ".png");
            fs.writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
            return file;
        },
        guideApply: function (file, replace, opacity) { return jsx("sunGuideApply", file, !!replace, Number(opacity)); },
        guideList: function () { return jsx("sunGuideList"); },
        guideRemove: function () { return jsx("sunGuideRemove"); },
        guideToggle: function () { return jsx("sunGuideToggle"); },

        /* downloads */
        chooseFolder: function (title) { var d = pick(false, true, title || "Choose a folder"); return d ? d[0] : null; },
        download: download,
        cancelDownload: function (id) { if (jobs[id]) { try { jobs[id].kill(); } catch (e) {} } },
        importFiles: function (files) { return jsx("sunImport", JSON.stringify(files), "Downloads"); },
        placeFile: function (file) {
            var kind = kindOf(file);
            var o = kind === "audio" ? { kind: "audio" } : kind === "image" ? { kind: "video", dur: 5, fit: "fit", bin: "Downloads" } : { kind: "av", bin: "Downloads" };
            return jsx("sunPlace", file, JSON.stringify(o));
        },
        reveal: function (target) {
            try {
                if (process.platform === "win32") cp.spawn("explorer.exe", fs.existsSync(target) && fs.statSync(target).isFile() ? ["/select,", target] : [target], { detached: true });
                else cp.spawn("open", [fs.existsSync(target) && fs.statSync(target).isFile() ? "-R" : "", target].filter(Boolean), { detached: true });
            } catch (e) {}
        },
        toolsReady: function () {
            return { ffmpeg: fs.existsSync(path.join(BIN, "ffmpeg" + EXE)), ytdlp: fs.existsSync(path.join(BIN, "yt-dlp" + EXE)) };
        },

        /* preferences */
        pref: function (key, fallback) { return state.prefs[key] === undefined ? fallback : state.prefs[key]; },
        setPref: function (key, value) { state.prefs[key] = value; save(); },
    };

    console.log("[SUN] host bridge ready. Library:", DIR.library);
})();
