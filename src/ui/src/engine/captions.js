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

/** Words of a chunk as displayed: the edited text wins when the word count changed. */
function displayWords(chunk, o) {
  const edited = String(chunk.text || "").split(/\s+/).filter(Boolean);
  const base = edited.length === chunk.words.length ? edited : null;
  return (base || chunk.words.map((w) => w.w)).map((w) => shapeWord(w.replace(/\*/g, ""), o)).filter(Boolean);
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
  if (o.highlight && words.length === chunk.words.length) {
    // the spoken word becomes the accent word on this frame
    let active = -1;
    chunk.words.forEach((w, i) => { if (t >= w.s) active = i; });
    text = words.map((w, i) => (i === active ? "*" + w + "*" : w)).join(" ");
  } else text = words.join(" ");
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
    return `${i + 1}\n${srtTime(c.s + offset)} --> ${srtTime(end + offset)}\n${displayWords(c, o).join(" ")}\n`;
  }).join("\n");
}
