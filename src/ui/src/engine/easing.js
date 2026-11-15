/**
 * Easing: custom cubic-bezier curves, overshoot springs and bounce.
 * One spec format drives the text renderer, the motion presets baked onto
 * timeline clips, and every preview in the panel.
 *
 *   { kind: "bezier", p: [x1, y1, x2, y2] }
 *   { kind: "spring", amp, freq, decay }     overshoot (amplitude / frequency / decay)
 *   { kind: "bounce" }
 *   { kind: "linear" }
 */

export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const fx = (t) => ((ax * t + bx) * t + cx) * t;
  const fy = (t) => ((ay * t + by) * t + cy) * t;
  const dfx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = fx(t) - x;
      if (Math.abs(err) < 1e-5) return fy(t);
      const d = dfx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    // Newton failed (flat tangent): bisect.
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      const v = fx(t);
      if (Math.abs(v - x) < 1e-5) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return fy(t);
  };
}

/**
 * Overshoot spring. amp 0 = plain ease-out, 1 = natural spring, >1 exaggerated.
 * freq = oscillations across the animation, decay = how fast they die out.
 */
export function spring({ amp = 1, freq = 2, decay = 6 } = {}) {
  const w = Math.PI * 2 * freq;
  const raw = (p) => 1 - Math.exp(-decay * p) * ((1 - amp) + amp * Math.cos(w * p));
  const fix = 1 - raw(1);
  return (p) => (p <= 0 ? 0 : p >= 1 ? 1 : raw(p) + fix * p);
}

export function bounce(p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
}

export function makeEase(spec) {
  if (!spec) return (p) => p;
  if (spec.kind === "bezier") { const p = spec.p || [0.25, 0.1, 0.25, 1]; return cubicBezier(p[0], p[1], p[2], p[3]); }
  if (spec.kind === "spring") return spring(spec);
  if (spec.kind === "bounce") return bounce;
  return (p) => Math.max(0, Math.min(1, p));
}

/** n+1 evenly spaced samples of an ease, for baking keyframes. */
export function sampleEase(spec, n = 60) {
  const f = makeEase(spec), out = [];
  for (let i = 0; i <= n; i++) out.push(Math.round(f(i / n) * 10000) / 10000);
  return out;
}

export const BEZIER_PRESETS = [
  { name: "Ease", p: [0.25, 0.1, 0.25, 1] },
  { name: "Ease In", p: [0.42, 0, 1, 1] },
  { name: "Ease Out", p: [0, 0, 0.58, 1] },
  { name: "In Out", p: [0.42, 0, 0.58, 1] },
  { name: "Smooth", p: [0.65, 0, 0.35, 1] },
  { name: "Snappy", p: [0.2, 0.9, 0.1, 1] },
  { name: "Expo Out", p: [0.16, 1, 0.3, 1] },
  { name: "Expo In", p: [0.7, 0, 0.84, 0] },
  { name: "Back Out", p: [0.34, 1.56, 0.64, 1] },
  { name: "Back In", p: [0.36, 0, 0.66, -0.56] },
  { name: "Anticipate", p: [0.68, -0.6, 0.32, 1.6] },
  { name: "Slow Mid", p: [0.1, 0.8, 0.9, 0.2] },
];

export const EASE_DEFAULT = { kind: "bezier", p: [0.16, 1, 0.3, 1] };
export const SPRING_DEFAULT = { kind: "spring", amp: 1, freq: 2, decay: 6 };
