/**
 * The host the UI talks to. Inside Premiere this is window.sunHost from
 * cep/host-bridge.js. In a plain browser (npm run dev) a stand-in is used so
 * the whole interface, the previews and the renderer can be worked on without
 * Premiere; it answers every call but touches nothing.
 */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (o) => Promise.resolve({ ok: true, ...(o || {}) });

function createPreviewHost() {
  let fav = new Set(), user = [], presets = [], curves = [], prefs = {}, guides = [], fontsInstalled = false;
  const specs = {};
  const speech = { engine: false, installed: [], cloud: {}, downloading: null };
  const seq = { name: "Reel 01", id: "preview", width: 1080, height: 1920, fps: 30, duration: 24, playhead: 2, videoTracks: 3, audioTracks: 3, selected: 2, selectedVideo: 2 };
  let pack = null;
  const load = async () => {
    if (pack) return pack;
    try {
      const res = await fetch("/pack/pack.json");
      pack = await res.json();
    } catch (e) { pack = { version: "preview", items: [] }; }
    return pack;
  };
  const url = (p) => "/pack/" + p.split("/").map(encodeURIComponent).join("/");

  return {
    info: { preview: true, version: "dev", root: "Documents/Sun Plugin", dirs: { downloads: "Documents/Sun Plugin/Downloads" } },
    ensurePack: () => Promise.resolve({ unpacked: false }),
    library: async () => {
      const p = await load();
      const items = p.items.map((it) => ({
        ...it, path: it.file, kind: /\.(wav|mp3)$/i.test(it.file) ? "audio" : /\.(mp4|mov)$/i.test(it.file) ? "video" : /\.cube$/i.test(it.file) ? "lut" : "image",
        thumbUrl: it.thumb ? url(it.thumb) : null,
        previewUrl: it.preview ? url(it.preview) : /\.mp4$/i.test(it.file) ? url(it.file) : null,
        audioUrl: it.type === "sfx" ? url(it.file) : null,
        favorite: fav.has(it.id),
      }));
      return { version: p.version, items: items.concat(user), recent: [] };
    },
    toggleFavorite: (id) => { if (fav.has(id)) { fav.delete(id); return false; } fav.add(id); return true; },
    insert: (it) => ok({ track: it.type === "sfx" ? "A2" : "V3" }),
    addUserFiles: (cat) => { user.push({ id: "user-" + user.length, name: "My clip " + (user.length + 1), type: "user", cat: cat || "General", kind: "video", path: "", tags: [] }); return ok({ added: 1, skipped: 0 }); },
    addUserFolder: () => ok({ added: 0, skipped: 0 }),
    removeUserAsset: (id) => { user = user.filter((u) => u.id !== id); return ok(); },

    status: () => ok({ project: "Preview.prproj", sequence: seq }),
    adjustmentLayer: (mode) => ok({ created: mode === "each" ? 2 : 1, tracks: ["V3"] }),
    nest: () => ok({ name: "Nested Sequence 01", track: "V1", clips: 2 }),
    unnest: () => ok({ unnested: 1, clips: 3 }),
    clipOp: () => ok({ count: 2 }),
    applyMotion: () => ok({ clips: 2 }),
    clearMotion: () => ok({ clips: 2 }),
    transition: () => ok({ track: "V1", at: 4.2, props: 4 }),
    easeKeys: () => ok({ segments: 3 }),
    mogrtParams: () => Promise.resolve({ ok: false, error: "Select a title on the timeline." }),
    setMogrtParam: () => ok(),

    fonts: () => Promise.resolve([]),
    // auto captions stand-ins: a short fake transcript so the whole flow can be designed in the browser
    captionsStatus: () => ({ engine: speech.engine, installed: speech.installed.slice(), models: speech.installed.map((m) => m.id), cloud: { ...speech.cloud }, downloading: speech.downloading }),
    setupCaptions: (model, onEvent, mb) => {
      let p = 0;
      speech.downloading = model;
      const tm = setInterval(() => {
        p += 10;
        if (p >= 100) { clearInterval(tm); speech.engine = true; speech.downloading = null; speech.installed.push({ id: model, mb: mb || 100 }); onEvent({ type: "done" }); }
        else onEvent({ type: "progress", pct: p, label: `Downloading ${model}: ${Math.round((p / 100) * (mb || 100))} of ${mb || 100} MB` });
      }, 110);
    },
    deleteModel: (id) => { speech.installed = speech.installed.filter((m) => m.id !== id); return { ok: true }; },
    setCloudKey: (provider, key, model) => {
      if (key === "__keep__") { if (!speech.cloud[provider]) return { ok: false, error: "Add a key first." }; speech.cloud[provider].model = model || ""; }
      else if (key) speech.cloud[provider] = { model: model || "" }; else delete speech.cloud[provider];
      return { ok: true };
    },
    transcribe: async (opts, onEvent) => {
      for (let p = 0; p <= 100; p += 20) { onEvent({ type: "progress", pct: p, label: "Listening…" }); await wait(120); }
      const said = "Hey everyone welcome back to the channel. Today I am going to show you three simple tricks that will completely change the way you edit your videos. Let's get started.";
      let t = 0.4;
      const words = said.split(" ").map((w) => { const d = 0.18 + w.length * 0.035; const o = { w: " " + w, s: t, e: t + d }; t += d + (/[.]$/.test(w) ? 0.45 : 0.06); return o; });
      return { ok: true, words, source: { name: "C9691.MP4", start: 2, duration: t + 0.5, width: 1080, height: 1920, fps: 30 } };
    },
    cancelTranscribe() {},
    cancelSetup() {},
    saveSRT: (text, name) => "Documents/Sun Plugin/Captions/" + name + ".srt",
    importCaptions: () => ok(),
    pickLogo: () => new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file"; inp.accept = "image/*";
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) return resolve(null);
        const rd = new FileReader();
        rd.onload = () => resolve({ src: rd.result, name: f.name });
        rd.readAsDataURL(f);
      };
      inp.click();
    }),
    installFonts: () => wait(600).then(() => { fontsInstalled = true; return { ok: true, installed: 112, skipped: 0, families: 80 }; }),
    fontsStatus: () => ({ installed: fontsInstalled ? 112 : 0, total: 112 }),
    placeLiveText: (params) => ok({ track: "V4", placed: Array.isArray(params) ? params.length : 1 }),
    pickSubtitles: () => new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file"; inp.accept = ".srt,.vtt,.txt";
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) return resolve(null);
        const rd = new FileReader();
        rd.onload = () => resolve({ text: String(rd.result), name: f.name });
        rd.readAsText(f);
      };
      inp.click();
    }),
    createEncoder: () => ({ write: () => wait(4), finish: () => Promise.resolve("preview.mov"), abort() {} }),
    newRenderPath: (name) => "Renders/SUN Text - " + name + ".mov",
    saveTextSpec: (file, spec) => { specs[file] = spec; }, loadTextSpec: (file) => specs[file] || null,
    placeClip: () => ok({ track: "V3" }),
    selectedMedia: () => ok({ path: null }),
    replaceMedia: () => ok(),
    textPresets: () => presets,
    saveTextPreset: (name, spec) => { presets = [{ name, cat: "My Styles", spec, custom: true }, ...presets.filter((p) => p.name !== name)]; return presets; },
    deleteTextPreset: (name) => { presets = presets.filter((p) => p.name !== name); return presets; },
    curves: () => curves,
    saveCurve: (name, p) => { curves = [{ name, p }, ...curves.filter((c) => c.name !== name)]; return curves; },
    deleteCurve: (name) => { curves = curves.filter((c) => c.name !== name); return curves; },

    saveGuide: (dataUrl, name) => name + ".png",
    guideApply: (file) => { guides = [{ name: file.replace(/^SUN Guide - /, "").replace(/\.png$/, ""), track: "V4", hidden: false }]; return ok({ track: "V4", replaced: 0 }); },
    guideList: () => ok({ guides }),
    guideRemove: () => { const n = guides.length; guides = []; return ok({ removed: n }); },
    guideToggle: () => { guides = guides.map((g) => ({ ...g, hidden: !g.hidden })); return guides.length ? ok({ hidden: guides[0].hidden, count: guides.length }) : Promise.resolve({ ok: false, error: "No guides on the timeline." }); },

    chooseFolder: () => "D:/Videos/Downloads",
    download: (opts, onEvent) => {
      let pct = 0;
      const timer = setInterval(() => {
        pct += 9;
        if (pct >= 100) { clearInterval(timer); onEvent({ type: "done", files: ["D:/Videos/Downloads/Sample clip.mp4"] }); }
        else onEvent({ type: "progress", pct });
      }, 180);
      return "dl-preview";
    },
    cancelDownload() {},
    importFiles: () => ok({ imported: 1 }),
    placeFile: () => ok({ track: "V2" }),
    reveal() {},
    toolsReady: () => ({ ffmpeg: true, ytdlp: true }),
    pref: (k, d) => (prefs[k] === undefined ? d : prefs[k]),
    setPref: (k, v) => { prefs[k] = v; },
  };
}

export const host = (typeof window !== "undefined" && window.sunHost) || createPreviewHost();
export const inPremiere = !host.info.preview;
