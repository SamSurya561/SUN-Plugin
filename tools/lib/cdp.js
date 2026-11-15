"use strict";
/**
 * Minimal Chrome DevTools Protocol client.
 *
 * Used two ways:
 *   - launch()  starts a headless Chrome/Edge so the pack generator can draw
 *               with a real Canvas 2D implementation (no native npm modules).
 *   - attach()  connects to an already-running debug port, e.g. the CEP panel
 *               inside Premiere Pro (port from cep/.debug) for live testing.
 *
 * Needs Node 22+ for the built-in WebSocket client.
 */

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const BROWSERS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

function findBrowser() {
  if (process.env.SUN_CHROME && fs.existsSync(process.env.SUN_CHROME)) return process.env.SUN_CHROME;
  for (const p of BROWSERS) if (fs.existsSync(p)) return p;
  throw new Error("No Chrome or Edge found. Set SUN_CHROME to a Chromium executable.");
}

function getJSON(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    }).on("error", reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(port, pick) {
  let targets = null;
  for (let i = 0; i < 80; i++) {
    try {
      targets = await getJSON(`http://127.0.0.1:${port}/json/list`);
      if (targets && targets.length) break;
    } catch (e) { /* not up yet */ }
    await sleep(250);
  }
  if (!targets || !targets.length) throw new Error("No debug targets on port " + port);
  const target = (pick ? targets.find(pick) : null) || targets.find((t) => t.type === "page") || targets[0];

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("WebSocket failed")), { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const consoleLines = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === "Runtime.consoleAPICalled") {
      consoleLines.push(msg.params.type + ": " + msg.params.args.map((a) => a.value !== undefined ? a.value : a.description).join(" "));
    } else if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      consoleLines.push("exception: " + ((d.exception && d.exception.description) || d.text));
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send("Runtime.enable");

  /** Evaluate an expression in the page; promises are awaited; result returned by value. */
  async function evaluate(expression) {
    const res = await send("Runtime.evaluate", {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error("Page error: " + ((d.exception && d.exception.description) || d.text));
    }
    return res.result.value;
  }

  return { send, evaluate, target, consoleLines, close: () => ws.close() };
}

/** Start a headless browser and connect to its first page. */
async function launch({ width = 1280, height = 800 } = {}) {
  const exe = findBrowser();
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sun-cdp-"));
  const child = spawn(exe, [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
    "--disable-extensions", "--mute-audio", "--allow-file-access-from-files",
    "about:blank",
  ], { stdio: "ignore" });

  const session = await connect(port);
  const close = async () => {
    try { session.close(); } catch (e) { /* ignore */ }
    try { child.kill(); } catch (e) { /* ignore */ }
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* locked; temp dir */ }
  };
  return { ...session, close, port };
}

/** Connect to an existing debug port (e.g. the CEP panel). */
function attach(port, pick) {
  return connect(port, pick);
}

module.exports = { launch, attach, findBrowser, sleep };
