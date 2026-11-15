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

    /* ─────────────────────────────── fonts ─────────────────────────────── */

    function fonts() {
        if (state.fonts && state.fonts.list && Date.now() - state.fonts.at < 6 * 3600 * 1000) return Promise.resolve(state.fonts.list);
        if (process.platform !== "win32") return Promise.resolve([]);
        return new Promise(function (resolve) {
            var ps = "Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }";
            cp.execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, function (err, out) {
                if (err) return resolve((state.fonts && state.fonts.list) || []);
                var list = String(out).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
                state.fonts = { list: list, at: Date.now() };
                save();
                resolve(list);
            });
        });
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
        closed = new Promise(function (resolve, reject) {
            proc.on("error", function (e) { reject(new Error("ffmpeg could not start: " + e.message)); });
            proc.on("close", function (code) { code === 0 ? resolve(o.file) : reject(new Error("ffmpeg failed: " + (err.slice(-300) || "exit " + code))); });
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
        easeKeys: function (samples) { return jsx("sunEaseKeys", JSON.stringify({ samples: samples })); },
        mogrtParams: function () { return jsx("sunGetMogrtParams"); },
        setMogrtParam: function (index, value) { return jsx("sunSetMogrtParam", index, JSON.stringify(value)); },

        /* text */
        fonts: fonts,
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
