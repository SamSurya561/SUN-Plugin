/**
 * SUN text engine — lays out and animates text on a Canvas 2D context.
 *
 * The same function draws the live preview in the panel and every frame of
 * the clip that is rendered to the timeline, so what you see is what you get.
 * All pixel values in a spec are for a 1080-wide frame and scale with it.
 */
import { makeEase } from "./easing";

export const DEFAULT_TEXT = {
  text: "YOUR TEXT\n*HERE*",
  font: "Arial Black",
  weight: 900,
  italic: false,
  upper: false,
  size: 110,
  tracking: 0,
  lineHeight: 1.12,
  align: "center",
  wrap: 0.88,
  fill: { type: "solid", color: "#FFFFFF", from: "#FFD400", to: "#FF7A18", angle: 90 },
  accent: "#FFD400",
  stroke: { on: false, color: "#000000", width: 8 },
  shadow: { on: true, color: "#000000", opacity: 0.55, blur: 18, x: 0, y: 8 },
  box: { on: false, mode: "block", color: "#000000", opacity: 0.75, padX: 34, padY: 20, radius: 22 },
  x: 0.5, y: 0.5, scale: 1, rotation: 0,
  duration: 3,
  in: { type: "pop", dur: 0.5, split: "word", stagger: 0.07, distance: 140, ease: { kind: "spring", amp: 1, freq: 1.6, decay: 6 } },
  out: { type: "fade", dur: 0.3, split: "none", stagger: 0, distance: 140, ease: { kind: "bezier", p: [0.42, 0, 1, 1] } },
  loop: { type: "none", amount: 10, speed: 1 },
};

/** Where an element starts from (in) or ends up (out). k = 1 means fully displaced. */
export const ANIMS = {
  none: { label: "None" },
  fade: { label: "Fade", fade: 1 },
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
export const LOOPS = { none: "None", float: "Float", pulse: "Pulse", wave: "Wave", shake: "Shake", swing: "Swing", wiggle: "Wiggle" };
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

/** Fill in any missing fields so old or partial specs always render. */
export function normalizeSpec(spec) {
  const d = DEFAULT_TEXT, s = spec || {};
  return {
    ...d, ...s,
    fill: { ...d.fill, ...(s.fill || {}) },
    stroke: { ...d.stroke, ...(s.stroke || {}) },
    shadow: { ...d.shadow, ...(s.shadow || {}) },
    box: { ...d.box, ...(s.box || {}) },
    in: { ...d.in, ...(s.in || {}), ease: { ...((s.in && s.in.ease) || d.in.ease) } },
    out: { ...d.out, ...(s.out || {}), ease: { ...((s.out && s.out.ease) || d.out.ease) } },
    loop: { ...d.loop, ...(s.loop || {}) },
  };
}

/**
 * Break the text into lines, words and letters with exact positions.
 * *word* marks an accent-coloured word.
 */
export function layoutText(ctx, spec, W, H) {
  const k = W / 1080;
  const px = Math.max(4, spec.size * k * (spec.scale || 1));
  ctx.font = fontString(spec, px);
  const ls = (spec.tracking || 0) * k * (spec.scale || 1);
  const measure = (s) => ctx.measureText(s).width + ls * graphemes(s).length;
  const spaceW = ctx.measureText(" ").width + ls;
  const maxW = W * (spec.wrap || 0.88);

  const raw = (spec.upper ? String(spec.text).toUpperCase() : String(spec.text)).split("\n");
  const lines = [];
  for (const src of raw) {
    // tokenise, tracking the *accent* state across words
    let accent = false;
    const words = [];
    for (const tok of src.split(/\s+/).filter(Boolean)) {
      let t = tok, a = accent;
      if (t.startsWith("*")) { a = true; accent = true; t = t.slice(1); }
      if (t.endsWith("*")) { accent = false; t = t.slice(0, -1); a = true; }
      if (t) words.push({ text: t, accent: a, w: measure(t) });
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

  const lh = px * (spec.lineHeight || 1.12);
  const blockW = Math.max(1, ...lines.map((l) => l.w));
  const blockH = lines.length * lh;
  const cx = W * spec.x, cy = H * spec.y;
  const left = cx - blockW / 2, top = cy - blockH / 2;

  let wi = 0, li = 0;
  lines.forEach((line, i) => {
    line.index = i;
    line.y = top + i * lh + lh / 2;
    line.x = spec.align === "left" ? left : spec.align === "right" ? left + blockW - line.w : left + (blockW - line.w) / 2;
    line.cx = line.x + line.w / 2;
    let x = line.x;
    line.words.forEach((w) => {
      w.x = x; w.y = line.y; w.cx = x + w.w / 2; w.line = i; w.index = wi++;
      // per-letter offsets measured as prefixes so kerning stays correct
      const gs = graphemes(w.text);
      let acc = "";
      w.letters = gs.map((ch, n) => {
        const off = ctx.measureText(acc).width + ls * n;
        acc += ch;
        const cw = ctx.measureText(acc).width + ls * (n + 1) - off;
        return { ch, x: w.x + off, w: cw, cx: w.x + off + cw / 2, y: line.y, line: i, word: w.index, index: li++, accent: w.accent };
      });
      x += w.w + spaceW;
    });
  });

  return { lines, px, ls, lh, k, block: { x: left, y: top, w: blockW, h: blockH, cx, cy }, wordCount: wi, letterCount: li };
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
function pivotOf(unit, split, L) {
  if (split === "line") { const ln = L.lines[unit.line]; return [ln.cx, ln.y]; }
  if (split === "none") return [L.block.cx, L.block.cy];
  if (split === "word" && unit.word !== undefined) { // a letter animating as part of its word
    for (const ln of L.lines) for (const w of ln.words) if (w.index === unit.word) return [w.cx, w.y];
  }
  return [unit.cx, unit.y];
}

/** Deterministic smooth noise for shake / wiggle. */
function noise1(x) {
  const i = Math.floor(x), f = x - i, h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/**
 * Draw one frame.
 * @param t seconds from the start of the clip
 */
export function renderText(ctx, specIn, t, W, H, opts = {}) {
  const spec = opts.normalized ? specIn : normalizeSpec(specIn);
  if (opts.clear !== false) ctx.clearRect(0, 0, W, H);
  if (!String(spec.text).trim()) return;

  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const L = layoutText(ctx, spec, W, H);
  const { k, px, ls, block } = L;
  const sc = spec.scale || 1;

  const A = spec.in, B = spec.out;
  const inDef = ANIMS[A.type] || ANIMS.none, outDef = ANIMS[B.type] || ANIMS.none;
  const easeIn = makeEase(A.ease), easeOut = makeEase(B.ease);
  const tw = (X) => (X.type === "typewriter" && X.split === "none" ? "letter" : X.split);
  const inSplit = tw(A), outSplit = tw(B);
  const perLetter = inSplit === "letter" || outSplit === "letter" || spec.loop.type === "wave";
  const nOut = groupCount(L, outSplit);
  const dur = spec.duration;
  const outStart = dur - (B.type === "none" ? 0 : B.dur + (nOut - 1) * (B.stagger || 0));

  /* whole-block loop motion */
  const lp = spec.loop, lt = t * (lp.speed || 1), amt = (lp.amount || 0);
  let gdx = 0, gdy = 0, grot = 0, gs = 1;
  if (lp.type === "float") gdy = Math.sin(lt * Math.PI * 2 * 0.5) * amt * k;
  else if (lp.type === "pulse") gs = 1 + Math.sin(lt * Math.PI * 2) * amt / 200;
  else if (lp.type === "shake") { gdx = noise1(lt * 14) * amt * k * 0.6; gdy = noise1(lt * 14 + 50) * amt * k * 0.6; }
  else if (lp.type === "swing") grot = Math.sin(lt * Math.PI * 2 * 0.5) * amt * 0.25;
  else if (lp.type === "wiggle") { gdx = noise1(lt * 2.2) * amt * k; gdy = noise1(lt * 2.2 + 9) * amt * k; grot = noise1(lt * 1.7 + 20) * amt * 0.12; }

  ctx.translate(block.cx + gdx, block.cy + gdy);
  ctx.rotate(((spec.rotation || 0) + grot) * Math.PI / 180);
  ctx.scale(gs, gs);
  ctx.translate(-block.cx, -block.cy);

  /* envelope for things that have no per-unit animation (the backing box) */
  const envIn = A.type === "none" ? 1 : clamp(t / Math.max(0.001, A.dur * 0.6), 0, 1);
  const envOut = B.type === "none" ? 1 : clamp((dur - t) / Math.max(0.001, B.dur * 0.6), 0, 1);
  const env = envIn * envOut;

  if (spec.box.on && env > 0) {
    const b = spec.box, padX = b.padX * k * sc, padY = b.padY * k * sc, r = b.radius * k * sc;
    ctx.save();
    ctx.globalAlpha = env * b.opacity;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    if (b.mode === "line") {
      for (const ln of L.lines) if (ln.words.length) rr(ctx, ln.x - padX, ln.y - L.lh / 2 - padY * 0.35, ln.w + padX * 2, L.lh + padY * 0.7, r);
    } else rr(ctx, block.x - padX, block.y - padY, block.w + padX * 2, block.h + padY * 2, r);
    ctx.fill();
    ctx.restore();
  }

  /* fill style (gradient spans the whole block) */
  let fill = spec.fill.color;
  if (spec.fill.type === "gradient") {
    const a = (spec.fill.angle || 0) * Math.PI / 180, hx = Math.cos(a) * block.w / 2, hy = Math.sin(a) * block.h / 2;
    const g = ctx.createLinearGradient(block.cx - hx, block.cy - hy, block.cx + hx, block.cy + hy);
    g.addColorStop(0, spec.fill.from); g.addColorStop(1, spec.fill.to);
    fill = g;
  }

  const units = [];
  for (const ln of L.lines) for (const w of ln.words) { if (perLetter) units.push(...w.letters); else units.push(w); }

  for (const u of units) {
    const isLetter = u.ch !== undefined;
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

    const dIn = (A.distance || 0) * k * sc, dOut = (B.distance || 0) * k * sc;
    let dx = (inDef.dx || 0) * dIn * kIn - (outDef.dx || 0) * dOut * kOut;
    let dy = (inDef.dy || 0) * dIn * kIn - (outDef.dy || 0) * dOut * kOut;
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

    const pin = pIn < 1 ? pivotOf(u, inSplit, L) : pivotOf(u, pOut > 0 ? outSplit : inSplit, L);
    ctx.save();
    ctx.translate(pin[0] + dx, pin[1] + dy);
    if (rot) ctx.rotate(rot * Math.PI / 180);
    if (sx !== 1 || sy !== 1) ctx.scale(Math.max(0.0001, sx), Math.max(0.0001, sy));
    ctx.translate(-pin[0], -pin[1]);
    ctx.globalAlpha = alpha;
    if (blur > 0.2 && "filter" in ctx) ctx.filter = `blur(${(blur * k).toFixed(1)}px)`;

    const sh = spec.shadow;
    const setShadow = (on) => {
      if (on && sh.on) { ctx.shadowColor = hexA(sh.color, sh.opacity); ctx.shadowBlur = sh.blur * k * sc; ctx.shadowOffsetX = sh.x * k * sc; ctx.shadowOffsetY = sh.y * k * sc; }
      else { ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
    };
    const run = (fn) => {
      if (isLetter) return fn(u.ch, u.x, u.y);
      if (!ls) return fn(u.text, u.x, u.y);
      for (const l of u.letters) fn(l.ch, l.x, l.y);
    };

    if (spec.stroke.on && spec.stroke.width > 0) {
      ctx.lineJoin = "round"; ctx.miterLimit = 2;
      ctx.lineWidth = spec.stroke.width * 2 * k * sc;
      ctx.strokeStyle = spec.stroke.color;
      setShadow(true);
      run((str, x, y) => ctx.strokeText(str, x, y));
      setShadow(false);
    } else setShadow(true);
    ctx.fillStyle = u.accent ? spec.accent : fill;
    run((str, x, y) => ctx.fillText(str, x, y));
    ctx.restore();
  }
  ctx.restore();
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
