import React, { useEffect, useState } from "react";
import {
  Layers, LayoutList, RectangleHorizontal, ArrowLeftRight, Timer, PackagePlus, PackageOpen, Maximize2, Minimize2, Crosshair, RotateCcw,
  EyeOff, CopyPlus, RotateCw, Scissors, MousePointerClick, Flag, Trash2, ChevronsLeft, RefreshCw,
} from "lucide-react";
import { host } from "../host";
import { Btn, Card, Slider, Toggle, useRun } from "../ui";

const n = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

function Tool({ icon: Icon, label, keys, onClick }) {
  return (
    <button type="button" className="btn tall" onClick={onClick} title={keys ? `${label} (${keys})` : label}>
      <Icon size={17} /><span>{label}</span>{keys && <span className="kbd">{keys}</span>}
    </button>
  );
}

function rgbToHex(v) { return "#" + [v[0], v[1], v[2]].map((c) => Math.round(c).toString(16).padStart(2, "0")).join(""); }
function hexToRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255]; }

/** Live editor for the Motion Graphics template selected on the timeline. */
function TitleEditor() {
  const run = useRun();
  const [data, setData] = useState(null);
  const load = () => run(host.mogrtParams()).then((r) => setData(r && r.ok ? r : null));
  const change = (p, value) => {
    setData((d) => ({ ...d, params: d.params.map((x) => (x.index === p.index ? { ...x, value } : x)) }));
    host.setMogrtParam(p.index, value);
  };
  return (
    <Card title="Edit selected title" right={<button type="button" aria-label="Load selected title" onClick={load}><RefreshCw size={13} /></button>}>
      {!data
        ? <><p className="hint">Select a title (Motion Graphics template) on the timeline to change its text, colors and sliders from here.</p><Btn onClick={load}>Load selected title</Btn></>
        : data.params.length === 0
          ? <p className="hint">This title has no editable controls.</p>
          : data.params.map((p) => (
            p.type === "text" ? <label key={p.index} className="field"><span className="lbl">{p.name}</span><textarea className="input" rows={2} defaultValue={p.value} onBlur={(e) => change(p, e.target.value)} /></label>
              : p.type === "color" ? <label key={p.index} className="row"><span className="lbl grow">{p.name}</span><span className="color"><input type="color" value={rgbToHex(p.value)} onChange={(e) => change(p, hexToRgb(e.target.value))} aria-label={p.name} /></span></label>
                : p.type === "checkbox" ? <Toggle key={p.index} label={p.name} checked={p.value} onChange={(v) => change(p, v)} />
                  : <Slider key={p.index} label={p.name} min={Math.min(0, p.value)} max={Math.max(100, p.value * 2)} step={0.1} value={Number(p.value) || 0} onChange={(v) => change(p, v)} />
          ))}
    </Card>
  );
}

export default function ToolsTab({ seq }) {
  const run = useRun();
  const adj = (mode) => run(host.adjustmentLayer(mode), (r) => `${n(r.created, "adjustment layer")} added on ${[...new Set(r.tracks)].join(", ")}`);
  const op = (name, msg) => run(host.clipOp(name), (r) => msg(r.count));

  // Shortcuts work while the panel has keyboard focus.
  useEffect(() => {
    const onKey = (e) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === "a") adj("selection");
      else if (k === "n") run(host.nest(), (r) => `Nested ${n(r.clips, "clip")} into "${r.name}"`);
      else if (k === "u") run(host.unnest(), (r) => `Unnested into ${n(r.clips, "clip")}`);
      else if (k === "c") op("razor", () => "Cut every track at the playhead");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sel = seq ? seq.selected : 0;

  return (
    <div className="view">
      <Card title="Adjustment layer" right={<span className="hint">{sel ? n(sel, "clip") + " selected" : "nothing selected"}</span>}>
        <Btn kind="primary" size="lg" icon={Layers} onClick={() => adj("selection")} title="One adjustment layer exactly as long as the clips you selected, on the track above them (Shift+A)">Over selected clips <span className="kbd" style={{ marginLeft: 4, background: "rgba(0,0,0,0.18)", borderColor: "rgba(0,0,0,0.25)", color: "#3a2400" }}>Shift A</span></Btn>
        <div className="cols2">
          <Tool icon={LayoutList} label="One per selected clip" onClick={() => adj("each")} />
          <Tool icon={RectangleHorizontal} label="Whole sequence" onClick={() => adj("sequence")} />
          <Tool icon={ArrowLeftRight} label="In to Out range" onClick={() => adj("inout")} />
          <Tool icon={Timer} label="5 seconds at playhead" onClick={() => adj("playhead")} />
        </div>
        <p className="hint">Layers go on a free track above your clips and are trimmed to fit, so nothing underneath is overwritten.</p>
      </Card>

      <Card title="Nest">
        <div className="cols2">
          <Tool icon={PackagePlus} label="Nest selection" keys="Shift N" onClick={() => run(host.nest(), (r) => `Nested ${n(r.clips, "clip")} into "${r.name}"`)} />
          <Tool icon={PackageOpen} label="Unnest" keys="Shift U" onClick={() => run(host.unnest(), (r) => `Unnested into ${n(r.clips, "clip")}`)} />
        </div>
        <p className="hint">Unnest puts the inner clips back at the same times. Effects that were applied inside the nest stay in the nested sequence.</p>
      </Card>

      <Card title="Selected clips">
        <div className="cols3">
          <Tool icon={Maximize2} label="Fill frame" onClick={() => op("fill", (c) => `Scaled ${n(c, "clip")} to fill`)} />
          <Tool icon={Minimize2} label="Fit frame" onClick={() => op("fit", (c) => `Scaled ${n(c, "clip")} to fit`)} />
          <Tool icon={Crosshair} label="Center" onClick={() => op("center", (c) => `Centered ${n(c, "clip")}`)} />
          <Tool icon={RotateCw} label="Rotate 90°" onClick={() => op("rotate90", (c) => `Rotated ${n(c, "clip")}`)} />
          <Tool icon={RotateCcw} label="Reset motion" onClick={() => op("reset", (c) => `Reset ${n(c, "clip")}`)} />
          <Tool icon={EyeOff} label="Enable / disable" onClick={() => op("toggle", (c) => `Toggled ${n(c, "clip")}`)} />
          <Tool icon={CopyPlus} label="Duplicate above" onClick={() => op("duplicateUp", (c) => `Duplicated ${n(c, "clip")} onto a free track`)} />
          <Tool icon={Trash2} label="Delete" onClick={() => op("delete", (c) => `Deleted ${n(c, "clip")}`)} />
          <Tool icon={ChevronsLeft} label="Ripple delete" onClick={() => op("rippleDelete", (c) => `Ripple deleted ${n(c, "clip")}`)} />
        </div>
      </Card>

      <Card title="Timeline">
        <div className="cols3">
          <Tool icon={Scissors} label="Cut all at playhead" keys="Shift C" onClick={() => op("razor", () => "Cut every track at the playhead")} />
          <Tool icon={MousePointerClick} label="Select at playhead" onClick={() => op("selectAtPlayhead", (c) => `Selected ${n(c, "clip")}`)} />
          <Tool icon={Flag} label="Add marker" onClick={() => op("marker", () => "Marker added")} />
        </div>
        <p className="hint">Keyboard shortcuts work while this panel is focused (click an empty part of it first).</p>
      </Card>

      <TitleEditor />
    </div>
  );
}
