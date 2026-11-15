#!/usr/bin/env node
"use strict";
/**
 * Run JavaScript inside the SUN panel while Premiere Pro is open (developer tool).
 *
 *   node tools/ppro-eval.js "sunHost.status()"          panel JavaScript
 *   node tools/ppro-eval.js --jsx "sunPing()"           ExtendScript in Premiere
 *   node tools/ppro-eval.js --file script.js            panel JavaScript from a file
 *
 * Connects to the CEP debug port declared in cep/.debug (8088).
 */
const fs = require("fs");
const cdp = require("./lib/cdp.js");

(async () => {
  const a = process.argv.slice(2);
  let code;
  if (a[0] === "--jsx") code = `new Promise(function (r) { new CSInterface().evalScript(${JSON.stringify(a[1])}, r); })`;
  else if (a[0] === "--file") code = fs.readFileSync(a[1], "utf8");
  else code = a[0];
  const page = await cdp.attach(8088);
  try {
    const out = await page.evaluate(`(async () => { const v = await (${code}); return typeof v === "string" ? v : JSON.stringify(v, null, 1); })()`);
    console.log(out);
  } finally { page.close(); }
})().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
