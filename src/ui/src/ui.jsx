import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, AlertTriangle, ChevronDown, Search } from "lucide-react";

export const cx = (...a) => a.filter(Boolean).join(" ");

/* ── toasts ─────────────────────────────────────────────────────────── */

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }) {
  const [list, setList] = useState([]);
  const toast = useCallback((text, kind = "ok") => {
    const id = Math.random().toString(36).slice(2);
    setList((l) => [...l.slice(-2), { id, text, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === "bad" ? 6500 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={cx("toast", t.kind)}>
            {t.kind === "bad" ? <AlertTriangle size={14} /> : <Check size={14} />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/**
 * Run a host call and report it. `ok` may be a string or a function of the
 * result; failures always show Premiere's own message.
 */
export function useRun() {
  const toast = useToast();
  return useCallback(async (promise, ok) => {
    let res;
    try { res = await promise; } catch (e) { res = { ok: false, error: e.message || String(e) }; }
    if (res && res.ok) { if (ok) toast(typeof ok === "function" ? ok(res) : ok); }
    else if (!res || !res.cancelled) toast((res && res.error) || "That did not work.", "bad");
    return res;
  }, [toast]);
}

/* ── controls ───────────────────────────────────────────────────────── */

export function Card({ title, right, children, className }) {
  return (
    <section className={cx("card", className)}>
      {(title || right) && <div className="card-h"><span>{title}</span><span className="sp" />{right}</div>}
      {children}
    </section>
  );
}

export function Btn({ kind, size, block, icon: Icon, children, className, ...rest }) {
  return (
    <button type="button" className={cx("btn", kind, size, block && "block", !children && "icon", className)} {...rest}>
      {Icon && <Icon size={size === "sm" ? 13 : 15} />}{children}
    </button>
  );
}

/**
 * Slide a `.thumb` element under the active button of a row of buttons.
 * Re-measures when the row resizes, so it tracks a panel being dragged wider.
 */
export function useThumb(index) {
  const row = useRef(null);
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    const measure = () => {
      const btn = el.querySelectorAll(":scope > button")[index];
      if (!btn) { setBox(null); return; }
      setBox((b) => (b && b.x === btn.offsetLeft && b.w === btn.offsetWidth ? b : { x: btn.offsetLeft, w: btn.offsetWidth }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index]);
  const thumb = box ? <i className="thumb" aria-hidden="true" style={{ width: box.w, transform: `translateX(${box.x}px)` }} /> : null;
  return [row, thumb];
}

export function Seg({ value, onChange, options }) {
  const norm = options.map((o) => (Array.isArray(o) ? o : [o, o]));
  const [row, thumb] = useThumb(Math.max(0, norm.findIndex(([v]) => v === value)));
  return (
    <div className={cx("seg", thumb && "has-thumb")} role="tablist" ref={row}>
      {thumb}
      {norm.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

/**
 * Font chooser: search, filter by category, every name drawn in its own face.
 * `groups` is [{ label, fonts: [family] }]; anything typed can also be used as is.
 */
export function FontPicker({ value, onChange, groups, categories }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const box = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    // bring the current font into view
    requestAnimationFrame(() => { const on = listRef.current && listRef.current.querySelector(".opt.on"); if (on) on.scrollIntoView({ block: "center" }); });
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const needle = q.trim().toLowerCase();
  const shown = groups
    .filter((g) => cat === "All" || g.label === cat)
    .map((g) => ({ ...g, fonts: g.fonts.filter((f) => !needle || f.toLowerCase().includes(needle)) }))
    .filter((g) => g.fonts.length);
  const total = shown.reduce((a, g) => a + g.fonts.length, 0);
  const pick = (f) => { onChange(f); setOpen(false); setQ(""); };
  const groupOf = groups.find((g) => g.fonts.includes(value));

  return (
    <div className={cx("fontpick", open && "open")} ref={box}>
      <button type="button" className="trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="face" style={{ fontFamily: `"${value}", var(--font)` }}>{value}</span>
        {groupOf && <small>{groupOf.label}</small>}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="menu">
          <div className="search">
            <Search size={13} />
            <input className="input" autoFocus placeholder={`Search ${groups.reduce((a, g) => a + g.fonts.length, 0)} fonts`} value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { const first = shown[0] && shown[0].fonts[0]; pick(first || q.trim() || value); } }} />
          </div>
          <div className="chips">
            {["All", ...categories].map((c) => <button key={c} type="button" className={cx("chip", cat === c && "on")} onClick={() => setCat(c)}>{c}</button>)}
          </div>
          <div className="list" role="listbox" ref={listRef}>
            {shown.map((g) => (
              <React.Fragment key={g.label}>
                <div className="grp">{g.label}</div>
                {g.fonts.map((f) => (
                  <button key={g.label + f} type="button" role="option" aria-selected={f === value} className={cx("opt", f === value && "on")} onClick={() => pick(f)}>
                    <span className="face" style={{ fontFamily: `"${f}", var(--font)` }}>{f}</span>
                    {f === value && <Check size={14} />}
                  </button>
                ))}
              </React.Fragment>
            ))}
            {!total && (
              <div className="empty" style={{ border: 0 }}>
                <b>No match</b>
                {q.trim() && <Btn size="sm" onClick={() => pick(q.trim())}>Use “{q.trim()}”</Btn>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Slider({ label, value, onChange, min = 0, max = 100, step = 1, unit }) {
  const pct = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  const [draft, setDraft] = useState(null);
  const commit = () => {
    if (draft === null) return;
    const n = parseFloat(draft);
    if (!Number.isNaN(n)) onChange(n);
    setDraft(null);
  };
  return (
    <label className="slider">
      <span className="lbl">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} style={{ "--fill": pct + "%" }} onChange={(e) => onChange(parseFloat(e.target.value))} />
      <input className="num" aria-label={label + (unit ? " " + unit : "")} value={draft !== null ? draft : String(Math.round(value * 100) / 100)}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
    </label>
  );
}

export function Toggle({ label, checked, onChange }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="sw" /><span>{label}</span>
    </label>
  );
}

export function Color({ value, onChange, label }) {
  return (
    <label className="color" title={label}>
      <input type="color" value={value} aria-label={label || "Color"} onChange={(e) => onChange(e.target.value)} />
      <span>{label || value}</span>
    </label>
  );
}

export function Select({ value, onChange, options, ...rest }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {options.map((o) => { const [v, label] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{label}</option>; })}
    </select>
  );
}

export function Pick({ value, onChange, options }) {
  return (
    <div className="pick">
      {options.map(([v, label]) => <button key={v} type="button" className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}

/* ── hooks ──────────────────────────────────────────────────────────── */

/** requestAnimationFrame loop; fn(secondsSinceStart). Restarts when deps change. */
export function useAnimation(fn, deps, playing = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!playing) { ref.current(null); return undefined; }
    let raf, start = performance.now();
    const tick = (now) => { ref.current((now - start) / 1000); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, playing]);
}

/** Size a canvas to its drawing resolution once, keeping the given aspect. */
export function fitSize(w, h, maxW, maxH) {
  const k = Math.min(maxW / w, maxH / h);
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
}

export const set = (obj, path, value) => {
  const keys = path.split(".");
  const out = { ...obj };
  let cur = out;
  for (let i = 0; i < keys.length - 1; i++) { cur[keys[i]] = { ...cur[keys[i]] }; cur = cur[keys[i]]; }
  cur[keys[keys.length - 1]] = value;
  return out;
};
