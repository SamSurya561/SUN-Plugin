import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Square, Plus, RefreshCw, Save, X, AlignLeft, AlignCenter, AlignRight, Download } from "lucide-react";
import { host } from "../host";
import { ANIMS, DEFAULT_TEXT, LOOPS, SPLITS, layoutText, minDuration, normalizeSpec, renderText } from "../engine/text";
import { COMMON_FONTS, TEXT_CATEGORIES, TEXT_PRESETS } from "../engine/textPresets";
import { EaseControl } from "../components/Ease";
import { Btn, Card, Color, Pick, Seg, Select, Slider, Toggle, cx, fitSize, set, useAnimation, useRun, useToast } from "../ui";

const BGS = ["scene", "checker", "black", "white", "green"];
const thumbCache = new Map();

/** Static thumbnail of a preset, taken once its in-animation has finished. */
function presetThumb(p) {
  const key = p.name + (p.custom ? JSON.stringify(p.spec).length : "");
  if (thumbCache.has(key)) return thumbCache.get(key);
  const c = document.createElement("canvas");
  c.width = 240; c.height = 180;
  const ctx = c.getContext("2d");
  const spec = normalizeSpec({ ...p.spec, x: 0.5, y: 0.5, wrap: 5, rotation: 0, duration: 999 });
  spec.out = { ...spec.out, type: "none" };
  spec.loop = { ...spec.loop, type: "none" };
  try {
    // measure once at full size, then scale the text to fill the tile
    const L = layoutText(ctx, spec, 1080, 810);
    const fit = Math.min((1080 * 0.86) / L.block.w, (810 * 0.7) / L.block.h);
    renderText(ctx, { ...spec, size: spec.size * fit }, spec.in.dur + spec.in.stagger * 40 + 0.1, 240, 180, { normalized: true });
  } catch (e) { /* keep the empty tile */ }
  const url = c.toDataURL("image/png");
  thumbCache.set(key, url);
  return url;
}

function paintBackdrop(ctx, W, H, bg) {
  if (bg === "checker") { ctx.clearRect(0, 0, W, H); return; }
  if (bg === "black" || bg === "white" || bg === "green") { ctx.fillStyle = bg === "black" ? "#000" : bg === "white" ? "#fff" : "#00B140"; ctx.fillRect(0, 0, W, H); return; }
  // a soft stand-in for footage so shadows and outlines can be judged
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#39486b"); g.addColorStop(0.5, "#6b4a5a"); g.addColorStop(1, "#1b1c26");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const r = ctx.createRadialGradient(W * 0.3, H * 0.3, 0, W * 0.3, H * 0.3, Math.max(W, H) * 0.7);
  r.addColorStop(0, "rgba(255,210,150,0.35)"); r.addColorStop(1, "rgba(255,210,150,0)");
  ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
}

function AnimSide({ label, value, onChange, isOut }) {
  const up = (k, v) => onChange({ ...value, [k]: v });
  return (
    <Card title={label}>
      <Pick value={value.type} onChange={(v) => up("type", v)} options={Object.entries(ANIMS).map(([k, a]) => [k, a.label])} />
      {value.type !== "none" && (
        <>
          <div className="row"><span className="lbl">Animate by</span><div className="grow"><Seg value={value.split} onChange={(v) => up("split", v)} options={Object.entries(SPLITS)} /></div></div>
          <Slider label="Duration" min={0.05} max={2} step={0.05} value={value.dur} onChange={(v) => up("dur", v)} unit="seconds" />
          {value.split !== "none" && <Slider label="Stagger" min={0} max={0.4} step={0.01} value={value.stagger} onChange={(v) => up("stagger", v)} unit="seconds" />}
          {(ANIMS[value.type].dx || ANIMS[value.type].dy) && <Slider label="Distance" min={10} max={600} step={5} value={value.distance} onChange={(v) => up("distance", v)} />}
          {value.type !== "typewriter" && <EaseControl value={value.ease} onChange={(v) => up("ease", v)} />}
          {isOut && <p className="hint">The out animation plays at the end of the clip.</p>}
        </>
      )}
    </Card>
  );
}

export default function TextTab({ seq }) {
  const run = useRun();
  const toast = useToast();
  const [spec, setSpec] = useState(() => normalizeSpec(host.pref("textSpec", DEFAULT_TEXT)));
  const [view, setView] = useState("styles");
  const [cat, setCat] = useState("Captions");
  const [bg, setBg] = useState("scene");
  const [playing, setPlaying] = useState(true);
  const [fonts, setFonts] = useState(COMMON_FONTS);
  const [custom, setCustom] = useState(() => host.textPresets());
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(null);       // { pct, label } while rendering
  const [editing, setEditing] = useState(null);  // media path of the clip being edited
  const [naming, setNaming] = useState(null);
  const canvas = useRef(null);
  const cancel = useRef(false);

  const W = seq ? seq.width : 1080, H = seq ? seq.height : 1920;
  const size = useMemo(() => fitSize(W, H, 520, 520), [W, H]);

  useEffect(() => { host.fonts().then((list) => { if (list && list.length) setFonts([...new Set([...COMMON_FONTS.filter((f) => list.includes(f)), ...list])]); }); }, []);
  useEffect(() => { const t = setTimeout(() => host.setPref("textSpec", spec), 400); return () => clearTimeout(t); }, [spec]);

  const up = (path, v) => setSpec((s) => set(s, path, v));
  const total = Math.max(spec.duration, minDuration(spec));

  useAnimation((t) => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    paintBackdrop(ctx, c.width, c.height, bg);
    const time = t === null ? Math.min(total * 0.5, spec.in.dur + 0.6) : t % (total + 0.5);
    renderText(ctx, spec, Math.min(time, total), c.width, c.height, { clear: false, normalized: true });
  }, [spec, bg, size.w, size.h, total], playing);

  const applyPreset = (p) => { setSpec((s) => normalizeSpec({ ...p.spec, text: p.spec.text || s.text })); setActive(p.name); setPlaying(true); };

  /** Render every frame at sequence resolution into a ProRes 4444 clip with alpha. */
  async function renderClip() {
    const fps = Math.min(60, seq.fps || 30), frames = Math.max(2, Math.round(total * fps));
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    const file = host.newRenderPath(String(spec.text).split("\n")[0].replace(/\*/g, ""));
    const enc = host.createEncoder({ width: W, height: H, fps, frames, file });
    cancel.current = false;
    try {
      for (let f = 0; f < frames; f++) {
        if (cancel.current) { enc.abort(); return null; }
        renderText(ctx, spec, f / fps, W, H, { normalized: true });
        await enc.write(ctx.getImageData(0, 0, W, H).data);
        if (f % 3 === 0) { setBusy({ pct: (f / frames) * 100, label: `Rendering frame ${f + 1} of ${frames}` }); await new Promise((r) => setTimeout(r, 0)); }
      }
      setBusy({ pct: 100, label: "Finishing the clip…" });
      await enc.finish();
      host.saveTextSpec(file, { ...spec, duration: total });
      return file;
    } catch (e) { enc.abort(); throw e; }
  }

  const addToTimeline = async () => {
    if (!seq) { toast("Open a sequence in Premiere first.", "bad"); return; }
    setBusy({ pct: 0, label: "Starting…" });
    try {
      const file = await renderClip();
      if (file) await run(host.placeClip(file, { dur: total, w: W, h: H }), (r) => `Text added to ${r.track} in free space`);
    } catch (e) { toast(e.message, "bad"); }
    setBusy(null);
  };
  const updateClip = async () => {
    if (!seq || !editing) return;
    setBusy({ pct: 0, label: "Starting…" });
    try {
      const file = await renderClip();
      if (file) { const r = await run(host.replaceMedia(editing, file), "Clip updated on the timeline"); if (r && r.ok) setEditing(file); }
    } catch (e) { toast(e.message, "bad"); }
    setBusy(null);
  };
  const loadSelected = async () => {
    const r = await host.selectedMedia();
    const saved = r && r.ok && r.path ? host.loadTextSpec(r.path) : null;
    if (!saved) { toast("Select a text clip that was made with SUN, then try again.", "bad"); return; }
    setSpec(normalizeSpec(saved)); setEditing(r.path); setView("text"); setActive(null);
    toast("Loaded the selected clip. Change it, then press Update clip.");
  };

  const presets = cat === "My Styles" ? custom : TEXT_PRESETS.filter((p) => p.cat === cat);
  const fontId = "sun-fonts";

  return (
    <div className="view flush">
      <div className="scroll">
        <div className={cx("stage", bg === "checker" && "checker")}>
          <canvas ref={canvas} width={size.w} height={size.h} aria-label="Text preview" />
          <div className="tools">
            <button type="button" aria-label="Change preview background" title={"Background: " + bg} onClick={() => setBg(BGS[(BGS.indexOf(bg) + 1) % BGS.length])}><Square size={13} /></button>
            <button type="button" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>
          </div>
          <span className="tag">{W}×{H} · {total.toFixed(1)}s{editing ? " · editing clip" : ""}</span>
        </div>

        <Seg value={view} onChange={setView} options={[["styles", "Styles"], ["text", "Text"], ["look", "Look"], ["animate", "Animate"]]} />

        {view === "styles" && (
          <>
            <div className="chips">
              {[...TEXT_CATEGORIES, "My Styles"].map((c) => <button key={c} type="button" className={cx("chip", cat === c && "on")} onClick={() => setCat(c)}>{c}{c === "My Styles" && <small>{custom.length}</small>}</button>)}
            </div>
            {presets.length === 0
              ? <div className="empty"><b>No saved styles yet</b><span>Design a text, then press Save style to keep it here.</span></div>
              : (
                <div className="presets">
                  {presets.map((p) => (
                    <button key={p.name} type="button" className={cx("preset", active === p.name && "on")} onClick={() => applyPreset(p)}>
                      <img src={presetThumb(p)} alt="" />
                      <span>{p.name}</span>
                      {p.custom && <i className="del" role="button" aria-label={"Delete style " + p.name} onClick={(e) => { e.stopPropagation(); setCustom(host.deleteTextPreset(p.name).slice()); }}><X size={11} /></i>}
                    </button>
                  ))}
                </div>
              )}
          </>
        )}

        {view === "text" && (
          <>
            <Card title="Text">
              <textarea className="input" rows={3} value={spec.text} onChange={(e) => up("text", e.target.value)} aria-label="Text" spellCheck={false} />
              <p className="hint">Wrap a word in *stars* to give it the accent color.</p>
              <div className="row">
                <div className="grow"><input className="input" list={fontId} value={spec.font} onChange={(e) => up("font", e.target.value)} aria-label="Font" placeholder="Font" />
                  <datalist id={fontId}>{fonts.map((f) => <option key={f} value={f} />)}</datalist></div>
                <div style={{ width: 96 }}><Select value={String(spec.weight)} onChange={(v) => up("weight", Number(v))} aria-label="Weight" options={[["300", "Light"], ["400", "Regular"], ["600", "Semibold"], ["700", "Bold"], ["800", "Extra"], ["900", "Black"]]} /></div>
              </div>
              <div className="row">
                <div className="seg" style={{ flex: "none" }}>
                  {[["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]].map(([a, I]) => <button key={a} type="button" aria-label={"Align " + a} className={spec.align === a ? "on" : ""} style={{ width: 30, flex: "none" }} onClick={() => up("align", a)}><I size={13} /></button>)}
                </div>
                <Toggle label="UPPERCASE" checked={spec.upper} onChange={(v) => up("upper", v)} />
                <Toggle label="Italic" checked={spec.italic} onChange={(v) => up("italic", v)} />
              </div>
              <Slider label="Size" min={20} max={400} value={spec.size} onChange={(v) => up("size", v)} />
              <Slider label="Letter spacing" min={-10} max={60} step={0.5} value={spec.tracking} onChange={(v) => up("tracking", v)} />
              <Slider label="Line height" min={0.8} max={2} step={0.01} value={spec.lineHeight} onChange={(v) => up("lineHeight", v)} />
              <Slider label="Wrap width" min={0.3} max={1} step={0.01} value={spec.wrap} onChange={(v) => up("wrap", v)} />
            </Card>
            <Card title="Placement">
              <Slider label="Scale" min={0.2} max={3} step={0.01} value={spec.scale} onChange={(v) => up("scale", v)} />
              <Slider label="Position X" min={0} max={1} step={0.005} value={spec.x} onChange={(v) => up("x", v)} />
              <Slider label="Position Y" min={0} max={1} step={0.005} value={spec.y} onChange={(v) => up("y", v)} />
              <Slider label="Rotation" min={-45} max={45} step={0.5} value={spec.rotation} onChange={(v) => up("rotation", v)} />
              <Slider label="Clip length" min={0.5} max={15} step={0.1} value={spec.duration} onChange={(v) => up("duration", v)} unit="seconds" />
            </Card>
          </>
        )}

        {view === "look" && (
          <>
            <Card title="Color">
              <Seg value={spec.fill.type} onChange={(v) => up("fill.type", v)} options={[["solid", "Solid"], ["gradient", "Gradient"]]} />
              {spec.fill.type === "solid"
                ? <div className="cols2"><Color label="Fill" value={spec.fill.color} onChange={(v) => up("fill.color", v)} /><Color label="Accent" value={spec.accent} onChange={(v) => up("accent", v)} /></div>
                : <><div className="cols3"><Color label="From" value={spec.fill.from} onChange={(v) => up("fill.from", v)} /><Color label="To" value={spec.fill.to} onChange={(v) => up("fill.to", v)} /><Color label="Accent" value={spec.accent} onChange={(v) => up("accent", v)} /></div>
                  <Slider label="Angle" min={0} max={360} value={spec.fill.angle} onChange={(v) => up("fill.angle", v)} /></>}
            </Card>
            <Card title="Border" right={<Toggle label="" checked={spec.stroke.on} onChange={(v) => up("stroke.on", v)} />}>
              {spec.stroke.on && <><Color label="Border color" value={spec.stroke.color} onChange={(v) => up("stroke.color", v)} /><Slider label="Width" min={1} max={40} step={0.5} value={spec.stroke.width} onChange={(v) => up("stroke.width", v)} /></>}
            </Card>
            <Card title="Shadow / glow" right={<Toggle label="" checked={spec.shadow.on} onChange={(v) => up("shadow.on", v)} />}>
              {spec.shadow.on && <><Color label="Shadow color" value={spec.shadow.color} onChange={(v) => up("shadow.color", v)} />
                <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.shadow.opacity} onChange={(v) => up("shadow.opacity", v)} />
                <Slider label="Blur" min={0} max={80} value={spec.shadow.blur} onChange={(v) => up("shadow.blur", v)} />
                <Slider label="Offset X" min={-40} max={40} value={spec.shadow.x} onChange={(v) => up("shadow.x", v)} />
                <Slider label="Offset Y" min={-40} max={40} value={spec.shadow.y} onChange={(v) => up("shadow.y", v)} /></>}
            </Card>
            <Card title="Background box" right={<Toggle label="" checked={spec.box.on} onChange={(v) => up("box.on", v)} />}>
              {spec.box.on && <><Seg value={spec.box.mode} onChange={(v) => up("box.mode", v)} options={[["block", "One box"], ["line", "Per line"]]} />
                <Color label="Box color" value={spec.box.color} onChange={(v) => up("box.color", v)} />
                <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.box.opacity} onChange={(v) => up("box.opacity", v)} />
                <Slider label="Padding X" min={0} max={120} value={spec.box.padX} onChange={(v) => up("box.padX", v)} />
                <Slider label="Padding Y" min={0} max={120} value={spec.box.padY} onChange={(v) => up("box.padY", v)} />
                <Slider label="Roundness" min={0} max={120} value={spec.box.radius} onChange={(v) => up("box.radius", v)} /></>}
            </Card>
          </>
        )}

        {view === "animate" && (
          <>
            <AnimSide label="Animate in" value={spec.in} onChange={(v) => up("in", v)} />
            <AnimSide label="Animate out" value={spec.out} onChange={(v) => up("out", v)} isOut />
            <Card title="Motion while on screen">
              <Pick value={spec.loop.type} onChange={(v) => up("loop.type", v)} options={Object.entries(LOOPS)} />
              {spec.loop.type !== "none" && <><Slider label="Amount" min={1} max={60} value={spec.loop.amount} onChange={(v) => up("loop.amount", v)} /><Slider label="Speed" min={0.2} max={4} step={0.1} value={spec.loop.speed} onChange={(v) => up("loop.speed", v)} /></>}
            </Card>
          </>
        )}
      </div>

      {busy ? (
        <div className="foot" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <div className="row"><span className="grow hint">{busy.label}</span><Btn size="sm" kind="ghost" onClick={() => { cancel.current = true; }}>Cancel</Btn></div>
          <div className="progress"><i style={{ width: busy.pct + "%" }} /></div>
        </div>
      ) : naming !== null ? (
        <div className="foot">
          <input className="input grow" autoFocus placeholder="Style name" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setNaming(null); }} />
          <Btn kind="primary" disabled={!naming.trim()} onClick={() => { setCustom(host.saveTextPreset(naming.trim(), spec).slice()); setNaming(null); setCat("My Styles"); setView("styles"); toast("Style saved"); }}>Save</Btn>
          <Btn kind="ghost" onClick={() => setNaming(null)}>Cancel</Btn>
        </div>
      ) : (
        <div className="foot">
          <Btn kind="primary" className="grow" icon={Plus} onClick={addToTimeline} title="Render this text and place it on a free track at the playhead">Add to timeline</Btn>
          {editing
            ? <Btn icon={RefreshCw} onClick={updateClip} title="Re-render and swap the clip you loaded">Update clip</Btn>
            : <Btn icon={Download} onClick={loadSelected} title="Load the design of the selected SUN text clip so you can change it" aria-label="Edit selected clip">Edit</Btn>}
          <Btn icon={Save} onClick={() => setNaming("")} aria-label="Save style" title="Save this design as a reusable style" />
        </div>
      )}
    </div>
  );
}
