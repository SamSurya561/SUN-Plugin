/**
 * SUN text engine — lays out and animates text on a Canvas 2D context.
 *
 * The same function draws the live preview in the panel and every frame of
 * the clip that is rendered to the timeline, so what you see is what you get.
 * All pixel values in a spec are for a 1080-wide frame and scale with it.
 *
 * Words wrapped in *stars* are "accent" words. They can take their own
 * colour and, with accentType on, their own font, weight, italic and size —
 * which is how serif + script and sans + serif pairings are built.
 */
import { makeEase } from "./easing";

export const DEFAULT_TEXT = {
  text: "YOUR TEXT\n*HERE*",
  font: "Montserrat",
  weight: 800,
  italic: false,
  upper: false,
  size: 110,
  tracking: 0,
  lineHeight: 1.12,
  align: "center",
  wrap: 0.88,
  fill: { type: "solid", color: "#FFFFFF", from: "#FFD400", mid: "#FFFFFF", to: "#FF7A18", angle: 90, stops: 2 },
  accent: "#FFD400",
  accentType: { on: false, font: "Great Vibes", weight: 400, italic: false, scale: 1.2 },
  stroke: { on: false, type: "solid", color: "#000000", from: "#FFD400", to: "#FF3B8D", width: 8 },
  stroke2: { on: false, color: "#000000", width: 16 },
  extrude: { on: false, color: "#000000", depth: 14, angle: 60, fade: true },
  glow: { on: false, color: "#FF2D95", strength: 30 },
  shine: { on: false, color: "#FFFFFF", speed: 0.8, width: 0.22, opacity: 0.85 },
  sweep: { on: false, color: "#FFD400", keep: false, scale: 1.08 },
  shadow: { on: true, color: "#000000", opacity: 0.55, blur: 18, x: 0, y: 8 },
  box: { on: false, mode: "block", style: "solid", color: "#000000", opacity: 0.75, padX: 34, padY: 20, radius: 22 },
  logo: { on: false, src: "", size: 0.16, gap: 30 },
  mark: { on: false, color: "#FFD400", opacity: 1, height: 0.62, pad: 14, radius: 10, offset: 0.08 },
  rule: { on: false, mode: "both", color: "#FFFFFF", opacity: 0.7, width: 2, length: 0.5, gap: 28 },
  x: 0.5, y: 0.5, scale: 1, rotation: 0,
  duration: 3,
  in: { type: "pop", dur: 0.5, split: "word", stagger: 0.07, distance: 140, ease: { kind: "spring", amp: 1, freq: 1.6, decay: 6 } },
  out: { type: "fade", dur: 0.3, split: "none", stagger: 0, distance: 140, ease: { kind: "bezier", p: [0.42, 0, 1, 1] } },
  loop: { type: "none", amount: 10, speed: 1 },
};

/**
 * Where an element starts from (in) or ends up (out). k = 1 means fully displaced.
 * mask: moves through a clip the height of its line (a reveal).
 * wipe: revealed by a clip that sweeps left to right.
 * spread: letters start pushed away from the centre (tracking in).
 */
export const ANIMS = {
  none: { label: "None" },
  fade: { label: "Fade", fade: 1 },
  rise: { label: "Mask Rise", dy: 1, mask: 1 },
  fall: { label: "Mask Drop", dy: -1, mask: 1 },
  blurRise: { label: "Blur Rise", dy: 0.4, blur: 18, fade: 1 },
  softZoom: { label: "Soft Zoom", s: 1.16, blur: 12, fade: 1 },
  track: { label: "Tracking In", spread: 0.55, blur: 6, fade: 1 },
  wipe: { label: "Wipe", wipe: 1 },
  slideUp: { label: "Slide Up", dy: 1, fade: 1 },
  slideDown: { label: "Slide Down", dy: -1, fade: 1 },
  slideLeft: { label: "Slide Left", dx: 1, fade: 1 },
  slideRight: { label: "Slide Right", dx: -1, fade: 1 },
  pop: { label: "Pop", s: 0, fade: 1 },
  zoomIn: { label: "Zoom In", s: 0.4, fade: 1 },
  zoomOut: { label: "Zoom Out", s: 2.4, fade: 1 },
  rotate: { label: "Rotate", rot: -24, s: 0.6, fade: 1 },
  spin: { label: "Spin", rot: -200, s: 0.2, fade: 1 },
  flip: { label: "Flip", sy: 0, fade: 1 },
  stretch: { label: "Stretch", sx: 0, fade: 1 },
  drop: { label: "Drop", dy: -2.6, fade: 1 },
  blur: { label: "Blur", blur: 26, fade: 1 },
  typewriter: { label: "Typewriter", type: 1 },
};
export const LOOPS = { none: "None", float: "Float", pulse: "Pulse", breathe: "Breathe", wave: "Wave", shake: "Shake", swing: "Swing", wiggle: "Wiggle", glitch: "Glitch", flicker: "Flicker" };
export const SPLITS = { none: "All", line: "Line", word: "Word", letter: "Letter" };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function hexA(hex, a) {
  const h = String(hex || "#000").replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  return `rgba(${parseInt(f.slice(0, 2), 16)},${parseInt(f.slice(2, 4), 16)},${parseInt(f.slice(4, 6), 16)},${a})`;
}

function graphemes(str) {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(str), (s) => s.segment);
  }
  return Array.from(str);
}

export function fontString(spec, px) {
  return `${spec.italic ? "italic " : ""}${spec.weight || 400} ${px}px "${spec.font}", "Segoe UI", Arial, sans-serif`;
}

/** Font for a word: the accent type when it is on and the word is starred. */
function wordFont(spec, accent, px) {
  const a = spec.accentType;
  if (accent && a && a.on) {
    return { font: `${a.italic ? "italic " : ""}${a.weight || 400} ${px * (a.scale || 1)}px "${a.font || spec.font}", "${spec.font}", "Segoe UI", Arial, sans-serif`, scale: a.scale || 1 };
  }
  return { font: fontString(spec, px), scale: 1 };
}

/** Fill in any missing fields so old or partial specs always render. */
export function normalizeSpec(spec) {
  const d = DEFAULT_TEXT, s = spec || {};
  return {
    ...d, ...s,
    fill: { ...d.fill, ...(s.fill || {}) },
    accentType: { ...d.accentType, ...(s.accentType || {}) },
    stroke: { ...d.stroke, ...(s.stroke || {}) },
    stroke2: { ...d.stroke2, ...(s.stroke2 || {}) },
    extrude: { ...d.extrude, ...(s.extrude || {}) },
    glow: { ...d.glow, ...(s.glow || {}) },
    shine: { ...d.shine, ...(s.shine || {}) },
    sweep: { ...d.sweep, ...(s.sweep || {}) },
    shadow: { ...d.shadow, ...(s.shadow || {}) },
    box: { ...d.box, ...(s.box || {}) },
    logo: { ...d.logo, ...(s.logo || {}) },
    mark: { ...d.mark, ...(s.mark || {}) },
    rule: { ...d.rule, ...(s.rule || {}) },
    in: { ...d.in, ...(s.in || {}), ease: { ...((s.in && s.in.ease) || d.in.ease) } },
    out: { ...d.out, ...(s.out || {}), ease: { ...((s.out && s.out.ease) || d.out.ease) } },
    loop: { ...d.loop, ...(s.loop || {}) },
  };
}

const capCache = new Map();
/** Half the cap height of a font, used to centre mixed fonts on one baseline. */
function halfCap(ctx, font, px) {
  const key = font;
  if (capCache.has(key)) return capCache.get(key);
  let v = px * 0.35;
  try {
    const m = ctx.measureText("H");
    if (m.actualBoundingBoxAscent > 0) v = m.actualBoundingBoxAscent / 2;
  } catch (e) { /* older engines: keep the estimate */ }
  if (capCache.size > 400) capCache.clear();
  capCache.set(key, v);
  return v;
}

/**
 * Break the text into lines, words and letters with exact positions.
 * *word* marks an accent word.
 */
export function layoutText(ctx, spec, W, H) {
  const k = W / 1080;
  const px = Math.max(4, spec.size * k * (spec.scale || 1));
  const baseFont = fontString(spec, px);
  ctx.font = baseFont;
  const ls = (spec.tracking || 0) * k * (spec.scale || 1);
  const spaceW = ctx.measureText(" ").width + ls;
  const measure = (s, font) => { ctx.font = font; return ctx.measureText(s).width + ls * graphemes(s).length; };
  const maxW = W * (spec.wrap || 0.88);
  const accentTypeOn = spec.accentType && spec.accentType.on;

  const raw = String(spec.text).split("\n");
  const lines = [];
  for (const src of raw) {
    // tokenise, tracking the *accent* state across words
    let accent = false;
    const words = [];
    for (const tok of src.split(/\s+/).filter(Boolean)) {
      let t = tok, a = accent;
      if (t.startsWith("*")) { a = true; accent = true; t = t.slice(1); }
      if (t.endsWith("*")) { accent = false; t = t.slice(0, -1); a = true; }
      // uppercase everything except accent words set in their own (often script) face
      if (spec.upper && !(a && accentTypeOn)) t = t.toUpperCase();
      if (!t) continue;
      const wf = wordFont(spec, a, px);
      words.push({ text: t, accent: a, font: wf.font, scale: wf.scale, w: measure(t, wf.font) });
    }
    // greedy wrap
    let cur = [], curW = 0;
    for (const w of words) {
      const add = (cur.length ? spaceW : 0) + w.w;
      if (cur.length && curW + add > maxW) { lines.push({ words: cur, w: curW }); cur = [w]; curW = w.w; }
      else { cur.push(w); curW += add; }
    }
    lines.push({ words: cur, w: curW });
  }

  const lhBase = px * (spec.lineHeight || 1.12);
  for (const ln of lines) {
    ln.scale = Math.max(1, ...ln.words.map((w) => w.scale));
    ln.lh = lhBase * (ln.scale > 1 ? 1 + (ln.scale - 1) * 0.6 : 1);
  }
  const blockW = Math.max(1, ...lines.map((l) => l.w));
  const blockH = lines.reduce((a, l) => a + l.lh, 0);
  const cx = W * spec.x, cy = H * spec.y;
  const left = cx - blockW / 2, top = cy - blockH / 2;

  let wi = 0, li = 0, yAcc = top;
  lines.forEach((line, i) => {
    line.index = i;
    line.y = yAcc + line.lh / 2;
    yAcc += line.lh;
    line.x = spec.align === "left" ? left : spec.align === "right" ? left + blockW - line.w : left + (blockW - line.w) / 2;
    line.cx = line.x + line.w / 2;
    // one baseline per line, placed so the tallest face is optically centred
    let off = 0;
    for (const w of line.words) { ctx.font = w.font; off = Math.max(off, halfCap(ctx, w.font, px * w.scale)); }
    line.by = line.y + (off || px * 0.35);
    let x = line.x;
    line.words.forEach((w) => {
      w.x = x; w.y = line.y; w.by = line.by; w.cx = x + w.w / 2; w.line = i; w.index = wi++;
      // per-letter offsets measured as prefixes so kerning stays correct
      ctx.font = w.font;
      const gs = graphemes(w.text);
      let acc = "";
      w.letters = gs.map((ch, n) => {
        const off2 = ctx.measureText(acc).width + ls * n;
        acc += ch;
        const cw = ctx.measureText(acc).width + ls * (n + 1) - off2;
        return { ch, x: w.x + off2, w: cw, cx: w.x + off2 + cw / 2, y: line.y, by: line.by, line: i, word: w.index, index: li++, accent: w.accent, font: w.font };
      });
      x += w.w + spaceW;
    });
  });
  ctx.font = baseFont;

  return { lines, px, ls, lh: lhBase, k, block: { x: left, y: top, w: blockW, h: blockH, cx, cy }, wordCount: wi, letterCount: li };
}

function groupCount(L, split) {
  return split === "letter" ? L.letterCount : split === "word" ? L.wordCount : split === "line" ? L.lines.length : 1;
}
function groupOf(unit, split, isLetter) {
  if (split === "letter") return isLetter ? unit.index : unit.letters ? unit.letters[0].index : 0;
  if (split === "word") return isLetter ? unit.word : unit.index;
  if (split === "line") return unit.line;
  return 0;
}
function pivotOf(unit, split, L, words) {
  if (split === "line") { const ln = L.lines[unit.line]; return [ln.cx, ln.y]; }
  if (split === "none") return [L.block.cx, L.block.cy];
  if (split === "word" && unit.word !== undefined) { const w = words[unit.word]; if (w) return [w.cx, w.y]; }
  return [unit.cx, unit.y];
}
/** Horizontal extent of the group a unit animates with (for wipes). */
function extentOf(unit, split, L, words) {
  if (split === "none") return [L.block.x, L.block.w];
  if (split === "line") { const ln = L.lines[unit.line]; return [ln.x, ln.w]; }
  if (split === "word" && unit.word !== undefined) { const w = words[unit.word]; if (w) return [w.x, w.w]; }
  return [unit.x, unit.w];
}

/** Deterministic smooth noise for shake / wiggle. */
function noise1(x) {
  const i = Math.floor(x), f = x - i, h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const easeInOutCubic = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

/**
 * Draw one frame.
 * @param t seconds from the start of the clip
 */
export function renderText(ctx, specIn, t, W, H, opts = {}) {
  const spec = opts.normalized ? specIn : normalizeSpec(specIn);
  if (opts.clear !== false) ctx.clearRect(0, 0, W, H);
  if (!String(spec.text).trim()) return;

  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const L = layoutText(ctx, spec, W, H);
  const { k, block } = L;
  const ls = L.ls;
  const sc = spec.scale || 1;
  const words = [];
  for (const ln of L.lines) for (const w of ln.words) words[w.index] = w;

  const A = spec.in, B = spec.out;
  const inDef = ANIMS[A.type] || ANIMS.none, outDef = ANIMS[B.type] || ANIMS.none;
  const easeIn = makeEase(A.ease), easeOut = makeEase(B.ease);
  const tw = (X) => (X.type === "typewriter" && X.split === "none" ? "letter" : X.split);
  const inSplit = tw(A), outSplit = tw(B);
  const perLetter = inSplit === "letter" || outSplit === "letter" || spec.loop.type === "wave" || !!inDef.spread || !!outDef.spread;
  const nOut = groupCount(L, outSplit);
  const nIn = groupCount(L, inSplit);
  const dur = spec.duration;
  const outStart = dur - (B.type === "none" ? 0 : B.dur + (nOut - 1) * (B.stagger || 0));

  /* whole-block loop motion */
  const lp = spec.loop, lt = t * (lp.speed || 1), amt = (lp.amount || 0);
  let gdx = 0, gdy = 0, grot = 0, gs = 1;
  if (lp.type === "float") gdy = Math.sin(lt * Math.PI * 2 * 0.5) * amt * k;
  else if (lp.type === "pulse") gs = 1 + Math.sin(lt * Math.PI * 2) * amt / 200;
  else if (lp.type === "breathe") gs = 1 + (t / Math.max(0.1, dur)) * amt / 250; // slow, steady push-in
  else if (lp.type === "shake") { gdx = noise1(lt * 14) * amt * k * 0.6; gdy = noise1(lt * 14 + 50) * amt * k * 0.6; }
  else if (lp.type === "swing") grot = Math.sin(lt * Math.PI * 2 * 0.5) * amt * 0.25;
  else if (lp.type === "wiggle") { gdx = noise1(lt * 2.2) * amt * k; gdy = noise1(lt * 2.2 + 9) * amt * k; grot = noise1(lt * 1.7 + 20) * amt * 0.12; }
  // glitch: short bursts of RGB split and sliced offsets; flicker: neon-tube dropouts
  const glitchAmt = lp.type === "glitch" ? Math.max(0, noise1(lt * 3.1) - 0.15) / 0.85 * amt : 0;
  let gAlpha = 1;
  if (lp.type === "flicker") { const n = noise1(lt * 9); gAlpha = n > 0.55 ? 0.25 + 0.5 * (1 - n) : n < -0.8 ? 0.6 : 1; }

  ctx.translate(block.cx + gdx, block.cy + gdy);
  ctx.rotate(((spec.rotation || 0) + grot) * Math.PI / 180);
  ctx.scale(gs, gs);
  ctx.translate(-block.cx, -block.cy);

  /* envelope for things that have no per-unit animation (box, rules) */
  const inSpan = A.type === "none" ? 0 : A.dur + (nIn - 1) * (A.stagger || 0);
  const envIn = A.type === "none" ? 1 : clamp(t / Math.max(0.001, A.dur * 0.6), 0, 1);
  const envOut = B.type === "none" ? 1 : clamp((dur - t) / Math.max(0.001, B.dur * 0.6), 0, 1);
  const env = envIn * envOut;

  if (spec.box.on && env > 0) {
    const b = spec.box, padX = b.padX * k * sc, padY = b.padY * k * sc, r = b.radius * k * sc;
    ctx.save();
    ctx.globalAlpha = env * b.opacity * gAlpha;
    ctx.beginPath();
    if (b.mode === "line") {
      for (const ln of L.lines) if (ln.words.length) rr(ctx, ln.x - padX, ln.y - ln.lh / 2 - padY * 0.35, ln.w + padX * 2, ln.lh + padY * 0.7, r);
    } else rr(ctx, block.x - padX, block.y - padY, block.w + padX * 2, block.h + padY * 2, r);
    if (b.style === "glass") {
      // frosted card: soft vertical sheen plus a hairline highlight edge
      const g = ctx.createLinearGradient(0, block.y - padY, 0, block.y + block.h + padY);
      g.addColorStop(0, hexA(b.color, 0.34)); g.addColorStop(1, hexA(b.color, 0.12));
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = Math.max(1, 1.5 * k * sc); ctx.strokeStyle = hexA("#FFFFFF", 0.32); ctx.stroke();
    } else if (b.style === "outline") {
      ctx.lineWidth = Math.max(1, 3 * k * sc); ctx.strokeStyle = b.color; ctx.stroke();
    } else { ctx.fillStyle = b.color; ctx.fill(); }
    ctx.restore();
  }

  /* brand logo above the text */
  if (spec.logo.on && spec.logo.src && env > 0) {
    const img = logoImage(spec.logo.src);
    if (img && img.complete && img.naturalWidth) {
      const lw = W * spec.logo.size * sc, lh = lw * (img.naturalHeight / img.naturalWidth);
      ctx.save();
      ctx.globalAlpha = env * gAlpha;
      ctx.drawImage(img, block.cx - lw / 2, block.y - spec.logo.gap * k * sc - lh, lw, lh);
      ctx.restore();
    }
  }

  /* thin editorial rules that draw out from the centre */
  if (spec.rule.on) {
    const R = spec.rule;
    const grow = A.type === "none" ? 1 : easeInOutCubic(t / Math.max(0.2, Math.min(1.2, inSpan + 0.2)));
    const fadeOut = B.type === "none" ? 1 : clamp((dur - t) / Math.max(0.001, B.dur), 0, 1);
    const len = Math.max(block.w * R.length, 40 * k) * grow, th = Math.max(0.5, R.width * k * sc), gap = R.gap * k * sc;
    ctx.save();
    ctx.globalAlpha = R.opacity * fadeOut;
    ctx.fillStyle = R.color;
    const bar = (x, y, w) => ctx.fillRect(x, y - th / 2, w, th);
    if (R.mode === "sides") {
      const sideLen = Math.max(60 * k, block.w * R.length * 0.5) * grow;
      bar(block.x - gap - sideLen, block.cy, sideLen);
      bar(block.x + block.w + gap, block.cy, sideLen);
    } else {
      if (R.mode === "both" || R.mode === "above") bar(block.cx - len / 2, block.y - gap, len);
      if (R.mode === "both" || R.mode === "below") bar(block.cx - len / 2, block.y + block.h + gap, len);
    }
    ctx.restore();
  }

  /* highlight bars behind accent words; they sweep in after the word lands */
  if (spec.mark.on) {
    const M = spec.mark;
    ctx.save();
    ctx.fillStyle = M.color;
    for (const w of words) {
      if (!w || !w.accent) continue;
      const gi = groupOf(w, inSplit, false);
      const start = A.type === "none" ? 0 : gi * (A.stagger || 0) + A.dur * 0.35;
      const p = easeOutCubic((t - start) / 0.45);
      if (p <= 0) continue;
      const go = groupOf(w, outSplit, false);
      const po = B.type === "none" ? 0 : clamp((t - outStart - go * (B.stagger || 0)) / Math.max(0.001, B.dur), 0, 1);
      const ln = L.lines[w.line];
      const pad = M.pad * k * sc, h = ln.lh * M.height, y = w.y - h / 2 + ln.lh * (M.offset || 0);
      ctx.globalAlpha = M.opacity * (1 - po);
      ctx.beginPath();
      rr(ctx, w.x - pad, y, (w.w + pad * 2) * p, h, M.radius * k * sc);
      ctx.fill();
    }
    ctx.restore();
  }

  /* fill style (gradient spans the whole block) */
  let fill = spec.fill.color;
  if (spec.fill.type === "gradient") {
    const a = (spec.fill.angle || 0) * Math.PI / 180, hx = Math.cos(a) * block.w / 2, hy = Math.sin(a) * block.h / 2;
    const g = ctx.createLinearGradient(block.cx - hx, block.cy - hy, block.cx + hx, block.cy + hy);
    g.addColorStop(0, spec.fill.from);
    if (spec.fill.stops === 3) g.addColorStop(0.5, spec.fill.mid);
    g.addColorStop(1, spec.fill.to);
    fill = g;
  }

  const units = [];
  for (const ln of L.lines) for (const w of ln.words) { if (perLetter) units.push(...w.letters); else units.push(w); }

  const sh = spec.shadow;
  const setShadow = (on) => {
    if (on && sh.on) { ctx.shadowColor = hexA(sh.color, sh.opacity); ctx.shadowBlur = sh.blur * k * sc; ctx.shadowOffsetX = sh.x * k * sc; ctx.shadowOffsetY = sh.y * k * sc; }
    else { ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
  };

  for (const u of units) {
    const isLetter = u.ch !== undefined;
    const ln = L.lines[u.line];
    /* in */
    const gi = groupOf(u, inSplit, isLetter);
    const pIn = A.type === "none" ? 1 : clamp((t - gi * (A.stagger || 0)) / Math.max(0.001, A.dur), 0, 1);
    if (A.type !== "none" && pIn <= 0) continue;
    const kIn = inDef.type ? 0 : 1 - easeIn(pIn);
    /* out */
    const go = groupOf(u, outSplit, isLetter);
    const pOut = B.type === "none" ? 0 : clamp((t - outStart - go * (B.stagger || 0)) / Math.max(0.001, B.dur), 0, 1);
    if (outDef.type && pOut > 0) continue;                    // typewriter out: just disappears
    if (B.type !== "none" && pOut >= 1) continue;
    const kOut = outDef.type ? 0 : easeOut(pOut);

    const dIn = inDef.mask ? ln.lh * 1.05 : (A.distance || 0) * k * sc;
    const dOut = outDef.mask ? ln.lh * 1.05 : (B.distance || 0) * k * sc;
    let dx = (inDef.dx || 0) * dIn * kIn - (outDef.dx || 0) * dOut * kOut;
    let dy = (inDef.dy || 0) * dIn * kIn - (outDef.dy || 0) * dOut * kOut;
    if (inDef.spread) dx += (u.cx - block.cx) * inDef.spread * kIn;
    if (outDef.spread) dx += (u.cx - block.cx) * outDef.spread * kOut;
    const mixS = (def, kk, key) => (def[key] === undefined ? 1 : 1 + (def[key] - 1) * kk);
    const s = mixS(inDef, kIn, "s") * mixS(outDef, kOut, "s");
    const sx = s * mixS(inDef, kIn, "sx") * mixS(outDef, kOut, "sx");
    const sy = s * mixS(inDef, kIn, "sy") * mixS(outDef, kOut, "sy");
    const rot = (inDef.rot || 0) * kIn + (outDef.rot || 0) * -kOut;
    const blur = (inDef.blur || 0) * clamp(kIn, 0, 1) + (outDef.blur || 0) * clamp(kOut, 0, 1);
    let alpha = 1;
    if (inDef.fade) alpha *= clamp(pIn / 0.55, 0, 1);
    if (outDef.fade) alpha *= 1 - clamp((pOut - 0.3) / 0.7, 0, 1);
    if (alpha <= 0.003) continue;

    if (lp.type === "wave") dy += Math.sin(lt * Math.PI * 2 - u.index * 0.55) * amt * k;
    if (glitchAmt > 0) dx += noise1(lt * 23 + u.line * 7.3) * glitchAmt * k * 1.6;

    /* karaoke sweep: words light up one after another between the in and out animations */
    let swept = false, swScale = 1;
    if (spec.sweep.on) {
      const wIdx = isLetter ? u.word : u.index;
      const s0 = inSpan * 0.6, s1 = Math.max(s0 + 0.1, outStart);
      const active = Math.floor(clamp((t - s0) / (s1 - s0), 0, 0.9999) * L.wordCount);
      if (wIdx === active && t >= s0) { swept = true; swScale = spec.sweep.scale || 1; }
      else if (spec.sweep.keep && wIdx < active) swept = true;
    }

    ctx.save();
    /* reveal clips, set before the unit moves so the window stays put */
    const masking = (inDef.mask && pIn < 1) || (outDef.mask && pOut > 0);
    const wiping = (inDef.wipe && pIn < 1) || (outDef.wipe && pOut > 0);
    if (masking || wiping) {
      ctx.beginPath();
      const bandTop = ln.y - ln.lh * 0.62, bandH = ln.lh * 1.24;
      if (wiping) {
        const useOut = outDef.wipe && pOut > 0;
        const [ex, ew] = extentOf(u, useOut ? outSplit : inSplit, L, words);
        const pad = L.px * 0.25;
        const full = ew + pad * 2;
        if (useOut) ctx.rect(ex - pad + full * kOut, bandTop, full * (1 - kOut), bandH);
        else ctx.rect(ex - pad, bandTop, full * (1 - kIn), bandH);
      } else ctx.rect(-W, bandTop, W * 3, bandH);
      ctx.clip();
    }

    const pin = pIn < 1 ? pivotOf(u, inSplit, L, words) : pivotOf(u, pOut > 0 ? outSplit : inSplit, L, words);
    ctx.translate(pin[0] + dx, pin[1] + dy);
    if (rot) ctx.rotate(rot * Math.PI / 180);
    const fsx = sx * swScale, fsy = sy * swScale;
    if (fsx !== 1 || fsy !== 1) ctx.scale(Math.max(0.0001, fsx), Math.max(0.0001, fsy));
    ctx.translate(-pin[0], -pin[1]);
    ctx.globalAlpha = alpha * gAlpha;
    if (blur > 0.2 && "filter" in ctx) ctx.filter = `blur(${(blur * k).toFixed(1)}px)`;
    ctx.font = u.font;

    const run = (fn) => {
      if (isLetter) return fn(u.ch, u.x, u.by);
      if (!ls) return fn(u.text, u.x, u.by);
      for (const l of u.letters) fn(l.ch, l.x, l.by);
    };
    // the first layer drawn carries the drop shadow, so stacked layers do not double it
    let shadowDone = false;
    const layer = (draw) => { setShadow(!shadowDone); shadowDone = true; draw(); setShadow(false); };
    const unitFill = swept ? spec.sweep.color : u.accent ? spec.accent : fill;

    if (spec.glow.on && spec.glow.strength > 0) {
      // neon: two blurred passes in the glow colour under the letters
      ctx.save();
      ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
      ctx.shadowColor = spec.glow.color; ctx.fillStyle = spec.glow.color;
      ctx.shadowBlur = spec.glow.strength * 2.4 * k * sc; run((str, x, y) => ctx.fillText(str, x, y));
      ctx.shadowBlur = spec.glow.strength * 0.8 * k * sc; run((str, x, y) => ctx.fillText(str, x, y));
      ctx.restore();
    }
    if (spec.extrude.on && spec.extrude.depth > 0) {
      const ex = spec.extrude, a = (ex.angle || 0) * Math.PI / 180, steps = Math.min(80, Math.round(ex.depth * k * sc));
      const ux = Math.cos(a), uy = Math.sin(a);
      layer(() => {
        for (let i = steps; i >= 1; i--) {
          ctx.fillStyle = ex.fade ? hexA(ex.color, 0.55 + 0.45 * (1 - i / steps)) : ex.color;
          run((str, x, y) => ctx.fillText(str, x + ux * i, y + uy * i));
          if (i === steps) setShadow(false);
        }
      });
    }
    ctx.lineJoin = "round"; ctx.miterLimit = 2;
    if (spec.stroke2.on && spec.stroke2.width > 0) {
      ctx.lineWidth = spec.stroke2.width * 2 * k * sc;
      ctx.strokeStyle = spec.stroke2.color;
      layer(() => run((str, x, y) => ctx.strokeText(str, x, y)));
    }
    if (spec.stroke.on && spec.stroke.width > 0) {
      ctx.lineWidth = spec.stroke.width * 2 * k * sc;
      if (spec.stroke.type === "gradient") {
        const g = ctx.createLinearGradient(block.x, block.y, block.x + block.w, block.y + block.h);
        g.addColorStop(0, spec.stroke.from); g.addColorStop(1, spec.stroke.to);
        ctx.strokeStyle = g;
      } else ctx.strokeStyle = spec.stroke.color;
      layer(() => run((str, x, y) => ctx.strokeText(str, x, y)));
    }
    if (glitchAmt > 0.05) {
      // chromatic split ghosts
      const off = glitchAmt * 0.9 * k * sc;
      ctx.save();
      ctx.globalAlpha *= 0.75;
      ctx.fillStyle = "#FF2A6D"; run((str, x, y) => ctx.fillText(str, x - off, y));
      ctx.fillStyle = "#05D9E8"; run((str, x, y) => ctx.fillText(str, x + off, y));
      ctx.restore();
    }
    ctx.fillStyle = unitFill;
    layer(() => run((str, x, y) => ctx.fillText(str, x, y)));

    if (spec.shine.on) {
      // a soft highlight band that travels across the whole block
      const sh2 = spec.shine, period = 1 / Math.max(0.05, sh2.speed || 1);
      const ph = ((t % (period * 1.6)) / period) * 1.4 - 0.2;
      const gx0 = block.x - block.w * 0.2, gw = block.w * 1.4;
      const g = ctx.createLinearGradient(gx0, block.y, gx0 + gw, block.y + block.h * 0.6);
      const c = clamp(ph, 0, 1), hw = clamp(sh2.width || 0.2, 0.02, 0.6) / 2;
      g.addColorStop(0, hexA(sh2.color, 0));
      g.addColorStop(clamp(c - hw, 0.001, 0.998), hexA(sh2.color, 0));
      g.addColorStop(clamp(c, 0.002, 0.999), hexA(sh2.color, sh2.opacity));
      g.addColorStop(clamp(c + hw, 0.003, 0.9995), hexA(sh2.color, 0));
      g.addColorStop(1, hexA(sh2.color, 0));
      ctx.fillStyle = g;
      run((str, x, y) => ctx.fillText(str, x, y));
    }
    ctx.restore();
  }
  ctx.restore();
}

const logoCache = new Map();
/** Images for brand logos, loaded once per source. */
export function logoImage(src) {
  if (!src || typeof Image === "undefined") return null;
  if (!logoCache.has(src)) { const img = new Image(); img.src = src; logoCache.set(src, img); }
  return logoCache.get(src);
}
/** Resolve once a spec's logo (if any) has loaded, so renders never miss it. */
export function specImagesReady(spec) {
  const s = normalizeSpec(spec);
  const img = s.logo.on ? logoImage(s.logo.src) : null;
  if (!img || (img.complete && img.naturalWidth)) return Promise.resolve();
  return new Promise((r) => { img.onload = img.onerror = () => r(); setTimeout(r, 4000); });
}

function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shortest duration that still fits the in and out animations. */
export function minDuration(specIn) {
  const s = normalizeSpec(specIn);
  return Math.max(0.3, (s.in.type === "none" ? 0 : s.in.dur) + (s.out.type === "none" ? 0 : s.out.dur));
}
