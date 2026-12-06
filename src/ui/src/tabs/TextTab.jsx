import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Play, Pause, Square, Plus, RefreshCw, Save, X, Download, HardDriveDownload, Sparkles, Grid3x3, Palette, Pencil, Trash2, ImagePlus, Wand2 } from "lucide-react";
import { host } from "../host";
import { DEFAULT_TEXT, layoutText, minDuration, normalizeSpec, renderText, specImagesReady } from "../engine/text";
import { NEW_BRAND, applyBrand } from "../engine/brand";
import { liveParams } from "../engine/live";
import { TEXT_CATEGORIES, TEXT_PRESETS } from "../engine/textPresets";
import { BUNDLED_FONTS, loadBundledFonts } from "../engine/fonts";
import StyleControls, { useFontGroups } from "../components/StyleControls";
import { Btn, Card, Color, FontPicker, Seg, Select, Toggle, cx, set, useAnimation, useRun, useToast } from "../ui";

const BGS = ["scene", "checker", "black", "white", "green"];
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

export default function TextTab({ seq }) {
  const run = useRun();
  const toast = useToast();
  const wide = useWide();
  const [spec, setSpec] = useState(() => normalizeSpec(host.pref("textSpec", DEFAULT_TEXT)));
  const [view, setView] = useState("styles");
  const [cat, setCat] = useState(() => host.pref("textCat", "Luxury"));
  const [bg, setBg] = useState("scene");
  const [playing, setPlaying] = useState(true);
  const [fontGen, setFontGen] = useState(0);     // bumps when the bundled fonts finish loading
  const [custom, setCustom] = useState(() => host.textPresets());
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(null);       // { pct, label } while rendering
  const [editing, setEditing] = useState(null);  // media path of the clip being edited
  const [naming, setNaming] = useState(null);
  const [styleEdit, setStyleEdit] = useState(null); // name of the saved style being changed
  const [picked, setPicked] = useState(null);    // { path, name } SUN text clip selected on the timeline
  const [installing, setInstalling] = useState(false);
  const [fontState, setFontState] = useState(() => (host.fontsStatus ? host.fontsStatus() : null)); // { installed, total }
  const [outMode, setOutMode] = useState(() => host.pref("textOut", "render")); // "render" | "live"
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
  useEffect(() => { const t = setTimeout(() => host.setPref("textSpec", spec), 400); return () => clearTimeout(t); }, [spec]);
  useEffect(() => { host.setPref("textCat", cat); }, [cat]);
  useEffect(() => { host.setPref("brands", brands); }, [brands]);
  useEffect(() => { host.setPref("brandId", brandId); host.setPref("brandOn", brandOn); }, [brandId, brandOn]);
  useEffect(() => { host.setPref("safeZones", safe); }, [safe]);
  useEffect(() => { host.setPref("textOut", outMode); }, [outMode]);
  // watch the timeline selection: a SUN text clip can be loaded back with one click
  useEffect(() => {
    if (busy) return undefined;
    let on = true, last = "";
    const poll = async () => {
      let r = null;
      try { r = await host.selectedMedia(); } catch (e) { /* Premiere busy */ }
      if (!on) return;
      const path = r && r.ok && r.path ? r.path : "";
      if (path === last) return;
      last = path;
      const saved = path ? host.loadTextSpec(path) : null;
      setPicked(saved && saved.kind !== "captions" ? { path, name: r.name || "text clip", spec: saved } : null);
    };
    poll();
    const tm = setInterval(poll, 1500);
    return () => { on = false; clearInterval(tm); };
  }, [busy]);
  const brand = brands.find((b) => b.id === brandId) || brands[0] || null;
  const activeBrand = brandOn ? brand : null;

  const { fontGroups, fontCats } = useFontGroups();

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
    if (!p.custom || p.name !== styleEdit) setStyleEdit(null);
  };
  /** Open a saved style for changes; Save then updates it instead of making a copy. */
  const editStyle = (p) => {
    setSpec(normalizeSpec(p.spec)); setActive(p.name); setStyleEdit(p.name); setView("text"); setPlaying(true);
    toast(`Editing "${p.name}". Change it, then press Save to update the style.`);
  };
  const saveStyle = (name) => {
    let list = host.saveTextPreset(name, spec);
    if (styleEdit && styleEdit !== name) list = host.deleteTextPreset(styleEdit);   // renamed
    setCustom(list.slice()); setNaming(null); setStyleEdit(null); setActive(name); setCat("My Styles"); setView("styles");
    toast(styleEdit ? `Style "${name}" updated` : "Style saved");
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
    if (outMode === "live") {
      await loadBundledFonts();
      await run(host.placeLiveText(liveParams(spec, W, H), { dur: total, w: W, h: H }), (r) => `Live text added to ${r.track}. Select it and edit it in Premiere's Properties panel.`);
      return;
    }
    setBusy({ pct: 0, label: "Starting…" });
    try {
      const file = await renderClip();
      if (file) await run(host.placeClip(file, { dur: total, w: W, h: H }), (r) => `Text added to ${r.track} in free space`);
    } catch (e) { toast(e.message, "bad"); }
    setBusy(null);
  };
  /** Re-render and swap the media of the clip being edited, so the same clip on the timeline changes. */
  const updateClip = async () => {
    if (!seq || !editing) return;
    setBusy({ pct: 0, label: "Starting…" });
    try {
      const file = await renderClip();
      if (file) {
        const r = await run(host.replaceMedia(editing.path, file, total), "Clip updated on the timeline");
        if (r && r.ok) { setEditing({ ...editing, path: file }); setPicked(null); }
      }
    } catch (e) { toast(e.message, "bad"); }
    setBusy(null);
  };
  const startEditing = (path, name, saved) => {
    setSpec(normalizeSpec(saved)); setEditing({ path, name }); setView("text"); setActive(null); setStyleEdit(null); setPicked(null);
    toast("Loaded the clip. Change it, then press Update clip.");
  };
  const loadSelected = async () => {
    if (picked) { startEditing(picked.path, picked.name, picked.spec); return; }
    const r = await host.selectedMedia();
    const saved = r && r.ok && r.path ? host.loadTextSpec(r.path) : null;
    if (!saved || saved.kind === "captions") { toast("Select a text clip that was made with SUN, then try again.", "bad"); return; }
    startEditing(r.path, r.name, saved);
  };
  const installFonts = async () => {
    if (!host.installFonts) { toast("Font install is only available inside Premiere.", "bad"); return; }
    setInstalling(true);
    await run(host.installFonts(), (r) => (r.installed ? `Installed ${r.installed} font files. Restart Premiere to use them in Premiere's own titles.` : "All SUN fonts are already installed."));
    setInstalling(false);
    if (host.fontsStatus) setFontState(host.fontsStatus());
  };
  const fontsReady = fontState && fontState.total > 0 && fontState.installed >= fontState.total;
  const fontsCard = fontsReady ? (
    <div className="fonts-ok"><Check size={14} /><span className="grow">All {BUNDLED_FONTS.length} SUN fonts are installed in Windows.</span><Btn size="sm" kind="ghost" disabled={installing} onClick={installFonts}>{installing ? "Checking…" : "Reinstall"}</Btn></div>
  ) : (
    <Card title="Use SUN fonts in Premiere">
      <p className="hint">Renders always use the bundled fonts. Install them in Windows to use them in Premiere’s own titles and in SUN live text. They install for your user only, so no admin rights are needed.{fontState && fontState.installed > 0 ? ` ${fontState.installed} of ${fontState.total} font files are installed.` : ""}</p>
      <Btn icon={HardDriveDownload} disabled={installing} onClick={installFonts}>{installing ? "Installing…" : fontState && fontState.installed > 0 ? "Install the missing fonts" : `Install ${BUNDLED_FONTS.length} fonts`}</Btn>
    </Card>
  );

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
      <span className="tag">{W}×{H} · {total.toFixed(1)}s{editing ? " · editing " + editing.name : styleEdit ? " · style " + styleEdit : ""}</span>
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
      <input className="input grow" autoFocus placeholder="Style name" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setNaming(null); if (e.key === "Enter" && naming.trim()) saveStyle(naming.trim()); }} />
      <Btn kind="primary" disabled={!naming.trim()} onClick={() => saveStyle(naming.trim())}>{styleEdit && naming.trim() === styleEdit ? "Update" : "Save"}</Btn>
      <Btn kind="ghost" onClick={() => setNaming(null)}>Cancel</Btn>
    </div>
  ) : (
    <div className="foot-wrap">
      {!editing && (
        <div className="out-mode">
          <Seg value={outMode} onChange={setOutMode} options={[["render", "Rendered clip"], ["live", "Live text"]]} />
          <span className="hint">{outMode === "live" ? "Premiere text you edit in the Properties panel. Keeps font, size, colour, outline, shadow, position and the entrance." + (fontsReady ? "" : " Install the SUN fonts (Text tab) so Premiere has the same fonts.") : "Every effect: gradients, 3D, glow, per-word animation."}</span>
        </div>
      )}
      <div className="foot">
        {editing ? (
          <>
            <Btn kind="primary" size="lg" className="grow" icon={RefreshCw} onClick={updateClip} title={"Re-render and update " + editing.name + " on the timeline"}>Update clip</Btn>
            <Btn size="lg" icon={Plus} onClick={addToTimeline} title="Keep the original clip and add this design as a new clip">Add as new</Btn>
            <Btn size="lg" kind="ghost" icon={X} onClick={() => setEditing(null)} aria-label="Stop editing the clip" title="Stop editing the clip" />
          </>
        ) : (
          <>
            <Btn kind="primary" size="lg" className="grow" icon={Plus} onClick={addToTimeline} title={outMode === "live" ? "Place live text you can edit in Premiere" : "Render this text and place it on a free track at the playhead"}>Add to timeline</Btn>
            {outMode === "render" && <Btn size="lg" icon={Download} onClick={loadSelected} title="Load the design of the selected SUN text clip so you can change it" aria-label="Edit selected clip">Edit</Btn>}
          </>
        )}
        <Btn size="lg" icon={Save} onClick={() => setNaming(styleEdit || "")} aria-label={styleEdit ? "Update style" : "Save style"} title={styleEdit ? `Update the style "${styleEdit}"` : "Save this design as a reusable style"} />
      </div>
    </div>
  );

  const controls = (
    <>
      {picked && (!editing || picked.path !== editing.path) && (
        <div className="picked">
          <Pencil size={14} />
          <span className="grow"><b>{picked.name}</b> is selected on the timeline</span>
          <Btn size="sm" kind="primary" onClick={() => startEditing(picked.path, picked.name, picked.spec)}>Edit this clip</Btn>
        </div>
      )}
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
                    {p.custom && <i className="edit" role="button" aria-label={"Edit style " + p.name} title="Edit this style" onClick={(e) => { e.stopPropagation(); editStyle(p); }}><Pencil size={11} /></i>}
                    {p.custom && <i className="del" role="button" aria-label={"Delete style " + p.name} title="Delete this style" onClick={(e) => { e.stopPropagation(); if (styleEdit === p.name) setStyleEdit(null); setCustom(host.deleteTextPreset(p.name).slice()); }}><X size={11} /></i>}
                  </button>
                ))}
              </div>
            )}
        </>
      )}

      {(view === "text" || view === "look" || view === "animate") && <StyleControls view={view} spec={spec} up={up} fontGroups={fontGroups} fontCats={fontCats} extra={view === "text" ? fontsCard : null} />}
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
