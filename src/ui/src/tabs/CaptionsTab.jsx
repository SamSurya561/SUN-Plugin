import React, { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Plus, FileText, Subtitles as Captions, Download, Square as Stop, Play, Pause, RotateCcw, ShieldCheck } from "lucide-react";
import { host } from "../host";
import { CAPTION_LANGS, DEFAULT_CAPTION_OPTS, chunkWords, cleanWords, renderCaptionFrame, toSRT } from "../engine/captions";
import { TEXT_PRESETS } from "../engine/textPresets";
import { DEFAULT_TEXT, normalizeSpec } from "../engine/text";
import { loadBundledFonts } from "../engine/fonts";
import { hasTamil, toTanglish } from "../engine/tanglish";
import { Btn, Card, Seg, Select, Slider, Toggle, cx, useAnimation, useRun, useToast } from "../ui";
import { paintBackdrop, presetThumb, useBox, useWide } from "./TextTab";
import ModelManager from "../components/ModelManager";
import { findModel, fmtSize } from "../engine/speechModels";

const STYLE_CATS = ["Captions", "Minimal", "Neon", "Y2K", "Classic"];
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;

export default function CaptionsTab({ seq }) {
  const run = useRun();
  const toast = useToast();
  const wide = useWide();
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
  const [result, setResult] = useState(() => host.pref("capLast", null)); // { words, source }
  const [opts, setOpts] = useState(() => ({ ...DEFAULT_CAPTION_OPTS, ...host.pref("capOpts", {}) }));
  const [styleName, setStyleName] = useState(() => host.pref("capStyle", "Karaoke Glow"));
  const [edits, setEdits] = useState({});
  const [script, setScript] = useState(() => host.pref("capScript", "tanglish"));   // Tamil speech: "tanglish" or "tamil"
  const [playing, setPlaying] = useState(true);
  const [fontGen, setFontGen] = useState(0);
  const canvas = useRef(null), stageRef = useRef(null), seekTo = useRef(null), clock = useRef(0), scrub = useRef(null), cancel = useRef(false), buf = useRef(null);
  const stageBox = useBox(stageRef);

  useEffect(() => { loadBundledFonts().then(() => setFontGen((g) => g + 1)); }, []);
  useEffect(() => { host.setPref("capModel", defaultModel); host.setPref("capModelByProject", byProject); host.setPref("capLang", lang); }, [defaultModel, byProject, lang]);
  useEffect(() => { let on = true; host.status().then((r) => { if (on && r && r.ok) setProject(r.project || ""); }).catch(() => {}); return () => { on = false; }; }, []);
  useEffect(() => { host.setPref("capOpts", opts); }, [opts]);
  useEffect(() => { host.setPref("capStyle", styleName); }, [styleName]);
  useEffect(() => { host.setPref("capScript", script); setEdits({}); }, [script]);
  useEffect(() => { host.setPref("capLast", result); setEdits({}); }, [result]);
  useEffect(() => { setEdits({}); }, [opts.words, opts.maxChars, opts.gapBreak]);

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

  const rawWords = useMemo(() => cleanWords(result ? result.words : []), [result]);
  const isTamil = useMemo(() => rawWords.some((w) => hasTamil(w.w)), [rawWords]);
  // Tamil speech comes back in Tamil script; Tanglish writes it in English letters
  const words = useMemo(() => (isTamil && script === "tanglish" ? rawWords.map((w) => ({ ...w, w: toTanglish(w.w) })) : rawWords), [rawWords, isTamil, script]);
  const chunks = useMemo(() => chunkWords(words, opts).map((c) => (edits[c.id] !== undefined ? { ...c, text: edits[c.id] } : c)), [words, opts, edits]);
  const src = result && result.source;
  const W = (src && src.width) || (seq ? seq.width : 1080), H = (src && src.height) || (seq ? seq.height : 1920);
  const total = src ? src.duration : 6;

  const size = useMemo(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const maxW = Math.max(160, (stageBox.w || 420) - 20), maxH = Math.max(160, (stageBox.h || 250) - 20);
    const k = Math.min(maxW / W, maxH / H);
    return { w: Math.max(2, Math.round(W * k * dpr)), h: Math.max(2, Math.round(H * k * dpr)), cssW: Math.round(W * k), cssH: Math.round(H * k) };
  }, [W, H, stageBox.w, stageBox.h]);

  // preview clock: plays through the transcript; clicking a caption seeks
  useAnimation((t) => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (seekTo.current !== null) { clock.current = seekTo.current; seekTo.current = null; }
    else if (t !== null) clock.current = (clock.current + 1 / 60) % Math.max(1, total);
    if (!buf.current) buf.current = document.createElement("canvas");
    const off = buf.current;
    if (off.width !== c.width || off.height !== c.height) { off.width = c.width; off.height = c.height; }
    const octx = off.getContext("2d");
    if (chunks.length) renderCaptionFrame(octx, chunks, style.spec, opts, clock.current, c.width, c.height);
    else renderCaptionFrame(octx, [{ id: 0, s: 0, e: 99, words: [{ w: "your", s: 0, e: 0.4 }, { w: "captions", s: 0.4, e: 0.9 }, { w: "here", s: 0.9, e: 99 }], text: "your captions here" }], style.spec, opts, (t || 1) % 3, c.width, c.height);
    paintBackdrop(ctx, c.width, c.height, "scene");
    ctx.drawImage(off, 0, 0);
    if (scrub.current) scrub.current.style.width = (clock.current / Math.max(1, total)) * 100 + "%";
  }, [chunks, style, opts, size.w, size.h, fontGen, total], playing);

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
    const r = await run(host.transcribe({ model, lang, translate: translate && !isCloud },(ev) => setProgress({ pct: ev.pct, label: ev.label, kind: "listen" })), (res) => `Transcribed ${res.words.length} words`);
    setProgress(null);
    if (r && r.ok) { setResult({ words: r.words, source: r.source }); clock.current = 0; }
  };

  const renderTrack = async () => {
    if (!seq || !src) return;
    await loadBundledFonts();
    const fps = Math.min(60, src.fps || seq.fps || 30), frames = Math.max(2, Math.round(total * fps));
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    const blank = new Uint8ClampedArray(W * H * 4);
    const file = host.newRenderPath("Captions - " + (src.name || "clip").replace(/\.[^.]+$/, ""));
    const enc = host.createEncoder({ width: W, height: H, fps, frames, file });
    cancel.current = false;
    setProgress({ pct: 0, label: "Rendering captions…", kind: "render" });
    try {
      for (let f = 0; f < frames; f++) {
        if (cancel.current) { enc.abort(); setProgress(null); return; }
        const drew = renderCaptionFrame(ctx, chunks, style.spec, opts, f / fps, W, H);
        await enc.write(drew ? ctx.getImageData(0, 0, W, H).data : blank);
        if (f % 5 === 0) { setProgress({ pct: (f / frames) * 100, label: `Rendering frame ${f + 1} of ${frames}`, kind: "render" }); await new Promise((r) => setTimeout(r, 0)); }
      }
      setProgress({ pct: 100, label: "Finishing…", kind: "render" });
      await enc.finish();
      await run(host.placeClip(file, { dur: total, w: W, h: H, start: src.start, name: "SUN Captions" }), (r) => `Captions added on ${r.track}, lined up with the clip`);
    } catch (e) { enc.abort(); toast(e.message, "bad"); }
    setProgress(null);
  };

  const exportSrt = (native) => {
    if (!chunks.length) return;
    const file = host.saveSRT(toSRT(chunks, opts, native ? src.start : 0), "Captions - " + (src.name || "clip").replace(/\.[^.]+$/, ""));
    if (native) run(host.importCaptions(file, 0), "Native caption track added. Style it in Premiere's Properties panel.");
    else { toast("Saved " + file.split(/[\\/]/).pop()); if (host.reveal) host.reveal(file); }
  };

  const up = (k, v) => setOpts((o) => ({ ...o, [k]: v }));
  const active = chunks.find((c) => clock.current >= c.s && clock.current < c.e);

  const stage = (
    <div className="stage" ref={stageRef}>
      <canvas ref={canvas} width={size.w} height={size.h} style={{ width: size.cssW, height: size.cssH }} aria-label="Caption preview" />
      <div className="tools">
        <button type="button" aria-label="Restart preview" onClick={() => { seekTo.current = 0; }}><RotateCcw size={13} /></button>
        <button type="button" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>
      </div>
      <span className="tag">{src ? `${src.name} · ${fmt(total)}` : "Preview"}</span>
      <div className="scrub"><i ref={scrub} /></div>
    </div>
  );

  const cur = findModel(model);
  const projectName = project.replace(/\.prproj$/i, "");
  const setupCard = manage || !choices.length ? (
    <ModelManager status={status} current={model} busyId={busyId}
      onUse={(id) => { setModel(id); const d = findModel(id); toast("Now using " + (d ? d.name : id) + (projectName ? " for " + projectName : "")); }}
      onDownload={download} onDelete={removeModel} onSaveKey={saveKey} onClose={choices.length ? () => setManage(false) : null} />
  ) : (
    <Card title="Speech engine" right={ready ? <span className="pill ok"><ShieldCheck size={12} /> Ready</span> : <span className="pill">Not on this PC</span>}>
      <div className="field">
        <span className="lbl">Model{projectName ? " for " + projectName : ""}</span>
        <Select value={model} onChange={setModel} aria-label="Speech model"
          options={choices.some(([id]) => id === model) ? choices : [[model, (cur ? cur.name + (cur.variant ? " · " + cur.variant : "") : model) + " (not on this PC)"], ...choices]} />
      </div>
      {cur && <p className="hint">{cur.good[0]}. {cur.bad[0]}.</p>}
      {!ready && cur && cur.kind === "local" && <Btn kind="primary" icon={Download} disabled={!!busyId} onClick={() => download(cur)}>Download {fmtSize(cur.mb)}</Btn>}
      <Select value={lang} onChange={setLang} options={CAPTION_LANGS} aria-label="Spoken language" />
      {!isCloud && <Toggle label="Translate to English" checked={translate} onChange={setTranslate} />}
      <Btn size="sm" kind="ghost" onClick={() => setManage(true)}>Manage models · {status.installed.length} on PC{Object.keys(status.cloud).length ? " · " + Object.keys(status.cloud).length + " cloud" : ""}</Btn>
    </Card>
  );

  const body = (
    <>
      {setupCard}
      {ready && (
        <Card title="Transcribe">
          <p className="hint">Select the clip with the speech on the timeline, then press Transcribe. Captions line up with that clip.</p>
          <Btn kind={result ? undefined : "primary"} icon={Mic} disabled={!!progress} onClick={listen}>{result ? "Transcribe again" : "Transcribe selected clip"}</Btn>
        </Card>
      )}

      {result && (
        <>
          <Card title="Style">
            <div className="cap-styles"><div className="presets">
              {styles.map((p, i) => (
                <button key={p.name} type="button" className={cx("preset", style.name === p.name && "on")} style={{ animationDelay: Math.min(i, 12) * 20 + "ms" }} onClick={() => setStyleName(p.name)}>
                  <div className="pv">{fontGen > 0 ? <img src={presetThumb(p.current ? { ...p, custom: true, name: "__current" + JSON.stringify(p.spec).length } : p, fontGen)} alt="" /> : <span className="skel" />}</div>
                  <div className="meta"><span>{p.name}</span></div>
                </button>
              ))}
            </div></div>
          </Card>
          {isTamil && (
            <Card title="Tamil captions">
              <Seg value={script} onChange={setScript} options={[["tanglish", "Tanglish  ·  vanakkam"], ["tamil", "Tamil  ·  வணக்கம்"]]} />
              <p className="hint">Tanglish writes the Tamil you speak in English letters, the way it is typed on phones. Fix any spelling in the transcript below.</p>
            </Card>
          )}
          <Card title="Layout">
            <Slider label="Words per caption" min={1} max={8} value={opts.words} onChange={(v) => up("words", v)} />
            <Slider label="Max characters" min={8} max={60} value={opts.maxChars} onChange={(v) => up("maxChars", v)} />
            <Slider label="Position Y" min={0.1} max={0.95} step={0.005} value={opts.y} onChange={(v) => up("y", v)} />
            <Seg value={opts.textCase} onChange={(v) => up("textCase", v)} options={[["asis", "As spoken"], ["upper", "UPPER"], ["lower", "lower"]]} />
            <div className="row">
              <Toggle label="Highlight spoken word" checked={opts.highlight} onChange={(v) => up("highlight", v)} />
              <Toggle label="No punctuation" checked={opts.stripPunct} onChange={(v) => up("stripPunct", v)} />
            </div>
          </Card>
          <Card title={`Transcript · ${chunks.length} captions`} right={Object.keys(edits).length ? <Btn size="sm" kind="ghost" onClick={() => setEdits({})}>Undo edits</Btn> : null}>
            <div className="transcript">
              {chunks.map((c) => (
                <div key={c.id} className={cx("line", active && active.id === c.id && "on")}>
                  <button type="button" className="tc" onClick={() => { seekTo.current = c.s; }} title="Preview from here">{fmt(c.s)}</button>
                  <input className="input" value={c.text} onChange={(e) => setEdits((m) => ({ ...m, [c.id]: e.target.value }))} aria-label={"Caption at " + fmt(c.s)} />
                </div>
              ))}
            </div>
            <p className="hint">Fix any word by typing over it. Keep the same number of words to keep word-by-word timing.</p>
          </Card>
        </>
      )}
    </>
  );

  const footer = progress ? (
    <div className="foot" style={{ flexDirection: "column", alignItems: "stretch" }}>
      <div className="row"><span className="grow hint">{progress.label}</span>
        <Btn size="sm" kind="ghost" icon={Stop} onClick={() => { if (progress.kind === "render") cancel.current = true; else if (progress.kind === "setup") host.cancelSetup(); else host.cancelTranscribe(); }}>Stop</Btn></div>
      <div className="progress"><i style={{ width: Math.max(2, progress.pct) + "%" }} /></div>
    </div>
  ) : (
    <div className="foot">
      <Btn kind="primary" size="lg" className="grow" icon={Plus} disabled={!chunks.length} onClick={renderTrack} title="Render the styled captions as one clip lined up with the source clip">Add captions</Btn>
      <Btn size="lg" icon={Captions} disabled={!chunks.length} onClick={() => exportSrt(true)} title="Add a native Premiere caption track (editable in Premiere)">Native</Btn>
      <Btn size="lg" icon={FileText} disabled={!chunks.length} onClick={() => exportSrt(false)} aria-label="Export SRT" title="Save an .srt subtitle file" />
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
