/**
 * Clip motion presets. The same sampler drives the preview in the panel and
 * the keyframes baked onto timeline clips (Position / Scale / Rotation /
 * Opacity), so the timeline result matches what the preview shows.
 */
import { makeEase } from "./easing";

/** dx/dy are in frame fractions (1 = one full frame width/height). */
export const MOTIONS = {
  none: { label: "None" },
  fade: { label: "Fade", fade: 1 },
  slideLeft: { label: "Slide Left", dx: 1, usesDistance: true },
  slideRight: { label: "Slide Right", dx: -1, usesDistance: true },
  slideUp: { label: "Slide Up", dy: 1, usesDistance: true },
  slideDown: { label: "Slide Down", dy: -1, usesDistance: true },
  pop: { label: "Pop", s: 0, fade: 1 },
  zoomIn: { label: "Zoom In", s: 0.6, fade: 1 },
  zoomOut: { label: "Zoom Out", s: 1.6, fade: 1 },
  spin: { label: "Spin", rot: -180, s: 0.3, fade: 1 },
  tilt: { label: "Tilt", rot: -12, s: 0.85, fade: 1 },
  drop: { label: "Drop", dy: -1, usesDistance: true, fade: 1 },
};

export const EFFECTS = {
  none: { label: "None" },
  shake: { label: "Shake", hint: "Camera shake that dies out" },
  pulse: { label: "Pulse", hint: "Rhythmic scale beat" },
  float: { label: "Float", hint: "Gentle up and down drift" },
  wiggle: { label: "Wiggle", hint: "Loose handheld rotation" },
  punch: { label: "Punch Zoom", hint: "Quick zoom hit, settles back" },
};

export const DEFAULT_MOTION = {
  inType: "slideUp", outType: "none",
  dur: 0.5, outDur: 0.35,
  distance: 30,          // % of the frame for slides
  ease: { kind: "spring", amp: 1, freq: 2, decay: 6 },
  outEase: { kind: "bezier", p: [0.42, 0, 1, 1] },
  effect: { type: "shake", amp: 20, freq: 8, decay: 4, dur: 1 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function noise1(x) {
  const i = Math.floor(x), f = x - i, h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/** Effect offsets at time t: { x, y } frame fractions, s scale multiplier - 1, r degrees. */
export function effectAt(fx, t) {
  const a = fx.amp || 0, f = fx.freq || 1, env = Math.exp(-(fx.decay || 0) * t);
  if (fx.type === "shake") return { x: noise1(t * f * 2) * a / 1000 * env, y: noise1(t * f * 2 + 40) * a / 1000 * env, s: 0, r: noise1(t * f * 2 + 80) * a * 0.04 * env };
  if (fx.type === "pulse") return { x: 0, y: 0, s: Math.max(0, Math.sin(t * f * Math.PI * 2)) * a / 200 * env, r: 0 };
  if (fx.type === "float") return { x: 0, y: Math.sin(t * f * Math.PI * 2 * 0.25) * a / 1000 * env, s: 0, r: 0 };
  if (fx.type === "wiggle") return { x: noise1(t * f * 0.4) * a / 1500 * env, y: noise1(t * f * 0.4 + 30) * a / 1500 * env, s: 0, r: noise1(t * f * 0.4 + 60) * a * 0.12 * env };
  if (fx.type === "punch") return { x: 0, y: 0, s: a / 100 * Math.exp(-(fx.decay || 4) * 2 * t) * Math.cos(t * f * Math.PI * 2 * 0.5), r: 0 };
  return { x: 0, y: 0, s: 0, r: 0 };
}

/** Preview transform at time t for a clip of length total. */
export function motionAt(cfg, t, total) {
  const A = MOTIONS[cfg.inType] || MOTIONS.none, B = MOTIONS[cfg.outType] || MOTIONS.none;
  const d = (cfg.distance || 0) / 100;
  let x = 0, y = 0, s = 1, r = 0, o = 1;
  if (cfg.inType !== "none") {
    const p = clamp(t / Math.max(0.001, cfg.dur), 0, 1), k = 1 - makeEase(cfg.ease)(p);
    x += (A.dx || 0) * d * k; y += (A.dy || 0) * d * k;
    if (A.s !== undefined) s *= 1 + (A.s - 1) * k;
    r += (A.rot || 0) * k;
    if (A.fade) o *= clamp(p / 0.6, 0, 1);
  }
  if (cfg.outType !== "none") {
    const p = clamp((t - (total - cfg.outDur)) / Math.max(0.001, cfg.outDur), 0, 1), k = makeEase(cfg.outEase)(p);
    x -= (B.dx || 0) * d * k; y -= (B.dy || 0) * d * k;
    if (B.s !== undefined) s *= 1 + (B.s - 1) * k;
    r -= (B.rot || 0) * k;
    if (B.fade) o *= 1 - clamp((p - 0.4) / 0.6, 0, 1);
  }
  return { x, y, s: Math.max(0, s), r, o };
}

const r4 = (v) => Math.round(v * 10000) / 10000;

/**
 * Keyframe plan for sunApplyMotion. Each property gets [seconds, k] pairs
 * where the host computes  value = rest * (1 + mul * k) + add * k.
 */
export function buildMotionData(cfg, fps) {
  const props = [];
  const d = (cfg.distance || 0) / 100;
  const side = (type, dur, easeSpec, isOut) => {
    const M = MOTIONS[type];
    if (!M || type === "none") return null;
    const ease = makeEase(easeSpec), n = Math.max(2, Math.round(dur * fps)), keys = [], fadeKeys = [];
    for (let i = 0; i <= n; i++) {
      const p = i / n, t = r4((i / n) * dur);
      keys.push([t, r4(isOut ? ease(p) : 1 - ease(p))]);
      fadeKeys.push([t, r4(isOut ? clamp((p - 0.4) / 0.6, 0, 1) : 1 - clamp(p / 0.6, 0, 1))]);
    }
    return { M, keys, fadeKeys, sign: isOut ? -1 : 1 };
  };
  const a = side(cfg.inType, cfg.dur, cfg.ease, false), b = side(cfg.outType, cfg.outDur, cfg.outEase, true);

  // Position (0), Scale (1), Rotation (4) on Motion; Opacity (0) on Opacity.
  // If in and out need different add/mul on the same property, fold the
  // difference into k so one (mul, add) pair serves both sides.
  const fold = (c, i, getAmount, kind) => {
    const ai = a ? getAmount(a) : null, bo = b ? getAmount(b) : null;
    if (ai === null && bo === null) return;
    const entry = { c, i, outDur: cfg.outDur };
    if (kind === "add2") entry.add = [1, 1]; else if (kind === "add") entry.add = 1; else entry.mul = 1;
    const scaleKeys = (keys, amt) => keys.map(([t, k]) => [t, kind === "add2" ? [r4(k * amt[0]), r4(k * amt[1])] : r4(k * amt)]);
    if (ai !== null) entry.in = scaleKeys(kind === "fade" ? a.fadeKeys : a.keys, ai);
    if (bo !== null) entry.out = scaleKeys(kind === "fade" ? b.fadeKeys : b.keys, bo);
    props.push(entry);
  };

  fold("motion", 0, (sd) => (sd.M.dx || sd.M.dy ? [(sd.M.dx || 0) * d * sd.sign, (sd.M.dy || 0) * d * sd.sign] : null), "add2");
  fold("motion", 1, (sd) => (sd.M.s !== undefined ? sd.M.s - 1 : null), "mul");
  fold("motion", 4, (sd) => (sd.M.rot ? sd.M.rot * sd.sign : null), "add");
  fold("opacity", 0, (sd) => (sd.M.fade ? -1 : null), "fade");
  return { props };
}

/** Keyframe plan for a looping/decaying effect across the clip (cut at clip end by the host). */
export function buildEffectData(fx, fps, maxSeconds = 12) {
  if (!fx || fx.type === "none") return { props: [] };
  const total = fx.decay > 0.01 || fx.type === "punch" ? Math.min(maxSeconds, fx.dur || 1) : maxSeconds;
  const n = Math.round(total * fps), pos = [], sc = [], rot = [];
  let anyPos = false, anyS = false, anyR = false;
  for (let i = 0; i <= n; i++) {
    const t = i / fps, last = i === n && (fx.decay > 0.01 || fx.type === "punch");
    const e = last ? { x: 0, y: 0, s: 0, r: 0 } : effectAt(fx, t);
    pos.push([r4(t), [r4(e.x), r4(e.y)]]); sc.push([r4(t), r4(e.s)]); rot.push([r4(t), r4(e.r)]);
    if (e.x || e.y) anyPos = true; if (e.s) anyS = true; if (e.r) anyR = true;
  }
  const props = [];
  if (anyPos) props.push({ c: "motion", i: 0, add: [1, 1], abs: pos });
  if (anyS) props.push({ c: "motion", i: 1, mul: 1, abs: sc });
  if (anyR) props.push({ c: "motion", i: 4, add: 1, abs: rot });
  return { props };
}
