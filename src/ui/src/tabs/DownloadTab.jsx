import React, { useRef, useState } from "react";
import { Download, FolderOpen, ClipboardPaste, X, Film, Music, Image as ImageIcon, Plus, FolderSearch } from "lucide-react";
import { host } from "../host";
import { Btn, Card, Seg, Select, Toggle, cx, useRun, useToast } from "../ui";

const baseName = (p) => String(p).split(/[\\/]/).pop();

export default function DownloadTab() {
  const run = useRun();
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState(() => host.pref("dlMode", "video"));
  const [quality, setQuality] = useState(() => host.pref("dlQuality", "1080"));
  const [audioFormat, setAudioFormat] = useState(() => host.pref("dlAudio", "mp3"));
  const [dir, setDir] = useState(() => host.pref("dlDir", ""));
  const [ask, setAsk] = useState(() => host.pref("dlAsk", true));
  const [doImport, setDoImport] = useState(() => host.pref("dlImport", true));
  const [doPlace, setDoPlace] = useState(() => host.pref("dlPlace", false));
  const [jobs, setJobs] = useState([]);
  const ready = host.toolsReady();
  const seqNo = useRef(0);

  const pref = (key, setter) => (v) => { setter(v); host.setPref(key, v); };
  const patch = (id, p) => setJobs((list) => list.map((j) => (j.id === id ? { ...j, ...p } : j)));

  const chooseDir = () => {
    const d = host.chooseFolder("Where should SUN save downloads?");
    if (d) { setDir(d); host.setPref("dlDir", d); }
    return d;
  };
  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) setUrl(t.trim()); }
    catch (e) { toast("Clipboard is not available here. Paste with Ctrl+V instead.", "bad"); }
  };

  const start = () => {
    const link = url.trim();
    if (!/^https?:\/\//i.test(link)) { toast("Paste a full link that starts with https://", "bad"); return; }
    // Ask where to save: every time, or once if a folder is already remembered.
    let target = dir;
    if (ask || !target) { target = chooseDir(); if (!target) return; }

    const id = "job" + (++seqNo.current);
    setJobs((list) => [{ id, url: link, mode, state: "run", pct: 0, text: "Starting…", files: [] }, ...list].slice(0, 12));
    setUrl("");
    const handle = host.download({ url: link, mode, quality, audioFormat, dir: target }, async (ev) => {
      if (ev.type === "progress") patch(id, { pct: ev.pct, text: ev.text || Math.round(ev.pct) + "%" });
      else if (ev.type === "status") patch(id, { text: ev.text });
      else if (ev.type === "error") patch(id, { state: "err", text: ev.message });
      else if (ev.type === "done") {
        let note = "Saved to " + target;
        if (doPlace) { const r = await host.placeFile(ev.files[0]); note = r && r.ok ? `Saved and added to ${r.track}` : `Saved. Could not add to the timeline: ${(r && r.error) || "unknown error"}`; }
        else if (doImport) { const r = await host.importFiles(ev.files); note = r && r.ok ? "Saved and imported into the project (SUN Plugin > Downloads bin)" : `Saved. Import failed: ${(r && r.error) || "unknown error"}`; }
        patch(id, { state: "done", pct: 100, files: ev.files, text: note });
      }
    });
    patch(id, { handle });
  };

  return (
    <div className="view">
      <Card title="Download from a link">
        <div className="row">
          <input className="input grow" placeholder="Paste a YouTube, Instagram, TikTok or direct media link" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") start(); }} aria-label="Link" spellCheck={false} />
          <Btn icon={ClipboardPaste} aria-label="Paste from clipboard" onClick={paste} />
        </div>
        <Seg value={mode} onChange={pref("dlMode", setMode)} options={[["video", "Video"], ["audio", "Audio"], ["image", "Image"]]} />
        {mode === "video" && <div className="row"><span className="lbl">Quality</span><div className="grow"><Select value={quality} onChange={pref("dlQuality", setQuality)} options={[["best", "Best available"], ["2160", "Up to 4K"], ["1080", "Up to 1080p"], ["720", "Up to 720p"], ["480", "Up to 480p"]]} /></div></div>}
        {mode === "audio" && <div className="row"><span className="lbl">Format</span><div className="grow"><Select value={audioFormat} onChange={pref("dlAudio", setAudioFormat)} options={[["mp3", "MP3"], ["wav", "WAV (best for editing)"], ["m4a", "M4A"]]} /></div></div>}
        {mode === "image" && <p className="hint">Saves a direct image link, or the cover image of a video link.</p>}
        <p className="hint">Video is saved as H.264 MP4 so Premiere can use it straight away.</p>
      </Card>

      <Card title="Save to">
        <div className="row">
          <span className="path" title={dir || "No folder chosen yet"}>{dir || "You will be asked where to save"}</span>
          <Btn icon={FolderSearch} onClick={chooseDir}>Choose</Btn>
        </div>
        <Toggle label="Ask where to save every time" checked={ask} onChange={pref("dlAsk", setAsk)} />
        <Toggle label="Import into the project when finished" checked={doImport} onChange={pref("dlImport", setDoImport)} />
        <Toggle label="Also place on the timeline (free track at the playhead)" checked={doPlace} onChange={pref("dlPlace", setDoPlace)} />
      </Card>

      <Btn kind="primary" size="lg" icon={Download} disabled={!url.trim() || !ready.ytdlp} onClick={start}>Download</Btn>
      {!ready.ytdlp && <p className="hint" style={{ color: "var(--bad)" }}>The downloader (yt-dlp) is missing from this install. Reinstall SUN Plugin to restore it.</p>}

      {jobs.length > 0 && (
        <Card title="Downloads">
          {jobs.map((j) => {
            const Icon = j.mode === "audio" ? Music : j.mode === "image" ? ImageIcon : Film;
            return (
              <div key={j.id} className={cx("job", j.state === "err" && "err", j.state === "done" && "done")}>
                <div className="row"><Icon size={14} color="var(--muted)" /><span className="t grow">{j.files[0] ? baseName(j.files[0]) : j.url}</span>
                  {j.state === "run" && <button type="button" aria-label="Cancel download" onClick={() => host.cancelDownload(j.handle)}><X size={14} /></button>}</div>
                {j.state === "run" && <div className="progress"><i style={{ width: j.pct + "%" }} /></div>}
                <div className="s">{j.text}</div>
                {j.state === "done" && (
                  <div className="row">
                    <Btn size="sm" icon={FolderOpen} onClick={() => host.reveal(j.files[0])}>Show file</Btn>
                    <Btn size="sm" icon={Plus} onClick={() => run(host.placeFile(j.files[0]), (r) => `Added to ${r.track} in free space`)}>Add to timeline</Btn>
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}

      <p className="hint">Only download media you own or have permission to use. Private or login-only posts cannot be fetched.</p>
    </div>
  );
}
