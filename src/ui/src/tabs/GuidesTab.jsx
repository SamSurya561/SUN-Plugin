import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Eye, EyeOff, Trash2, Check } from "lucide-react";
import { host } from "../host";
import { DEFAULT_GUIDE, PLATFORMS, drawGuide, guideName } from "../engine/guides";
import { Btn, Card, Color, Seg, Slider, Toggle, cx, fitSize, set, useRun, useToast } from "../ui";

export default function GuidesTab({ seq }) {
  const run = useRun();
  const toast = useToast();
  const [cfg, setCfg] = useState(() => ({ ...DEFAULT_GUIDE, ...host.pref("guide", {}), custom: { ...DEFAULT_GUIDE.custom, ...(host.pref("guide", {}).custom || {}) } }));
  const [view, setView] = useState("safe");
  const [replace, setReplace] = useState(() => host.pref("guideReplace", true));
  const [active, setActive] = useState([]);
  const canvas = useRef(null);
  const up = (path, v) => setCfg((c) => set(c, path, v));

  const W = seq ? seq.width : 1080, H = seq ? seq.height : 1920;
  const size = useMemo(() => fitSize(W, H, 560, 560), [W, H]);
  // The Custom view always draws custom lines; the Safe zones view follows the checkbox.
  const effective = useMemo(() => (view === "custom" ? { ...cfg, platform: "none" } : cfg), [cfg, view]);

  useEffect(() => { const t = setTimeout(() => { host.setPref("guide", cfg); host.setPref("guideReplace", replace); }, 300); return () => clearTimeout(t); }, [cfg, replace]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, "#3a4666"); g.addColorStop(0.55, "#5d4350"); g.addColorStop(1, "#16171f");
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    const layer = document.createElement("canvas");
    layer.width = c.width; layer.height = c.height;
    drawGuide(layer.getContext("2d"), c.width, c.height, effective);
    ctx.globalAlpha = cfg.opacity / 100; ctx.drawImage(layer, 0, 0); ctx.globalAlpha = 1;
  }, [effective, cfg.opacity, size.w, size.h]);

  const refresh = useCallback(() => host.guideList().then((r) => setActive((r && r.guides) || [])), []);
  useEffect(() => { refresh(); }, [refresh, seq && seq.id]);

  const apply = async () => {
    if (!seq) { toast("Open a sequence in Premiere first.", "bad"); return; }
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    drawGuide(c.getContext("2d"), W, H, effective);
    const file = host.saveGuide(c.toDataURL("image/png"), guideName(effective, W, H));
    await run(host.guideApply(file, replace, cfg.opacity), (r) => `Guide added on ${r.track}${r.replaced ? ", old guide replaced" : ""}`);
    refresh();
  };

  const hidden = active.length > 0 && active.every((g) => g.hidden);
  const customToggles = [["thirds", "Rule of thirds"], ["center", "Center cross"], ["golden", "Golden ratio"], ["diagonals", "Diagonals"], ["titleSafe", "Title / action safe"], ["margins", "Margins"], ["grid", "Grid"]];

  return (
    <div className="view flush">
      <div className="scroll">
        <div className="stage" style={{ background: "#0f0f12" }}>
          <canvas ref={canvas} width={size.w} height={size.h} aria-label="Guide preview" />
          <span className="tag">{W}×{H}{seq ? " · " + seq.fps + " fps" : " · no sequence"}</span>
        </div>

        <Seg value={view} onChange={setView} options={[["safe", "Safe zones"], ["custom", "Custom"]]} />

        {view === "safe" && (
          <Card title="Platform safe zones">
            <p className="hint">Pick a platform to overlay its on-screen buttons, captions and controls, so your text and graphics stay clear of them.</p>
            <div className="plat">
              {Object.entries(PLATFORMS).map(([k, p]) => (
                <button key={k} type="button" className={cfg.platform === k ? "on" : ""} aria-pressed={cfg.platform === k} onClick={() => up("platform", k)}>{p.label}<small>{p.ratio || "guides only"}</small></button>
              ))}
            </div>
            <Toggle label="Show the app's interface" checked={cfg.showUI} onChange={(v) => up("showUI", v)} />
            <Toggle label="Tint the unsafe areas" checked={cfg.shade} onChange={(v) => up("shade", v)} />
            <Toggle label="Also include custom guide" checked={cfg.includeCustom} onChange={(v) => up("includeCustom", v)} />
            <p className="hint">Zones follow the published creator guidelines for a 1080×1920 frame. Apps shift their layout between versions, so leave a little extra room.</p>
          </Card>
        )}

        {view === "custom" && (
          <Card title="Composition guides">
            {customToggles.map(([k, label]) => <Toggle key={k} label={label} checked={cfg.custom[k]} onChange={(v) => up("custom." + k, v)} />)}
            {cfg.custom.margins && <Slider label="Margin %" min={1} max={25} step={0.5} value={cfg.custom.marginPct} onChange={(v) => up("custom.marginPct", v)} />}
            {cfg.custom.grid && <><Slider label="Columns" min={2} max={16} value={cfg.custom.cols} onChange={(v) => up("custom.cols", v)} /><Slider label="Rows" min={2} max={16} value={cfg.custom.rows} onChange={(v) => up("custom.rows", v)} /></>}
            <div className="cols2"><Color label="Line color" value={cfg.color} onChange={(v) => up("color", v)} /><Color label="Safe-zone color" value={cfg.safeColor} onChange={(v) => up("safeColor", v)} /></div>
          </Card>
        )}

        <Card title="Guide on timeline">
          <Slider label="Opacity" min={10} max={100} value={cfg.opacity} onChange={(v) => up("opacity", v)} />
          <Toggle label="Replace existing guide on apply" checked={replace} onChange={setReplace} />
        </Card>

        <Card title="Active guides on timeline" right={<button type="button" aria-label="Refresh" onClick={refresh}><RefreshCw size={13} /></button>}>
          {active.length === 0
            ? <p className="hint">No guides on the timeline yet.</p>
            : <div className="list">{active.map((g, i) => <div key={i} className="item"><Check size={13} color="var(--ok)" /><span className="t">{g.name}</span><small>{g.track}{g.hidden ? " · hidden" : ""}</small></div>)}</div>}
          {active.length > 0 && <p className="hint">Guides are ordinary clips on the top track. Hide or remove them before you export.</p>}
        </Card>
      </div>

      <div className="foot">
        <Btn kind="primary" className="grow" onClick={apply}>Apply</Btn>
        <Btn icon={hidden ? Eye : EyeOff} disabled={!active.length} onClick={() => run(host.guideToggle(), (r) => (r.hidden ? "Guides hidden" : "Guides visible")).then(refresh)}>{hidden ? "Show" : "Hide"}</Btn>
        <Btn icon={Trash2} kind="danger" disabled={!active.length} onClick={() => run(host.guideRemove(), (r) => `Removed ${r.removed} guide${r.removed === 1 ? "" : "s"}`).then(refresh)}>Remove</Btn>
      </div>
    </div>
  );
}
