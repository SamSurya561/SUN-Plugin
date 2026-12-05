/**
 * Brand kits: your fonts, colours and logo, applied over any text style.
 * A brand never changes the layout or animation of a style, only its type
 * and colour, so every preset becomes "your" preset with one switch.
 */
import { normalizeSpec } from "./text";
import { weightsFor } from "./fonts";

export const NEW_BRAND = {
  name: "My Brand",
  heading: "Montserrat",
  accentFont: "Playfair Display",
  text: "#FFFFFF",
  accent: "#FFB328",
  highlight: "#FFB328",
  logo: "",
  logoOn: false,
};

const nearest = (font, w) => { const ws = weightsFor(font); return ws.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), ws[0] || 400); };

export function applyBrand(specIn, brand) {
  if (!brand) return specIn;
  const s = normalizeSpec(specIn);
  const out = { ...s };
  out.font = brand.heading || s.font;
  out.weight = nearest(out.font, s.weight);
  if (s.accentType.on && brand.accentFont) {
    out.accentType = { ...s.accentType, font: brand.accentFont, weight: nearest(brand.accentFont, s.accentType.weight) };
  }
  // light text stays light, dark text (on bright boxes) stays dark
  const dark = s.fill.type === "solid" && luminance(s.fill.color) < 0.35;
  if (s.fill.type === "solid" && !dark) out.fill = { ...s.fill, color: brand.text };
  out.accent = dark ? s.accent : brand.accent;
  if (s.mark.on) out.mark = { ...s.mark, color: brand.highlight };
  if (s.sweep.on) out.sweep = { ...s.sweep, color: brand.accent };
  if (s.glow.on) out.glow = { ...s.glow, color: brand.accent };
  if (s.rule.on) out.rule = { ...s.rule, color: brand.accent };
  // dark backing boxes stay dark; a bright solid box behind dark text takes the brand highlight
  if (s.box.on && s.box.style === "solid" && dark && luminance(s.box.color) > 0.6) out.box = { ...s.box, color: brand.highlight };
  out.logo = { ...s.logo, on: !!(brand.logoOn && brand.logo), src: brand.logo || "" };
  return out;
}

function luminance(hex) {
  const h = String(hex || "#000").replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
