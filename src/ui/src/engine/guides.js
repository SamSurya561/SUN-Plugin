/**
 * Guide overlays: platform safe zones with a mock of the app's on-screen UI,
 * plus classic composition guides. Drawn on a transparent canvas at sequence
 * resolution and placed on the top track as a still.
 *
 * Safe-zone numbers are the commonly published creator guidelines for a
 * 1080x1920 frame. Apps move their UI between versions, so treat them as a
 * close approximation rather than a pixel-exact specification.
 */

export const PLATFORMS = {
  none: { label: "None", ratio: "" },
  reels: { label: "Instagram Reels", ratio: "9:16", safe: { top: 270, bottom: 480, left: 60, right: 170 } },
  tiktok: { label: "TikTok", ratio: "9:16", safe: { top: 200, bottom: 480, left: 60, right: 190 } },
  shorts: { label: "YouTube Shorts", ratio: "9:16", safe: { top: 290, bottom: 520, left: 60, right: 190 } },
  feed45: { label: "Instagram Feed", ratio: "4:5", crop: 4 / 5 },
  square: { label: "Square Post", ratio: "1:1", crop: 1 },
};

export const DEFAULT_GUIDE = {
  platform: "reels",
  showUI: true,
  shade: true,
  includeCustom: false,
  custom: { thirds: true, center: false, golden: false, diagonals: false, margins: false, marginPct: 5, titleSafe: false, grid: false, cols: 4, rows: 6 },
  color: "#3DDCFF",
  safeColor: "#FFD400",
  opacity: 100,
};

const TAU = Math.PI * 2;

/** The 9:16 (or crop-ratio) region centred in the frame. */
function region(W, H, ratio) {
  const frame = W / H;
  if (Math.abs(frame - ratio) < 0.01) return { x: 0, y: 0, w: W, h: H };
  if (frame > ratio) { const w = H * ratio; return { x: (W - w) / 2, y: 0, w, h: H }; }
  const h = W / ratio; return { x: 0, y: (H - h) / 2, w: W, h };
}

function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function label(ctx, str, x, y, px, color, align = "left", weight = 600) {
  ctx.font = `${weight} ${px}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function heart(ctx, cx, cy, s) {
  ctx.beginPath(); ctx.moveTo(cx, cy + s * 0.9);
  ctx.bezierCurveTo(cx - s * 1.5, cy - s * 0.1, cx - s * 0.75, cy - s * 1.15, cx, cy - s * 0.42);
  ctx.bezierCurveTo(cx + s * 0.75, cy - s * 1.15, cx + s * 1.5, cy - s * 0.1, cx, cy + s * 0.9);
  ctx.closePath();
}
function comment(ctx, cx, cy, s) {
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.08, s, Math.PI * 0.72, Math.PI * 2.56);
  ctx.lineTo(cx - s * 0.95, cy + s * 1.02); ctx.closePath();
}
function plane(ctx, cx, cy, s) {
  ctx.beginPath(); ctx.moveTo(cx - s, cy - s * 0.85); ctx.lineTo(cx + s * 1.05, cy - s * 0.85); ctx.lineTo(cx - s * 0.05, cy + s);
  ctx.lineTo(cx - s * 0.22, cy - s * 0.1); ctx.closePath(); ctx.moveTo(cx - s * 0.22, cy - s * 0.1); ctx.lineTo(cx + s * 1.05, cy - s * 0.85);
}
function bookmark(ctx, cx, cy, s) {
  ctx.beginPath(); ctx.moveTo(cx - s * 0.7, cy - s); ctx.lineTo(cx + s * 0.7, cy - s); ctx.lineTo(cx + s * 0.7, cy + s); ctx.lineTo(cx, cy + s * 0.4); ctx.lineTo(cx - s * 0.7, cy + s); ctx.closePath();
}

/** Outline icons + text shared by every vertical platform. */
function strokeUI(ctx, u) {
  ctx.strokeStyle = "#FFFFFF"; ctx.fillStyle = "#FFFFFF"; ctx.lineWidth = 5 * u; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 8 * u;
}

function drawReels(ctx, r, u) {
  const X = (v) => r.x + v * u, Y = (v) => r.y + v * u;
  strokeUI(ctx, u);
  /* top bar */
  label(ctx, "Reels", X(540), Y(132), 46 * u, "#fff", "center", 700);
  ctx.beginPath(); ctx.moveTo(X(616), Y(126)); ctx.lineTo(X(630), Y(140)); ctx.lineTo(X(644), Y(126)); ctx.stroke();
  line(ctx, X(70), Y(132), X(118), Y(132)); line(ctx, X(94), Y(108), X(94), Y(156));          // create (+)
  line(ctx, X(962), Y(118), X(1012), Y(118)); line(ctx, X(962), Y(146), X(1012), Y(146));     // filter sliders
  ctx.beginPath(); ctx.arc(X(978), Y(118), 8 * u, 0, TAU); ctx.arc(X(996), Y(146), 8 * u, 0, TAU); ctx.fill();
  /* right rail */
  const rail = 1000;
  heart(ctx, X(rail), Y(1150), 28 * u); ctx.stroke(); label(ctx, "253K", X(rail), Y(1212), 26 * u, "#fff", "center");
  comment(ctx, X(rail), Y(1296), 26 * u); ctx.stroke(); label(ctx, "1,139", X(rail), Y(1356), 26 * u, "#fff", "center");
  plane(ctx, X(rail), Y(1440), 26 * u); ctx.stroke(); label(ctx, "29", X(rail), Y(1500), 26 * u, "#fff", "center");
  bookmark(ctx, X(rail), Y(1582), 24 * u); ctx.stroke();
  ctx.beginPath(); [0, 1, 2].forEach((i) => { ctx.moveTo(X(rail - 20 + i * 20) + 4 * u, Y(1664)); ctx.arc(X(rail - 20 + i * 20), Y(1664), 4 * u, 0, TAU); }); ctx.fill();
  ctx.beginPath(); ctx.roundRect(X(rail - 30), Y(1716), 60 * u, 60 * u, 12 * u); ctx.stroke();   // audio cover
  /* account row */
  ctx.beginPath(); ctx.arc(X(96), Y(1560), 34 * u, 0, TAU); ctx.stroke();
  label(ctx, "username", X(146), Y(1560), 32 * u, "#fff", "left", 700);
  ctx.beginPath(); ctx.roundRect(X(318), Y(1532), 130 * u, 56 * u, 14 * u); ctx.stroke(); label(ctx, "Follow", X(383), Y(1561), 28 * u, "#fff", "center", 700);
  label(ctx, "Caption text goes here and can run long…", X(62), Y(1636), 30 * u, "#fff", "left", 500);
  ctx.beginPath(); ctx.roundRect(X(62), Y(1680), 420 * u, 52 * u, 26 * u); ctx.stroke(); label(ctx, "♫  Original audio", X(90), Y(1707), 26 * u, "#fff");
  /* bottom navigation */
  ctx.shadowBlur = 0; ctx.fillStyle = "rgba(0,0,0,0.42)"; ctx.fillRect(r.x, Y(1790), r.w, 130 * u);
  strokeUI(ctx, u);
  const nav = [108, 324, 540, 756, 972];
  ctx.beginPath(); ctx.moveTo(X(nav[0] - 26), Y(1856)); ctx.lineTo(X(nav[0]), Y(1830)); ctx.lineTo(X(nav[0] + 26), Y(1856)); ctx.lineTo(X(nav[0] + 26), Y(1884)); ctx.lineTo(X(nav[0] - 26), Y(1884)); ctx.closePath(); ctx.stroke();   // home
  ctx.beginPath(); ctx.arc(X(nav[1] - 4), Y(1854), 20 * u, 0, TAU); ctx.stroke(); line(ctx, X(nav[1] + 11), Y(1869), X(nav[1] + 26), Y(1884));                                                            // search
  ctx.beginPath(); ctx.roundRect(X(nav[2] - 26), Y(1831), 52 * u, 52 * u, 14 * u); ctx.stroke(); line(ctx, X(nav[2] - 12), Y(1857), X(nav[2] + 12), Y(1857)); line(ctx, X(nav[2]), Y(1845), X(nav[2]), Y(1869));  // create
  ctx.beginPath(); ctx.roundRect(X(nav[3] - 26), Y(1831), 52 * u, 52 * u, 12 * u); ctx.stroke(); ctx.beginPath(); ctx.moveTo(X(nav[3] - 7), Y(1846)); ctx.lineTo(X(nav[3] + 12), Y(1857)); ctx.lineTo(X(nav[3] - 7), Y(1868)); ctx.closePath(); ctx.fill();   // reels
  ctx.beginPath(); ctx.arc(X(nav[4]), Y(1857), 26 * u, 0, TAU); ctx.stroke();                                                                                                                                 // profile
}

function drawTikTok(ctx, r, u) {
  const X = (v) => r.x + v * u, Y = (v) => r.y + v * u;
  strokeUI(ctx, u);
  label(ctx, "Following", X(430), Y(140), 36 * u, "rgba(255,255,255,0.7)", "center", 600);
  label(ctx, "For You", X(650), Y(140), 38 * u, "#fff", "center", 800);
  line(ctx, X(618), Y(172), X(682), Y(172));
  ctx.beginPath(); ctx.arc(X(986), Y(136), 20 * u, 0, TAU); ctx.stroke(); line(ctx, X(1001), Y(151), X(1016), Y(166));
  const rail = 992;
  ctx.beginPath(); ctx.arc(X(rail), Y(1010), 46 * u, 0, TAU); ctx.stroke();                                   // avatar
  ctx.beginPath(); ctx.arc(X(rail), Y(1058), 16 * u, 0, TAU); ctx.fill();
  heart(ctx, X(rail), Y(1166), 32 * u); ctx.fill(); label(ctx, "253K", X(rail), Y(1232), 26 * u, "#fff", "center");
  ctx.beginPath(); ctx.ellipse(X(rail), Y(1316), 34 * u, 30 * u, 0, 0, TAU); ctx.fill(); label(ctx, "1,139", X(rail), Y(1380), 26 * u, "#fff", "center");
  bookmark(ctx, X(rail), Y(1462), 28 * u); ctx.fill(); label(ctx, "9,482", X(rail), Y(1524), 26 * u, "#fff", "center");
  ctx.beginPath(); ctx.moveTo(X(rail - 34), Y(1616)); ctx.quadraticCurveTo(X(rail - 6), Y(1570), X(rail + 6), Y(1578)); ctx.lineTo(X(rail + 6), Y(1558)); ctx.lineTo(X(rail + 38), Y(1596)); ctx.lineTo(X(rail + 6), Y(1632)); ctx.lineTo(X(rail + 6), Y(1612)); ctx.quadraticCurveTo(X(rail - 16), Y(1604), X(rail - 34), Y(1616)); ctx.fill();
  label(ctx, "29", X(rail), Y(1666), 26 * u, "#fff", "center");
  ctx.beginPath(); ctx.arc(X(rail), Y(1750), 40 * u, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(X(rail), Y(1750), 12 * u, 0, TAU); ctx.fill();   // spinning disc
  label(ctx, "@username", X(48), Y(1588), 36 * u, "#fff", "left", 800);
  label(ctx, "Caption text goes here #fyp #viral", X(48), Y(1644), 30 * u, "#fff", "left", 500);
  label(ctx, "♫  original sound - username", X(48), Y(1702), 28 * u, "#fff", "left", 500);
  ctx.shadowBlur = 0; ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(r.x, Y(1790), r.w, 130 * u);
  strokeUI(ctx, u);
  ["Home", "Friends", "", "Inbox", "Profile"].forEach((t, i) => { if (t) label(ctx, t, X(108 + i * 216), Y(1860), 26 * u, "#fff", "center", 600); });
  ctx.beginPath(); ctx.roundRect(X(540 - 50), Y(1828), 100 * u, 62 * u, 18 * u); ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = "#111"; line(ctx, X(524), Y(1859), X(556), Y(1859)); line(ctx, X(540), Y(1843), X(540), Y(1875));
}

function drawShorts(ctx, r, u) {
  const X = (v) => r.x + v * u, Y = (v) => r.y + v * u;
  strokeUI(ctx, u);
  ctx.beginPath(); ctx.moveTo(X(70), Y(110)); ctx.lineTo(X(46), Y(134)); ctx.lineTo(X(70), Y(158)); ctx.stroke();                         // back
  ctx.beginPath(); ctx.arc(X(880), Y(128), 20 * u, 0, TAU); ctx.stroke(); line(ctx, X(895), Y(143), X(910), Y(158));                         // search
  ctx.beginPath(); [0, 1, 2].forEach((i) => { ctx.moveTo(X(1010) + 5 * u, Y(110 + i * 22)); ctx.arc(X(1010), Y(110 + i * 22), 5 * u, 0, TAU); }); ctx.fill();
  const rail = 992;
  const thumb = (y, down) => { ctx.save(); ctx.translate(X(rail), Y(y)); if (down) ctx.scale(1, -1); ctx.beginPath(); ctx.roundRect(-34 * u, -4 * u, 16 * u, 34 * u, 4 * u); ctx.moveTo(-12 * u, -2 * u); ctx.quadraticCurveTo(2 * u, -14 * u, 2 * u, -34 * u); ctx.quadraticCurveTo(18 * u, -34 * u, 14 * u, -8 * u); ctx.lineTo(32 * u, -8 * u); ctx.quadraticCurveTo(38 * u, 12 * u, 26 * u, 30 * u); ctx.lineTo(-12 * u, 30 * u); ctx.closePath(); ctx.fill(); ctx.restore(); };
  thumb(1090, false); label(ctx, "253K", X(rail), Y(1152), 26 * u, "#fff", "center");
  thumb(1236, true); label(ctx, "Dislike", X(rail), Y(1300), 24 * u, "#fff", "center");
  ctx.beginPath(); ctx.roundRect(X(rail - 34), Y(1354), 68 * u, 52 * u, 8 * u); ctx.fill(); label(ctx, "1,139", X(rail), Y(1444), 26 * u, "#fff", "center");
  ctx.beginPath(); ctx.moveTo(X(rail - 34), Y(1556)); ctx.quadraticCurveTo(X(rail - 6), Y(1510), X(rail + 6), Y(1518)); ctx.lineTo(X(rail + 6), Y(1498)); ctx.lineTo(X(rail + 38), Y(1536)); ctx.lineTo(X(rail + 6), Y(1572)); ctx.lineTo(X(rail + 6), Y(1552)); ctx.quadraticCurveTo(X(rail - 16), Y(1544), X(rail - 34), Y(1556)); ctx.fill();
  label(ctx, "Share", X(rail), Y(1606), 24 * u, "#fff", "center");
  ctx.beginPath(); ctx.roundRect(X(rail - 36), Y(1668), 72 * u, 72 * u, 12 * u); ctx.stroke();
  ctx.beginPath(); ctx.arc(X(80), Y(1600), 32 * u, 0, TAU); ctx.stroke();
  label(ctx, "@channel", X(128), Y(1600), 32 * u, "#fff", "left", 700);
  ctx.beginPath(); ctx.roundRect(X(318), Y(1570), 170 * u, 60 * u, 30 * u); ctx.fill(); ctx.shadowBlur = 0; label(ctx, "Subscribe", X(403), Y(1600), 26 * u, "#111", "center", 700);
  strokeUI(ctx, u);
  label(ctx, "Video title goes here #shorts", X(48), Y(1676), 30 * u, "#fff", "left", 500);
  label(ctx, "♫  Original sound", X(48), Y(1730), 26 * u, "#fff", "left", 500);
  ctx.shadowBlur = 0; ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(r.x, Y(1790), r.w, 130 * u);
  ["Home", "Shorts", "", "Subscriptions", "You"].forEach((t, i) => { if (t) label(ctx, t, X(108 + i * 216), Y(1860), 24 * u, "#fff", "center", 600); });
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 5 * u; ctx.beginPath(); ctx.arc(X(540), Y(1856), 30 * u, 0, TAU); ctx.stroke(); line(ctx, X(526), Y(1856), X(554), Y(1856)); line(ctx, X(540), Y(1842), X(540), Y(1870));
}

function drawCustom(ctx, W, H, c, color, lw) {
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash([]);
  ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = lw * 1.5;
  if (c.thirds) { for (let i = 1; i < 3; i++) { line(ctx, (W * i) / 3, 0, (W * i) / 3, H); line(ctx, 0, (H * i) / 3, W, (H * i) / 3); } }
  if (c.golden) { const g = 0.381966; [g, 1 - g].forEach((f) => { line(ctx, W * f, 0, W * f, H); line(ctx, 0, H * f, W, H * f); }); }
  if (c.grid) { for (let i = 1; i < c.cols; i++) line(ctx, (W * i) / c.cols, 0, (W * i) / c.cols, H); for (let i = 1; i < c.rows; i++) line(ctx, 0, (H * i) / c.rows, W, (H * i) / c.rows); }
  if (c.diagonals) { line(ctx, 0, 0, W, H); line(ctx, W, 0, 0, H); }
  if (c.center) { line(ctx, W / 2, 0, W / 2, H); line(ctx, 0, H / 2, W, H / 2); ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.03, 0, TAU); ctx.stroke(); }
  if (c.margins) { const m = Math.min(W, H) * (c.marginPct / 100); ctx.setLineDash([lw * 5, lw * 4]); ctx.strokeRect(m, m, W - m * 2, H - m * 2); ctx.setLineDash([]); }
  if (c.titleSafe) { ctx.setLineDash([lw * 5, lw * 4]); ctx.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9); ctx.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8); ctx.setLineDash([]); }
  ctx.shadowBlur = 0;
}

/** Draw a complete guide. The canvas is cleared first (transparent). */
export function drawGuide(ctx, W, H, cfg) {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  const lw = Math.max(1.5, Math.min(W, H) / 540);
  const P = PLATFORMS[cfg.platform] || PLATFORMS.none;

  if (cfg.platform !== "none") {
    const r = region(W, H, P.crop || 9 / 16), u = r.w / 1080;
    // outside the platform's frame
    if (r.w < W - 1 || r.h < H - 1) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, 0, r.x, H); ctx.fillRect(r.x + r.w, 0, W - r.x - r.w, H);
      ctx.fillRect(r.x, 0, r.w, r.y); ctx.fillRect(r.x, r.y + r.h, r.w, H - r.y - r.h);
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = lw; ctx.strokeRect(r.x, r.y, r.w, r.h);
      label(ctx, `${P.label} ${P.ratio}`, r.x + 14 * u, r.y + 30 * u, 24 * u, "#fff");
    }
    if (P.safe) {
      const s = P.safe, sx = r.x + s.left * u, sy = r.y + s.top * u, sw = r.w - (s.left + s.right) * u, sh = r.h - (s.top + s.bottom) * u;
      if (cfg.shade) {
        ctx.fillStyle = "rgba(255,40,60,0.16)";
        ctx.fillRect(r.x, r.y, r.w, s.top * u); ctx.fillRect(r.x, sy + sh, r.w, s.bottom * u);
        ctx.fillRect(r.x, sy, s.left * u, sh); ctx.fillRect(sx + sw, sy, s.right * u, sh);
      }
      if (cfg.showUI) { ctx.save(); (cfg.platform === "tiktok" ? drawTikTok : cfg.platform === "shorts" ? drawShorts : drawReels)(ctx, r, u); ctx.restore(); }
      ctx.strokeStyle = cfg.safeColor || "#FFD400"; ctx.lineWidth = lw * 1.4; ctx.setLineDash([lw * 7, lw * 5]);
      ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = lw * 2;
      ctx.strokeRect(sx, sy, sw, sh); ctx.setLineDash([]); ctx.shadowBlur = 0;
      label(ctx, "SAFE ZONE", sx + 12 * u, sy + 24 * u, 22 * u, cfg.safeColor || "#FFD400", "left", 700);
    }
  }
  if (cfg.platform === "none" || cfg.includeCustom) drawCustom(ctx, W, H, cfg.custom, cfg.color || "#3DDCFF", lw);
  ctx.restore();
}

export function guideName(cfg, W, H) {
  const P = PLATFORMS[cfg.platform] || PLATFORMS.none;
  const parts = [];
  if (cfg.platform !== "none") parts.push(P.label);
  if (cfg.platform === "none" || cfg.includeCustom) {
    const c = cfg.custom, on = [];
    if (c.thirds) on.push("Thirds"); if (c.center) on.push("Center"); if (c.golden) on.push("Golden"); if (c.diagonals) on.push("Diagonals");
    if (c.margins) on.push("Margins"); if (c.titleSafe) on.push("Title Safe"); if (c.grid) on.push(`Grid ${c.cols}x${c.rows}`);
    parts.push(on.length ? on.join(" ") : "Custom");
  }
  return `SUN Guide - ${parts.join(" + ")} ${W}x${H}`;
}
