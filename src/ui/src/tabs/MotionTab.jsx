import React, { useEffect, useRef, useState } from "react";
import { Play, Eraser, Spline, Zap } from "lucide-react";
import { host } from "../host";
import { DEFAULT_MOTION, EFFECTS, MOTIONS, buildEffectData, buildMotionData, effectAt, motionAt } from "../engine/motion";
import { sampleEase } from "../engine/easing";
import { BezierEditor, EaseControl } from "../components/Ease";
import { Btn, Card, Pick, Seg, Slider, fitSize, set, useAnimation, useRun } from "../ui";

const motionOptions = Object.entries(MOTIONS).map(([k, m]) => [k, m.label]);

export default function MotionTab({ seq }) {
  const run = useRun();
  const [cfg, setCfg] = useState(() => ({ ...DEFAULT_MOTION, ...host.pref("motion", {}) }));
  const [mode, setMode] = useState("inout");
  const [curve, setCurve] = useState(() => host.pref("keyCurve", [0.16, 1, 0.3, 1]));
  const mover = useRef(null);
  const up = (path, v) => setCfg((c) => set(c, path, v));

  useEffect(() => { const t = setTimeout(() => host.setPref("motion", cfg), 400); return () => clearTimeout(t); }, [cfg]);
  useEffect(() => { host.setPref("keyCurve", curve); }, [curve]);

  const W = seq ? seq.width : 1080, H = seq ? seq.height : 1920;
  const frame = fitSize(W, H, 300, 200);
  const hold = 0.9;
  const total = (cfg.inType !== "none" ? cfg.dur : 0) + hold + (cfg.outType !== "none" ? cfg.outDur : 0);

  useAnimation((t) => {
    const el = mover.current;
    if (!el) return;
    let x = 0, y = 0, s = 1, r = 0, o = 1;
    if (mode === "inout") {
      const m = motionAt(cfg, (t || 0) % (total + 0.6), total);
      x = m.x; y = m.y; s = m.s; r = m.r; o = m.o;
    } else if (mode === "effect") {
      const span = cfg.effect.decay > 0.01 || cfg.effect.type === "punch" ? Math.max(1, cfg.effect.dur) + 0.5 : 4;
      const e = effectAt(cfg.effect, (t || 0) % span);
      x = e.x; y = e.y; s = 1 + e.s; r = e.r;
    } else {
      // curve preview: a plain move from left to right using the custom curve
      const u = ((t || 0) % 1.8) / 1.2, ease = sampleEase({ kind: "bezier", p: curve }, 60);
      const p = Math.min(1, u), i = Math.min(59, Math.floor(p * 60));
      x = (ease[i] + (ease[i + 1] - ease[i]) * (p * 60 - i) - 0.5) * 0.6;
    }
    el.style.transform = `translate(${x * frame.w}px, ${y * frame.h}px) rotate(${r}deg) scale(${s})`;
    el.style.opacity = o;
  }, [cfg, mode, curve, frame.w, frame.h, total]);

  const fps = seq ? seq.fps : 30;
  const sel = seq ? seq.selectedVideo : 0;
  const plural = (n) => `${n} clip${n === 1 ? "" : "s"}`;

  return (
    <div className="view flush">
      <div className="scroll">
        <div className="stage" style={{ height: 210, background: "#0f0f12" }}>
          <div className="frame" style={{ width: frame.w, height: frame.h }}>
            <div className="mover" ref={mover}>CLIP</div>
          </div>
          <span className="tag">{sel ? plural(sel) + " selected" : "Select clips on the timeline"}</span>
        </div>

        <Seg value={mode} onChange={setMode} options={[["inout", "In / Out"], ["effect", "Effects"], ["curve", "Keyframe curve"]]} />

        {mode === "inout" && (
          <>
            <Card title="Animate in">
              <Pick value={cfg.inType} onChange={(v) => up("inType", v)} options={motionOptions} />
              {cfg.inType !== "none" && <><Slider label="Duration" min={0.1} max={2} step={0.05} value={cfg.dur} onChange={(v) => up("dur", v)} unit="seconds" /><EaseControl value={cfg.ease} onChange={(v) => up("ease", v)} /></>}
            </Card>
            <Card title="Animate out">
              <Pick value={cfg.outType} onChange={(v) => up("outType", v)} options={motionOptions} />
              {cfg.outType !== "none" && <><Slider label="Duration" min={0.1} max={2} step={0.05} value={cfg.outDur} onChange={(v) => up("outDur", v)} unit="seconds" /><EaseControl value={cfg.outEase} onChange={(v) => up("outEase", v)} /></>}
            </Card>
            {((MOTIONS[cfg.inType] || {}).usesDistance || (MOTIONS[cfg.outType] || {}).usesDistance) && (
              <Card title="Slide distance"><Slider label="% of frame" min={2} max={120} value={cfg.distance} onChange={(v) => up("distance", v)} /></Card>
            )}
          </>
        )}

        {mode === "effect" && (
          <Card title="Effect">
            <Pick value={cfg.effect.type} onChange={(v) => up("effect.type", v)} options={Object.entries(EFFECTS).filter(([k]) => k !== "none").map(([k, e]) => [k, e.label])} />
            <p className="hint">{(EFFECTS[cfg.effect.type] || {}).hint}</p>
            <Slider label="Amplitude" min={1} max={100} value={cfg.effect.amp} onChange={(v) => up("effect.amp", v)} />
            <Slider label="Frequency" min={0.5} max={20} step={0.5} value={cfg.effect.freq} onChange={(v) => up("effect.freq", v)} />
            <Slider label="Decay" min={0} max={12} step={0.25} value={cfg.effect.decay} onChange={(v) => up("effect.decay", v)} />
            {(cfg.effect.decay > 0.01 || cfg.effect.type === "punch") && <Slider label="Length" min={0.2} max={6} step={0.1} value={cfg.effect.dur} onChange={(v) => up("effect.dur", v)} unit="seconds" />}
            <p className="hint">Decay 0 keeps the effect going for the whole clip. An effect replaces keyframes already on the properties it uses.</p>
          </Card>
        )}

        {mode === "curve" && (
          <Card title="Custom keyframe curve">
            <BezierEditor value={curve} onChange={setCurve} />
            <p className="hint">Add two or more keyframes to any property in Effect Controls, select the clip, then apply. Every move between your keyframes follows this curve.</p>
          </Card>
        )}
      </div>

      <div className="foot">
        {mode === "inout" && <Btn kind="primary" className="grow" icon={Play} disabled={cfg.inType === "none" && cfg.outType === "none"} onClick={() => run(host.applyMotion(buildMotionData(cfg, fps)), (r) => `Animation added to ${plural(r.clips)}`)}>Apply to selected clips</Btn>}
        {mode === "effect" && <Btn kind="primary" className="grow" icon={Zap} onClick={() => run(host.applyMotion(buildEffectData(cfg.effect, fps)), (r) => `${EFFECTS[cfg.effect.type].label} added to ${plural(r.clips)}`)}>Apply effect</Btn>}
        {mode === "curve" && <Btn kind="primary" className="grow" icon={Spline} onClick={() => run(host.easeKeys(sampleEase({ kind: "bezier", p: curve }, 60)), (r) => `Curve applied to ${r.segments} keyframe move${r.segments === 1 ? "" : "s"}`)}>Apply curve to keyframes</Btn>}
        <Btn icon={Eraser} title="Remove Position, Scale, Rotation and Opacity keyframes from the selected clips" onClick={() => run(host.clearMotion(), (r) => `Animation removed from ${plural(r.clips)}`)}>Remove</Btn>
      </div>
    </div>
  );
}
