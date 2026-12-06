/**
 * Live text: a SUN design turned into a native Premiere text graphic, so it
 * can be edited afterwards in Premiere's Properties panel (text, font, size,
 * fill, stroke, shadow, background) like any title made with the Type tool.
 *
 * Premiere text keeps one style per text layer, so the parts of a design that
 * are drawn per word or per letter (accent words, gradients, 3D, glow, shine,
 * background box, per-word animation) fall back to their nearest plain
 * equivalent: the fill uses the main colour, gradients their first colour, a
 * glow becomes a soft shadow, and the entrance becomes keyframes on the whole
 * graphic. A background can be switched on afterwards in the Properties panel.
 */
import { layoutText, normalizeSpec } from "./text";
import { BUNDLED_FONTS } from "./fonts";

const WEIGHT_PS = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };

/** PostScript name Premiere uses for a family at a weight and style. */
export function psName(family, weight = 400, italic = false) {
  const fam = BUNDLED_FONTS.find((f) => f.family === family);
  const w = Number(weight) || 400;
  if (fam) {
    // prefer the file with the right style, then any file
    const files = [...fam.files.filter((f) => (f.style === "italic") === !!italic), ...fam.files];
    for (const f of files) {
      if (typeof f.ps === "string") {
        const [a, b] = String(f.weight).split(" ").map(Number);
        if (w === a || (b && w >= a && w <= b)) return f.ps;
      } else if (f.ps && typeof f.ps === "object") {
        const keys = Object.keys(f.ps), want = w + (italic ? "i" : "");
        if (f.ps[want]) return f.ps[want];
        // nearest named weight in this style
        const same = keys.filter((k) => k.endsWith("i") === !!italic);
        if (same.length) {
          const best = same.reduce((x, y) => (Math.abs(parseInt(y, 10) - w) < Math.abs(parseInt(x, 10) - w) ? y : x));
          return f.ps[best];
        }
      }
    }
    const first = fam.files[0];
    if (typeof first.ps === "string") return first.ps;
  }
  // an installed Windows font: Family-Weight, the usual PostScript pattern
  const base = String(family || "Arial").replace(/[^A-Za-z0-9]/g, "");
  const style = (w === 400 ? (italic ? "Italic" : "Regular") : WEIGHT_PS[w] + (italic ? "Italic" : ""));
  return base + "-" + style;
}

let measureCtx = null;
/** The design's lines as the preview wraps them, or null where there is no canvas. */
function wrapped(s, W, H) {
  try {
    if (typeof document === "undefined") return null;
    if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
    const L = layoutText(measureCtx, s, W, H);
    return L.lines.map((ln) => ln.words.map((w) => w.text).join(" ")).filter(Boolean).join("\n");
  } catch (e) { return null; }
}

const hexToRgb = (hex) => {
  const h = String(hex || "#ffffff").replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};

/** Entrances a native graphic can do with keyframes on its own transform. */
const ENTRANCE = {
  none: null, fade: "fade", rise: "slideUp", fall: "slideDown", blurRise: "slideUp", softZoom: "zoomOut", track: "fade", wipe: "fade",
  slideUp: "slideUp", slideDown: "slideDown", slideLeft: "slideLeft", slideRight: "slideRight", pop: "pop", zoomIn: "zoomIn", zoomOut: "zoomOut",
  rotate: "rotate", spin: "spin", flip: "pop", stretch: "pop", drop: "drop", blur: "fade", typewriter: "fade",
};

/**
 * Everything sunPlaceLive needs to build the graphic, in sequence pixels.
 * W, H: sequence frame size.
 */
export function liveParams(specIn, W = 1080, H = 1920) {
  const s = normalizeSpec(specIn);
  const k = W / 1080;                                  // spec pixels are for a 1080-wide frame
  // Premiere's title does not wrap, so break the lines exactly where the SUN preview does
  let text = wrapped(s, W, H);
  if (text === null) { text = String(s.text || "").replace(/\*/g, ""); if (s.upper) text = text.toUpperCase(); }
  const fill = s.fill.type === "gradient" ? s.fill.from : s.fill.color;
  return {
    text: text.replace(/\n/g, "\r"),
    font: psName(s.font, s.weight, s.italic),
    family: s.font,
    size: Math.round(s.size * k * 10) / 10,
    scale: Math.round(s.scale * 1000) / 10,          // percent
    tracking: Math.round((s.tracking / Math.max(1, s.size)) * 1000), // Premiere tracking is 1/1000 em
    leading: 0,
    align: s.align === "left" ? 0 : s.align === "right" ? 1 : 2,
    fill: hexToRgb(fill),
    stroke: s.stroke.on ? { color: hexToRgb(s.stroke.type === "gradient" ? s.stroke.from : s.stroke.color), width: Math.round(s.stroke.width * k * 10) / 10 } : null,
    shadow: s.shadow.on || s.glow.on
      ? s.glow.on && !s.shadow.on
        ? { color: hexToRgb(s.glow.color), opacity: 90, blur: Math.round(s.glow.strength * k), distance: 0, angle: 135 }
        : { color: hexToRgb(s.shadow.color), opacity: Math.round(s.shadow.opacity * 100), blur: Math.round(s.shadow.blur * k), distance: Math.round(Math.hypot(s.shadow.x, s.shadow.y) * k), angle: Math.round((Math.atan2(-s.shadow.y, s.shadow.x) * 180) / Math.PI + 180 + 360) % 360 }
      : null,
    box: s.box.on ? { color: hexToRgb(s.box.color), opacity: Math.round(s.box.opacity * 100), pad: Math.round(Math.max(s.box.padX, s.box.padY) * k), radius: Math.round(s.box.radius * k) } : null,
    x: s.x, y: s.y,                                   // 0..1 of the frame
    rotation: s.rotation,
    entrance: ENTRANCE[s.in.type] || null,
    inDur: Math.max(0.05, Math.min(2, s.in.dur || 0.4)),
    outFade: s.out.type && s.out.type !== "none" ? Math.max(0.05, Math.min(1.5, s.out.dur || 0.3)) : 0,
    distance: Math.round((s.in.distance || 120) * k),
  };
}

/** One live-text clip per caption: the caption design with that caption's text. */
export function liveCaptionParams(specIn, chunks, opts, W, H) {
  const base = normalizeSpec({ ...specIn, y: opts.y, out: { type: "none" } });
  const shape = (t) => {
    let x = String(t || "").replace(/\*/g, "");
    if (opts.stripPunct) x = x.replace(/[.,!?;:…"“”]+/g, "");
    if (opts.textCase === "upper") x = x.toUpperCase(); else if (opts.textCase === "lower") x = x.toLowerCase();
    return x.replace(/\s+/g, " ").trim();
  };
  return chunks.map((c, i) => {
    const next = chunks[i + 1];
    const end = next && next.s - c.e < 0.35 ? next.s : c.e + 0.15;
    const p = liveParams({ ...base, text: shape(c.text), in: { ...base.in, dur: Math.min(base.in.dur, 0.3) } }, W, H);
    return { ...p, start: c.s, dur: Math.max(0.2, end - c.s) };
  }).filter((p) => p.text);
}
