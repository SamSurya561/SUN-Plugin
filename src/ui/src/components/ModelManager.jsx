import React, { useMemo, useState } from "react";
import { Check, Download, Trash2, Cloud, HardDrive, ShieldCheck, KeyRound, X, Star, Zap, Languages } from "lucide-react";
import { CLOUD_ENGINES, LOCAL_MODELS, USE_CASES, fmtSize } from "../engine/speechModels";
import { Btn, Card, Select, cx } from "../ui";

const FAMILY_ORDER = ["large-v3-turbo", "large-v3", "large-v2", "medium", "small", "base", "tiny", "large-v1"];

function Meter({ label, value, icon: Icon }) {
  return (
    <div className="meter" title={`${label}: ${value} of 5`}>
      <Icon size={11} /><span>{label}</span>
      <i>{[1, 2, 3, 4, 5].map((n) => <b key={n} className={n <= Math.round(value) ? "on" : ""} />)}</i>
    </div>
  );
}

function Pros({ good, bad }) {
  return (
    <div className="pros">
      <ul className="good">{good.map((g) => <li key={g}>{g}</li>)}</ul>
      <ul className="bad">{bad.map((g) => <li key={g}>{g}</li>)}</ul>
    </div>
  );
}

/** One card per model family; pills pick the exact file (full / compressed / English-only). */
function FamilyCard({ family, models, installed, current, busyId, onUse, onDownload, onDelete }) {
  const [pick, setPick] = useState(() => (models.find((m) => installed.has(m.id)) || models.find((m) => m.tag) || models.find((m) => m.variant !== "Full" && !m.english) || models[0]).id);
  const m = models.find((x) => x.id === pick) || models[0];
  const has = installed.has(m.id), inUse = current === m.id, busy = busyId === m.id;
  const anyInstalled = models.some((x) => installed.has(x.id));
  return (
    <div className={cx("mm-card", anyInstalled && "has", models.some((x) => x.id === current) && "current")}>
      <div className="mm-head">
        <b>{m.name.replace(" English", "")}</b>
        {models.some((x) => x.tag) && <span className="tag">{models.find((x) => x.tag).tag}</span>}
        <span className="sp" />
        {anyInstalled && <span className="pill ok"><HardDrive size={11} /> {models.filter((x) => installed.has(x.id)).length} on PC</span>}
      </div>
      <div className="mm-meters">
        <Meter label="Accuracy" value={m.acc} icon={Star} />
        <Meter label="Speed" value={m.speed} icon={Zap} />
        <Meter label="Tamil" value={m.tamil} icon={Languages} />
      </div>
      <div className="mm-variants">
        {models.map((x) => (
          <button key={x.id} type="button" className={cx(x.id === pick && "on", installed.has(x.id) && "got")} onClick={() => setPick(x.id)} title={x.id}>
            {installed.has(x.id) && <Check size={11} />}{x.english ? "EN · " : ""}{x.variant.replace("Compressed ", "")} <small>{fmtSize(x.mb)}</small>
          </button>
        ))}
      </div>
      <Pros good={m.good} bad={m.bad} />
      <div className="row">
        {has
          ? <Btn kind={inUse ? undefined : "primary"} size="sm" icon={inUse ? Check : undefined} disabled={inUse} onClick={() => onUse(m.id)}>{inUse ? "In use" : "Use this model"}</Btn>
          : <Btn kind="primary" size="sm" icon={Download} disabled={!!busyId} onClick={() => onDownload(m)}>{busy ? "Downloading…" : `Download ${fmtSize(m.mb)}`}</Btn>}
        <span className="grow" />
        <code className="mm-id">{m.id}</code>
        {has && <Btn size="sm" kind="ghost" className="danger" icon={Trash2} aria-label={"Delete " + m.id} title="Delete from this PC" onClick={() => onDelete(m)} />}
      </div>
    </div>
  );
}

function CloudCard({ eng, saved, current, onUse, onSaveKey }) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState((saved && saved.model) || eng.models[0]);
  const id = "cloud:" + eng.id;
  return (
    <div className={cx("mm-card", saved && "has", current === id && "current")}>
      <div className="mm-head"><Cloud size={14} /><b>{eng.name}</b><span className="sp" />{saved && <span className="pill ok"><KeyRound size={11} /> Key saved</span>}</div>
      <div className="mm-meters">
        <Meter label="Accuracy" value={eng.acc} icon={Star} />
        <Meter label="Speed" value={eng.speed} icon={Zap} />
        <Meter label="Tamil" value={eng.tamil} icon={Languages} />
      </div>
      <Pros good={eng.good} bad={eng.bad} />
      <div className="row">
        <input className="input grow" type="password" placeholder={saved ? "Replace key…" : eng.keyHint} value={key} onChange={(e) => setKey(e.target.value)} aria-label={eng.name + " API key"} />
        <div style={{ width: 130, flex: "none" }}>
          <Select value={model} onChange={setModel} options={[...new Set([...eng.models, model])].map((m) => [m, m])} aria-label="Model" />
        </div>
      </div>
      <div className="row">
        <Btn size="sm" icon={KeyRound} disabled={!key.trim() && !saved} onClick={() => { onSaveKey(eng.id, key.trim() || null, model); setKey(""); }}>{saved && !key.trim() ? "Save model" : "Save key"}</Btn>
        {saved && <Btn size="sm" kind={current === id ? undefined : "primary"} icon={current === id ? Check : undefined} disabled={current === id} onClick={() => onUse(id)}>{current === id ? "In use" : "Use this engine"}</Btn>}
        <span className="grow" />
        {saved && <Btn size="sm" kind="ghost" className="danger" icon={X} onClick={() => onSaveKey(eng.id, "", "")}>Remove key</Btn>}
      </div>
      <p className="hint">Get a key at {eng.site}. The key is stored only on this PC.</p>
    </div>
  );
}

export default function ModelManager({ status, current, busyId, onUse, onDownload, onDelete, onSaveKey, onClose }) {
  const [filter, setFilter] = useState("recommended");
  const installed = useMemo(() => new Set(status.installed.map((m) => m.id)), [status]);
  const families = useMemo(() => FAMILY_ORDER.map((f) => ({ f, models: LOCAL_MODELS.filter((m) => m.family === f) })), []);
  const shownFamilies = families.filter(({ f, models }) => {
    if (filter === "recommended") return ["large-v3-turbo", "large-v3", "small", "base"].includes(f);
    if (filter === "installed") return models.some((m) => installed.has(m.id));
    return filter === "all";
  });
  const diskMB = status.installed.reduce((a, m) => a + (m.mb || 0), 0);

  return (
    <Card title="Speech models" className="mm" right={onClose && <Btn size="sm" kind="ghost" icon={X} aria-label="Close" onClick={onClose} />}>
      <p className="hint">Download as many as you like and switch per project. Local models run privately on this PC; cloud engines upload the audio and use your own key.{diskMB ? ` Models on this PC: ${fmtSize(diskMB)}.` : ""}</p>

      <div className="mm-cases">
        {USE_CASES.map((u) => {
          const m = LOCAL_MODELS.find((x) => x.id === u.pick);
          const has = installed.has(u.pick);
          return (
            <button key={u.id} type="button" className={cx("mm-case", current === u.pick && "on")} disabled={!!busyId && !has} onClick={() => (has ? onUse(u.pick) : onDownload(m))}>
              <b>{u.label}</b><span>{u.why}</span>
              <small>{m.name} · {m.variant} · {has ? (current === u.pick ? "in use" : "on PC: use") : fmtSize(m.mb)}</small>
            </button>
          );
        })}
      </div>

      <div className="chips">
        {[["recommended", "Recommended"], ["all", "All local models"], ["installed", `On this PC (${status.installed.length})`], ["cloud", "Cloud engines"]].map(([k, l]) => (
          <button key={k} type="button" className={cx("chip", filter === k && "on")} onClick={() => setFilter(k)}>{k === "cloud" ? <Cloud size={11} /> : k === "installed" ? <HardDrive size={11} /> : null}{l}</button>
        ))}
      </div>

      {filter !== "cloud" && (
        <div className="mm-list">
          {shownFamilies.map(({ f, models }) => (
            <FamilyCard key={f} family={f} models={models} installed={installed} current={current} busyId={busyId} onUse={onUse} onDownload={onDownload} onDelete={onDelete} />
          ))}
          {!shownFamilies.length && <div className="empty"><b>No models on this PC yet</b><span>Pick a use case above, or open All local models.</span></div>}
        </div>
      )}
      {filter === "cloud" && (
        <div className="mm-list">
          <p className="hint"><ShieldCheck size={12} style={{ verticalAlign: -2 }} /> Cloud engines send the clip's audio to that company. Use local models for private client work.</p>
          {CLOUD_ENGINES.map((e) => <CloudCard key={e.id} eng={e} saved={status.cloud[e.id]} current={current} onUse={onUse} onSaveKey={onSaveKey} />)}
        </div>
      )}
    </Card>
  );
}
