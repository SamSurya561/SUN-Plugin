/**
 * Built-in text styles. Each preset is a partial spec merged over DEFAULT_TEXT;
 * everything stays editable after you pick one.
 */
const spring = (amp = 1, freq = 1.6, decay = 6) => ({ kind: "spring", amp, freq, decay });
const bez = (...p) => ({ kind: "bezier", p });
const OUT = bez(0.16, 1, 0.3, 1), IN = bez(0.42, 0, 1, 1), BACK = bez(0.34, 1.56, 0.64, 1);
const noShadow = { on: false };
const fadeOut = { type: "fade", dur: 0.3, split: "none", stagger: 0, ease: IN };

const P = (name, cat, spec) => ({ name, cat, spec });

export const TEXT_PRESETS = [
  /* ── Captions: the styles used on most Reels ── */
  P("Bold Pop", "Captions", { text: "THIS IS *BOLD*", font: "Arial Black", size: 104, stroke: { on: true, color: "#000000", width: 9 }, in: { type: "pop", dur: 0.45, split: "word", stagger: 0.07, ease: spring(1.1, 1.6, 6) }, out: fadeOut }),
  P("Yellow Punch", "Captions", { text: "WAIT FOR *IT*", font: "Impact", size: 124, fill: { type: "solid", color: "#FFD400" }, accent: "#FFFFFF", stroke: { on: true, color: "#000000", width: 10 }, in: { type: "zoomOut", dur: 0.35, split: "word", stagger: 0.09, ease: OUT }, out: fadeOut }),
  P("Clean Box", "Captions", { text: "clean captions\nthat stay readable", font: "Segoe UI", weight: 700, size: 62, shadow: noShadow, box: { on: true, mode: "line", color: "#000000", opacity: 0.72, padX: 26, padY: 16, radius: 14 }, in: { type: "fade", dur: 0.3, split: "line", stagger: 0.12, ease: OUT }, out: fadeOut }),
  P("White Card", "Captions", { text: "white card caption", font: "Segoe UI", weight: 800, size: 64, fill: { type: "solid", color: "#111111" }, accent: "#E1306C", shadow: noShadow, box: { on: true, mode: "line", color: "#FFFFFF", opacity: 1, padX: 28, padY: 14, radius: 16 }, in: { type: "slideUp", dur: 0.4, split: "line", stagger: 0.1, distance: 60, ease: OUT }, out: fadeOut }),
  P("Word By Word", "Captions", { text: "one word at a time", font: "Arial Black", size: 96, stroke: { on: true, color: "#000000", width: 8 }, in: { type: "typewriter", dur: 0.05, split: "word", stagger: 0.22, ease: OUT }, out: { type: "none" } }),
  P("Karaoke Green", "Captions", { text: "say it *louder* now", font: "Arial Black", size: 92, accent: "#39FF14", stroke: { on: true, color: "#000000", width: 8 }, in: { type: "slideUp", dur: 0.35, split: "word", stagger: 0.08, distance: 70, ease: BACK }, out: fadeOut }),
  P("Subtitle Soft", "Captions", { text: "a soft subtitle line", font: "Segoe UI", weight: 600, size: 54, y: 0.78, shadow: { on: true, color: "#000000", opacity: 0.8, blur: 14, x: 0, y: 3 }, in: { type: "fade", dur: 0.25, split: "none", ease: OUT }, out: fadeOut }),
  P("Red Alert", "Captions", { text: "STOP *SCROLLING*", font: "Impact", size: 128, accent: "#FF3B30", stroke: { on: true, color: "#000000", width: 10 }, in: { type: "drop", dur: 0.5, split: "word", stagger: 0.1, distance: 160, ease: { kind: "bounce" } }, out: fadeOut }),

  /* ── Hooks: big openers ── */
  P("Hook Slam", "Hooks", { text: "NOBODY\nTELLS YOU *THIS*", font: "Impact", size: 150, lineHeight: 1.02, stroke: { on: true, color: "#000000", width: 12 }, in: { type: "zoomOut", dur: 0.4, split: "line", stagger: 0.16, ease: bez(0.2, 0.9, 0.1, 1) }, out: { type: "zoomIn", dur: 0.25, split: "none", ease: IN }, loop: { type: "shake", amount: 5, speed: 1 } }),
  P("Gradient Hero", "Hooks", { text: "3 SECRETS", font: "Arial Black", size: 170, fill: { type: "gradient", from: "#FFD400", to: "#FF3B30", angle: 90 }, stroke: { on: true, color: "#FFFFFF", width: 6 }, in: { type: "pop", dur: 0.6, split: "letter", stagger: 0.04, ease: spring(1.3, 1.8, 5) }, out: fadeOut }),
  P("POV", "Hooks", { text: "POV: you finally\nfigured it out", font: "Segoe UI", weight: 800, size: 70, y: 0.24, box: { on: true, mode: "block", color: "#000000", opacity: 0.7, padX: 34, padY: 22, radius: 26 }, shadow: noShadow, in: { type: "slideDown", dur: 0.45, split: "none", distance: 90, ease: BACK }, out: fadeOut }),
  P("Question", "Hooks", { text: "EVER WONDERED *WHY?*", font: "Arial Black", size: 100, accent: "#00E5FF", stroke: { on: true, color: "#000000", width: 9 }, in: { type: "rotate", dur: 0.5, split: "word", stagger: 0.08, ease: spring(1, 1.4, 6) }, out: fadeOut }),
  P("Countdown Tag", "Hooks", { text: "TOP 5", font: "Impact", size: 220, fill: { type: "solid", color: "#111111" }, shadow: noShadow, box: { on: true, mode: "block", color: "#FFD400", opacity: 1, padX: 60, padY: 30, radius: 30 }, rotation: -4, in: { type: "spin", dur: 0.6, split: "none", ease: spring(0.9, 1.3, 6) }, out: { type: "pop", dur: 0.25, split: "none", ease: IN } }),
  P("Big Reveal", "Hooks", { text: "THE *TRUTH*", font: "Arial Black", size: 180, in: { type: "blur", dur: 0.7, split: "word", stagger: 0.2, ease: OUT }, out: { type: "blur", dur: 0.4, split: "none", ease: IN } }),

  /* ── Titles ── */
  P("Cinematic", "Titles", { text: "A SHORT FILM", font: "Georgia", weight: 400, size: 76, tracking: 22, shadow: { on: true, color: "#000000", opacity: 0.6, blur: 20, x: 0, y: 0 }, in: { type: "fade", dur: 1.2, split: "letter", stagger: 0.05, ease: OUT }, out: { type: "fade", dur: 0.8, split: "none", ease: IN }, duration: 4 }),
  P("Editorial", "Titles", { text: "The Morning\n*Routine*", font: "Georgia", weight: 700, italic: true, size: 112, accent: "#FFD9A0", in: { type: "slideUp", dur: 0.7, split: "line", stagger: 0.14, distance: 80, ease: OUT }, out: fadeOut }),
  P("Minimal Thin", "Titles", { text: "less is more", font: "Segoe UI Light", weight: 300, size: 90, tracking: 8, shadow: noShadow, in: { type: "fade", dur: 0.8, split: "word", stagger: 0.15, ease: OUT }, out: fadeOut }),
  P("Chapter", "Titles", { text: "CHAPTER ONE\n*The Beginning*", font: "Segoe UI", weight: 800, size: 72, tracking: 6, accent: "#FFB328", in: { type: "slideRight", dur: 0.6, split: "line", stagger: 0.12, distance: 120, ease: OUT }, out: { type: "slideLeft", dur: 0.35, split: "none", distance: 120, ease: IN } }),
  P("Stretch Wide", "Titles", { text: "WIDE OPEN", font: "Arial Black", size: 120, tracking: 14, in: { type: "stretch", dur: 0.6, split: "none", ease: bez(0.2, 0.9, 0.1, 1) }, out: { type: "stretch", dur: 0.3, split: "none", ease: IN } }),
  P("Flip Board", "Titles", { text: "NEW VIDEO", font: "Bahnschrift", weight: 700, size: 130, in: { type: "flip", dur: 0.5, split: "letter", stagger: 0.04, ease: spring(0.8, 1.4, 7) }, out: { type: "flip", dur: 0.3, split: "letter", stagger: 0.02, ease: IN } }),
  P("Lower Third", "Titles", { text: "Your Name\n*Creator*", font: "Segoe UI", weight: 800, size: 60, align: "left", x: 0.34, y: 0.8, accent: "#FFD400", box: { on: true, mode: "block", color: "#0b0b0d", opacity: 0.85, padX: 34, padY: 22, radius: 18 }, shadow: noShadow, in: { type: "slideRight", dur: 0.5, split: "none", distance: 200, ease: OUT }, out: { type: "slideLeft", dur: 0.35, split: "none", distance: 200, ease: IN }, duration: 4 }),

  /* ── Fun ── */
  P("Bouncy", "Fun", { text: "so *bouncy*", font: "Comic Sans MS", weight: 700, size: 116, fill: { type: "solid", color: "#FFFFFF" }, accent: "#FF7AD9", stroke: { on: true, color: "#3B0764", width: 9 }, in: { type: "drop", dur: 0.7, split: "letter", stagger: 0.05, distance: 120, ease: { kind: "bounce" } }, out: fadeOut, loop: { type: "wave", amount: 8, speed: 1 } }),
  P("Wavy", "Fun", { text: "~ good vibes ~", font: "Segoe Print", weight: 700, size: 96, fill: { type: "gradient", from: "#7DF3FF", to: "#FF7AD9", angle: 0 }, in: { type: "fade", dur: 0.4, split: "letter", stagger: 0.03, ease: OUT }, out: fadeOut, loop: { type: "wave", amount: 16, speed: 1 } }),
  P("Sticker", "Fun", { text: "OMG", font: "Arial Black", size: 200, fill: { type: "solid", color: "#FF3B30" }, stroke: { on: true, color: "#FFFFFF", width: 14 }, rotation: -8, in: { type: "pop", dur: 0.5, split: "none", ease: spring(1.6, 2, 5) }, out: { type: "pop", dur: 0.2, split: "none", ease: IN }, loop: { type: "swing", amount: 14, speed: 1.5 } }),
  P("Comic", "Fun", { text: "BOOM!", font: "Impact", size: 210, fill: { type: "gradient", from: "#FFD400", to: "#FF7A18", angle: 90 }, stroke: { on: true, color: "#000000", width: 12 }, rotation: -6, in: { type: "zoomOut", dur: 0.3, split: "none", ease: bez(0.2, 0.9, 0.1, 1) }, out: fadeOut, loop: { type: "shake", amount: 10, speed: 1 } }),
  P("Heartbeat", "Fun", { text: "i *love* this", font: "Segoe UI", weight: 900, size: 110, accent: "#FF3B5C", in: { type: "pop", dur: 0.4, split: "word", stagger: 0.08, ease: spring(1, 1.5, 6) }, out: fadeOut, loop: { type: "pulse", amount: 12, speed: 1.4 } }),
  P("Jitter", "Fun", { text: "glitchy thoughts", font: "Consolas", weight: 700, size: 86, fill: { type: "solid", color: "#39FF14" }, shadow: { on: true, color: "#39FF14", opacity: 0.7, blur: 22, x: 0, y: 0 }, in: { type: "typewriter", dur: 0.03, split: "letter", stagger: 0.045, ease: OUT }, out: { type: "none" }, loop: { type: "shake", amount: 3, speed: 1.4 } }),

  /* ── Neon / glow ── */
  P("Neon Pink", "Glow", { text: "NEON", font: "Arial Black", size: 190, fill: { type: "solid", color: "#FFFFFF" }, stroke: { on: true, color: "#FF2D95", width: 5 }, shadow: { on: true, color: "#FF2D95", opacity: 1, blur: 46, x: 0, y: 0 }, in: { type: "fade", dur: 0.25, split: "letter", stagger: 0.09, ease: OUT }, out: fadeOut, loop: { type: "pulse", amount: 3, speed: 2 } }),
  P("Neon Cyan", "Glow", { text: "OPEN LATE", font: "Bahnschrift", weight: 700, size: 130, fill: { type: "solid", color: "#E6FDFF" }, stroke: { on: true, color: "#00E5FF", width: 4 }, shadow: { on: true, color: "#00E5FF", opacity: 1, blur: 42, x: 0, y: 0 }, in: { type: "blur", dur: 0.6, split: "word", stagger: 0.15, ease: OUT }, out: fadeOut }),
  P("Gold Luxe", "Glow", { text: "PREMIUM", font: "Georgia", weight: 700, size: 130, tracking: 14, fill: { type: "gradient", from: "#FFF3B0", to: "#C8961E", angle: 90 }, shadow: { on: true, color: "#FFB328", opacity: 0.55, blur: 30, x: 0, y: 0 }, in: { type: "fade", dur: 0.9, split: "letter", stagger: 0.05, ease: OUT }, out: fadeOut, duration: 4 }),
  P("Sunset", "Glow", { text: "golden hour", font: "Segoe UI", weight: 900, size: 124, fill: { type: "gradient", from: "#FFD400", to: "#E1306C", angle: 20 }, shadow: { on: true, color: "#E1306C", opacity: 0.6, blur: 34, x: 0, y: 6 }, in: { type: "slideUp", dur: 0.6, split: "word", stagger: 0.1, distance: 90, ease: BACK }, out: fadeOut }),

  /* ── Callouts ── */
  P("Price Tag", "Callouts", { text: "ONLY *$9*", font: "Arial Black", size: 110, fill: { type: "solid", color: "#111111" }, accent: "#D40000", shadow: noShadow, box: { on: true, mode: "block", color: "#FFD400", opacity: 1, padX: 44, padY: 24, radius: 80 }, in: { type: "pop", dur: 0.5, split: "none", ease: spring(1.2, 1.8, 6) }, out: { type: "pop", dur: 0.2, split: "none", ease: IN } }),
  P("Step Label", "Callouts", { text: "STEP 1", font: "Segoe UI", weight: 900, size: 76, y: 0.2, shadow: noShadow, box: { on: true, mode: "block", color: "#2F80FF", opacity: 1, padX: 40, padY: 18, radius: 60 }, in: { type: "slideDown", dur: 0.45, split: "none", distance: 120, ease: BACK }, out: { type: "slideUp", dur: 0.3, split: "none", distance: 120, ease: IN } }),
  P("Link In Bio", "Callouts", { text: "LINK IN BIO", font: "Segoe UI", weight: 900, size: 64, y: 0.8, fill: { type: "solid", color: "#111111" }, shadow: noShadow, box: { on: true, mode: "block", color: "#FFFFFF", opacity: 1, padX: 44, padY: 22, radius: 60 }, in: { type: "slideUp", dur: 0.5, split: "none", distance: 140, ease: spring(1, 1.5, 6) }, out: fadeOut, loop: { type: "pulse", amount: 5, speed: 1.2 } }),
  P("Follow CTA", "Callouts", { text: "FOLLOW FOR *MORE*", font: "Arial Black", size: 78, y: 0.82, accent: "#FFD400", stroke: { on: true, color: "#000000", width: 8 }, in: { type: "slideUp", dur: 0.45, split: "word", stagger: 0.07, distance: 80, ease: BACK }, out: fadeOut, loop: { type: "float", amount: 10, speed: 1.2 } }),
  P("Warning", "Callouts", { text: "⚠ DON'T DO THIS", font: "Segoe UI", weight: 900, size: 78, shadow: noShadow, box: { on: true, mode: "block", color: "#FF3B30", opacity: 1, padX: 40, padY: 20, radius: 14 }, in: { type: "zoomOut", dur: 0.3, split: "none", ease: bez(0.2, 0.9, 0.1, 1) }, out: fadeOut, loop: { type: "shake", amount: 4, speed: 1 } }),
  P("Quote", "Callouts", { text: "\"make it simple,\nbut significant\"", font: "Georgia", weight: 400, italic: true, size: 74, in: { type: "fade", dur: 0.7, split: "word", stagger: 0.08, ease: OUT }, out: { type: "fade", dur: 0.5, split: "none", ease: IN }, duration: 4.5 }),
  P("Date Stamp", "Callouts", { text: "DAY 01", font: "Consolas", weight: 700, size: 70, x: 0.24, y: 0.12, fill: { type: "solid", color: "#FFB328" }, shadow: { on: true, color: "#FF7A18", opacity: 0.8, blur: 14, x: 0, y: 0 }, in: { type: "typewriter", dur: 0.04, split: "letter", stagger: 0.08, ease: OUT }, out: { type: "none" } }),
];

export const TEXT_CATEGORIES = ["Captions", "Hooks", "Titles", "Fun", "Glow", "Callouts"];

/** Fonts that ship with Windows, shown first; installed fonts are appended. */
export const COMMON_FONTS = ["Arial Black", "Impact", "Segoe UI", "Segoe UI Black", "Segoe UI Light", "Bahnschrift", "Georgia", "Arial", "Verdana", "Tahoma", "Trebuchet MS", "Times New Roman", "Consolas", "Courier New", "Comic Sans MS", "Segoe Print", "Segoe Script", "Calibri", "Cambria", "Candara", "Franklin Gothic Medium", "Gabriola", "Ink Free", "Palatino Linotype"];
