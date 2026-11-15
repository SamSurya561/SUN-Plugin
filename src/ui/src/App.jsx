import React, { useEffect, useState } from "react";
import { LayoutGrid, Type, Move3d, Ruler, Wrench, Download } from "lucide-react";
import { host } from "./host";
import { Card, ToastHost, cx } from "./ui";
import Library from "./tabs/Library";
import TextTab from "./tabs/TextTab";
import MotionTab from "./tabs/MotionTab";
import GuidesTab from "./tabs/GuidesTab";
import ToolsTab from "./tabs/ToolsTab";
import DownloadTab from "./tabs/DownloadTab";

const TABS = [
  ["library", "Library", LayoutGrid],
  ["text", "Text", Type],
  ["motion", "Motion", Move3d],
  ["guides", "Guides", Ruler],
  ["tools", "Tools", Wrench],
  ["download", "Download", Download],
];

const SunMark = () => (
  <svg width="18" height="18" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="sunc" x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stopColor="#FFE07A" /><stop offset="0.45" stopColor="#FFB328" /><stop offset="1" stopColor="#F0641C" /></linearGradient></defs>
    <g transform="translate(32 32)" fill="url(#sunc)">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => <rect key={r} x="-2.6" y="-30" width="5.2" height="10" rx="2.6" transform={`rotate(${r})`} />)}
      <circle r="15" />
    </g>
  </svg>
);

/** Poll Premiere for the active sequence and selection. */
function useSequence() {
  const [seq, setSeq] = useState(null);
  useEffect(() => {
    let alive = true, busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const r = await host.status();
        if (alive) setSeq((prev) => { const next = r && r.ok ? r.sequence : null; return JSON.stringify(prev) === JSON.stringify(next) ? prev : next; });
      } catch (e) { /* Premiere busy; try again on the next tick */ }
      busy = false;
    };
    tick();
    const t = setInterval(tick, 1200);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return seq;
}

export default function App() {
  const [tab, setTab] = useState(() => host.pref("tab", "library"));
  const [unpack, setUnpack] = useState(null);
  const [ready, setReady] = useState(false);
  const seq = useSequence();

  // First launch after a manual install: unpack the bundled assets.
  useEffect(() => {
    let shown = false;
    host.ensurePack((p) => { shown = true; setUnpack(p); }).catch(() => {}).then(() => { if (shown) setUnpack(null); setReady(true); });
  }, []);

  const pick = (t) => { setTab(t); host.setPref("tab", t); };

  return (
    <ToastHost>
      <div className="app">
        <header className="hdr">
          <div className="brand"><SunMark /><span>SUN</span></div>
          <div className={cx("seqchip", seq && "on")} title={seq ? `${seq.name} · ${seq.width}×${seq.height} · ${seq.fps} fps` : "No sequence is open in Premiere"}>
            <i />{seq ? <><b>{seq.name}</b><span>{seq.width}×{seq.height} · {Math.round(seq.fps * 100) / 100} fps</span></> : <b>No sequence</b>}
          </div>
        </header>
        <nav className="nav" role="tablist" aria-label="SUN sections">
          {TABS.map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => pick(id)} title={label}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </nav>
        {ready && tab === "library" && <Library />}
        {tab === "text" && <TextTab seq={seq} />}
        {tab === "motion" && <MotionTab seq={seq} />}
        {tab === "guides" && <GuidesTab seq={seq} />}
        {tab === "tools" && <ToolsTab seq={seq} />}
        {tab === "download" && <DownloadTab />}
      </div>
      {unpack !== null && (
        <div className="overlay">
          <Card title="Setting up SUN">
            <p>Unpacking the bundled assets into Documents\Sun Plugin. This happens once.</p>
            <div className="progress"><i style={{ width: Math.round(unpack * 100) + "%" }} /></div>
          </Card>
        </div>
      )}
    </ToastHost>
  );
}
