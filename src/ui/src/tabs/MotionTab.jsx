import React, { useEffect, useRef, useState } from "react";
import { Play, Eraser, Spline, Zap, Clapperboard, Sparkles } from "lucide-react";
import { host } from "../host";
import { DEFAULT_MOTION, EFFECTS, MOTIONS, buildEffectData, buildMotionData, effectAt, motionAt } from "../engine/motion";
import { KEY_TRANSITIONS, MOTION_PRESETS, NATIVE_TRANSITIONS, buildPresetData, buildTransitionData, nativeAt, presetAt, transitionAt } from "../engine/presets";
import { sampleEase } from "../engine/easing";
import { BezierEditor, EaseControl } from "../components/Ease";
import { Btn, Card, Pick, Seg, Slider, cx, fitSize, set, useAnimation, useRun } from "../ui";

const motionOptions = Object.entries(MOTIONS).map(([k, m]) => [k, m.label]);
const css = (m) => `translate(${(m.x * 100).toFixed(2)}%, ${(m.y * 100).toFixed(2)}%) rotate(${m.r.toFixed(2)}deg) scale(${Math.max(0, m.s).toFixed(3)})`;

/** Transition preview state at t seconds: hold A, cross the cut, hold B. */
function transitionFrame(tr, native, t, half) {
  const cycle = 0.7 + half * 2 + 0.7, x = t % (cycle + 0.3);
  const u = Math.max(-1, Math.min(1, (x - 0.7 - half) / half));
  return native ? nativeAt(tr, u) : transitionAt(tr, u);
}
function paintAB(aEl, bEl, frameEl, f) {
  if (!aEl || !bEl) return;
  const show = (el, on, m) => { el.style.display = on ? "flex" : "none"; if (on) { el.style.transform = css(m); el.style.opacity = m.o; el.style.filter = m.blur > 0.1 ? `blur(${m.blur.toFixed(1)}px)` : "none"; } };
  show(aEl, f.show === "a" || f.show === "both", f.a);
  show(bEl, f.show === "b" || f.show === "both", f.b);
  if (frameEl) frameEl.style.background = f.bg || "";
}

export default function MotionTab({ seq }) {
  const run = useRun();
  const [cfg, setCfg] = useState(() => ({ ...DEFAULT_MOTION, ...host.pref("motion", {}) }));
  const [mode, setMode] = useState(() => host.pref("motionMode", "presets"));
  const [curve, setCurve] = useState(() => host.pref("keyCurve", [0.16, 1, 0.3, 1]));
  const [preset, setPreset] = useState(() => host.pref("motionPreset", "Ken Burns In"));
  const [trKind, setTrKind] = useState(() => host.pref("trKind", "sun"));
  const [trName, setTrName] = useState(() => host.pref("trName", "Zoom Punch"));
  const [nativeName, setNativeName] = useState(() => host.pref("trNative", "Cross Dissolve"));
  const [trDur, setTrDur] = useState(() => host.pref("trDur", 0.45));
  const mover = useRef(null), aRef = useRef(null), bRef = useRef(null), frameRef = useRef(null);
  const cardRefs = useRef({});
  const up = (path, v) => setCfg((c) => set(c, path, v));

  useEffect(() => { const t = setTimeout(() => host.setPref("motion", cfg), 400); return () => clearTimeout(t); }, [cfg]);
  useEffect(() => { host.setPref("keyCurve", curve); }, [curve]);
  useEffect(() => { host.setPref("motionMode", mode); host.setPref("motionPreset", preset); host.setPref("trKind", trKind); host.setPref("trName", trName); host.setPref("trNative", nativeName); host.setPref("trDur", trDur); }, [mode, preset, trKind, trName, nativeName, trDur]);

  const W = seq ? seq.width : 1080, H = seq ? seq.height : 1920;
  const frame = fitSize(W, H, 300, 200);
  const hold = 0.9;
  const total = (cfg.inType !== "none" ? cfg.dur : 0) + hold + (cfg.outType !== "none" ? cfg.outDur : 0);
  const P = MOTION_PRESETS.find((p) => p.name === preset) || MOTION_PRESETS[0];
  const TR = KEY_TRANSITIONS.find((x) => x.name === trName) || KEY_TRANSITIONS[0];
  const half = trDur / 2;

  useAnimation((t) => {
    const time = t || 0;
    // gallery cards
    if (mode === "presets") for (const p of MOTION_PRESETS) { const el = cardRefs.current[p.name]; if (el) { const m = presetAt(p, time); el.style.transform = css(m); el.style.opacity = m.o; } }
    if (mode === "transitions") {
      const list = trKind === "sun" ? KEY_TRANSITIONS.map((x) => x.name) : NATIVE_TRANSITIONS;
      for (const n of list) {
        const r = cardRefs.current["tr:" + n];
        if (r) paintAB(r.a, r.b, r.f, transitionFrame(trKind === "sun" ? KEY_TRANSITIONS.find((x) => x.name === n) : n, trKind !== "sun", time, trKind === "sun" ? (KEY_TRANSITIONS.find((x) => x.name === n) || {}).half || 0.25 : 0.4));
      }
      paintAB(aRef.current, bRef.current, frameRef.current, transitionFrame(trKind === "sun" ? TR : nativeName, trKind !== "sun", time, half));
      return;
    }
    const el = mover.current;
    if (!el) return;
    let m = { x: 0, y: 0, s: 1, r: 0, o: 1 };
    if (mode === "presets") m = presetAt(P, time);
    else if (mode === "inout") m = motionAt(cfg, time % (total + 0.6), total);
    else if (mode === "effect") {
      const span = cfg.effect.decay > 0.01 || cfg.effect.type === "punch" ? Math.max(1, cfg.effect.dur) + 0.5 : 4;
      const e = effectAt(cfg.effect, time % span);
      m = { x: e.x, y: e.y, s: 1 + e.s, r: e.r, o: 1 };
    } else {
      const u = (time % 1.8) / 1.2, ease = sampleEase({ kind: "bezier", p: curve }, 60);
      const p = Math.min(1, u), i = Math.min(59, Math.floor(p * 60));
      m.x = (ease[i] + (ease[i + 1] - ease[i]) * (p * 60 - i) - 0.5) * 0.6;
    }
    el.style.transform = `translate(${m.x * frame.w}px, ${m.y * frame.h}px) rotate(${m.r}deg) scale(${m.s})`;
    el.style.opacity = m.o;
  }, [cfg, mode, curve, frame.w, frame.h, total, preset, trKind, trName, nativeName, half]);

  const fps = seq ? seq.fps : 30;
  const sel = seq ? seq.selectedVideo : 0;
  const plural = (n) => `${n} clip${n === 1 ? "" : "s"}`;

  return (
    <div className="view flush">
      <div className="scroll">
        <div className="stage" style={{ height: 210 }}>
          {mode === "transitions" ? (
            <div className="frame" ref={frameRef} style={{ width: frame.w, height: frame.h }}>
              <div className="abclip a" ref={aRef}>A</div>
              <div className="abclip b" ref={bRef}>B</div>
            </div>
          ) : (
            <div className="frame" style={{ width: frame.w, height: frame.h }}>
              <div className="mover" ref={mover}>CLIP</div>
            </div>
          )}
          <span className="tag">{mode === "transitions" ? "Playhead on a cut, or select two clips" : sel ? plural(sel) + " selected" : "Select clips on the timeline"}</span>
        </div>

        <Seg value={mode} onChange={setMode} options={[["presets", "Presets"], ["transitions", "Transitions"], ["inout", "In / Out"], ["effect", "Effects"], ["curve", "Curve"]]} />

        {mode === "presets" && (
          <div className="mgrid">
            {MOTION_PRESETS.map((p, i) => (
              <button key={p.name} type="button" className={cx("mcard", preset === p.name && "on")} style={{ animationDelay: Math.min(i, 14) * 22 + "ms" }} onClick={() => setPreset(p.name)} onDoubleClick={() => run(host.applyMotion(buildPresetData(p, fps)), (r) => `${p.name} added to ${plural(r.clips)}`)} title={p.hint + " — double-click to apply"}>
                <div className="mini"><i ref={(el) => { cardRefs.current[p.name] = el; }} /></div>
                <span>{p.name}</span>
                <small>{p.hint}</small>
              </button>
            ))}
          </div>
        )}

        {mode === "transitions" && (
          <>
            <Seg value={trKind} onChange={setTrKind} options={[["sun", "SUN motion"], ["native", "Premiere built-in"]]} />
            <div className="mgrid">
              {(trKind === "sun" ? KEY_TRANSITIONS.map((x) => x.name) : NATIVE_TRANSITIONS).map((n, i) => {
                const on = trKind === "sun" ? trName === n : nativeName === n;
                return (
                  <button key={trKind + n} type="button" className={cx("mcard", on && "on")} style={{ animationDelay: Math.min(i, 14) * 22 + "ms" }} onClick={() => (trKind === "sun" ? (setTrName(n), setTrDur((KEY_TRANSITIONS.find((x) => x.name === n) || {}).half * 2 || 0.45)) : setNativeName(n))}>
                    <div className="mini ab" ref={(el) => { if (el) cardRefs.current["tr:" + n] = { f: el, a: el.children[0], b: el.children[1] }; }}>
                      <b className="a">A</b><b className="b">B</b>
                    </div>
                    <span>{n}</span>
                  </button>
                );
              })}
            </div>
            <Card title="Timing">
              <Slider label="Duration" min={0.1} max={2} step={0.05} value={trDur} onChange={setTrDur} unit="seconds" />
              <p className="hint">{trKind === "sun"
                ? "SUN motion transitions bake keyframes (and Gaussian or Directional Blur where needed) onto the end of the first clip and the start of the second. No handles needed."
                : "Premiere's own transitions need spare frames (handles) past both clip ends to look right."}</p>
            </Card>
          </>
        )}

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
        {mode === "presets" && <Btn kind="primary" size="lg" className="grow" icon={Sparkles} onClick={() => run(host.applyMotion(buildPresetData(P, fps)), (r) => `${P.name} added to ${plural(r.clips)}`)}>Apply {P.name}</Btn>}
        {mode === "transitions" && <Btn kind="primary" size="lg" className="grow" icon={Clapperboard} onClick={() => run(host.transition(trKind === "sun" ? buildTransitionData(TR, half) : { kind: "native", name: nativeName, dur: trDur }), (r) => `${trKind === "sun" ? TR.name : nativeName} added at the cut on ${r.track}`)}>Add {trKind === "sun" ? TR.name : nativeName}</Btn>}
        {mode === "inout" && <Btn kind="primary" size="lg" className="grow" icon={Play} disabled={cfg.inType === "none" && cfg.outType === "none"} onClick={() => run(host.applyMotion(buildMotionData(cfg, fps)), (r) => `Animation added to ${plural(r.clips)}`)}>Apply to selected clips</Btn>}
        {mode === "effect" && <Btn kind="primary" size="lg" className="grow" icon={Zap} onClick={() => run(host.applyMotion(buildEffectData(cfg.effect, fps)), (r) => `${EFFECTS[cfg.effect.type].label} added to ${plural(r.clips)}`)}>Apply effect</Btn>}
        {mode === "curve" && <Btn kind="primary" size="lg" className="grow" icon={Spline} onClick={() => run(host.easeKeys(sampleEase({ kind: "bezier", p: curve }, 60)), (r) => `Curve applied to ${r.segments} keyframe move${r.segments === 1 ? "" : "s"}`)}>Apply curve to keyframes</Btn>}
        {mode !== "transitions" && <Btn size="lg" icon={Eraser} title="Remove Position, Scale, Rotation and Opacity keyframes from the selected clips" onClick={() => run(host.clearMotion(), (r) => `Animation removed from ${plural(r.clips)}`)}>Remove</Btn>}
      </div>
    </div>
  );
}
