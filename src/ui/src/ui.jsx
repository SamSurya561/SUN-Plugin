import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Check, AlertTriangle } from "lucide-react";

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

export function Seg({ value, onChange, options }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => {
        const [v, label] = Array.isArray(o) ? o : [o, o];
        return <button key={v} type="button" role="tab" aria-selected={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>;
      })}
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
