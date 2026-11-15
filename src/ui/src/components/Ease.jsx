import React, { useMemo, useRef, useState } from "react";
import { Save, X } from "lucide-react";
import { BEZIER_PRESETS, makeEase } from "../engine/easing";
import { host } from "../host";
import { Btn, Seg, Slider } from "../ui";

// The plot shows y from -0.5 to 1.5 so overshoot handles stay inside the box.
const S = 150, PAD = 14, PADY = 8, Y0 = -0.5, Y1 = 1.5;
const px = (x) => PAD + x * (S - PAD * 2);
const py = (y) => S - PADY - ((y - Y0) / (Y1 - Y0)) * (S - PADY * 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;

/** Draggable cubic-bezier editor (two handles, overshoot allowed). */
export function BezierEditor({ value, onChange }) {
  const svg = useRef(null);
  const [curves, setCurves] = useState(() => host.curves());
  const [naming, setNaming] = useState(null);
  const p = value;

  const drag = (which) => (e) => {
    e.preventDefault();
    const el = svg.current;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const r = el.getBoundingClientRect();
      const x = clamp(((ev.clientX - r.left) / r.width * S - PAD) / (S - PAD * 2), 0, 1);
      const y = clamp(Y0 + ((S - PADY - (ev.clientY - r.top) / r.height * S) / (S - PADY * 2)) * (Y1 - Y0), Y0, Y1);
      const next = p.slice();
      next[which * 2] = r2(x); next[which * 2 + 1] = r2(y);
      onChange(next);
    };
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    move(e);
  };
  const nudge = (which) => (e) => {
    const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = p.slice();
    next[which * 2] = r2(clamp(next[which * 2] + d[0], 0, 1));
    next[which * 2 + 1] = r2(clamp(next[which * 2 + 1] + d[1], Y0, Y1));
    onChange(next);
  };

  const d = `M ${px(0)} ${py(0)} C ${px(p[0])} ${py(p[1])}, ${px(p[2])} ${py(p[3])}, ${px(1)} ${py(1)}`;
  const same = (q) => q.every((v, i) => Math.abs(v - p[i]) < 0.005);

  return (
    <div className="field">
      <div className="bez">
        <svg ref={svg} viewBox={`0 0 ${S} ${S}`} role="img" aria-label="Animation curve editor">
          <rect x={px(0)} y={py(1)} width={px(1) - px(0)} height={py(0) - py(1)} fill="none" stroke="#2c2c34" />
          {[0.25, 0.5, 0.75].map((g) => <g key={g} stroke="#1f1f25"><line x1={px(g)} y1={py(1)} x2={px(g)} y2={py(0)} /><line x1={px(0)} y1={py(g)} x2={px(1)} y2={py(g)} /></g>)}
          <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} stroke="#34343c" strokeDasharray="3 3" />
          <line x1={px(0)} y1={py(0)} x2={px(p[0])} y2={py(p[1])} stroke="#6b6b78" />
          <line x1={px(1)} y1={py(1)} x2={px(p[2])} y2={py(p[3])} stroke="#6b6b78" />
          <path d={d} fill="none" stroke="#ffb328" strokeWidth="2.5" strokeLinecap="round" />
          <circle className="handle" cx={px(p[0])} cy={py(p[1])} r="6.5" fill="#fff" stroke="#0b0b0d" strokeWidth="2" tabIndex={0} role="slider" aria-label="Start handle" aria-valuetext={`${p[0]}, ${p[1]}`} onPointerDown={drag(0)} onKeyDown={nudge(0)} />
          <circle className="handle" cx={px(p[2])} cy={py(p[3])} r="6.5" fill="#ffb328" stroke="#0b0b0d" strokeWidth="2" tabIndex={0} role="slider" aria-label="End handle" aria-valuetext={`${p[2]}, ${p[3]}`} onPointerDown={drag(1)} onKeyDown={nudge(1)} />
        </svg>
        <div className="side">
          <div className="vals">{p.map((v) => v.toFixed(2)).join(", ")}</div>
          <div className="chips wrap">
            {BEZIER_PRESETS.map((b) => <button key={b.name} type="button" className={"chip" + (same(b.p) ? " on" : "")} onClick={() => onChange(b.p.slice())}>{b.name}</button>)}
            {curves.map((c) => (
              <button key={"c" + c.name} type="button" className={"chip" + (same(c.p) ? " on" : "")} onClick={() => onChange(c.p.slice())} title="Your saved curve">
                {c.name}<X size={11} aria-label={"Delete " + c.name} onClick={(e) => { e.stopPropagation(); setCurves(host.deleteCurve(c.name).slice()); }} />
              </button>
            ))}
          </div>
        </div>
      </div>
      {naming === null
        ? <Btn size="sm" kind="ghost" icon={Save} onClick={() => setNaming("")}>Save this curve</Btn>
        : (
          <div className="row">
            <input className="input grow" autoFocus placeholder="Curve name" value={naming} onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && naming.trim()) { setCurves(host.saveCurve(naming.trim(), p.slice()).slice()); setNaming(null); } if (e.key === "Escape") setNaming(null); }} />
            <Btn size="sm" kind="primary" disabled={!naming.trim()} onClick={() => { setCurves(host.saveCurve(naming.trim(), p.slice()).slice()); setNaming(null); }}>Save</Btn>
            <Btn size="sm" kind="ghost" onClick={() => setNaming(null)}>Cancel</Btn>
          </div>
        )}
    </div>
  );
}

/** Small read-only plot of any ease (spring, bounce, ...). */
export function EasePlot({ spec }) {
  const d = useMemo(() => {
    const f = makeEase(spec), n = 60;
    let s = "";
    for (let i = 0; i <= n; i++) s += (i ? " L " : "M ") + px(i / n).toFixed(1) + " " + py(clamp(f(i / n), Y0, Y1)).toFixed(1);
    return s;
  }, [spec]);
  return (
    <svg viewBox={`0 0 ${S} ${S}`} style={{ width: 96, height: 96, flex: "none", borderRadius: 10, background: "var(--bg)", border: "1px solid var(--line)" }} role="img" aria-label="Easing curve">
      <line x1={px(0)} y1={py(1)} x2={px(1)} y2={py(1)} stroke="#34343c" strokeDasharray="3 3" />
      <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(0)} stroke="#2c2c34" />
      <path d={d} fill="none" stroke="#ffb328" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Full easing chooser: custom curve, overshoot spring, bounce or linear. */
export function EaseControl({ value, onChange }) {
  const kind = value.kind;
  const pick = (k) => {
    if (k === kind) return;
    if (k === "bezier") onChange({ kind: "bezier", p: [0.16, 1, 0.3, 1] });
    else if (k === "spring") onChange({ kind: "spring", amp: 1, freq: 2, decay: 6 });
    else onChange({ kind: k });
  };
  return (
    <div className="field">
      <Seg value={kind} onChange={pick} options={[["bezier", "Curve"], ["spring", "Overshoot"], ["bounce", "Bounce"], ["linear", "Linear"]]} />
      {kind === "bezier" && <BezierEditor value={value.p} onChange={(p) => onChange({ kind: "bezier", p })} />}
      {kind === "spring" && (
        <div className="row" style={{ alignItems: "flex-start" }}>
          <EasePlot spec={value} />
          <div className="grow field">
            <Slider label="Amplitude" min={0} max={2.5} step={0.05} value={value.amp} onChange={(amp) => onChange({ ...value, amp })} />
            <Slider label="Frequency" min={0.5} max={6} step={0.1} value={value.freq} onChange={(freq) => onChange({ ...value, freq })} />
            <Slider label="Decay" min={1} max={14} step={0.25} value={value.decay} onChange={(decay) => onChange({ ...value, decay })} />
          </div>
        </div>
      )}
      {(kind === "bounce" || kind === "linear") && <div className="row"><EasePlot spec={value} /><span className="hint">{kind === "bounce" ? "Lands and bounces to a stop, like a dropped ball." : "Constant speed, no easing."}</span></div>}
    </div>
  );
}
