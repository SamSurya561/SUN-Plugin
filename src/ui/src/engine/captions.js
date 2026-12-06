/**
 * Auto captions: turn word timings from speech recognition into caption
 * chunks, and draw any frame of the caption track with the text engine.
 *
 * A caption track is one transparent clip the length of the source clip.
 * Each chunk is drawn with the chosen text style; with "highlight spoken
 * word" on, the word being said is made an accent word on that frame, so it
 * picks up the style's accent colour, highlight bar or second typeface.
 */
import { normalizeSpec, renderText } from "./text";

export const CAPTION_LANGS = [
  ["auto", "Detect automatically"], ["en", "English"], ["hi", "Hindi"], ["ta", "Tamil"], ["te", "Telugu"], ["ml", "Malayalam"],
  ["kn", "Kannada"], ["mr", "Marathi"], ["bn", "Bengali"], ["gu", "Gujarati"], ["pa", "Punjabi"], ["ur", "Urdu"],
  ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["pt", "Portuguese"], ["it", "Italian"], ["ar", "Arabic"],
  ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"], ["ru", "Russian"], ["id", "Indonesian"], ["tr", "Turkish"],
];

export const DEFAULT_CAPTION_OPTS = { words: 3, maxChars: 22, gapBreak: 0.6, textCase: "asis", stripPunct: false, highlight: true, y: 0.68 };

const PUNCT_END = /[.!?…]$/;

/** Clean whisper's word tokens: merge pieces without a leading space into the previous word. */
export function cleanWords(raw) {
  const out = [];
  for (const r of raw || []) {
    const txt = String(r.w || "");
    if (!txt.trim() || /^\[.*\]$/.test(txt.trim())) continue;  // [MUSIC], [BLANK_AUDIO]
    // whisper marks a new word with a leading space; a piece without one continues the last word
    if (out.length && !/^\s/.test(txt) && r.s - out[out.length - 1].e < 0.05) {
      const last = out[out.length - 1];
      last.w += txt.trim(); last.e = Math.max(last.e, r.e);
      continue;
    }
    out.push({ w: txt.trim(), s: r.s, e: Math.max(r.e, r.s + 0.05) });
  }
  return out;
}

/** Group words into on-screen captions. */
export function chunkWords(words, o = DEFAULT_CAPTION_OPTS) {
  const chunks = [];
  let cur = null;
  const flush = () => { if (cur && cur.words.length) chunks.push(cur); cur = null; };
  for (const w of words) {
    const len = cur ? cur.words.reduce((a, x) => a + x.w.length + 1, 0) : 0;
    const gap = cur ? w.s - cur.words[cur.words.length - 1].e : 0;
    if (cur && (cur.words.length >= o.words || len + w.w.length > o.maxChars || gap > o.gapBreak)) flush();
    if (!cur) cur = { words: [] };
    cur.words.push({ ...w });
    if (PUNCT_END.test(w.w)) flush();
  }
  flush();
  return chunks.map((c, i) => ({ id: i, s: c.words[0].s, e: c.words[c.words.length - 1].e, words: c.words, text: c.words.map((x) => x.w).join(" ") }));
}

function shapeWord(w, o) {
  let t = w;
  if (o.stripPunct) t = t.replace(/[.,!?;:…"“”]+/g, "");
  if (o.textCase === "upper") t = t.toUpperCase();
  else if (o.textCase === "lower") t = t.toLowerCase();
  return t;
}

/**
 * Word timings of a caption as it is now written. When an edit keeps the
 * word count, each word keeps its spoken timing; otherwise the new words are
 * spread over the caption's span by length, so any edit (more words, fewer
 * words, a whole new line, an imported or typed caption) always shows.
 */
export function timedWords(chunk) {
  const toks = String(chunk.text || "").split(/\s+/).filter(Boolean);
  const old = chunk.words || [];
  if (!toks.length) return [];
  if (toks.length === old.length) return toks.map((w, i) => ({ w, s: old[i].s, e: old[i].e }));
  const s0 = chunk.s, span = Math.max(0.1, chunk.e - chunk.s);
  const weight = toks.map((w) => w.replace(/\*/g, "").length + 2);
  const sum = weight.reduce((a, b) => a + b, 0);
  let t = s0;
  return toks.map((w, i) => { const d = (weight[i] / sum) * span; const o = { w, s: t, e: t + d }; t += d; return o; });
}

/** Words of a chunk as displayed, with their timing. */
function displayWords(chunk, o) {
  // *starred* words you typed stay accent words for the whole caption; "*two words*" works too
  let open = false;
  return timedWords(chunk).map((x) => {
    const stars = (x.w.match(/\*/g) || []).length, acc = open || stars > 0;
    if (stars % 2) open = !open;
    return { ...x, acc, w: shapeWord(x.w.replace(/\*/g, ""), o) };
  }).filter((x) => x.w);
}

/** A caption whose text was replaced: its words are re-timed to match. */
export function withText(chunk, text) {
  const c = { ...chunk, text };
  return { ...c, words: timedWords(c) };
}

/** A caption with new start/end: its words are scaled into the new span. */
export function withTimes(chunk, s, e) {
  s = Math.max(0, s); e = Math.max(s + 0.1, e);
  const span0 = Math.max(0.01, chunk.e - chunk.s), k = (e - s) / span0;
  const words = timedWords(chunk).map((w) => ({ ...w, s: s + (w.s - chunk.s) * k, e: s + (w.e - chunk.s) * k }));
  return { ...chunk, s, e, words };
}

/** Number the captions 0..n-1 in time order. */
export function renumber(chunks) {
  return chunks.slice().sort((a, b) => a.s - b.s).map((c, i) => ({ ...c, id: i }));
}

/** Read "1:02.5", "62.5", "00:01:02,500" or "01:02:03.4" as seconds; NaN when unreadable. */
export function parseTime(str) {
  const t = String(str || "").trim().replace(",", ".");
  if (!t) return NaN;
  const parts = t.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
  return parts.reduce((a, n) => a * 60 + n, 0);
}

/** Captions from SubRip (.srt) or WebVTT (.vtt) text. */
export function parseSubtitles(text) {
  const src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const out = [];
  const re = /(\d{1,2}:)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(\d{1,2}:)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g;
  const sec = (h, m, s, ms) => (h ? Number(h.slice(0, -1)) : 0) * 3600 + Number(m) * 60 + Number(s) + Number((ms + "00").slice(0, 3)) / 1000;
  let m;
  while ((m = re.exec(src))) {
    const s = sec(m[1], m[2], m[3], m[4]), e = sec(m[5], m[6], m[7], m[8]);
    // drop cue numbers and markup like <i> or {\an8}
    const body = m[9].split("\n").filter((l) => !/^\d+$/.test(l.trim())).join(" ")
      .replace(/<[^>]+>/g, "").replace(/\{[^}]*\}/g, "").replace(/\s+/g, " ").trim();
    if (body && e > s) out.push({ s, e, text: body });
  }
  return renumber(out.map((c) => ({ ...c, words: timedWords({ ...c, words: [] }) })));
}

/** Captions from typed lines: one caption per line, timed by length from `start`. */
export function captionsFromLines(text, { start = 0, perWord = 0.38, minDur = 0.8, gap = 0.05 } = {}) {
  let t = start;
  const out = [];
  for (const line of String(text || "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    const n = line.split(/\s+/).length, d = Math.max(minDur, n * perWord);
    const c = { s: t, e: t + d, text: line };
    out.push({ ...c, words: timedWords({ ...c, words: [] }) });
    t += d + gap;
  }
  return renumber(out);
}

/** Chunk on screen at time t; short gaps are bridged so captions do not blink. */
export function chunkAt(chunks, t) {
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i], next = chunks[i + 1];
    const end = next && next.s - c.e < 0.35 ? next.s : c.e + 0.15;
    if (t >= c.s && t < end) return { chunk: c, end };
  }
  return null;
}

/** Draw the caption frame at time t (seconds from the start of the source clip). */
export function renderCaptionFrame(ctx, chunks, styleSpec, o, t, W, H) {
  ctx.clearRect(0, 0, W, H);
  const hit = chunkAt(chunks, t);
  if (!hit) return false;
  const { chunk, end } = hit;
  const words = displayWords(chunk, o);
  if (!words.length) return false;
  let text;
  if (o.highlight) {
    // the spoken word becomes the accent word on this frame
    let active = -1;
    words.forEach((w, i) => { if (t >= w.s) active = i; });
    text = words.map((w, i) => (i === active || w.acc ? "*" + w.w + "*" : w.w)).join(" ");
  } else text = words.map((w) => (w.acc ? "*" + w.w + "*" : w.w)).join(" ");
  const base = normalizeSpec(styleSpec);
  const len = Math.max(0.2, end - chunk.s);
  const spec = normalizeSpec({
    ...base,
    text,
    y: o.y,
    upper: o.textCase === "upper" ? false : base.upper,
    duration: len,
    sweep: { ...base.sweep, on: false },
    loop: base.loop.type === "breathe" ? { ...base.loop, type: "none" } : base.loop,
    in: { ...base.in, dur: Math.min(base.in.dur, len * 0.45, 0.4), stagger: Math.min(base.in.stagger || 0, 0.05) },
    out: { type: "none" },
  });
  if (o.highlight && spec.accent.toLowerCase() === (spec.fill.color || "").toLowerCase()) spec.accent = "#FFD45C";
  renderText(ctx, spec, t - chunk.s, W, H, { normalized: true, clear: false });
  return true;
}

const pad = (n, l = 2) => String(Math.floor(n)).padStart(l, "0");
const srtTime = (s) => `${pad(s / 3600)}:${pad((s % 3600) / 60)}:${pad(s % 60)},${pad((s % 1) * 1000, 3)}`;

/** SubRip text; offset shifts every caption (e.g. to timeline time). */
export function toSRT(chunks, o, offset = 0) {
  return chunks.map((c, i) => {
    const next = chunks[i + 1];
    const end = next && next.s - c.e < 0.35 ? next.s : c.e + 0.15;
    return `${i + 1}\n${srtTime(c.s + offset)} --> ${srtTime(end + offset)}\n${displayWords(c, o).map((w) => w.w).join(" ")}\n`;
  }).join("\n");
}
