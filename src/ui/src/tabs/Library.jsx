import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Plus, Heart, FolderPlus, FilePlus, Trash2, Music, Film, Image as ImageIcon, Palette, Type, X, Wand2, Bookmark, Check, ArrowUpDown } from "lucide-react";
import { host } from "../host";
import { Btn, Card, Select, cx, useRun, useToast } from "../ui";

const TYPES = [
  ["all", "All"], ["mogrt", "Titles"], ["sfx", "SFX"], ["element", "Elements"], ["overlay", "Overlays"],
  ["transition", "Transitions"], ["background", "Backgrounds"], ["lut", "LUTs"], ["user", "My Assets"], ["fav", "Favorites"], ["recent", "Recent"],
];
const PAGE = 96;
const KIND_ICON = { audio: Music, video: Film, image: ImageIcon, lut: Palette, mogrt: Type };

const fmtDur = (d) => (d >= 10 ? Math.round(d) + "s" : d.toFixed(1) + "s");

/** 24 bars read better than 48 hairlines at tile size. */
const bars = (peaks) => { const out = []; for (let i = 0; i < peaks.length; i += 2) out.push(Math.max(peaks[i], peaks[i + 1] || 0)); return out; };

/** One shared player so only a single sound previews at a time. */
let player = null;
function playSound(url, onEnd) {
  if (player) { player.pause(); if (player._end) player._end(); }
  player = new Audio(url);
  player._end = onEnd;
  player.volume = 0.8;
  player.onended = () => { onEnd(); player = null; };
  player.play().catch(() => onEnd());
}
function stopSound() { if (player) { player.pause(); if (player._end) player._end(); player = null; } }

function Tile({ item, onInsert, onFav, onRemove, onCollect, collected }) {
  const [hover, setHover] = useState(false);
  const [playing, setPlaying] = useState(false);
  const Icon = KIND_ICON[item.kind] || Film;
  const isLut = item.type === "lut" || item.kind === "lut";

  const dragStart = (e) => {
    // Premiere's own drop handler reads this key and imports the file where it is dropped.
    e.dataTransfer.setData("com.adobe.cep.dnd.file.0", item.path);
    e.dataTransfer.effectAllowed = "copy";
  };
  const click = () => {
    if (!item.audioUrl) return;
    if (playing) { stopSound(); return; }
    setPlaying(true);
    playSound(item.audioUrl, () => setPlaying(false));
  };

  return (
    <div className={cx("tile", playing && "playing")} draggable={!isLut} onDragStart={dragStart} title={item.name + (isLut ? " — double-click to apply to the selected clips" : " — drag to the timeline, or double-click to add at the playhead")}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onClick={click} onDoubleClick={() => onInsert(item)}>
      <div className={cx("thumb", item.alpha !== false && item.type !== "sfx" && "checker", (item.type === "overlay" || item.type === "background" || item.type === "lut" || item.type === "transition") && "cover")}>
        {item.peaks
          ? <div className="wave" aria-hidden="true">{bars(item.peaks).map((p, i) => <i key={i} style={{ height: Math.max(4, p * 100) + "%" }} />)}</div>
          : item.thumbUrl
            ? <img src={item.thumbUrl} alt="" loading="lazy" draggable={false} />
            : <div className="typeicon"><Icon size={26} /><span>{item.kind || item.type}</span></div>}
        {hover && item.previewUrl && <video src={item.previewUrl} autoPlay loop muted playsInline />}
        {item.dur ? <span className="badge">{fmtDur(item.dur)}</span> : null}
        <div className={cx("acts", item.favorite && "keep")}>
          {(hover || item.favorite) && <button type="button" className={item.favorite ? "fav" : ""} aria-label={item.favorite ? "Remove from favorites" : "Add to favorites"} onClick={(e) => { e.stopPropagation(); onFav(item); }}><Heart size={12} fill={item.favorite ? "currentColor" : "none"} /></button>}
          {hover && <button type="button" className={collected ? "fav" : ""} aria-label="Add to a collection" onClick={(e) => { e.stopPropagation(); onCollect(item); }}><Bookmark size={12} fill={collected ? "currentColor" : "none"} /></button>}
          {hover && item.type === "user" && <button type="button" aria-label="Remove from My Assets" onClick={(e) => { e.stopPropagation(); onRemove(item); }}><Trash2 size={12} /></button>}
          {hover && <button type="button" aria-label={isLut ? "Apply to selected clips" : "Add to timeline"} onClick={(e) => { e.stopPropagation(); onInsert(item); }}>{isLut ? <Wand2 size={12} /> : <Plus size={13} />}</button>}
        </div>
      </div>
      <div className="name">{item.name}</div>
    </div>
  );
}

export default function Library() {
  const run = useRun();
  const toast = useToast();
  const [lib, setLib] = useState({ items: [], recent: [] });
  const [type, setType] = useState(() => host.pref("libType", "all"));
  const [cat, setCat] = useState(null);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState(false);
  const [folder, setFolder] = useState("General");
  const more = useRef(null);
  const scroller = useRef(null);
  const searchRef = useRef(null);
  const [collections, setCollections] = useState(() => host.pref("collections", []));
  const [collecting, setCollecting] = useState(null);   // item being added to collections
  const [newCol, setNewCol] = useState("");
  const [sort, setSort] = useState(() => host.pref("libSort", "default"));
  const [tileSize, setTileSize] = useState(() => host.pref("libTile", 1));
  useEffect(() => { host.setPref("collections", collections); }, [collections]);
  useEffect(() => { host.setPref("libSort", sort); host.setPref("libTile", tileSize); }, [sort, tileSize]);
  useEffect(() => {
    const key = (e) => { if (e.key === "/" && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); if (searchRef.current) searchRef.current.focus(); } };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const inCollection = (id) => collections.some((c) => c.ids.includes(id));
  const toggleIn = (name, id) => setCollections((cs) => cs.map((c) => (c.name !== name ? c : { ...c, ids: c.ids.includes(id) ? c.ids.filter((x) => x !== id) : [...c.ids, id] })));
  const createCol = (id) => {
    const name = newCol.trim();
    if (!name) return;
    setCollections((cs) => (cs.some((c) => c.name === name) ? cs : [...cs, { name, ids: id ? [id] : [] }]));
    setNewCol("");
  };

  const reload = useCallback(() => host.library().then(setLib), []);
  useEffect(() => { reload(); return stopSound; }, [reload]);

  const counts = useMemo(() => {
    const c = { all: lib.items.length, fav: 0, recent: lib.recent.length };
    for (const it of lib.items) { c[it.type] = (c[it.type] || 0) + 1; if (it.favorite) c.fav++; }
    return c;
  }, [lib]);

  const inType = useMemo(() => {
    if (type === "all") return lib.items;
    if (type === "fav") return lib.items.filter((it) => it.favorite);
    if (type === "recent") { const by = new Map(lib.items.map((it) => [it.id, it])); return lib.recent.map((id) => by.get(id)).filter(Boolean); }
    if (type.startsWith("col:")) { const c = collections.find((x) => "col:" + x.name === type); const ids = new Set(c ? c.ids : []); return lib.items.filter((it) => ids.has(it.id)); }
    return lib.items.filter((it) => it.type === type);
  }, [lib, type, collections]);

  const cats = useMemo(() => {
    if (type === "all" || type === "fav" || type === "recent" || type.startsWith("col:")) return [];
    const m = new Map();
    for (const it of inType) m.set(it.cat, (m.get(it.cat) || 0) + 1);
    return [...m.entries()];
  }, [inType, type]);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = inType.filter((it) => {
      if (cat && it.cat !== cat) return false;
      if (!words.length) return true;
      const hay = (it.name + " " + it.cat + " " + (it.tags || []).join(" ")).toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const out = list.slice();
    if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "short") out.sort((a, b) => (a.dur || 0) - (b.dur || 0));
    else if (sort === "long") out.sort((a, b) => (b.dur || 0) - (a.dur || 0));
    else if (sort === "fav") out.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
    return out;
  }, [inType, cat, q, sort]);

  useEffect(() => { setLimit(PAGE); if (scroller.current) scroller.current.scrollTop = 0; }, [type, cat, q]);
  useEffect(() => {
    if (!more.current) return undefined;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((l) => l + PAGE); }, { root: scroller.current, rootMargin: "300px" });
    io.observe(more.current);
    return () => io.disconnect();
  }, [shown.length, limit]);

  const pickType = (t) => { setType(t); setCat(null); host.setPref("libType", t); };
  const deleteCol = (name) => { setCollections((cs) => cs.filter((c) => c.name !== name)); if (type === "col:" + name) pickType("all"); };
  const insert = (it) => run(host.insert(it), (r) => (it.type === "lut" || it.kind === "lut" ? `Applied ${it.name} to ${r.applied} clip${r.applied === 1 ? "" : "s"}` : `Added to ${r.track} in free space`)).then(reload);
  const fav = (it) => { host.toggleFavorite(it.id); reload(); };
  const remove = (it) => host.removeUserAsset(it.id).then(() => { toast("Removed from My Assets"); reload(); });
  const add = (fn) => run(fn(folder.trim() || "General"), (r) => `Added ${r.added} file${r.added === 1 ? "" : "s"} to My Assets${r.skipped ? ` (${r.skipped} skipped)` : ""}`).then((r) => { if (r && r.ok) { setAdding(false); pickType("user"); reload(); } });

  return (
    <div className="view flush">
      <div className="libtop">
        <div className="row">
          <div className="search grow">
            <Search size={14} />
            <input ref={searchRef} className="input" placeholder={`Search ${counts.all} assets  ( / )`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assets" />
          </div>
          {q && <Btn kind="ghost" icon={X} aria-label="Clear search" onClick={() => setQ("")} />}
          <Btn icon={FolderPlus} onClick={() => setAdding((a) => !a)} aria-expanded={adding}>Add mine</Btn>
        </div>
        {adding && (
          <Card title="Add your own assets" className="pop" right={<button type="button" aria-label="Close" onClick={() => setAdding(false)}><X size={13} /></button>}>
            <label className="field"><span className="lbl">Folder inside My Assets</span>
              <input className="input" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="General" /></label>
            <div className="cols2">
              <Btn kind="primary" icon={FilePlus} onClick={() => add(host.addUserFiles)}>Files</Btn>
              <Btn icon={FolderPlus} onClick={() => add(host.addUserFolder)}>Folder</Btn>
            </div>
            <p className="hint">Video, images, audio, .mogrt and .cube files are copied into Documents\Sun Plugin\My Assets, so they stay available even if the originals move.</p>
          </Card>
        )}
        <div className="chips" role="tablist" aria-label="Asset type">
          {TYPES.filter(([t]) => t === "all" || t === "user" || counts[t]).map(([t, label]) => (
            <button key={t} type="button" role="tab" aria-selected={type === t} className={cx("chip", type === t && "on")} onClick={() => pickType(t)}>{label}<small>{counts[t] || 0}</small></button>
          ))}
          {collections.map((c) => (
            <button key={"col:" + c.name} type="button" role="tab" aria-selected={type === "col:" + c.name} className={cx("chip", type === "col:" + c.name && "on")} onClick={() => pickType("col:" + c.name)}><Bookmark size={11} />{c.name}<small>{c.ids.length}</small></button>
          ))}
        </div>
        <div className="row libtools">
          <ArrowUpDown size={13} className="dimicon" />
          <div style={{ width: 130 }}><Select value={sort} onChange={setSort} aria-label="Sort" options={[["default", "Default order"], ["name", "Name A–Z"], ["short", "Shortest first"], ["long", "Longest first"], ["fav", "Favorites first"]]} /></div>
          <span className="grow" />
          {type.startsWith("col:") && <Btn size="sm" kind="ghost" className="danger" icon={Trash2} onClick={() => deleteCol(type.slice(4))}>Delete collection</Btn>}
          <input type="range" className="sizer" min={0} max={2} step={1} value={tileSize} onChange={(e) => setTileSize(Number(e.target.value))} aria-label="Tile size" title="Tile size" />
        </div>
        {collecting && (
          <Card title={"Add “" + collecting.name + "” to"} className="pop" right={<button type="button" aria-label="Close" onClick={() => setCollecting(null)}><X size={13} /></button>}>
            <div className="list">
              {collections.map((c) => {
                const on = c.ids.includes(collecting.id);
                return <button key={c.name} type="button" className={cx("item", on && "on")} onClick={() => toggleIn(c.name, collecting.id)}><Bookmark size={13} /><span className="t">{c.name}</span>{on && <Check size={13} />}<small>{c.ids.length}</small></button>;
              })}
              {!collections.length && <p className="hint">Collections are your own boards, like “Wedding pack” or “Client A”.</p>}
            </div>
            <div className="row">
              <input className="input grow" autoFocus placeholder="New collection" value={newCol} onChange={(e) => setNewCol(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") createCol(collecting.id); }} />
              <Btn kind="primary" icon={Plus} disabled={!newCol.trim()} onClick={() => createCol(collecting.id)}>Add</Btn>
            </div>
          </Card>
        )}
        {cats.length > 1 && (
          <div className="chips" aria-label="Category">
            <button type="button" className={cx("chip", !cat && "on")} onClick={() => setCat(null)}>All</button>
            {cats.map(([c, n]) => <button key={c} type="button" className={cx("chip", cat === c && "on")} onClick={() => setCat(c)}>{c}<small>{n}</small></button>)}
          </div>
        )}
      </div>

      <div className="scroll" ref={scroller}>
        {shown.length === 0 ? (
          <div className="empty">
            {type === "user" && !q
              ? <><b>Your own assets live here</b><span>Add clips, images, sounds, templates or LUTs and they show up next to the bundled pack.</span><Btn kind="primary" icon={FolderPlus} onClick={() => setAdding(true)}>Add my assets</Btn></>
              : lib.items.length === 0
                ? <><b>No assets found</b><span>The bundled pack is missing from Documents\Sun Plugin\Library. Reinstall SUN Plugin to restore it.</span></>
                : <><b>Nothing matches</b><span>Try a different word or category.</span></>}
          </div>
        ) : (
          <>
            <div className={cx("grid", "size-" + tileSize)}>
              {shown.slice(0, limit).map((it) => <Tile key={it.id} item={it} onInsert={insert} onFav={fav} onRemove={remove} onCollect={setCollecting} collected={inCollection(it.id)} />)}
            </div>
            {limit < shown.length && <div ref={more} style={{ height: 1 }} />}
          </>
        )}
      </div>
      <div className="foot hint">Drag onto the timeline, or double-click to drop it in free space at the playhead. Click a sound to hear it.</div>
    </div>
  );
}
