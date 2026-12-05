/**
 * The bundled font library (assets/fonts, fetched by tools/fetch-fonts.js).
 *
 * Every family is registered with the panel through the FontFace API, so the
 * canvas preview and the rendered clip use the exact same font files whether
 * or not the font is installed in Windows.
 */
import manifest from "../../../../assets/fonts/fonts.json";

export const FONT_CATEGORIES = ["Script", "Serif", "Sans", "Display"];
export const BUNDLED_FONTS = manifest.families.map((f) => ({ family: f.family, cat: f.cat, files: f.files }));
const BUNDLED = new Set(BUNDLED_FONTS.map((f) => f.family));
export const isBundled = (family) => BUNDLED.has(family);

const url = (file) => "fonts/" + file.split("/").map(encodeURIComponent).join("/");

let ready = null;

/** Register and load every bundled font once. Resolves when all have settled. */
export function loadBundledFonts() {
  if (ready) return ready;
  if (typeof FontFace === "undefined" || !document.fonts) return (ready = Promise.resolve(0));
  const jobs = [];
  for (const fam of BUNDLED_FONTS) {
    for (const f of fam.files) {
      try {
        const face = new FontFace(fam.family, `url("${url(f.file)}")`, { weight: f.weight, style: f.style, display: "block" });
        document.fonts.add(face);
        jobs.push(face.load().catch(() => null));
      } catch (e) { /* a bad file must not stop the rest */ }
    }
  }
  ready = Promise.all(jobs).then((r) => r.filter(Boolean).length);
  return ready;
}

/** Weights a family offers, for the weight picker. Variable fonts give their whole range. */
export function weightsFor(family) {
  const fam = BUNDLED_FONTS.find((f) => f.family === family);
  const ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  if (!fam) return ALL;
  const out = new Set();
  for (const f of fam.files) {
    const [a, b] = String(f.weight).split(" ").map(Number);
    if (b) ALL.forEach((w) => { if (w >= a && w <= b) out.add(w); }); else out.add(a);
  }
  return [...out].sort((x, y) => x - y);
}
