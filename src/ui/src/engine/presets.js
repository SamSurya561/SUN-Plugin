/**
 * Ready-made camera moves for clips, and one-click transitions for cuts.
 * Each definition drives both the animated preview card in the panel and the
 * keyframes baked into Premiere, so the result matches the preview.
 */
import { DEFAULT_MOTION, buildEffectData, buildMotionData, effectAt, motionAt } from "./motion";

const r4 = (v) => Math.round(v * 10000) / 10000;
const smooth = (x) => x * x * (3 - 2 * x);

/* ─────────────────────────── camera moves ─────────────────────────── */
// rel: keyframes across the whole clip, u = 0..1 of its length.
//   scale: k where scale = rest × (1 + k);  pos: [dx, dy] in frame fractions;  rot: degrees
export const MOTION_PRESETS = [
  { name: "Ken Burns In", hint: "Slow push in with a gentle drift", kind: "rel", ease: "linear", rel: { scale: [0, 0.14], pos: [[0, 0], [0.015, -0.01]] } },
  { name: "Ken Burns Out", hint: "Starts close, eases back out", kind: "rel", ease: "linear", rel: { scale: [0.14, 0], pos: [[0.015, 0.01], [0, 0]] } },
  { name: "Slow Push", hint: "A barely-there zoom that adds life", kind: "rel", ease: "linear", rel: { scale: [0, 0.06] } },
  { name: "Dolly Zoom", hint: "Smooth accelerating push", kind: "rel", ease: "inout", rel: { scale: [0, 0.3] } },
  { name: "Pan Left", hint: "Glide across the frame", kind: "rel", ease: "linear", rel: { scale: [0.12, 0.12], pos: [[0.045, 0], [-0.045, 0]] } },
  { name: "Pan Right", hint: "Glide across the frame", kind: "rel", ease: "linear", rel: { scale: [0.12, 0.12], pos: [[-0.045, 0], [0.045, 0]] } },
  { name: "Tilt Up", hint: "Rise up the frame", kind: "rel", ease: "linear", rel: { scale: [0.12, 0.12], pos: [[0, 0.045], [0, -0.045]] } },
  { name: "Tilt Down", hint: "Sink down the frame", kind: "rel", ease: "linear", rel: { scale: [0.12, 0.12], pos: [[0, -0.045], [0, 0.045]] } },
  { name: "Roll In", hint: "Push in with a slight twist", kind: "rel", ease: "inout", rel: { scale: [0.04, 0.16], rot: [-3, 1] } },
  { name: "Zoom Punch", hint: "Hit on the beat, settles back", kind: "fx", fx: { type: "punch", amp: 18, freq: 3, decay: 4, dur: 0.8 } },
  { name: "Camera Shake", hint: "Impact shake that dies out", kind: "fx", fx: { type: "shake", amp: 30, freq: 9, decay: 4, dur: 1 } },
  { name: "Handheld", hint: "Loose, constant handheld feel", kind: "fx", fx: { type: "wiggle", amp: 14, freq: 4, decay: 0, dur: 1 } },
  { name: "Pulse Beat", hint: "Rhythmic scale bounce", kind: "fx", fx: { type: "pulse", amp: 8, freq: 2, decay: 0, dur: 1 } },
  { name: "Float", hint: "Soft up-and-down drift", kind: "fx", fx: { type: "float", amp: 20, freq: 1, decay: 0, dur: 1 } },
  { name: "Whip In", hint: "Snaps in from the side", kind: "cfg", cfg: { inType: "slideLeft", dur: 0.28, distance: 100, ease: { kind: "bezier", p: [0.16, 1, 0.3, 1] }, outType: "none" } },
  { name: "Bounce In", hint: "Pops in with a springy overshoot", kind: "cfg", cfg: { inType: "pop", dur: 0.6, ease: { kind: "spring", amp: 1.2, freq: 2, decay: 6 }, outType: "none" } },
  { name: "Drop In", hint: "Falls into place and bounces", kind: "cfg", cfg: { inType: "drop", dur: 0.7, distance: 60, ease: { kind: "bounce" }, outType: "none" } },
  { name: "Spin In", hint: "Twists in from small", kind: "cfg", cfg: { inType: "spin", dur: 0.55, ease: { kind: "bezier", p: [0.16, 1, 0.3, 1] }, outType: "none" } },
  { name: "Zoom Reveal", hint: "Starts huge, lands in frame", kind: "cfg", cfg: { inType: "zoomOut", dur: 0.5, ease: { kind: "bezier", p: [0.16, 1, 0.3, 1] }, outType: "none" } },
  { name: "In & Out", hint: "Slides up in, fades out at the end", kind: "cfg", cfg: { inType: "slideUp", dur: 0.45, distance: 20, ease: { kind: "spring", amp: 1, freq: 2, decay: 6 }, outType: "fade", outDur: 0.35 } },
];

const lerp = (a, b, u) => a + (b - a) * u;
function relAt(p, u) {
  const e = p.ease === "inout" ? smooth(u) : u, R = p.rel;
  const s = R.scale ? lerp(R.scale[0], R.scale[1], e) : 0;
  const pos = R.pos ? [lerp(R.pos[0][0], R.pos[1][0], e), lerp(R.pos[0][1], R.pos[1][1], e)] : [0, 0];
  const rot = R.rot ? lerp(R.rot[0], R.rot[1], e) : 0;
  return { x: pos[0], y: pos[1], s: 1 + s, r: rot, o: 1 };
}

/** Preview transform at t seconds for a demo clip of length T. */
export function presetAt(p, t, T = 3) {
  if (p.kind === "rel") return relAt(p, Math.min(1, (t % (T + 0.4)) / T));
  if (p.kind === "fx") { const e = effectAt(p.fx, t % 2.4); return { x: e.x, y: e.y, s: 1 + e.s, r: e.r, o: 1 }; }
  const cfg = { ...DEFAULT_MOTION, ...p.cfg }, total = 2;
  return motionAt(cfg, t % (total + 0.6), total);
}

/** Keyframe plan for sunApplyMotion. */
export function buildPresetData(p, fps) {
  if (p.kind === "fx") return buildEffectData(p.fx, fps);
  if (p.kind === "cfg") return buildMotionData({ ...DEFAULT_MOTION, ...p.cfg }, fps);
  const n = p.ease === "inout" ? 12 : 1, us = Array.from({ length: n + 1 }, (_, i) => i / n);
  const props = [], R = p.rel;
  if (R.pos) props.push({ c: "motion", i: 0, add: [1, 1], rel: us.map((u) => { const v = relAt(p, u); return [r4(u), [r4(v.x), r4(v.y)]]; }) });
  if (R.scale) props.push({ c: "motion", i: 1, mul: 1, rel: us.map((u) => [r4(u), r4(relAt(p, u).s - 1)]) });
  if (R.rot) props.push({ c: "motion", i: 4, add: 1, rel: us.map((u) => [r4(u), r4(relAt(p, u).r)]) });
  return { props };
}

/* ─────────────────────────── transitions ─────────────────────────── */
// a: where the outgoing clip ends up, b: where the incoming clip starts from.
// scale: k (×(1+k)), pos: [dx, dy], rot: degrees, blur / dblur: amounts, fade: 1 = to transparent
export const KEY_TRANSITIONS = [
  { name: "Zoom Punch", half: 0.22, a: { scale: 0.6, blur: 40 }, b: { scale: 0.6, blur: 40 } },
  { name: "Zoom Through", half: 0.28, a: { scale: 1.6, blur: 60, fade: 1 }, b: { scale: -0.3, blur: 30 } },
  { name: "Whip Left", half: 0.18, a: { pos: [-1, 0], dblur: 90, dir: 90 }, b: { pos: [1, 0], dblur: 90, dir: 90 } },
  { name: "Whip Right", half: 0.18, a: { pos: [1, 0], dblur: 90, dir: 90 }, b: { pos: [-1, 0], dblur: 90, dir: 90 } },
  { name: "Whip Up", half: 0.18, a: { pos: [0, -1], dblur: 90, dir: 0 }, b: { pos: [0, 1], dblur: 90, dir: 0 } },
  { name: "Whip Down", half: 0.18, a: { pos: [0, 1], dblur: 90, dir: 0 }, b: { pos: [0, -1], dblur: 90, dir: 0 } },
  { name: "Spin", half: 0.3, a: { rot: 140, scale: 0.6, blur: 30 }, b: { rot: -140, scale: 0.6, blur: 30 } },
  { name: "Blur Cut", half: 0.25, a: { blur: 70 }, b: { blur: 70 } },
  { name: "Dip Fade", half: 0.3, a: { fade: 1 }, b: { fade: 1 } },
  { name: "Slide Push", half: 0.3, a: { pos: [-1, 0] }, b: { pos: [1, 0] } },
];
export const NATIVE_TRANSITIONS = ["Cross Dissolve", "Film Dissolve", "Additive Dissolve", "Dip to Black", "Dip to White", "Push", "Slide", "Cross Zoom", "Whip", "Iris Round", "Split", "Wipe", "Morph Cut"];

const easeIn = (u) => u * u * u, easeOut = (u) => 1 - Math.pow(1 - u, 3);

/** Host plan for sunTransition. */
export function buildTransitionData(tr, half) {
  const N = 8;
  const side = (o, isA) => {
    if (!o) return [];
    const keys = Array.from({ length: N + 1 }, (_, i) => { const u = i / N; return [r4(u), r4(isA ? easeIn(u) : 1 - easeOut(u))]; });
    const out = [];
    if (o.pos) out.push({ c: "motion", i: 0, add: o.pos, keys });
    if (o.scale) out.push({ c: "motion", i: 1, mul: o.scale, keys });
    if (o.rot) out.push({ c: "motion", i: 4, add: o.rot, keys });
    if (o.fade) out.push({ c: "opacity", i: 0, mul: -o.fade, keys });
    // property names cover both the classic effects and Premiere 27's "Impact" versions
    if (o.blur) out.push({ fx: "Gaussian Blur", p: ["Blurriness", "Amount"], add: o.blur, keys, set: { "Repeat Edge Pixels": true } });
    if (o.dblur) out.push({ fx: "Directional Blur", p: ["Blur Length", "Amount"], add: o.dblur, keys, set: { Direction: o.dir || 0, Angle: (o.dir || 0) === 90 ? 0 : 90 } });
    return out;
  };
  return { kind: "keys", half: half || tr.half, a: side(tr.a, true), b: side(tr.b, false) };
}

/**
 * Preview: u runs -1..1 across the cut (negative = outgoing side).
 * Returns CSS-ready transforms for clip A and B.
 */
export function transitionAt(tr, u) {
  const look = (o, k) => ({ x: (o.pos ? o.pos[0] : 0) * k, y: (o.pos ? o.pos[1] : 0) * k, s: 1 + (o.scale || 0) * k, r: (o.rot || 0) * k, blur: ((o.blur || 0) + (o.dblur || 0) * 0.5) * k / 8, o: 1 - (o.fade || 0) * k });
  const still = { x: 0, y: 0, s: 1, r: 0, blur: 0, o: 1 };
  if (u < 0) return { show: "a", a: look(tr.a || {}, easeIn(1 + u)), b: still };
  return { show: "b", a: still, b: look(tr.b || {}, 1 - easeOut(u)) };
}

/** Rough preview for Premiere's own transitions. */
export function nativeAt(name, u) {
  const p = (u + 1) / 2, still = { x: 0, y: 0, s: 1, r: 0, blur: 0, o: 1 };
  if (/Dip/.test(name)) {
    const bg = name.includes("White") ? "#fff" : "#000";
    return u < 0 ? { show: "a", bg, a: { ...still, o: -u }, b: still } : { show: "b", bg, a: still, b: { ...still, o: u } };
  }
  if (/Push|Slide|Whip/.test(name)) return { show: "both", a: { ...still, x: -p }, b: { ...still, x: 1 - p } };
  if (/Zoom/.test(name)) return { show: "both", a: { ...still, s: 1 + p, o: 1 - p }, b: { ...still, s: 2 - p, o: p } };
  return { show: "both", a: { ...still, o: 1 - p }, b: { ...still, o: p } };
}
