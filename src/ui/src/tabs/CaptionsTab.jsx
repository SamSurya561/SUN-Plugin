import React, { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Plus, FileText, Subtitles as Captions, Download, Square as Stop, Play, Pause, RotateCcw, ShieldCheck, Upload, Type, Trash2, X, RefreshCw, Pencil, Crosshair } from "lucide-react";
import { host } from "../host";
import { CAPTION_LANGS, DEFAULT_CAPTION_OPTS, captionsFromLines, chunkWords, cleanWords, parseSubtitles, parseTime, renderCaptionFrame, renumber, toSRT, withText, withTimes } from "../engine/captions";
import { TEXT_PRESETS } from "../engine/textPresets";
import { DEFAULT_TEXT, normalizeSpec } from "../engine/text";
import { loadBundledFonts } from "../engine/fonts";
import { liveCaptionParams } from "../engine/live";
import { hasTamil, toTanglish } from "../engine/tanglish";
import { Btn, Card, Seg, Select, Slider, Toggle, cx, set, useAnimation, useRun, useToast } from "../ui";
import { paintBackdrop, presetThumb, useBox, useWide } from "./TextTab";
import StyleControls, { useFontGroups } from "../components/StyleControls";
import ModelManager from "../components/ModelManager";
import { findModel, fmtSize } from "../engine/speechModels";

const STYLE_CATS = ["Captions", "Minimal", "Neon", "Y2K", "Classic"];
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;

/** A time field that accepts 1:02.5 or 62.5 and commits on Enter or leaving the field. */
function TimeInput({ value, onCommit, label }) {
  const [txt, setTxt] = useState(fmt(value));
  useEffect(() => { setTxt(fmt(value)); }, [value]);
  const commit = () => { const t = parseTime(txt); if (Number.isFinite(t)) onCommit(t); else setTxt(fmt(value)); };
  return <input className="input tc-in" value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setTxt(fmt(value)); e.currentTarget.blur(); } }} aria-label={label} />;
}

export default function CaptionsTab({ seq }) {
  const run = useRun();
  const toast = useToast();
  const wide = useWide();
  const { fontGroups, fontCats } = useFontGroups();
  const [status, setStatus] = useState(() => host.captionsStatus());
  // the model is remembered per Premiere project, with the last choice as the default for new projects
  const [project, setProject] = useState("");
  const [byProject, setByProject] = useState(() => host.pref("capModelByProject", {}));
  const [defaultModel, setDefaultModel] = useState(() => host.pref("capModel", "small"));
  const model = (project && byProject[project]) || defaultModel;
  const setModel = (id) => { setDefaultModel(id); if (project) setByProject((m) => ({ ...m, [project]: id })); };
  const [manage, setManage] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [lang, setLang] = useState(() => host.pref("capLang", "auto"));
  const [translate, setTranslate] = useState(false);
  const [progress, setProgress] = useState(null);   // { pct, label, kind: "setup"|"listen"|"render" }
  const [result, setResult] = useState(() => host.pref("capLast", null)); // transcript: { words, source }
  const [opts, setOpts] = useState(() => ({ ...DEFAULT_CAPTION_OPTS, ...host.pref("capOpts", {}) }));
  const [styleName, setStyleName] = useState(() => host.pref("capStyle", "Karaoke Glow"));
  const [capSpec, setCapSpec] = useState(() => { const s = host.pref("capSpec", null); return s ? normalizeSpec(s) : null; });
  const [view, setView] = useState("styles");
  // the caption list being edited: { chunks, origin: "transcript"|"srt"|"manual", start, name, edited }
  const [doc, setDoc] = useState(() => host.pref("capDoc", null));
  const [script, setScript] = useState(() => host.pref("capScript", "tanglish"));   // Tamil speech: "tanglish" or "tamil"
  const [outMode, setOutMode] = useState(() => host.pref("capOut", "render"));       // "render" | "live"
  const [typing, setTyping] = useState(null);         // text of the "type or paste" box, null when closed
  const [perWord, setPerWord] = useState(0.38);
  const [editing, setEditing] = useState(null);       // { path, name } rendered captions clip being updated
  const [picked, setPicked] = useState(null);         // SUN captions clip selected on the timeline
  const [playing, setPlaying] = useState(true);
  const [fontGen, setFontGen] = useState(0);
  const canvas = useRef(null), stageRef = useRef(null), seekTo = useRef(null), clock = useRef(0), scrub = useRef(null), cancel = useRef(false), buf = useRef(null);
  const stageBox = useBox(stageRef);

  useEffect(() => { loadBundledFonts().then(() => setFontGen((g) => g + 1)); }, []);
  useEffect(() => { host.setPref("capModel", defaultModel); host.setPref("capModelByProject", byProject); host.setPref("capLang", lang); }, [defaultModel, byProject, lang]);
  useEffect(() => { let on = true; host.status().then((r) => { if (on && r && r.ok) setProject(r.project || ""); }).catch(() => {}); return () => { on = false; }; }, []);
  useEffect(() => { host.setPref("capOpts", opts); }, [opts]);
  useEffect(() => { host.setPref("capStyle", styleName); }, [styleName]);
  useEffect(() => { host.setPref("capScript", script); }, [script]);
  useEffect(() => { host.setPref("capLast", result); }, [result]);
  useEffect(() => { host.setPref("capOut", outMode); }, [outMode]);
  useEffect(() => { const t = setTimeout(() => host.setPref("capDoc", doc), 300); return () => clearTimeout(t); }, [doc]);
  useEffect(() => { const t = setTimeout(() => host.setPref("capSpec", capSpec), 300); return () => clearTimeout(t); }, [capSpec]);

  const isCloud = /^cloud:/.test(model);
  const usable = (id) => (/^cloud:/.test(id) ? !!status.cloud[id.slice(6)] : status.engine && status.models.includes(id));
  const ready = usable(model);
  const choices = [
    ...status.installed.map((m) => { const d = findModel(m.id); return [m.id, d ? d.name + " · " + d.variant : m.id]; }),
    ...Object.keys(status.cloud).map((k) => { const d = findModel("cloud:" + k); return ["cloud:" + k, (d ? d.name : k) + " (cloud)"]; }),
  ];
  const custom = host.textPresets();
  const styles = useMemo(() => [
    { name: "Current text design", cat: "Mine", spec: host.pref("textSpec", DEFAULT_TEXT), current: true },
    ...custom.map((p) => ({ ...p, cat: "Mine" })),
    ...TEXT_PRESETS.filter((p) => STYLE_CATS.includes(p.cat)),
  ], [custom.length]);
  const style = styles.find((s) => s.name === styleName) || styles.find((s) => s.name === "Karaoke Glow") || styles[1];
  // the design used for the captions: the picked style, plus any changes made here
  const spec = capSpec || normalizeSpec(style.spec);
  const up = (path, v) => setCapSpec((s) => set(s || normalizeSpec(style.spec), path, v));
  const pickStyle = (p) => { setStyleName(p.name); setCapSpec(normalizeSpec(p.spec)); };

  const rawWords = useMemo(() => cleanWords(result ? result.words : []), [result]);
  const isTamil = useMemo(() => rawWords.some((w) => hasTamil(w.w)), [rawWords]);
  // Tamil speech comes back in Tamil script; Tanglish writes it in English letters
  const words = useMemo(() => (isTamil && script === "tanglish" ? rawWords.map((w) => ({ ...w, w: toTanglish(w.w) })) : rawWords), [rawWords, isTamil, script]);

  // A transcript is split into captions by the layout settings, until you edit a caption.
  // A new transcript always starts a new caption list; an imported or typed list is kept.
  const [resplit, setResplit] = useState(0);
  const lastResult = useRef(result);
  useEffect(() => {
    if (!result) return;
    const fresh = lastResult.current !== result;
    lastResult.current = result;
    setDoc((d) => {
      if (!fresh && d && (d.origin !== "transcript" || d.edited)) return d;
      return { origin: "transcript", chunks: chunkWords(words, opts), start: result.source ? result.source.start : 0, name: result.source ? result.source.name : "clip", edited: false };
    });
  }, [result, words, opts.words, opts.maxChars, opts.gapBreak, resplit]); // eslint-disable-line react-hooks/exhaustive-deps

  const chunks = doc ? doc.chunks : [];
  const fromSpeech = doc && doc.origin === "transcript";
  const src = fromSpeech && result ? result.source : null;
  const W = (src && src.width) || (seq ? seq.width : 1080), H = (src && src.height) || (seq ? seq.height : 1920);
  const lastEnd = chunks.length ? Math.max(...chunks.map((c) => c.e)) + 0.3 : 6;
  const firstStart = fromSpeech || !chunks.length ? 0 : Math.max(0, Math.min(...chunks.map((c) => c.s)) - 0.05);
  const total = src ? Math.max(src.duration, lastEnd) : lastEnd;

  /* ── editing the caption list ── */
  const edit = (fn) => setDoc((d) => (d ? { ...d, chunks: renumber(fn(d.chunks)), edited: true } : d));
  const setText = (id, text) => edit((cs) => cs.map((c) => (c.id === id ? withText(c, text) : c)));
  const setTimes = (id, s, e) => edit((cs) => cs.map((c) => (c.id === id ? withTimes(c, s, e) : c)));
  const remove = (id) => edit((cs) => cs.filter((c) => c.id !== id));
  const insertAfter = (id) => edit((cs) => {
    const i = cs.findIndex((c) => c.id === id), c = cs[i], next = cs[i + 1];
    const s = c ? c.e + 0.05 : 0, e = next ? Math.max(s + 0.3, Math.min(s + 1.5, next.s - 0.05)) : s + 1.5;
    return [...cs, withText({ id: -1, s, e, words: [], text: "" }, "new caption")];
  });
  const newDoc = (cs, origin, name, start = 0) => { setDoc({ origin, chunks: cs, start, name, edited: origin !== "transcript" }); setEditing(null); clock.current = cs.length ? cs[0].s : 0; seekTo.current = clock.current; };

  const importSrt = async () => {
    const r = await host.pickSubtitles();
    if (!r) return;
    if (r.error) { toast(r.error, "bad"); return; }
    const cs = parseSubtitles(r.text);
    if (!cs.length) { toast("No captions found in " + r.name + ". Use a .srt or .vtt file.", "bad"); return; }
    newDoc(cs, "srt", r.name.replace(/\.[^.]+$/, ""), 0);
    toast(`Imported ${cs.length} captions from ${r.name}`);
  };
  const createTyped = () => {
    const cs = captionsFromLines(typing, { perWord });
    if (!cs.length) { toast("Type at least one line.", "bad"); return; }
    newDoc(cs, "manual", "Captions", seq ? seq.playhead || 0 : 0);
    setTyping(null);
    toast(`Made ${cs.length} captions. Adjust any timing below.`);
  };

  const size = useMemo(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const maxW = Math.max(160, (stageBox.w || 420) - 20), maxH = Math.max(160, (stageBox.h || 250) - 20);
    const k = Math.min(maxW / W, maxH / H);
    return { w: Math.max(2, Math.round(W * k * dpr)), h: Math.max(2, Math.round(H * k * dpr)), cssW: Math.round(W * k), cssH: Math.round(H * k) };
  }, [W, H, stageBox.w, stageBox.h]);

  // preview clock: plays through the captions; clicking a caption seeks
  useAnimation((t) => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    const span = Math.max(1, total - firstStart);
    if (seekTo.current !== null) { clock.current = seekTo.current; seekTo.current = null; }
    else if (t !== null) clock.current = firstStart + ((clock.current - firstStart + 1 / 60) % span + span) % span;
    if (!buf.current) buf.current = document.createElement("canvas");
    const off = buf.current;
    if (off.width !== c.width || off.height !== c.height) { off.width = c.width; off.height = c.height; }
    const octx = off.getContext("2d");
    if (chunks.length) renderCaptionFrame(octx, chunks, spec, opts, clock.current, c.width, c.height);
    else renderCaptionFrame(octx, [{ id: 0, s: 0, e: 99, words: [{ w: "your", s: 0, e: 0.4 }, { w: "captions", s: 0.4, e: 0.9 }, { w: "here", s: 0.9, e: 99 }], text: "your captions here" }], spec, opts, (t || 1) % 3, c.width, c.height);
    paintBackdrop(ctx, c.width, c.height, "scene");
    ctx.drawImage(off, 0, 0);
    if (scrub.current) scrub.current.style.width = ((clock.current - firstStart) / span) * 100 + "%";
  }, [chunks, spec, opts, size.w, size.h, fontGen, total, firstStart], playing);

  /* ── speech engine ── */
  const refresh = () => setStatus(host.captionsStatus());
  const download = (m) => {
    setBusyId(m.id);
    setProgress({ pct: 0, label: "Starting…", kind: "setup" });
    host.setupCaptions(m.id, (ev) => {
      if (ev.type === "progress") setProgress({ pct: ev.pct, label: ev.label, kind: "setup" });
      else if (ev.type === "done") { setProgress(null); setBusyId(null); refresh(); setModel(m.id); toast(m.name + " (" + m.variant + ") is ready and in use"); }
      else { setProgress(null); setBusyId(null); refresh(); toast(ev.message, "bad"); }
    }, m.mb);
  };
  const removeModel = (m) => {
    const r = host.deleteModel(m.id);
    if (r && r.ok) {
      toast("Deleted " + m.id + " (" + fmtSize(m.mb) + " freed)");
      if (model === m.id) { const next = choices.find(([id]) => id !== m.id); setModel(next ? next[0] : "small"); }
    } else toast((r && r.error) || "Could not delete", "bad");
    refresh();
  };
  // key === null: keep the saved key and only change the model name
  const saveKey = (provider, key, mdl) => {
    if (key === null) {
      const r = host.setCloudKey(provider, "__keep__", mdl);
      if (!r || !r.ok) toast((r && r.error) || "Could not save", "bad"); else toast("Model saved");
    } else {
      host.setCloudKey(provider, key, mdl);
      if (key === "") { toast("Key removed"); if (model === "cloud:" + provider) setModel("small"); }
      else { toast("Key saved"); setModel("cloud:" + provider); }
    }
    refresh();
  };

  const listen = async () => {
    if (!seq) { toast("Open a sequence in Premiere first.", "bad"); return; }
    setProgress({ pct: 0, label: "Reading the selected clip…", kind: "listen" });
    const r = await run(host.transcribe({ model, lang, translate: translate && !isCloud }, (ev) => setProgress({ pct: ev.pct, label: ev.label, kind: "listen" })), (res) => `Transcribed ${res.words.length} words`);
    setProgress(null);
    if (r && r.ok) { setEditing(null); setDoc(null); setResult({ words: r.words, source: r.source }); clock.current = 0; }
  };

  /* ── rendered captions clip ── */
  const captionDoc = () => ({ kind: "captions", doc, spec, opts, styleName });
  async function renderFile() {
    await loadBundledFonts();
    const fps = Math.min(60, (src && src.fps) || (seq && seq.fps) || 30);
    const len = Math.max(0.5, total - firstStart), frames = Math.max(2, Math.round(len * fps));
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    const blank = new Uint8ClampedArray(W * H * 4);
    const file = host.newRenderPath("Captions - " + String(doc.name || "clip").replace(/\.[^.]+$/, ""));
    const enc = host.createEncoder({ width: W, height: H, fps, frames, file });
    cancel.current = false;
    setProgress({ pct: 0, label: "Rendering captions…", kind: "render" });
    try {
      for (let f = 0; f < frames; f++) {
        if (cancel.current) { enc.abort(); return null; }
        const drew = renderCaptionFrame(ctx, chunks, spec, opts, firstStart + f / fps, W, H);
        await enc.write(drew ? ctx.getImageData(0, 0, W, H).data : blank);
        if (f % 5 === 0) { setProgress({ pct: (f / frames) * 100, label: `Rendering frame ${f + 1} of ${frames}`, kind: "render" }); await new Promise((r) => setTimeout(r, 0)); }
      }
      setProgress({ pct: 100, label: "Finishing…", kind: "render" });
      await enc.finish();
      host.saveTextSpec(file, captionDoc());
      return { file, len };
    } catch (e) { enc.abort(); throw e; }
  }

  const addCaptions = async () => {
    if (!seq) { toast("Open a sequence in Premiere first.", "bad"); return; }
    if (!chunks.length) return;
    if (outMode === "live") {
      await loadBundledFonts();
      const list = liveCaptionParams(spec, chunks, opts, W, H);
      setProgress({ pct: 50, label: `Placing ${list.length} live captions…`, kind: "live" });
      await run(host.placeLiveText(list, { offset: doc.start || 0 }), (r) => `${r.placed} live captions added on ${r.track}. Select one and edit it in the Properties panel.` + (r.failed ? ` ${r.failed} could not be placed.` : ""));
      setProgress(null);
      return;
    }
    try {
      const out = await renderFile();
      if (out) await run(host.placeClip(out.file, { dur: out.len, w: W, h: H, start: (doc.start || 0) + firstStart, name: "SUN Captions" }), (r) => `Captions added on ${r.track}` + (fromSpeech ? ", lined up with the clip" : ""));
    } catch (e) { toast(e.message, "bad"); }
    setProgress(null);
  };
  const updateCaptions = async () => {
    if (!editing) return;
    try {
      const out = await renderFile();
      if (out) {
        const r = await run(host.replaceMedia(editing.path, out.file, out.len), "Captions clip updated on the timeline");
        if (r && r.ok) { setEditing({ ...editing, path: out.file }); setPicked(null); }
      }
    } catch (e) { toast(e.message, "bad"); }
    setProgress(null);
  };
  const loadClip = (path, name, saved) => {
    if (!saved || saved.kind !== "captions" || !saved.doc) { toast("Select a captions clip made with SUN, then try again.", "bad"); return; }
    setDoc({ ...saved.doc, edited: true });
    if (saved.opts) setOpts((o) => ({ ...o, ...saved.opts }));
    if (saved.spec) setCapSpec(normalizeSpec(saved.spec));
    if (saved.styleName) setStyleName(saved.styleName);
    setEditing({ path, name }); setPicked(null);
    seekTo.current = saved.doc.chunks && saved.doc.chunks.length ? saved.doc.chunks[0].s : 0;
    toast("Loaded the captions clip. Edit it, then press Update clip.");
  };
  const loadSelected = async () => {
    if (picked) { loadClip(picked.path, picked.name, picked.saved); return; }
    const r = await host.selectedMedia();
    loadClip(r && r.path, r && r.name, r && r.ok && r.path ? host.loadTextSpec(r.path) : null);
  };
  // watch the timeline selection for a SUN captions clip
  useEffect(() => {
    if (progress) return undefined;
    let on = true, last = "";
    const poll = async () => {
      let r = null;
      try { r = await host.selectedMedia(); } catch (e) { /* Premiere busy */ }
      if (!on) return;
      const path = r && r.ok && r.path ? r.path : "";
      if (path === last) return;
      last = path;
      const saved = path ? host.loadTextSpec(path) : null;
      setPicked(saved && saved.kind === "captions" && saved.doc ? { path, name: r.name || "captions clip", saved } : null);
    };
    poll();
    const tm = setInterval(poll, 1500);
    return () => { on = false; clearInterval(tm); };
  }, [!!progress]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportSrt = (native) => {
    if (!chunks.length) return;
    const offset = native ? doc.start || 0 : 0;
    const file = host.saveSRT(toSRT(chunks, opts, offset), "Captions - " + String(doc.name || "clip").replace(/\.[^.]+$/, ""));
    if (native) run(host.importCaptions(file, 0), "Native caption track added. Style it in Premiere's Properties panel.");
    else { toast("Saved " + file.split(/[\\/]/).pop()); if (host.reveal) host.reveal(file); }
  };

  const upOpt = (k, v) => setOpts((o) => ({ ...o, [k]: v }));
  const active = chunks.find((c) => clock.current >= c.s && clock.current < c.e);

  const stage = (
    <div className="stage" ref={stageRef}>
      <canvas ref={canvas} width={size.w} height={size.h} style={{ width: size.cssW, height: size.cssH }} aria-label="Caption preview" />
      <div className="tools">
        <button type="button" aria-label="Restart preview" onClick={() => { seekTo.current = firstStart; }}><RotateCcw size={13} /></button>
        <button type="button" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>
      </div>
      <span className="tag">{doc ? `${doc.name || "Captions"} · ${chunks.length} captions${editing ? " · editing clip" : ""}` : "Preview"}</span>
      <div className="scrub"><i ref={scrub} /></div>
    </div>
  );

  const cur = findModel(model);
  const projectName = project.replace(/\.prproj$/i, "");
  const engineCard = manage ? (
    <ModelManager status={status} current={model} busyId={busyId}
      onUse={(id) => { setModel(id); const d = findModel(id); toast("Now using " + (d ? d.name : id) + (projectName ? " for " + projectName : "")); }}
      onDownload={download} onDelete={removeModel} onSaveKey={saveKey} onClose={() => setManage(false)} />
  ) : choices.length ? (
    <Card title="Transcribe speech" right={ready ? <span className="pill ok"><ShieldCheck size={12} /> Ready</span> : <span className="pill">Not on this PC</span>}>
      <div className="field">
        <span className="lbl">Model{projectName ? " for " + projectName : ""}</span>
        <Select value={model} onChange={setModel} aria-label="Speech model"
          options={choices.some(([id]) => id === model) ? choices : [[model, (cur ? cur.name + (cur.variant ? " · " + cur.variant : "") : model) + " (not on this PC)"], ...choices]} />
      </div>
      {cur && <p className="hint">{cur.good[0]}. {cur.bad[0]}.</p>}
      {!ready && cur && cur.kind === "local" && <Btn kind="primary" icon={Download} disabled={!!busyId} onClick={() => download(cur)}>Download {fmtSize(cur.mb)}</Btn>}
      <Select value={lang} onChange={setLang} options={CAPTION_LANGS} aria-label="Spoken language" />
      {!isCloud && <Toggle label="Translate to English" checked={translate} onChange={setTranslate} />}
      {ready && <Btn kind={chunks.length ? undefined : "primary"} icon={Mic} disabled={!!progress} onClick={listen}>{result ? "Transcribe selected clip again" : "Transcribe selected clip"}</Btn>}
      <Btn size="sm" kind="ghost" onClick={() => setManage(true)}>Manage models · {status.installed.length} on PC{Object.keys(status.cloud).length ? " · " + Object.keys(status.cloud).length + " cloud" : ""}</Btn>
    </Card>
  ) : (
    <Card title="Transcribe speech"><p className="hint">Download a speech model once to make captions from what is said in a clip. It runs on this PC.</p><Btn icon={Mic} onClick={() => setManage(true)}>Choose a speech model</Btn></Card>
  );

  const sourcesCard = typing !== null ? (
    <Card title="Type or paste captions" right={<Btn size="sm" kind="ghost" icon={X} aria-label="Close" onClick={() => setTyping(null)} />}>
      <textarea className="input" rows={6} autoFocus value={typing} onChange={(e) => setTyping(e.target.value)} placeholder={"One caption per line\nLike this\nAnd this one"} aria-label="Captions, one per line" spellCheck={false} />
      <Slider label="Seconds per word" min={0.2} max={1} step={0.02} value={perWord} onChange={setPerWord} unit="seconds" />
      <p className="hint">Each line becomes a caption, timed by its length from the playhead. Fix any timing in the list afterwards. Wrap words in *stars* to make them accent words.</p>
      <Btn kind="primary" icon={Plus} onClick={createTyped} disabled={!typing.trim()}>Create captions</Btn>
    </Card>
  ) : (
    <Card title={doc ? "Start over" : "Make captions"}>
      <div className="row">
        <Btn className="grow" icon={Upload} onClick={importSrt} title="Open a .srt or .vtt subtitle file">Import SRT</Btn>
        <Btn className="grow" icon={Type} onClick={() => setTyping("")} title="Type or paste the captions yourself">Type captions</Btn>
      </div>
      {!doc && <p className="hint">Transcribe the speech, import subtitles, or type your own. Then style, fix and time them before they go on the timeline.</p>}
    </Card>
  );

  const body = (
    <>
      {picked && (!editing || picked.path !== editing.path) && (
        <div className="picked">
          <Pencil size={14} />
          <span className="grow"><b>{picked.name}</b> is selected on the timeline</span>
          <Btn size="sm" kind="primary" onClick={() => loadClip(picked.path, picked.name, picked.saved)}>Edit these captions</Btn>
        </div>
      )}
      {!doc && (choices.length ? <>{engineCard}{sourcesCard}</> : <>{sourcesCard}{engineCard}</>)}

      {doc && (
        <>
          <Seg value={view} onChange={setView} options={[["styles", "Style"], ["text", "Font"], ["look", "Look"], ["animate", "Animate"], ["layout", "Layout"]]} />
          {view === "styles" && (
            <Card title="Style" right={capSpec && JSON.stringify(capSpec) !== JSON.stringify(normalizeSpec(style.spec)) ? <Btn size="sm" kind="ghost" onClick={() => setCapSpec(null)}>Reset changes</Btn> : null}>
              <div className="cap-styles"><div className="presets">
                {styles.map((p, i) => (
                  <button key={p.name} type="button" className={cx("preset", style.name === p.name && "on")} style={{ animationDelay: Math.min(i, 12) * 20 + "ms" }} onClick={() => pickStyle(p)}>
                    <div className="pv">{fontGen > 0 ? <img src={presetThumb(p.current ? { ...p, custom: true, name: "__current" + JSON.stringify(p.spec).length } : p, fontGen)} alt="" /> : <span className="skel" />}</div>
                    <div className="meta"><span>{p.name}</span></div>
                  </button>
                ))}
              </div></div>
              <p className="hint">Pick a look, then change the font, colours and animation in the other tabs above.</p>
            </Card>
          )}
          {(view === "text" || view === "look" || view === "animate") && <StyleControls caption view={view} spec={spec} up={up} fontGroups={fontGroups} fontCats={fontCats} />}
          {view === "layout" && (
            <Card title="Layout">
              {fromSpeech && <Slider label="Words per caption" min={1} max={8} value={opts.words} onChange={(v) => upOpt("words", v)} />}
              {fromSpeech && <Slider label="Max characters" min={8} max={60} value={opts.maxChars} onChange={(v) => upOpt("maxChars", v)} />}
              {fromSpeech && doc.edited && <p className="hint">You have edited the captions, so changing the split no longer re-splits them. <button type="button" className="link" onClick={() => { setDoc((d) => ({ ...d, edited: false })); setResplit((n) => n + 1); }}>Re-split from the speech</button> (drops your edits).</p>}
              <Slider label="Position Y" min={0.1} max={0.95} step={0.005} value={opts.y} onChange={(v) => upOpt("y", v)} />
              <Seg value={opts.textCase} onChange={(v) => upOpt("textCase", v)} options={[["asis", "As written"], ["upper", "UPPER"], ["lower", "lower"]]} />
              <div className="row">
                <Toggle label="Highlight spoken word" checked={opts.highlight} onChange={(v) => upOpt("highlight", v)} />
                <Toggle label="No punctuation" checked={opts.stripPunct} onChange={(v) => upOpt("stripPunct", v)} />
              </div>
              {!fromSpeech && (
                <div className="row">
                  <span className="lbl grow">Starts on the timeline at {fmt(doc.start || 0)}</span>
                  {seq && <Btn size="sm" icon={Crosshair} onClick={() => setDoc((d) => ({ ...d, start: seq.playhead || 0 }))} title="Start the captions at the playhead">Use playhead</Btn>}
                  {doc.start ? <Btn size="sm" kind="ghost" onClick={() => setDoc((d) => ({ ...d, start: 0 }))}>Reset</Btn> : null}
                </div>
              )}
            </Card>
          )}
          {isTamil && fromSpeech && (
            <Card title="Tamil captions">
              <Seg value={script} onChange={(v) => { setScript(v); setDoc((d) => (d ? { ...d, edited: false } : d)); setResplit((n) => n + 1); }} options={[["tanglish", "Tanglish  ·  vanakkam"], ["tamil", "Tamil  ·  வணக்கம்"]]} />
              <p className="hint">Tanglish writes the Tamil you speak in English letters, the way it is typed on phones. Switching re-splits the captions.</p>
            </Card>
          )}
          <Card title={`Captions · ${chunks.length}`} right={<Btn size="sm" kind="ghost" icon={Plus} onClick={() => insertAfter(chunks.length ? chunks[chunks.length - 1].id : -1)}>Add</Btn>}>
            <div className="transcript">
              {chunks.map((c) => (
                <div key={c.id} className={cx("line", active && active.id === c.id && "on")}>
                  <button type="button" className="tc" onClick={() => { seekTo.current = c.s; }} title="Preview from here" aria-label={"Preview from " + fmt(c.s)}><Play size={10} /></button>
                  <TimeInput value={c.s} onCommit={(t) => setTimes(c.id, t, Math.max(t + 0.1, c.e + (t - c.s)))} label={"Start of caption " + (c.id + 1)} />
                  <input className="input" value={c.text} onChange={(e) => setText(c.id, e.target.value)} onFocus={() => { seekTo.current = c.s; }} aria-label={"Caption " + (c.id + 1)} />
                  <TimeInput value={c.e} onCommit={(t) => setTimes(c.id, c.s, t)} label={"End of caption " + (c.id + 1)} />
                  <button type="button" className="ic" onClick={() => insertAfter(c.id)} title="Add a caption after this one" aria-label={"Add after caption " + (c.id + 1)}><Plus size={12} /></button>
                  <button type="button" className="ic danger" onClick={() => remove(c.id)} title="Delete this caption" aria-label={"Delete caption " + (c.id + 1)}><Trash2 size={12} /></button>
                </div>
              ))}
              {!chunks.length && <p className="hint">No captions yet. Press Add.</p>}
            </div>
            <p className="hint">Type over any caption: the preview and the timeline use exactly what you write. Edit the start and end times (like 1:02.5), wrap words in *stars* for accent words.</p>
          </Card>
          {sourcesCard}
          {engineCard}
        </>
      )}
    </>
  );

  const footer = progress ? (
    <div className="foot" style={{ flexDirection: "column", alignItems: "stretch" }}>
      <div className="row"><span className="grow hint">{progress.label}</span>
        {progress.kind !== "live" && <Btn size="sm" kind="ghost" icon={Stop} onClick={() => { if (progress.kind === "render") cancel.current = true; else if (progress.kind === "setup") host.cancelSetup(); else host.cancelTranscribe(); }}>Stop</Btn>}</div>
      <div className="progress"><i style={{ width: Math.max(2, progress.pct) + "%" }} /></div>
    </div>
  ) : (
    <div className="foot-wrap">
      {doc && !editing && (
        <div className="out-mode">
          <Seg value={outMode} onChange={setOutMode} options={[["render", "Rendered clip"], ["live", "Live text"]]} />
          <span className="hint">{outMode === "live" ? "One Premiere text per caption, editable in the Properties panel. No word highlight." : "One clip with every effect and the spoken-word highlight."}</span>
        </div>
      )}
      <div className="foot">
        {editing ? (
          <>
            <Btn kind="primary" size="lg" className="grow" icon={RefreshCw} disabled={!chunks.length} onClick={updateCaptions} title="Re-render and update the captions clip on the timeline">Update clip</Btn>
            <Btn size="lg" icon={Plus} disabled={!chunks.length} onClick={addCaptions} title="Keep the old clip and add these captions as a new one">Add as new</Btn>
            <Btn size="lg" kind="ghost" icon={X} onClick={() => setEditing(null)} aria-label="Stop editing the clip" title="Stop editing the clip" />
          </>
        ) : (
          <>
            <Btn kind="primary" size="lg" className="grow" icon={Plus} disabled={!chunks.length} onClick={addCaptions} title={outMode === "live" ? "Place each caption as Premiere text" : "Render the styled captions as one clip"}>Add captions</Btn>
            {outMode === "render" && <Btn size="lg" icon={Download} onClick={loadSelected} title="Load the selected SUN captions clip to change it" aria-label="Edit selected captions clip">Edit</Btn>}
          </>
        )}
        <Btn size="lg" icon={Captions} disabled={!chunks.length} onClick={() => exportSrt(true)} aria-label="Add as a native caption track" title="Add a native Premiere caption track (editable in Premiere)" />
        <Btn size="lg" icon={FileText} disabled={!chunks.length} onClick={() => exportSrt(false)} aria-label="Export SRT" title="Save an .srt subtitle file" />
      </div>
    </div>
  );

  return (
    <div className="view flush">
      <div className="tl">
        {wide && <div className="tl-side">{stage}</div>}
        <div className="tl-main">
          <div className="scroll">
            {!wide && stage}
            {body}
          </div>
          {footer}
        </div>
      </div>
    </div>
  );
}
