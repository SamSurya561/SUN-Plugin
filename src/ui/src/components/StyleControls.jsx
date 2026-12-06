/**
 * The text design controls (font, look, animation), shared by the Text tab
 * and the Captions tab so captions can be styled with everything a title can.
 * caption: hides what captions set themselves (the text, vertical position,
 * clip length and the out animation).
 */
import React, { useEffect, useMemo, useState } from "react";
import { AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { host } from "../host";
import { ANIMS, LOOPS, SPLITS } from "../engine/text";
import { COMMON_FONTS } from "../engine/textPresets";
import { BUNDLED_FONTS, FONT_CATEGORIES, weightsFor } from "../engine/fonts";
import { EaseControl } from "./Ease";
import { Card, Color, FontPicker, Pick, Seg, Select, Slider, Toggle } from "../ui";

const WEIGHT_NAMES = { 100: "Thin", 200: "Extra Light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra Bold", 900: "Black" };

/** Font groups for the font picker: bundled families by category, then fonts installed in Windows. */
export function useFontGroups() {
  const [system, setSystem] = useState(COMMON_FONTS);
  useEffect(() => { host.fonts().then((list) => { if (list && list.length) setSystem([...new Set([...COMMON_FONTS.filter((f) => list.includes(f)), ...list])]); }); }, []);
  const fontGroups = useMemo(() => {
    const bundled = new Set(BUNDLED_FONTS.map((f) => f.family));
    return [
      ...FONT_CATEGORIES.map((c) => ({ label: c, fonts: BUNDLED_FONTS.filter((f) => f.cat === c).map((f) => f.family) })),
      { label: "Installed", fonts: system.filter((f) => !bundled.has(f)) },
    ];
  }, [system]);
  return { fontGroups, fontCats: [...FONT_CATEGORIES, "Installed"] };
}

function AnimSide({ label, value, onChange, isOut }) {
  const up = (k, v) => onChange({ ...value, [k]: v });
  return (
    <Card title={label}>
      <Pick value={value.type} onChange={(v) => up("type", v)} options={Object.entries(ANIMS).map(([k, a]) => [k, a.label])} />
      {value.type !== "none" && (
        <>
          <div className="row"><span className="lbl">Animate by</span><div className="grow"><Seg value={value.split} onChange={(v) => up("split", v)} options={Object.entries(SPLITS)} /></div></div>
          <Slider label="Duration" min={0.05} max={3} step={0.05} value={value.dur} onChange={(v) => up("dur", v)} unit="seconds" />
          {value.split !== "none" && <Slider label="Stagger" min={0} max={0.6} step={0.01} value={value.stagger} onChange={(v) => up("stagger", v)} unit="seconds" />}
          {(ANIMS[value.type].dx || ANIMS[value.type].dy) && !ANIMS[value.type].mask && <Slider label="Distance" min={10} max={600} step={5} value={value.distance} onChange={(v) => up("distance", v)} />}
          {value.type !== "typewriter" && <EaseControl value={value.ease} onChange={(v) => up("ease", v)} />}
          {isOut && <p className="hint">The out animation plays at the end of the clip.</p>}
        </>
      )}
    </Card>
  );
}

export function WeightSelect({ font, value, onChange, label = "Weight" }) {
  const ws = weightsFor(font);
  const opts = ws.map((w) => [String(w), WEIGHT_NAMES[w] || String(w)]);
  if (!ws.includes(Number(value))) opts.unshift([String(value), WEIGHT_NAMES[value] || String(value)]);
  return <Select value={String(value)} onChange={(v) => onChange(Number(v))} aria-label={label} options={opts} />;
}

export default function StyleControls({ view, spec, up, fontGroups, fontCats, caption = false, extra = null }) {
  return (
    <>
      {view === "text" && (
        <>
          <Card title={caption ? "Font" : "Text"}>
            {!caption && <><textarea className="input" rows={3} value={spec.text} onChange={(e) => up("text", e.target.value)} aria-label="Text" spellCheck={false} />
            <p className="hint">Wrap words in *stars* to make them accent words.</p></>}
            <FontPicker value={spec.font} onChange={(f) => { up("font", f); const ws = weightsFor(f); if (!ws.includes(spec.weight)) up("weight", ws.reduce((a, b) => (Math.abs(b - spec.weight) < Math.abs(a - spec.weight) ? b : a))); }} groups={fontGroups} categories={fontCats} />
            <div className="row">
              <div className="grow"><WeightSelect font={spec.font} value={spec.weight} onChange={(v) => up("weight", v)} /></div>
              <div className="seg" style={{ flex: "none" }}>
                {[["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]].map(([a, I]) => <button key={a} type="button" aria-label={"Align " + a} className={spec.align === a ? "on" : ""} style={{ width: 32, flex: "none" }} onClick={() => up("align", a)}><I size={13} /></button>)}
              </div>
            </div>
            <div className="row">
              <Toggle label="UPPERCASE" checked={spec.upper} onChange={(v) => up("upper", v)} />
              <Toggle label="Italic" checked={spec.italic} onChange={(v) => up("italic", v)} />
            </div>
            <Slider label="Size" min={20} max={400} value={spec.size} onChange={(v) => up("size", v)} />
            <Slider label="Letter spacing" min={-10} max={60} step={0.5} value={spec.tracking} onChange={(v) => up("tracking", v)} />
            <Slider label="Line height" min={0.7} max={2} step={0.01} value={spec.lineHeight} onChange={(v) => up("lineHeight", v)} />
            <Slider label="Wrap width" min={0.3} max={1} step={0.01} value={spec.wrap} onChange={(v) => up("wrap", v)} />
          </Card>
          <Card title="Accent words" right={<Toggle label="Own typeface" checked={spec.accentType.on} onChange={(v) => up("accentType.on", v)} />}>
            <Color label="Accent color" value={spec.accent} onChange={(v) => up("accent", v)} />
            {spec.accentType.on
              ? <>
                <FontPicker value={spec.accentType.font} onChange={(f) => { up("accentType.font", f); const ws = weightsFor(f); if (!ws.includes(spec.accentType.weight)) up("accentType.weight", ws[0]); }} groups={fontGroups} categories={fontCats} />
                <div className="row">
                  <div className="grow"><WeightSelect font={spec.accentType.font} value={spec.accentType.weight} onChange={(v) => up("accentType.weight", v)} label="Accent weight" /></div>
                  <Toggle label="Italic" checked={spec.accentType.italic} onChange={(v) => up("accentType.italic", v)} />
                </div>
                <Slider label="Accent size" min={0.4} max={4} step={0.01} value={spec.accentType.scale} onChange={(v) => up("accentType.scale", v)} />
              </>
              : <p className="hint">Turn on to set *starred* words in a second font, like a script word under a serif title.</p>}
          </Card>
          {caption ? (
          <Card title="Size and angle">
            <Slider label="Scale" min={0.2} max={3} step={0.01} value={spec.scale} onChange={(v) => up("scale", v)} />
            <Slider label="Position X" min={0} max={1} step={0.005} value={spec.x} onChange={(v) => up("x", v)} />
            <Slider label="Rotation" min={-45} max={45} step={0.5} value={spec.rotation} onChange={(v) => up("rotation", v)} />
          </Card>
          ) : (
          <Card title="Placement">
            <Slider label="Scale" min={0.2} max={3} step={0.01} value={spec.scale} onChange={(v) => up("scale", v)} />
            <Slider label="Position X" min={0} max={1} step={0.005} value={spec.x} onChange={(v) => up("x", v)} />
            <Slider label="Position Y" min={0} max={1} step={0.005} value={spec.y} onChange={(v) => up("y", v)} />
            <Slider label="Rotation" min={-45} max={45} step={0.5} value={spec.rotation} onChange={(v) => up("rotation", v)} />
            <Slider label="Clip length" min={0.5} max={15} step={0.1} value={spec.duration} onChange={(v) => up("duration", v)} unit="seconds" />
          </Card>
          )}
          {extra}
        </>
      )}

      {view === "look" && (
        <>
          <Card title="Color">
            <Seg value={spec.fill.type} onChange={(v) => up("fill.type", v)} options={[["solid", "Solid"], ["gradient", "Gradient"]]} />
            {spec.fill.type === "solid"
              ? <div className="cols2"><Color label="Fill" value={spec.fill.color} onChange={(v) => up("fill.color", v)} /><Color label="Accent" value={spec.accent} onChange={(v) => up("accent", v)} /></div>
              : <>
                <div className="cols3"><Color label="From" value={spec.fill.from} onChange={(v) => up("fill.from", v)} />{spec.fill.stops === 3 && <Color label="Middle" value={spec.fill.mid} onChange={(v) => up("fill.mid", v)} />}<Color label="To" value={spec.fill.to} onChange={(v) => up("fill.to", v)} /></div>
                <div className="row"><Toggle label="Metallic (3 colours)" checked={spec.fill.stops === 3} onChange={(v) => up("fill.stops", v ? 3 : 2)} /><span className="grow" /><div style={{ width: 120 }}><Color label="Accent" value={spec.accent} onChange={(v) => up("accent", v)} /></div></div>
                <Slider label="Angle" min={0} max={360} value={spec.fill.angle} onChange={(v) => up("fill.angle", v)} />
              </>}
          </Card>
          <Card title="Shadow / glow" right={<Toggle label="" checked={spec.shadow.on} onChange={(v) => up("shadow.on", v)} />}>
            {spec.shadow.on && <><Color label="Shadow color" value={spec.shadow.color} onChange={(v) => up("shadow.color", v)} />
              <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.shadow.opacity} onChange={(v) => up("shadow.opacity", v)} />
              <Slider label="Blur" min={0} max={80} value={spec.shadow.blur} onChange={(v) => up("shadow.blur", v)} />
              <Slider label="Offset X" min={-40} max={40} value={spec.shadow.x} onChange={(v) => up("shadow.x", v)} />
              <Slider label="Offset Y" min={-40} max={40} value={spec.shadow.y} onChange={(v) => up("shadow.y", v)} /></>}
          </Card>
          <Card title="Highlight accent words" right={<Toggle label="" checked={spec.mark.on} onChange={(v) => up("mark.on", v)} />}>
            {spec.mark.on
              ? <><Color label="Highlight color" value={spec.mark.color} onChange={(v) => up("mark.color", v)} />
                <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.mark.opacity} onChange={(v) => up("mark.opacity", v)} />
                <Slider label="Height" min={0.1} max={1.2} step={0.01} value={spec.mark.height} onChange={(v) => up("mark.height", v)} />
                <Slider label="Padding" min={0} max={60} value={spec.mark.pad} onChange={(v) => up("mark.pad", v)} />
                <Slider label="Roundness" min={0} max={60} value={spec.mark.radius} onChange={(v) => up("mark.radius", v)} /></>
              : <p className="hint">A marker bar sweeps in behind each *starred* word.</p>}
          </Card>
          <Card title="Lines" right={<Toggle label="" checked={spec.rule.on} onChange={(v) => up("rule.on", v)} />}>
            {spec.rule.on
              ? <><Seg value={spec.rule.mode} onChange={(v) => up("rule.mode", v)} options={[["both", "Above + below"], ["above", "Above"], ["below", "Below"], ["sides", "Sides"]]} />
                <Color label="Line color" value={spec.rule.color} onChange={(v) => up("rule.color", v)} />
                <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.rule.opacity} onChange={(v) => up("rule.opacity", v)} />
                <Slider label="Thickness" min={0.5} max={12} step={0.5} value={spec.rule.width} onChange={(v) => up("rule.width", v)} />
                <Slider label="Length" min={0.1} max={1.5} step={0.01} value={spec.rule.length} onChange={(v) => up("rule.length", v)} />
                <Slider label="Gap" min={0} max={120} value={spec.rule.gap} onChange={(v) => up("rule.gap", v)} /></>
              : <p className="hint">Thin editorial lines that draw out from the centre.</p>}
          </Card>
          <Card title="Outline" right={<Toggle label="" checked={spec.stroke.on} onChange={(v) => up("stroke.on", v)} />}>
            {spec.stroke.on && <>
              <Seg value={spec.stroke.type} onChange={(v) => up("stroke.type", v)} options={[["solid", "Solid"], ["gradient", "Gradient"]]} />
              {spec.stroke.type === "gradient"
                ? <div className="cols2"><Color label="From" value={spec.stroke.from} onChange={(v) => up("stroke.from", v)} /><Color label="To" value={spec.stroke.to} onChange={(v) => up("stroke.to", v)} /></div>
                : <Color label="Outline color" value={spec.stroke.color} onChange={(v) => up("stroke.color", v)} />}
              <Slider label="Width" min={1} max={40} step={0.5} value={spec.stroke.width} onChange={(v) => up("stroke.width", v)} />
            </>}
          </Card>
          <Card title="Second outline" right={<Toggle label="" checked={spec.stroke2.on} onChange={(v) => up("stroke2.on", v)} />}>
            {spec.stroke2.on ? <><Color label="Outer color" value={spec.stroke2.color} onChange={(v) => up("stroke2.color", v)} /><Slider label="Width" min={2} max={60} step={0.5} value={spec.stroke2.width} onChange={(v) => up("stroke2.width", v)} /></>
              : <p className="hint">A wider outline behind the first one, for sticker-style text.</p>}
          </Card>
          <Card title="3D depth" right={<Toggle label="" checked={spec.extrude.on} onChange={(v) => up("extrude.on", v)} />}>
            {spec.extrude.on ? <><Color label="Side color" value={spec.extrude.color} onChange={(v) => up("extrude.color", v)} />
              <Slider label="Depth" min={1} max={60} value={spec.extrude.depth} onChange={(v) => up("extrude.depth", v)} />
              <Slider label="Direction" min={0} max={360} value={spec.extrude.angle} onChange={(v) => up("extrude.angle", v)} />
              <Toggle label="Shade the sides" checked={spec.extrude.fade} onChange={(v) => up("extrude.fade", v)} /></>
              : <p className="hint">Extrudes the letters into solid 3D blocks.</p>}
          </Card>
          <Card title="Neon glow" right={<Toggle label="" checked={spec.glow.on} onChange={(v) => up("glow.on", v)} />}>
            {spec.glow.on ? <><Color label="Glow color" value={spec.glow.color} onChange={(v) => up("glow.color", v)} /><Slider label="Strength" min={2} max={80} value={spec.glow.strength} onChange={(v) => up("glow.strength", v)} /></>
              : <p className="hint">A double glow like a lit neon tube. Pair it with Flicker under Animate.</p>}
          </Card>
          <Card title="Shine sweep" right={<Toggle label="" checked={spec.shine.on} onChange={(v) => up("shine.on", v)} />}>
            {spec.shine.on ? <><Color label="Shine color" value={spec.shine.color} onChange={(v) => up("shine.color", v)} />
              <Slider label="Opacity" min={0.1} max={1} step={0.01} value={spec.shine.opacity} onChange={(v) => up("shine.opacity", v)} />
              <Slider label="Band width" min={0.05} max={0.6} step={0.01} value={spec.shine.width} onChange={(v) => up("shine.width", v)} />
              <Slider label="Speed" min={0.1} max={3} step={0.05} value={spec.shine.speed} onChange={(v) => up("shine.speed", v)} /></>
              : <p className="hint">A light band glides across the letters, like chrome or gold.</p>}
          </Card>
          <Card title="Karaoke highlight" right={<Toggle label="" checked={spec.sweep.on} onChange={(v) => up("sweep.on", v)} />}>
            {spec.sweep.on ? <><Color label="Spoken word color" value={spec.sweep.color} onChange={(v) => up("sweep.color", v)} />
              <Slider label="Pop size" min={1} max={1.4} step={0.01} value={spec.sweep.scale} onChange={(v) => up("sweep.scale", v)} />
              <Toggle label="Keep words lit after they are spoken" checked={spec.sweep.keep} onChange={(v) => up("sweep.keep", v)} /></>
              : <p className="hint">Words light up one after another across the clip. Auto captions time this to the speech.</p>}
          </Card>
          <Card title="Background box" right={<Toggle label="" checked={spec.box.on} onChange={(v) => up("box.on", v)} />}>
            {spec.box.on && <><Seg value={spec.box.mode} onChange={(v) => up("box.mode", v)} options={[["block", "One box"], ["line", "Per line"]]} />
              <Seg value={spec.box.style} onChange={(v) => up("box.style", v)} options={[["solid", "Solid"], ["glass", "Glass"], ["outline", "Outline"]]} />
              <Color label="Box color" value={spec.box.color} onChange={(v) => up("box.color", v)} />
              <Slider label="Opacity" min={0} max={1} step={0.01} value={spec.box.opacity} onChange={(v) => up("box.opacity", v)} />
              <Slider label="Padding X" min={0} max={120} value={spec.box.padX} onChange={(v) => up("box.padX", v)} />
              <Slider label="Padding Y" min={0} max={120} value={spec.box.padY} onChange={(v) => up("box.padY", v)} />
              <Slider label="Roundness" min={0} max={200} value={spec.box.radius} onChange={(v) => up("box.radius", v)} /></>}
          </Card>
        </>
      )}

      {view === "animate" && (
        <>
          <AnimSide label={caption ? "Each caption animates in" : "Animate in"} value={spec.in} onChange={(v) => up("in", v)} />
          {!caption && <AnimSide label="Animate out" value={spec.out} onChange={(v) => up("out", v)} isOut />}
          <Card title="Motion while on screen">
            <Pick value={spec.loop.type} onChange={(v) => up("loop.type", v)} options={Object.entries(LOOPS)} />
            {spec.loop.type !== "none" && <><Slider label="Amount" min={1} max={60} value={spec.loop.amount} onChange={(v) => up("loop.amount", v)} /><Slider label="Speed" min={0.2} max={4} step={0.1} value={spec.loop.speed} onChange={(v) => up("loop.speed", v)} /></>}
          </Card>
        </>
      )}
    </>
  );
}
