import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Square, Plus, RefreshCw, Save, X, AlignLeft, AlignCenter, AlignRight, Download, HardDriveDownload, Sparkles, Grid3x3, Palette, Pencil, Trash2, ImagePlus, Wand2 } from "lucide-react";
import { host } from "../host";
import { ANIMS, DEFAULT_TEXT, LOOPS, SPLITS, layoutText, minDuration, normalizeSpec, renderText, specImagesReady } from "../engine/text";
import { NEW_BRAND, applyBrand } from "../engine/brand";
import { COMMON_FONTS, TEXT_CATEGORIES, TEXT_PRESETS } from "../engine/textPresets";
import { BUNDLED_FONTS, FONT_CATEGORIES, loadBundledFonts, weightsFor } from "../engine/fonts";
import { EaseControl } from "../components/Ease";
import { Btn, Card, Color, FontPicker, Pick, Seg, Select, Slider, Toggle, cx, set, useAnimation, useRun, useToast } from "../ui";

const BGS = ["scene", "checker", "black", "white", "green"];
const WEIGHT_NAMES = { 100: "Thin", 200: "Extra Light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra Bold", 900: "Black" };
const thumbCache = new Map();

/** Static thumbnail of a preset, taken once its in-animation has finished. */
export function presetThumb(p, gen, brand) {
  const key = gen + "|" + (brand ? brand.id + brand.at : "") + "|" + p.name + (p.custom ? JSON.stringify(p.spec).length : "");
  if (thumbCache.has(key)) return thumbCache.get(key);
  const c = document.createElement("canvas");
  c.width = 320; c.height = 240;
  const ctx = c.getContext("2d");
  const spec = normalizeSpec({ ...(brand ? applyBrand(p.spec, brand) : p.spec), x: 0.5, y: 0.5, wrap: 5, rotation: 0, duration: 999 });
  spec.logo = { ...spec.logo, on: false };
  spec.out = { ...spec.out, type: "none" };
  spec.loop = { ...spec.loop, type: "none" };
  try {
    // measure once at full size, then scale the text to fill the tile
    const L = layoutText(ctx, spec, 1080, 810);
    const extra = spec.rule.on ? 1.25 : 1;
    const fit = Math.min((1080 * 0.82) / L.block.w, (810 * 0.62) / (L.block.h * extra));
    renderText(ctx, { ...spec, size: spec.size * fit }, 60, 320, 240, { normalized: true });
  } catch (e) { /* keep the empty tile */ }
  const url = c.toDataURL("image/png");
  thumbCache.set(key, url);
  return url;
}

export function paintBackdrop(ctx, W, H, bg) {
  if (bg === "checker") { ctx.clearRect(0, 0, W, H); return; }
  if (bg === "black" || bg === "white" || bg === "green") { ctx.fillStyle = bg === "black" ? "#000" : bg === "white" ? "#fff" : "#00B140"; ctx.fillRect(0, 0, W, H); return; }
  // a soft stand-in for footage so shadows and outlines can be judged
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#2e3550"); g.addColorStop(0.55, "#4d3a48"); g.addColorStop(1, "#141419");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const r = ctx.createRadialGradient(W * 0.3, H * 0.28, 0, W * 0.3, H * 0.28, Math.max(W, H) * 0.7);
  r.addColorStop(0, "rgba(255,206,150,0.30)"); r.addColorStop(1, "rgba(255,206,150,0)");
  ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
}

/**
 * Guides drawn over the preview only (never rendered): platform safe zones
 * and the snap lines that appear while dragging the text.
 */
function drawOverlays(ctx, W, H, safe, drag, aspect) {
  ctx.save();
  if (safe) {
    ctx.fillStyle = "rgba(255, 80, 80, 0.13)";
    if (aspect < 1) {
      // vertical video: app header, caption + buttons area, right-hand action rail
      ctx.fillRect(0, 0, W, H * 0.12);
      ctx.fillRect(0, H * 0.8, W, H * 0.2);
      ctx.fillRect(W * 0.86, H * 0.12, W * 0.14, H * 0.68);
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.setLineDash([6, 6]); ctx.lineWidth = 1;
      ctx.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9);   // action safe
      ctx.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8);     // title safe
    }
  }
  if (drag) {
    ctx.setLineDash([]); ctx.lineWidth = Math.max(1, W / 360); ctx.strokeStyle = "#f5a524";
    if (drag.snapX !== null) { ctx.beginPath(); ctx.moveTo(W * drag.snapX, 0); ctx.lineTo(W * drag.snapX, H); ctx.stroke(); }
    if (drag.snapY !== null) { ctx.beginPath(); ctx.moveTo(0, H * drag.snapY); ctx.lineTo(W, H * drag.snapY); ctx.stroke(); }
  }
  ctx.restore();
}

/** True when the panel is wide enough for the two-column layout (matches App.css). */
export function useWide(min = 720) {
  const q = `(min-width: ${min}px)`;
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener ? m.addEventListener("change", on) : m.addListener(on);
    return () => { m.removeEventListener ? m.removeEventListener("change", on) : m.removeListener(on); };
  }, [q]);
  return wide;
}

/** Size of an element, kept up to date as the panel is resized. */
export function useBox(ref) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height);
      setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  });
  return box;
}

function AnimSide({ label, value, onChange, isOut }) {
  const up = (k, v) => onChange({ ...value, [k]: v });
  return (
    <Card title={label}>
      <Pick value={value.type} onChange={(v) => up("type", v)} options={Object.entries(ANIMS).map(([k, a]) => [k, a.label])} />
      {value.type !== "none" && (
        <>
          <div className="row"><span className="lbl">Animate by</span><div className="grow"><Seg value={value.split} onChange={(v) => up("split", v)} options={Object.entries(SPLITS)} /></div></div>
          <Slider label="Duration" min={0.05} max={3} step={0.05} value={value.dur} onChange={(v) => up("dur", v)} unit="seconds" />
          {value.split !== "none" && <Slider label="Stagger" min={0} max={0.6} step={0.01} value={value.stagger} onChange={(v) => up("stagger", v)} unit="seconds" />}
          {(ANIMS[value.type].dx || ANIMS[value.type].dy) && !ANIMS[value.type].mask && <Slider label="Distance" min={10} max={600} step={5} value={value.distance} onChange={(v) => up("distance", v)} />}
          {value.type !== "typewriter" && <EaseControl value={value.ease} onChange={(v) => up("ease", v)} />}
          {isOut && <p className="hint">The out animation plays at the end of the clip.</p>}
        </>
      )}
    </Card>
  );
}

function WeightSelect({ font, value, onChange, label = "Weight" }) {
  const ws = weightsFor(font);
  const opts = ws.map((w) => [String(w), WEIGHT_NAMES[w] || String(w)]);
  if (!ws.includes(Number(value))) opts.unshift([String(value), WEIGHT_NAMES[value] || String(value)]);
  return <Select value={String(value)} onChange={(v) => onChange(Number(v))} aria-label={label} options={opts} />;
}

export default function TextTab({ seq }) {
  const run = useRun();
  const toast = useToast();
  const wide = useWide();
  const [spec, setSpec] = useState(() => normalizeSpec(host.pref("textSpec", DEFAULT_TEXT)));
  const [view, setView] = useState("styles");
  const [cat, setCat] = useState(() => host.pref("textCat", "Luxury"));
  const [bg, setBg] = useState("scene");
  const [playing, setPlaying] = useState(true);
  const [system, setSystem] = useState(COMMON_FONTS);
  const [fontGen, setFontGen] = useState(0);     // bumps when the bundled fonts finish loading
  const [custom, setCustom] = useState(() => host.textPresets());
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(null);       // { pct, label } while rendering
  const [editing, setEditing] = useState(null);  // media path of the clip being edited
  const [naming, setNaming] = useState(null);
  const [installing, setInstalling] = useState(false);
  const [brands, setBrands] = useState(() => host.pref("brands", []));
  const [brandId, setBrandId] = useState(() => host.pref("brandId", null));
  const [brandOn, setBrandOn] = useState(() => host.pref("brandOn", false));
  const [draft, setDraft] = useState(null);       // brand being edited
  const [safe, setSafe] = useState(() => host.pref("safeZones", false));
  const drag = useRef(null);                       // { px, py, x0, y0, w, h, snapX, snapY } while dragging the text
  const canvas = useRef(null);
  const stageRef = useRef(null);
  const scrub = useRef(null);
  const cancel = useRef(false);
  const stageBox = useBox(stageRef);

  const W = seq ? seq.width : 1080, H = seq ? seq.height : 1920;
  // draw at the size the stage actually shows, times the screen's pixel density
  const size = useMemo(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const maxW = Math.max(160, (stageBox.w || 420) - 20), maxH = Math.max(160, (stageBox.h || 250) - 20);
    const k = Math.min(maxW / W, maxH / H);
    return { w: Math.max(2, Math.round(W * k * dpr)), h: Math.max(2, Math.round(H * k * dpr)), cssW: Math.round(W * k), cssH: Math.round(H * k) };
  }, [W, H, stageBox.w, stageBox.h]);

  useEffect(() => { let on = true; loadBundledFonts().then(() => { if (on) setFontGen((g) => g + 1); }); return () => { on = false; }; }, []);
  useEffect(() => { host.fonts().then((list) => { if (list && list.length) setSystem([...new Set([...COMMON_FONTS.filter((f) => list.includes(f)), ...list])]); }); }, []);
  useEffect(() => { const t = setTimeout(() => host.setPref("textSpec", spec), 400); return () => clearTimeout(t); }, [spec]);
  useEffect(() => { host.setPref("textCat", cat); }, [cat]);
  useEffect(() => { host.setPref("brands", brands); }, [brands]);
  useEffect(() => { host.setPref("brandId", brandId); host.setPref("brandOn", brandOn); }, [brandId, brandOn]);
  useEffect(() => { host.setPref("safeZones", safe); }, [safe]);
  const brand = brands.find((b) => b.id === brandId) || brands[0] || null;
  const activeBrand = brandOn ? brand : null;

  const fontGroups = useMemo(() => {
    const bundled = new Set(BUNDLED_FONTS.map((f) => f.family));
    return [
      ...FONT_CATEGORIES.map((c) => ({ label: c, fonts: BUNDLED_FONTS.filter((f) => f.cat === c).map((f) => f.family) })),
      { label: "Installed", fonts: system.filter((f) => !bundled.has(f)) },
    ];
  }, [system]);
  const fontCats = [...FONT_CATEGORIES, "Installed"];

  const up = (path, v) => setSpec((s) => set(s, path, v));
  const total = Math.max(spec.duration, minDuration(spec));

  useAnimation((t) => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    paintBackdrop(ctx, c.width, c.height, bg);
    const loopLen = total + 0.6;
    const hold = Math.min(total * 0.5, spec.in.dur + 0.8);
    const time = t === null || drag.current ? hold : t % loopLen;
    renderText(ctx, spec, Math.min(time, total), c.width, c.height, { clear: false, normalized: true });
    drawOverlays(ctx, c.width, c.height, safe, drag.current, W / H);
    if (scrub.current) scrub.current.style.width = Math.min(100, (Math.min(time, total) / total) * 100) + "%";
  }, [spec, bg, size.w, size.h, total, fontGen, safe], playing);

  const applyPreset = (p) => {
    const base = activeBrand && !p.custom ? applyBrand(p.spec, activeBrand) : p.spec;
    setSpec((s) => normalizeSpec({ ...base, text: base.text || s.text })); setActive(p.name); setPlaying(true);
  };

  /* ── direct manipulation on the preview ── */
  const SNAP = 0.012;
  const snapTo = (v, targets) => { for (const t of targets) if (Math.abs(v - t) < SNAP) return [t, t]; return [v, null]; };
  const onPointerDown = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    drag.current = { px: e.clientX, py: e.clientY, x0: spec.x, y0: spec.y, w: r.width, h: r.height, snapX: null, snapY: null };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const ys = safe ? [0.5, 1 / 3, 2 / 3, 0.2, 0.78] : [0.5, 1 / 3, 2 / 3];
    const [x, sx] = snapTo(Math.min(1, Math.max(0, d.x0 + (e.clientX - d.px) / d.w)), [0.5]);
    const [y, sy] = snapTo(Math.min(1, Math.max(0, d.y0 + (e.clientY - d.py) / d.h)), ys);
    d.snapX = sx; d.snapY = sy;
    setSpec((s) => ({ ...s, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }));
  };
  const onPointerUp = () => { drag.current = null; };
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 0.025 : 0.005;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!mv) return;
    e.preventDefault();
    setSpec((s) => ({ ...s, x: Math.min(1, Math.max(0, s.x + mv[0])), y: Math.min(1, Math.max(0, s.y + mv[1])) }));
  };
  const onWheel = (e) => {
    if (!e.ctrlKey && !e.altKey) return;
    e.preventDefault();
    setSpec((s) => ({ ...s, scale: Math.min(3, Math.max(0.2, Math.round((s.scale * (e.deltaY < 0 ? 1.05 : 1 / 1.05)) * 100) / 100)) }));
  };

  /* ── brand kit ── */
  const saveBrand = () => {
    const b = { ...draft, at: Date.now() };
    setBrands((list) => (list.some((x) => x.id === b.id) ? list.map((x) => (x.id === b.id ? b : x)) : [...list, b]));
    setBrandId(b.id); setBrandOn(true); setDraft(null);
    toast(`Brand "${b.name}" saved`);
  };
  const deleteBrand = (id) => { setBrands((list) => list.filter((x) => x.id !== id)); if (brandId === id) setBrandId(null); setDraft(null); };
  const pickLogo = async () => {
    const r = await host.pickLogo();
    if (!r) return;
    if (r.error) { toast(r.error, "bad"); return; }
    setDraft((d) => ({ ...d, logo: r.src, logoOn: true }));
  };

  /** Render every frame at sequence resolution into a ProRes 4444 clip with alpha. */
  async function renderClip() {
    await loadBundledFonts();
    await specImagesReady(spec);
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
  const installFonts = async () => {
    if (!host.installFonts) { toast("Font install is only available inside Premiere.", "bad"); return; }
    setInstalling(true);
    await run(host.installFonts(), (r) => (r.installed ? `Installed ${r.installed} font files. Restart Premiere to use them in the Essential Graphics panel.` : "All SUN fonts are already installed."));
    setInstalling(false);
  };

  const presets = cat === "My Styles" ? custom : TEXT_PRESETS.filter((p) => p.cat === cat);

  const stage = (
    <div className={cx("stage", bg === "checker" && "checker")} ref={stageRef}>
      <canvas ref={canvas} width={size.w} height={size.h} style={{ width: size.cssW, height: size.cssH, cursor: "grab", touchAction: "none" }} aria-label="Text preview. Drag to move the text, arrow keys to nudge, Ctrl + scroll to resize." tabIndex={0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown} onWheel={onWheel} />
      <div className="tools">
        <button type="button" aria-label="Show safe zones" aria-pressed={safe} title="Safe zones: keep text clear of the app's buttons and captions" className={safe ? "on" : ""} onClick={() => setSafe((v) => !v)}><Grid3x3 size={13} /></button>
        <button type="button" aria-label="Change preview background" title={"Background: " + bg} onClick={() => setBg(BGS[(BGS.indexOf(bg) + 1) % BGS.length])}><Square size={13} /></button>
        <button type="button" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>
      </div>
      <span className="tag">{W}×{H} · {total.toFixed(1)}s{editing ? " · editing clip" : ""}</span>
      <div className="scrub"><i ref={scrub} /></div>
    </div>
  );

  const footer = busy ? (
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
      <Btn kind="primary" size="lg" className="grow" icon={Plus} onClick={addToTimeline} title="Render this text and place it on a free track at the playhead">Add to timeline</Btn>
      {editing
        ? <Btn size="lg" icon={RefreshCw} onClick={updateClip} title="Re-render and swap the clip you loaded">Update</Btn>
        : <Btn size="lg" icon={Download} onClick={loadSelected} title="Load the design of the selected SUN text clip so you can change it" aria-label="Edit selected clip">Edit</Btn>}
      <Btn size="lg" icon={Save} onClick={() => setNaming("")} aria-label="Save style" title="Save this design as a reusable style" />
    </div>
  );

  const controls = (
    <>
      <Seg value={view} onChange={setView} options={[["styles", "Styles"], ["text", "Text"], ["look", "Look"], ["animate", "Animate"]]} />

      {view === "styles" && (
        <>
          {draft ? (
            <Card title={brands.some((b) => b.id === draft.id) ? "Edit brand" : "New brand"} right={<Btn size="sm" kind="ghost" icon={X} aria-label="Close" onClick={() => setDraft(null)} />}>
              <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Brand name" aria-label="Brand name" />
              <div className="field"><span className="lbl">Heading font</span><FontPicker value={draft.heading} onChange={(f) => setDraft({ ...draft, heading: f })} groups={fontGroups} categories={fontCats} /></div>
              <div className="field"><span className="lbl">Accent font (for *starred* words)</span><FontPicker value={draft.accentFont} onChange={(f) => setDraft({ ...draft, accentFont: f })} groups={fontGroups} categories={fontCats} /></div>
              <div className="cols3">
                <Color label="Text" value={draft.text} onChange={(v) => setDraft({ ...draft, text: v })} />
                <Color label="Accent" value={draft.accent} onChange={(v) => setDraft({ ...draft, accent: v })} />
                <Color label="Highlight" value={draft.highlight} onChange={(v) => setDraft({ ...draft, highlight: v })} />
              </div>
              <div className="row">
                <div className="brand-logo checker">{draft.logo ? <img src={draft.logo} alt="Logo" /> : <ImagePlus size={16} />}</div>
                <div className="grow field">
                  <Btn size="sm" icon={ImagePlus} onClick={pickLogo}>{draft.logo ? "Change logo" : "Add logo"}</Btn>
                  {draft.logo && <Toggle label="Show logo above text" checked={draft.logoOn} onChange={(v) => setDraft({ ...draft, logoOn: v })} />}
                </div>
              </div>
              <div className="row">
                <Btn kind="primary" className="grow" onClick={saveBrand} disabled={!draft.name.trim()}>Save brand</Btn>
                {brands.some((b) => b.id === draft.id) && <Btn kind="ghost" className="danger" icon={Trash2} aria-label="Delete brand" onClick={() => deleteBrand(draft.id)} />}
              </div>
            </Card>
          ) : (
            <div className="brandbar">
              {brand ? (
                <>
                  <button type="button" className="sw-stack" title="Edit brand" onClick={() => setDraft({ ...brand })}>
                    {[brand.text, brand.accent, brand.highlight].map((c, i) => <i key={i} style={{ background: c }} />)}
                  </button>
                  <div className="grow bb-text">
                    {brands.length > 1
                      ? <Select value={brand.id} onChange={(v) => setBrandId(v)} options={brands.map((b) => [b.id, b.name])} aria-label="Brand" />
                      : <b>{brand.name}</b>}
                    <span>{brand.heading} · {brand.accentFont}</span>
                  </div>
                  <Toggle label="Apply" checked={brandOn} onChange={setBrandOn} />
                  <Btn size="sm" kind="ghost" icon={Pencil} aria-label="Edit brand" onClick={() => setDraft({ ...brand })} />
                  <Btn size="sm" kind="ghost" icon={Plus} aria-label="New brand" onClick={() => setDraft({ ...NEW_BRAND, id: "b" + Date.now().toString(36) })} />
                  {brandOn && <Btn size="sm" icon={Wand2} title="Apply the brand to the current design" onClick={() => setSpec((sp) => normalizeSpec(applyBrand(sp, brand)))}>Brand it</Btn>}
                </>
              ) : (
                <>
                  <Palette size={16} className="bb-icon" />
                  <div className="grow bb-text"><b>Brand kit</b><span>Save your fonts, colours and logo, then put them on any style.</span></div>
                  <Btn size="sm" icon={Plus} onClick={() => setDraft({ ...NEW_BRAND, id: "b" + Date.now().toString(36) })}>Create</Btn>
                </>
              )}
            </div>
          )}
          <div className="chips">
            {[...TEXT_CATEGORIES, "My Styles"].map((c) => <button key={c} type="button" className={cx("chip", cat === c && "on")} onClick={() => setCat(c)}>{c}{c === "My Styles" && <small>{custom.length}</small>}</button>)}
          </div>
          {presets.length === 0
            ? <div className="empty"><Sparkles size={18} /><b>No saved styles yet</b><span>Design a text, then press Save to keep it here.</span></div>
            : (
              <div className="presets" key={cat}>
                {presets.map((p, i) => (
                  <button key={p.name} type="button" className={cx("preset", active === p.name && "on")} style={{ animationDelay: Math.min(i, 12) * 28 + "ms" }} onClick={() => applyPreset(p)}>
                    <div className="pv">{fontGen > 0 || p.custom ? <img src={presetThumb(p, fontGen, p.custom ? null : activeBrand)} alt="" /> : <span className="skel" />}</div>
                    <div className="meta"><span>{p.name}</span>{p.spec.font && <em>{p.spec.font}</em>}</div>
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
            <p className="hint">Wrap words in *stars* to make them accent words.</p>
            <FontPicker value={spec.font} onChange={(f) => { up("font", f); const ws = weightsFor(f); if (!ws.includes(spec.weight)) up("weight", ws.reduce((a, b) => (Math.abs(b - spec.weight) < Math.abs(a - spec.weight) ? b : a))); }} groups={fontGroups} categories={fontCats} />
            <div className="row">
              <div className="grow"><WeightSelect font={spec.font} value={spec.weight} onChange={(v) => up("weight", v)} /></div>
              <div className="seg" style={{ flex: "none" }}>
                {[["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]].map(([a, I]) => <button key={a} type="button" aria-label={"Align " + a} className={spec.align === a ? "on" : ""} style={{ width: 32, flex: "none" }} onClick={() => up("align", a)}><I size={13} /></button>)}
              </div>
            </div>
            <div className="row">
              <Toggle label="UPPERCASE" checked={spec.upper} onChange={(v) => up("upper", v)} />
              <Toggle label="Italic" checked={spec.italic} onChange={(v) => up("italic", v)} />
            </div>
            <Slider label="Size" min={20} max={400} value={spec.size} onChange={(v) => up("size", v)} />
            <Slider label="Letter spacing" min={-10} max={60} step={0.5} value={spec.tracking} onChange={(v) => up("tracking", v)} />
            <Slider label="Line height" min={0.7} max={2} step={0.01} value={spec.lineHeight} onChange={(v) => up("lineHeight", v)} />
            <Slider label="Wrap width" min={0.3} max={1} step={0.01} value={spec.wrap} onChange={(v) => up("wrap", v)} />
          </Card>
          <Card title="Accent words" right={<Toggle label="Own typeface" checked={spec.accentType.on} onChange={(v) => up("accentType.on", v)} />}>
            <Color label="Accent color" value={spec.accent} onChange={(v) => up("accent", v)} />
            {spec.accentType.on
              ? <>
                <FontPicker value={spec.accentType.font} onChange={(f) => { up("accentType.font", f); const ws = weightsFor(f); if (!ws.includes(spec.accentType.weight)) up("accentType.weight", ws[0]); }} groups={fontGroups} categories={fontCats} />
                <div className="row">
                  <div className="grow"><WeightSelect font={spec.accentType.font} value={spec.accentType.weight} onChange={(v) => up("accentType.weight", v)} label="Accent weight" /></div>
                  <Toggle label="Italic" checked={spec.accentType.italic} onChange={(v) => up("accentType.italic", v)} />
                </div>
                <Slider label="Accent size" min={0.4} max={4} step={0.01} value={spec.accentType.scale} onChange={(v) => up("accentType.scale", v)} />
              </>
              : <p className="hint">Turn on to set *starred* words in a second font, like a script word under a serif title.</p>}
          </Card>
          <Card title="Placement">
            <Slider label="Scale" min={0.2} max={3} step={0.01} value={spec.scale} onChange={(v) => up("scale", v)} />
            <Slider label="Position X" min={0} max={1} step={0.005} value={spec.x} onChange={(v) => up("x", v)} />
            <Slider label="Position Y" min={0} max={1} step={0.005} value={spec.y} onChange={(v) => up("y", v)} />
            <Slider label="Rotation" min={-45} max={45} step={0.5} value={spec.rotation} onChange={(v) => up("rotation", v)} />
            <Slider label="Clip length" min={0.5} max={15} step={0.1} value={spec.duration} onChange={(v) => up("duration", v)} unit="seconds" />
          </Card>
          <Card title="Use SUN fonts in Premiere">
            <p className="hint">Renders always use the bundled fonts. Install them in Windows to type with them in Premiere’s own titles and the Essential Graphics panel too. They install for your user only, so no admin rights are needed.</p>
            <Btn icon={HardDriveDownload} disabled={installing} onClick={installFonts}>{installing ? "Installing…" : `Install ${BUNDLED_FONTS.length} fonts`}</Btn>
          </Card>
        </>
      )}

      {view === "look" && (
        <>
          <Card title="Color">
            <Seg value={spec.fill.type} onChange={(v) => up("fill.type", v)} options={[["solid", "Solid"], ["gradient", "Gradient"]]} />
            {spec.fill.type === "solid"
              ? <div className="cols2"><Color label="Fill" value={spec.fill.color} onChange={(v) => up("fill.color", v)} /><Color label="Accent" value={spec.accent} onChange={(v) => up("accent", v)} /></div>
              : <>
                <div className="cols3"><Color label="From" value={spec.fill.from} onChange={(v) => up("fill.from", v)} />{spec.fill.stops === 3 && <Color label="Middle" value={spec.fill.mid} onChange={(v) => up("fill.mid", v)} />}<Color label="To" value={spec.fill.to} onChange={(v) => up("fill.to", v)} /></div>
                <div className="row"><Toggle label="Metallic (3 colours)" checked={spec.fill.stops === 3} onChange={(v) => up("fill.stops", v ? 3 : 2)} /><span className="grow" /><div style={{ width: 120 }}><Color label="Accent" value={spec.accent} onChange={(v) => up("accent", v)} /></div></div>
                <Slider label="Angle" min={0} max={360} value={spec.fill.angle} onChange={(v) => up("fill.angle", v)} />
              </>}
          </Card>
          <Card title="Shadow / glow" right={<Toggle label="" checked={spec.shadow.on} onChange={(v) => up("shadow.on", v)} />}>
            {spec.shadow.on && <><Color label="Shadow color" value={spec.shadow.color} onChange={(v) => up("shadow.color", v)} />
              <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.shadow.opacity} onChange={(v) => up("shadow.opacity", v)} />
              <Slider label="Blur" min={0} max={80} value={spec.shadow.blur} onChange={(v) => up("shadow.blur", v)} />
              <Slider label="Offset X" min={-40} max={40} value={spec.shadow.x} onChange={(v) => up("shadow.x", v)} />
              <Slider label="Offset Y" min={-40} max={40} value={spec.shadow.y} onChange={(v) => up("shadow.y", v)} /></>}
          </Card>
          <Card title="Highlight accent words" right={<Toggle label="" checked={spec.mark.on} onChange={(v) => up("mark.on", v)} />}>
            {spec.mark.on
              ? <><Color label="Highlight color" value={spec.mark.color} onChange={(v) => up("mark.color", v)} />
                <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.mark.opacity} onChange={(v) => up("mark.opacity", v)} />
                <Slider label="Height" min={0.1} max={1.2} step={0.01} value={spec.mark.height} onChange={(v) => up("mark.height", v)} />
                <Slider label="Padding" min={0} max={60} value={spec.mark.pad} onChange={(v) => up("mark.pad", v)} />
                <Slider label="Roundness" min={0} max={60} value={spec.mark.radius} onChange={(v) => up("mark.radius", v)} /></>
              : <p className="hint">A marker bar sweeps in behind each *starred* word.</p>}
          </Card>
          <Card title="Lines" right={<Toggle label="" checked={spec.rule.on} onChange={(v) => up("rule.on", v)} />}>
            {spec.rule.on
              ? <><Seg value={spec.rule.mode} onChange={(v) => up("rule.mode", v)} options={[["both", "Above + below"], ["above", "Above"], ["below", "Below"], ["sides", "Sides"]]} />
                <Color label="Line color" value={spec.rule.color} onChange={(v) => up("rule.color", v)} />
                <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.rule.opacity} onChange={(v) => up("rule.opacity", v)} />
                <Slider label="Thickness" min={0.5} max={12} step={0.5} value={spec.rule.width} onChange={(v) => up("rule.width", v)} />
                <Slider label="Length" min={0.1} max={1.5} step={0.01} value={spec.rule.length} onChange={(v) => up("rule.length", v)} />
                <Slider label="Gap" min={0} max={120} value={spec.rule.gap} onChange={(v) => up("rule.gap", v)} /></>
              : <p className="hint">Thin editorial lines that draw out from the centre.</p>}
          </Card>
          <Card title="Outline" right={<Toggle label="" checked={spec.stroke.on} onChange={(v) => up("stroke.on", v)} />}>
            {spec.stroke.on && <>
              <Seg value={spec.stroke.type} onChange={(v) => up("stroke.type", v)} options={[["solid", "Solid"], ["gradient", "Gradient"]]} />
              {spec.stroke.type === "gradient"
                ? <div className="cols2"><Color label="From" value={spec.stroke.from} onChange={(v) => up("stroke.from", v)} /><Color label="To" value={spec.stroke.to} onChange={(v) => up("stroke.to", v)} /></div>
                : <Color label="Outline color" value={spec.stroke.color} onChange={(v) => up("stroke.color", v)} />}
              <Slider label="Width" min={1} max={40} step={0.5} value={spec.stroke.width} onChange={(v) => up("stroke.width", v)} />
            </>}
          </Card>
          <Card title="Second outline" right={<Toggle label="" checked={spec.stroke2.on} onChange={(v) => up("stroke2.on", v)} />}>
            {spec.stroke2.on ? <><Color label="Outer color" value={spec.stroke2.color} onChange={(v) => up("stroke2.color", v)} /><Slider label="Width" min={2} max={60} step={0.5} value={spec.stroke2.width} onChange={(v) => up("stroke2.width", v)} /></>
              : <p className="hint">A wider outline behind the first one, for sticker-style text.</p>}
          </Card>
          <Card title="3D depth" right={<Toggle label="" checked={spec.extrude.on} onChange={(v) => up("extrude.on", v)} />}>
            {spec.extrude.on ? <><Color label="Side color" value={spec.extrude.color} onChange={(v) => up("extrude.color", v)} />
              <Slider label="Depth" min={1} max={60} value={spec.extrude.depth} onChange={(v) => up("extrude.depth", v)} />
              <Slider label="Direction" min={0} max={360} value={spec.extrude.angle} onChange={(v) => up("extrude.angle", v)} />
              <Toggle label="Shade the sides" checked={spec.extrude.fade} onChange={(v) => up("extrude.fade", v)} /></>
              : <p className="hint">Extrudes the letters into solid 3D blocks.</p>}
          </Card>
          <Card title="Neon glow" right={<Toggle label="" checked={spec.glow.on} onChange={(v) => up("glow.on", v)} />}>
            {spec.glow.on ? <><Color label="Glow color" value={spec.glow.color} onChange={(v) => up("glow.color", v)} /><Slider label="Strength" min={2} max={80} value={spec.glow.strength} onChange={(v) => up("glow.strength", v)} /></>
              : <p className="hint">A double glow like a lit neon tube. Pair it with Flicker under Animate.</p>}
          </Card>
          <Card title="Shine sweep" right={<Toggle label="" checked={spec.shine.on} onChange={(v) => up("shine.on", v)} />}>
            {spec.shine.on ? <><Color label="Shine color" value={spec.shine.color} onChange={(v) => up("shine.color", v)} />
              <Slider label="Opacity" min={0.1} max={1} step={0.01} value={spec.shine.opacity} onChange={(v) => up("shine.opacity", v)} />
              <Slider label="Band width" min={0.05} max={0.6} step={0.01} value={spec.shine.width} onChange={(v) => up("shine.width", v)} />
              <Slider label="Speed" min={0.1} max={3} step={0.05} value={spec.shine.speed} onChange={(v) => up("shine.speed", v)} /></>
              : <p className="hint">A light band glides across the letters, like chrome or gold.</p>}
          </Card>
          <Card title="Karaoke highlight" right={<Toggle label="" checked={spec.sweep.on} onChange={(v) => up("sweep.on", v)} />}>
            {spec.sweep.on ? <><Color label="Spoken word color" value={spec.sweep.color} onChange={(v) => up("sweep.color", v)} />
              <Slider label="Pop size" min={1} max={1.4} step={0.01} value={spec.sweep.scale} onChange={(v) => up("sweep.scale", v)} />
              <Toggle label="Keep words lit after they are spoken" checked={spec.sweep.keep} onChange={(v) => up("sweep.keep", v)} /></>
              : <p className="hint">Words light up one after another across the clip. Auto captions time this to the speech.</p>}
          </Card>
          <Card title="Background box" right={<Toggle label="" checked={spec.box.on} onChange={(v) => up("box.on", v)} />}>
            {spec.box.on && <><Seg value={spec.box.mode} onChange={(v) => up("box.mode", v)} options={[["block", "One box"], ["line", "Per line"]]} />
              <Seg value={spec.box.style} onChange={(v) => up("box.style", v)} options={[["solid", "Solid"], ["glass", "Glass"], ["outline", "Outline"]]} />
              <Color label="Box color" value={spec.box.color} onChange={(v) => up("box.color", v)} />
              <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.box.opacity} onChange={(v) => up("box.opacity", v)} />
              <Slider label="Padding X" min={0} max={120} value={spec.box.padX} onChange={(v) => up("box.padX", v)} />
              <Slider label="Padding Y" min={0} max={120} value={spec.box.padY} onChange={(v) => up("box.padY", v)} />
              <Slider label="Roundness" min={0} max={200} value={spec.box.radius} onChange={(v) => up("box.radius", v)} /></>}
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
    </>
  );

  return (
    <div className="view flush">
      <div className="tl">
        {wide && <div className="tl-side">{stage}</div>}
        <div className="tl-main">
          <div className="scroll">
            {!wide && stage}
            {controls}
          </div>
          {footer}
        </div>
      </div>
    </div>
  );
}
