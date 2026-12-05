/**
 * Tamil script → Tanglish (Tamil written in English letters, the way people
 * type it on phones): வணக்கம் → vanakkam, உங்கள் → ungal, வந்து → vandhu.
 *
 * Speech recognition hears Tamil and writes Tamil script; this turns each word
 * into everyday romanised spelling. It follows spoken sound rules rather than
 * a strict academic scheme:
 *   - doubled letters stay doubled (க்க → kk, ட்ட → tt), except ச்ச → ch and த்த → th
 *   - a long aa at the end of a word is written short (அப்பா → appa)
 *   - த between vowels or after ந் is "dh" (adhu, vandhu); at the start "th"
 *   - க between vowels or after ங் is "g" (magan, ungal); otherwise "k"
 *   - nasal clusters read naturally (ங்க → ng, ஞ்ச → nj, ன்ற → ndr, ம்ப → mb)
 *   - ழ → zh, ற்ற → tr
 */

const VOWELS = { "அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ee", "உ": "u", "ஊ": "oo", "எ": "e", "ஏ": "e", "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au" };
const SIGNS = { "ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo", "ெ": "e", "ே": "e", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au" };
const PULLI = "்";
const AYTHAM = "ஃ";

// Consonants whose sound depends on where they sit.
//   init: word start   mid: between vowels   nasal: after its matching nasal
//   dbl1/dbl2: first/second half of a doubled pair   def: after another consonant
const SOFT = {
  "க": { init: "k", mid: "g", nasal: "g", dbl1: "k", dbl2: "k", def: "k" },
  "ச": { init: "s", mid: "s", nasal: "j", dbl1: "", dbl2: "ch", def: "ch" },
  "ட": { init: "d", mid: "d", nasal: "d", dbl1: "t", dbl2: "t", def: "t" },
  "த": { init: "th", mid: "dh", nasal: "dh", dbl1: "", dbl2: "th", def: "th" },
  "ப": { init: "p", mid: "p", nasal: "b", dbl1: "p", dbl2: "p", def: "p" },
  "ற": { init: "r", mid: "r", nasal: "dr", dbl1: "t", dbl2: "r", def: "r" },
};
const NASAL_OF = { "க": "ங", "ச": "ஞ", "ட": "ண", "த": "ந", "ப": "ம", "ற": "ன" };
const FIXED = {
  "ங": "ng", "ஞ": "nj", "ண": "n", "ந": "n", "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v",
  "ழ": "zh", "ள": "l", "ன": "n", "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h", "ஶ": "sh",
};

const isConsonant = (ch) => !!(SOFT[ch] || FIXED[ch]);
export const hasTamil = (s) => /[஀-௿]/.test(String(s || ""));

/** Split Tamil text into syllable tokens: { c, v } (v "" = pulli) or { v } or { other }. */
function tokenize(word) {
  const out = [], chars = Array.from(word);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isConsonant(ch)) {
      const nx = chars[i + 1];
      if (nx === PULLI) { out.push({ c: ch, v: "" }); i++; }
      else if (SIGNS[nx]) { out.push({ c: ch, v: SIGNS[nx] }); i++; }
      else out.push({ c: ch, v: "a" });
    } else if (VOWELS[ch]) out.push({ v: VOWELS[ch] });
    else if (ch === AYTHAM) out.push({ other: "h" });
    else out.push({ other: ch });
  }
  return out;
}

function consonant(tokens, i) {
  const t = tokens[i], prev = tokens[i - 1], next = tokens[i + 1];
  const rule = SOFT[t.c];
  // nasal before its partner softens to a plain n: ங்க → ng (n + g), ஞ்ச → nj
  if (t.v === "" && next && next.c && NASAL_OF[next.c] === t.c) {
    if (t.c === "ங" || t.c === "ஞ" || t.c === "ண" || t.c === "ந" || t.c === "ன") return "n";
    if (t.c === "ம") return "m";
  }
  if (!rule) return FIXED[t.c];
  if (t.v === "" && next && next.c === t.c) return rule.dbl1;              // first half of a pair
  if (prev && prev.c === t.c && prev.v === "") return rule.dbl2;          // second half
  if (prev && prev.c && prev.v === "" && NASAL_OF[t.c] === prev.c) return rule.nasal;
  if (!prev || prev.other !== undefined) return rule.init;
  if (prev.v) return rule.mid;                                             // after a vowel sound
  return rule.def;                                                         // after another consonant
}

/** One Tamil word → Tanglish. Non-Tamil characters pass through. */
export function wordToTanglish(word) {
  if (!hasTamil(word)) return word;
  const tokens = tokenize(word);
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.c) out += consonant(tokens, i) + t.v;
    else if (t.v) out += t.v;
    else out += t.other;
  }
  // ஸ்ரீ and similar read better without the doubled vowel at the very end
  if (out.length > 3) out = out.replace(/aa$/, "a");
  return out.replace(/^sree$/, "sri");
}

/** A whole line: each word converted, spacing and punctuation kept. */
export function toTanglish(text) {
  return String(text || "").replace(/[஀-௿]+/g, (w) => wordToTanglish(w));
}
