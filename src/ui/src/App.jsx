import React, { useEffect, useState } from "react";
import { LayoutGrid, Type, Subtitles as Captions, Move3d, Ruler, Wrench, Download } from "lucide-react";
import { host } from "./host";
import { Card, ToastHost, cx, useThumb } from "./ui";
import { loadBundledFonts } from "./engine/fonts";
import Library from "./tabs/Library";
import TextTab from "./tabs/TextTab";
import CaptionsTab from "./tabs/CaptionsTab";
import MotionTab from "./tabs/MotionTab";
import GuidesTab from "./tabs/GuidesTab";
import ToolsTab from "./tabs/ToolsTab";
import DownloadTab from "./tabs/DownloadTab";

const TABS = [
  ["library", "Library", LayoutGrid],
  ["text", "Text", Type],
  ["captions", "Captions", Captions],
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
  const [navRow, navThumb] = useThumb(Math.max(0, TABS.findIndex(([id]) => id === tab)));

  // Register the bundled font library once; the text preview redraws when it lands.
  useEffect(() => { loadBundledFonts(); }, []);

  // Layout boxes must never scroll. Focusing a control (a switch, a field) makes the
  // browser scroll it into view, and it will scroll overflow-hidden boxes too, which
  // pushed the whole panel up. Only the real scroll areas may keep a scroll offset.
  useEffect(() => {
    const pin = (e) => {
      const el = e.target === document ? document.scrollingElement : e.target;
      if (!el || !el.matches) return;
      if (el.matches("html, body, #root, .app, .page, .tl, .tl-main, .tl-side, .view.flush")) { el.scrollTop = 0; el.scrollLeft = 0; }
    };
    document.addEventListener("scroll", pin, true);
    return () => document.removeEventListener("scroll", pin, true);
  }, []);

  // Rows of chips scroll sideways: with the mouse wheel, or by dragging them.
  useEffect(() => {
    const rowOf = (el) => { const r = el && el.closest ? el.closest(".chips:not(.wrap)") : null; return r && r.scrollWidth > r.clientWidth + 1 ? r : null; };
    const wheel = (e) => {
      const r = rowOf(e.target);
      if (!r || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      r.scrollLeft += e.deltaY;
    };
    let drag = null;
    const down = (e) => { const r = rowOf(e.target); if (r && e.button === 0) drag = { r, x: e.clientX, left: r.scrollLeft, moved: false }; };
    const move = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 4) drag.moved = true;
      if (drag.moved) { drag.r.scrollLeft = drag.left - dx; drag.r.classList.add("dragging"); }
    };
    const up = () => { if (drag) { const d = drag; setTimeout(() => d.r.classList.remove("dragging"), 0); if (!d.moved) drag = null; else setTimeout(() => { drag = null; }, 0); } };
    const click = (e) => { if (drag && drag.moved) { e.preventDefault(); e.stopPropagation(); drag = null; } };
    document.addEventListener("wheel", wheel, { passive: false });
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("wheel", wheel);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("click", click, true);
    };
  }, []);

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
        <nav className="nav" role="tablist" aria-label="SUN sections" ref={navRow}>
          {navThumb}
          {TABS.map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => pick(id)} title={label}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="page" key={tab}>
          {ready && tab === "library" && <Library />}
          {tab === "text" && <TextTab seq={seq} />}
          {tab === "captions" && <CaptionsTab seq={seq} />}
          {tab === "motion" && <MotionTab seq={seq} />}
          {tab === "guides" && <GuidesTab seq={seq} />}
          {tab === "tools" && <ToolsTab seq={seq} />}
          {tab === "download" && <DownloadTab />}
        </div>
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
