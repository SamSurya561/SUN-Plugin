#!/usr/bin/env node
"use strict";
/**
 * Download the bundled font library from the Google Fonts repository
 * (github.com/google/fonts). Every family here is under the SIL Open Font
 * License or Apache 2.0, so it can ship inside SUN and be installed on
 * any machine. Each family's licence file is saved next to it.
 *
 *   node tools/fetch-fonts.js           download missing files
 *   node tools/fetch-fonts.js --force   download everything again
 *
 * Writes assets/fonts/<dir>/<file>.ttf and assets/fonts/fonts.json, the
 * manifest the panel reads to register the fonts and show them by category.
 */

const fs = require("fs");
const path = require("path");
const https = require("https");

const OUT = path.resolve(__dirname, "..", "assets", "fonts");
const RAW = "https://raw.githubusercontent.com/google/fonts/main/";

/* family, category, repo dir, files: [file, weight ("400" or "100 900"), style] */
const R = (file, weight = "400", style = "normal") => [file, weight, style];
const F = (family, cat, dir, files, lic = "ofl") => ({ family, cat, dir, lic, files });

const CATALOGUE = [
  /* ── Script & handwriting ── */
  F("Great Vibes", "Script", "greatvibes", [R("GreatVibes-Regular.ttf")]),
  F("Allura", "Script", "allura", [R("Allura-Regular.ttf")]),
  F("Alex Brush", "Script", "alexbrush", [R("AlexBrush-Regular.ttf")]),
  F("Parisienne", "Script", "parisienne", [R("Parisienne-Regular.ttf")]),
  F("Pinyon Script", "Script", "pinyonscript", [R("PinyonScript-Regular.ttf")]),
  F("Sacramento", "Script", "sacramento", [R("Sacramento-Regular.ttf")]),
  F("Dancing Script", "Script", "dancingscript", [R("DancingScript[wght].ttf", "400 700")]),
  F("Pacifico", "Script", "pacifico", [R("Pacifico-Regular.ttf")]),
  F("Satisfy", "Script", "satisfy", [R("Satisfy-Regular.ttf")], "apache"),
  F("Yellowtail", "Script", "yellowtail", [R("Yellowtail-Regular.ttf")], "apache"),
  F("Mrs Saint Delafield", "Script", "mrssaintdelafield", [R("MrsSaintDelafield-Regular.ttf")]),
  F("Monsieur La Doulaise", "Script", "monsieurladoulaise", [R("MonsieurLaDoulaise-Regular.ttf")]),
  F("Italianno", "Script", "italianno", [R("Italianno-Regular.ttf")]),
  F("Kaushan Script", "Script", "kaushanscript", [R("KaushanScript-Regular.ttf")]),
  F("Caveat", "Script", "caveat", [R("Caveat[wght].ttf", "400 700")]),
  F("Birthstone", "Script", "birthstone", [R("Birthstone-Regular.ttf")]),
  F("Ephesis", "Script", "ephesis", [R("Ephesis-Regular.ttf")]),
  F("Imperial Script", "Script", "imperialscript", [R("ImperialScript-Regular.ttf")]),
  F("Corinthia", "Script", "corinthia", [R("Corinthia-Regular.ttf"), R("Corinthia-Bold.ttf", "700")]),
  F("Water Brush", "Script", "waterbrush", [R("WaterBrush-Regular.ttf")]),
  F("Herr Von Muellerhoff", "Script", "herrvonmuellerhoff", [R("HerrVonMuellerhoff-Regular.ttf")]),
  F("Allison", "Script", "allison", [R("Allison-Regular.ttf")]),
  F("Cookie", "Script", "cookie", [R("Cookie-Regular.ttf")]),
  F("Rouge Script", "Script", "rougescript", [R("RougeScript-Regular.ttf")]),
  F("Tangerine", "Script", "tangerine", [R("Tangerine-Regular.ttf"), R("Tangerine-Bold.ttf", "700")]),
  F("Bonheur Royale", "Script", "bonheurroyale", [R("BonheurRoyale-Regular.ttf")]),
  F("Luxurious Script", "Script", "luxuriousscript", [R("LuxuriousScript-Regular.ttf")]),
  F("Lavishly Yours", "Script", "lavishlyyours", [R("LavishlyYours-Regular.ttf")]),
  F("Meddon", "Script", "meddon", [R("Meddon.ttf")]),
  F("Qwigley", "Script", "qwigley", [R("Qwigley-Regular.ttf")]),

  /* ── Serif & editorial ── */
  F("Playfair Display", "Serif", "playfairdisplay", [R("PlayfairDisplay[wght].ttf", "400 900"), R("PlayfairDisplay-Italic[wght].ttf", "400 900", "italic")]),
  F("Cormorant Garamond", "Serif", "cormorantgaramond", [R("CormorantGaramond[wght].ttf", "300 700"), R("CormorantGaramond-Italic[wght].ttf", "300 700", "italic")]),
  F("DM Serif Display", "Serif", "dmserifdisplay", [R("DMSerifDisplay-Regular.ttf"), R("DMSerifDisplay-Italic.ttf", "400", "italic")]),
  F("Bodoni Moda", "Serif", "bodonimoda", [R("BodoniModa[opsz,wght].ttf", "400 900"), R("BodoniModa-Italic[opsz,wght].ttf", "400 900", "italic")]),
  F("Cinzel", "Serif", "cinzel", [R("Cinzel[wght].ttf", "400 900")]),
  F("Prata", "Serif", "prata", [R("Prata-Regular.ttf")]),
  F("Libre Caslon Display", "Serif", "librecaslondisplay", [R("LibreCaslonDisplay-Regular.ttf")]),
  F("Italiana", "Serif", "italiana", [R("Italiana-Regular.ttf")]),
  F("Marcellus", "Serif", "marcellus", [R("Marcellus-Regular.ttf")]),
  F("Gilda Display", "Serif", "gildadisplay", [R("GildaDisplay-Regular.ttf")]),
  F("Fraunces", "Serif", "fraunces", [R("Fraunces[SOFT,WONK,opsz,wght].ttf", "100 900"), R("Fraunces-Italic[SOFT,WONK,opsz,wght].ttf", "100 900", "italic")]),
  F("Instrument Serif", "Serif", "instrumentserif", [R("InstrumentSerif-Regular.ttf"), R("InstrumentSerif-Italic.ttf", "400", "italic")]),
  F("Young Serif", "Serif", "youngserif", [R("YoungSerif-Regular.ttf")]),
  F("Abril Fatface", "Serif", "abrilfatface", [R("AbrilFatface-Regular.ttf")]),

  /* ── Modern sans ── */
  F("Inter", "Sans", "inter", [R("Inter[opsz,wght].ttf", "100 900"), R("Inter-Italic[opsz,wght].ttf", "100 900", "italic")]),
  F("Manrope", "Sans", "manrope", [R("Manrope[wght].ttf", "200 800")]),
  F("Syne", "Sans", "syne", [R("Syne[wght].ttf", "400 800")]),
  F("Outfit", "Sans", "outfit", [R("Outfit[wght].ttf", "100 900")]),
  F("Plus Jakarta Sans", "Sans", "plusjakartasans", [R("PlusJakartaSans[wght].ttf", "200 800"), R("PlusJakartaSans-Italic[wght].ttf", "200 800", "italic")]),
  F("Space Grotesk", "Sans", "spacegrotesk", [R("SpaceGrotesk[wght].ttf", "300 700")]),
  F("Sora", "Sans", "sora", [R("Sora[wght].ttf", "100 800")]),
  F("Montserrat", "Sans", "montserrat", [R("Montserrat[wght].ttf", "100 900"), R("Montserrat-Italic[wght].ttf", "100 900", "italic")]),
  F("Poppins", "Sans", "poppins", [R("Poppins-Light.ttf", "300"), R("Poppins-Regular.ttf"), R("Poppins-Medium.ttf", "500"), R("Poppins-SemiBold.ttf", "600"), R("Poppins-Bold.ttf", "700"), R("Poppins-ExtraBold.ttf", "800"), R("Poppins-Black.ttf", "900"), R("Poppins-BoldItalic.ttf", "700", "italic"), R("Poppins-BlackItalic.ttf", "900", "italic")]),
  F("Raleway", "Sans", "raleway", [R("Raleway[wght].ttf", "100 900"), R("Raleway-Italic[wght].ttf", "100 900", "italic")]),
  F("Josefin Sans", "Sans", "josefinsans", [R("JosefinSans[wght].ttf", "100 700"), R("JosefinSans-Italic[wght].ttf", "100 700", "italic")]),
  F("Urbanist", "Sans", "urbanist", [R("Urbanist[wght].ttf", "100 900"), R("Urbanist-Italic[wght].ttf", "100 900", "italic")]),
  F("Unbounded", "Sans", "unbounded", [R("Unbounded[wght].ttf", "200 900")]),
  F("Archivo", "Sans", "archivo", [R("Archivo[wdth,wght].ttf", "100 900"), R("Archivo-Italic[wdth,wght].ttf", "100 900", "italic")]),
  F("DM Sans", "Sans", "dmsans", [R("DMSans[opsz,wght].ttf", "100 1000"), R("DMSans-Italic[opsz,wght].ttf", "100 1000", "italic")]),
  F("Figtree", "Sans", "figtree", [R("Figtree[wght].ttf", "300 900"), R("Figtree-Italic[wght].ttf", "300 900", "italic")]),

  /* ── Bold display ── */
  F("Bebas Neue", "Display", "bebasneue", [R("BebasNeue-Regular.ttf")]),
  F("Anton", "Display", "anton", [R("Anton-Regular.ttf")]),
  F("Oswald", "Display", "oswald", [R("Oswald[wght].ttf", "200 700")]),
  F("Archivo Black", "Display", "archivoblack", [R("ArchivoBlack-Regular.ttf")]),
  F("Big Shoulders Display", "Display", "bigshouldersdisplay", [R("BigShouldersDisplay[wght].ttf", "100 900")]),
  F("League Gothic", "Display", "leaguegothic", [R("LeagueGothic[wdth].ttf")]),
  F("Alfa Slab One", "Display", "alfaslabone", [R("AlfaSlabOne-Regular.ttf")]),
  F("Bricolage Grotesque", "Display", "bricolagegrotesque", [R("BricolageGrotesque[opsz,wdth,wght].ttf", "200 800")]),
  F("Righteous", "Display", "righteous", [R("Righteous-Regular.ttf")]),
  F("Monoton", "Display", "monoton", [R("Monoton-Regular.ttf")]),
  F("Bungee", "Display", "bungee", [R("Bungee-Regular.ttf")]),
  F("Rubik Mono One", "Display", "rubikmonoone", [R("RubikMonoOne-Regular.ttf")]),
  F("Teko", "Display", "teko", [R("Teko[wght].ttf", "300 700")]),
  F("Barlow Condensed", "Display", "barlowcondensed", [R("BarlowCondensed-Medium.ttf", "500"), R("BarlowCondensed-SemiBold.ttf", "600"), R("BarlowCondensed-Bold.ttf", "700"), R("BarlowCondensed-ExtraBold.ttf", "800"), R("BarlowCondensed-Black.ttf", "900")]),
  F("Six Caps", "Display", "sixcaps", [R("SixCaps.ttf")]),
  F("Michroma", "Display", "michroma", [R("Michroma-Regular.ttf")]),
  F("Orbitron", "Display", "orbitron", [R("Orbitron[wght].ttf", "400 900")]),
  F("Audiowide", "Display", "audiowide", [R("Audiowide-Regular.ttf")]),
  F("Russo One", "Display", "russoone", [R("RussoOne-Regular.ttf")]),
  F("Lobster Two", "Display", "lobstertwo", [R("LobsterTwo-Regular.ttf"), R("LobsterTwo-Bold.ttf", "700"), R("LobsterTwo-Italic.ttf", "400", "italic"), R("LobsterTwo-BoldItalic.ttf", "700", "italic")]),
];

function get(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "sun-plugin-font-fetch" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).toString(), redirects - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`${res.statusCode} ${url}`)); }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    }).on("error", reject);
  });
}

async function main() {
  const force = process.argv.includes("--force");
  fs.mkdirSync(OUT, { recursive: true });
  const manifest = { source: "https://github.com/google/fonts", families: [] };
  let fetched = 0, bytes = 0;

  for (const fam of CATALOGUE) {
    const dir = path.join(OUT, fam.dir);
    fs.mkdirSync(dir, { recursive: true });
    const base = `${RAW}${fam.lic}/${fam.dir}/`;
    for (const [file] of fam.files) {
      const dest = path.join(dir, file);
      if (!force && fs.existsSync(dest)) continue;
      const buf = await get(base + encodeURIComponent(file).replace(/%5B/g, "[").replace(/%5D/g, "]").replace(/%2C/g, ","));
      fs.writeFileSync(dest, buf);
      fetched++; bytes += buf.length;
      process.stdout.write(`  ${fam.family}: ${file}\n`);
    }
    const licName = fam.lic === "apache" ? "LICENSE.txt" : "OFL.txt";
    const licDest = path.join(dir, licName);
    if (force || !fs.existsSync(licDest)) fs.writeFileSync(licDest, await get(base + licName));

    manifest.families.push({
      family: fam.family,
      cat: fam.cat,
      license: fam.lic === "apache" ? "Apache-2.0" : "OFL-1.1",
      files: fam.files.map(([file, weight, style]) => ({ file: `${fam.dir}/${file}`, weight, style })),
    });
  }

  fs.writeFileSync(path.join(OUT, "fonts.json"), JSON.stringify(manifest, null, 1) + "\n");
  console.log(`\n✓ ${manifest.families.length} families in assets/fonts (${fetched} files downloaded, ${(bytes / 1048576).toFixed(1)} MB)`);
}

main().catch((e) => { console.error("Font download failed:", e.message); process.exit(1); });
