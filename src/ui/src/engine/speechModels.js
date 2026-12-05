/**
 * Every speech-to-text engine SUN can use for captions.
 *
 * Local models run whisper.cpp on this PC (private, free, offline once
 * downloaded). Each family comes in a full version and compressed
 * ("quantized") versions: q8_0 is almost identical to full at about half
 * the size; q5 is smallest with a small accuracy cost.
 *
 * Cloud engines send the clip's audio to a company's servers using your own
 * API key; they need internet and may cost money per minute.
 *
 * Ratings are 1–5 and relative to each other, from published whisper
 * benchmarks and general experience — not a promise for every recording.
 */

const FAMILIES = {
  tiny: {
    name: "Tiny", acc: 1, speed: 5, tamil: 1,
    good: ["Fastest of all, even on old laptops", "Fine for rough drafts and checking timing"],
    bad: ["Many mistakes, especially in Tamil and other Indian languages", "Struggles with noise and music"],
  },
  base: {
    name: "Base", acc: 2, speed: 5, tamil: 1,
    good: ["Very fast", "Usable for clear English speech"],
    bad: ["Weak on Tamil and mixed Tamil-English", "Misses names and brand words"],
  },
  small: {
    name: "Small", acc: 3, speed: 4, tamil: 2,
    good: ["Good balance of speed and accuracy", "Decent multilingual support"],
    bad: ["Mixed Tamil-English words often come out wrong", "Less reliable on noisy audio"],
  },
  medium: {
    name: "Medium", acc: 4, speed: 2, tamil: 3,
    good: ["Strong multilingual accuracy", "Handles accents well"],
    bad: ["Slow on a CPU", "Large download; turbo is usually a better deal now"],
  },
  "large-v1": {
    name: "Large v1", acc: 4, speed: 1, tamil: 3,
    good: ["The original large model"],
    bad: ["Superseded by v2 and v3", "Very slow and very large"],
  },
  "large-v2": {
    name: "Large v2", acc: 5, speed: 1, tamil: 4,
    good: ["Very accurate", "Tends to invent less text over music and silence than v3"],
    bad: ["Very slow on a CPU", "Slightly behind v3 on Indian languages"],
  },
  "large-v3": {
    name: "Large v3", acc: 5, speed: 1, tamil: 5,
    good: ["Most accurate model, best for Tamil, Hindi and other Indian languages", "Best with names and mixed-language speech"],
    bad: ["Slowest: several times real-time on a CPU", "Biggest download (3 GB full)", "Can repeat or invent text over long silences"],
  },
  "large-v3-turbo": {
    name: "Large v3 Turbo", acc: 5, speed: 3, tamil: 4,
    good: ["Close to Large v3 accuracy at several times the speed", "Best all-round choice for Tamil Reels"],
    bad: ["Translate-to-English is weaker than full v3", "Still slower than Small"],
  },
};

const VARIANTS = [
  { suffix: "", label: "Full", note: "Original quality" },
  { suffix: "-q8_0", label: "Compressed q8", note: "Same quality, about half the size" },
  { suffix: "-q5_0", label: "Compressed q5", note: "Smallest, tiny accuracy loss" },
  { suffix: "-q5_1", label: "Compressed q5", note: "Smallest, tiny accuracy loss" },
];

// [file id, size MB] exactly as published at huggingface.co/ggerganov/whisper.cpp
const FILES = [
  ["tiny", 74], ["tiny-q8_0", 42], ["tiny-q5_1", 31], ["tiny.en", 74], ["tiny.en-q8_0", 42], ["tiny.en-q5_1", 31],
  ["base", 141], ["base-q8_0", 78], ["base-q5_1", 57], ["base.en", 141], ["base.en-q8_0", 78], ["base.en-q5_1", 57],
  ["small", 465], ["small-q8_0", 252], ["small-q5_1", 181], ["small.en", 465], ["small.en-q8_0", 252], ["small.en-q5_1", 181],
  ["medium", 1463], ["medium-q8_0", 785], ["medium-q5_0", 514], ["medium.en", 1463], ["medium.en-q8_0", 785], ["medium.en-q5_0", 514],
  ["large-v1", 2951],
  ["large-v2", 2951], ["large-v2-q8_0", 1579], ["large-v2-q5_0", 1031],
  ["large-v3", 2952], ["large-v3-q5_0", 1031],
  ["large-v3-turbo", 1549], ["large-v3-turbo-q8_0", 834], ["large-v3-turbo-q5_0", 547],
];

export const RECOMMENDED = {
  "large-v3-turbo-q5_0": "Best for Tamil Reels",
  "large-v3-q5_0": "Most accurate",
  "small-q8_0": "Fast everyday",
  "base.en-q8_0": "Quick English",
};

export const LOCAL_MODELS = FILES.map(([id, mb]) => {
  const en = /\.en/.test(id);
  const fam = id.replace(/\.en/, "").replace(/-q\d_\d$/, "");
  const F = FAMILIES[fam];
  const v = VARIANTS.find((x) => x.suffix && id.endsWith(x.suffix)) || VARIANTS[0];
  const good = [...F.good], bad = [...F.bad];
  if (en) { good.unshift("Slightly better on English than the multilingual version"); bad.unshift("English only: cannot hear Tamil or any other language"); }
  if (v.suffix) good.push(v.note);
  return {
    id, kind: "local", family: fam, name: F.name + (en ? " English" : ""), variant: v.label, mb,
    english: en, acc: F.acc, speed: Math.min(5, F.speed + (v.suffix ? 0.5 : 0)), tamil: en ? 0 : F.tamil,
    good, bad, tag: RECOMMENDED[id] || null,
  };
});

/* ── cloud engines (your API key, audio is uploaded) ── */
export const CLOUD_ENGINES = [
  {
    id: "openai", kind: "cloud", name: "OpenAI Whisper API", models: ["whisper-1"], keyHint: "sk-…", site: "platform.openai.com/api-keys",
    acc: 4, speed: 5, tamil: 3,
    good: ["No download and no load on your PC", "Fast on long videos", "Word-level timing"],
    bad: ["Uploads your audio to OpenAI", "Paid per minute", "25 MB per request (SUN compresses the audio first)"],
  },
  {
    id: "deepgram", kind: "cloud", name: "Deepgram", models: ["nova-3", "nova-2", "whisper-large"], keyHint: "Deepgram API key", site: "console.deepgram.com",
    acc: 4, speed: 5, tamil: 3,
    good: ["Very fast", "Precise word timing", "Good with noisy audio"],
    bad: ["Uploads your audio to Deepgram", "Paid per minute", "Tamil support depends on the model; whisper-large is the safest for Tamil"],
  },
  {
    id: "elevenlabs", kind: "cloud", name: "ElevenLabs Scribe", models: ["scribe_v1"], keyHint: "ElevenLabs API key", site: "elevenlabs.io/app/settings/api-keys",
    acc: 5, speed: 4, tamil: 5,
    good: ["Excellent for Indian languages including Tamil", "Word-level timing", "Handles code-mixed speech well"],
    bad: ["Uploads your audio to ElevenLabs", "Paid per minute", "The newest model name may change; edit it if a request is refused"],
  },
];

export const USE_CASES = [
  { id: "tamil", label: "Tamil Reels", pick: "large-v3-turbo-q5_0", why: "Near-best Tamil accuracy at a usable speed" },
  { id: "best", label: "Maximum accuracy", pick: "large-v3-q5_0", why: "Most accurate local model, slow" },
  { id: "draft", label: "Fast draft", pick: "small-q8_0", why: "Quick timing pass you can correct" },
  { id: "english", label: "English talking head", pick: "base.en-q8_0", why: "Very fast and accurate on clear English" },
  { id: "long", label: "Long podcast", pick: "large-v3-turbo-q8_0", why: "Accurate and fast enough for an hour of audio" },
];

export const findModel = (id) => LOCAL_MODELS.find((m) => m.id === id) || CLOUD_ENGINES.find((c) => "cloud:" + c.id === id) || null;
export const fmtSize = (mb) => (mb >= 1000 ? (mb / 1024).toFixed(1) + " GB" : mb + " MB");
