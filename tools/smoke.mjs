#!/usr/bin/env node
/* Prueba de humo real: abre cada página en Chrome headless (CDP),
   captura errores de consola/excepciones, ejecuta acciones y guarda
   capturas en docs/screenshots/.
   Uso: node tools/smoke.mjs [--no-shots]
*/
"use strict";

import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.argv.includes("--no-shots") ? null : path.join(ROOT, "docs", "screenshots");
const PORT = 8123;
const CDP_PORT = 9333;

const CHROME = [
  path.join(process.env.ProgramFiles || "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
  path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
  path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => p && fs.existsSync(p));

if (!CHROME) {
  console.error("✗ No se encontró Chrome ni Edge");
  process.exit(1);
}

/* ---------- Servidor estático ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let file = path.join(ROOT, url === "/" ? "index.html" : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let chrome = null;

/* ---------- CDP mínimo ---------- */
class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) {
        for (const l of this.listeners) l(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(fn) { this.listeners.push(fn); }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description || ""));
    return r.result.value;
  }
}

async function main() {
  await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "mj-chrome-"));
  const child = spawn(CHROME, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--hide-scrollbars", "--mute-audio",
    "--window-size=1280,900", `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userData}`, "about:blank",
  ], { stdio: "ignore" });
  chrome = child;

  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (_) {}
    await sleep(250);
  }
  if (!ready) { console.error("✗ Chrome no arrancó"); child.kill(); server.close(); process.exit(1); }

  const results = [];
  const errors = [];

  async function openPage(url) {
    const t = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
    const cdp = new CDP(ws);
    cdp.on((msg) => {
      if (msg.method === "Runtime.exceptionThrown") {
        errors.push(`${path.basename(url)}: excepción → ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
      }
      if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type)) {
        const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(" ");
        errors.push(`${path.basename(url)}: console.${msg.params.type} → ${text}`);
      }
      if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
        errors.push(`${path.basename(url)}: log → ${msg.params.entry.text}`);
      }
    });
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.navigate", { url });
    await sleep(900);
    return { cdp, close: async () => { await fetch(`http://127.0.0.1:${CDP_PORT}/json/close/${t.id}`); ws.close(); } };
  }

  async function shot(cdp, name) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from(data, "base64"));
  }

  const base = `http://127.0.0.1:${PORT}/`;

  // ---- Inicio ----
  {
    const { cdp, close } = await openPage(base);
    const cards = await cdp.eval("document.querySelectorAll('.game-card').length");
    const title = await cdp.eval("document.title");
    results.push([`Inicio`, `${cards} juegos listados`, cards === 3]);
    await shot(cdp, "00-inicio");
    await close();
    void title;
  }

  // ---- Adivina ----
  {
    const { cdp, close } = await openPage(base + "games/adivina.html");
    const hasInput = await cdp.eval("!!document.querySelector('#guessInput')");
    // Enviar 3 intentos
    for (const n of [1, 2, 3]) {
      await cdp.eval(`(() => { const i = document.querySelector('#guessInput'); i.value = '${n}'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#guessBtn').click(); })()`);
      await sleep(200);
    }
    const chips = await cdp.eval("document.querySelectorAll('.chip').length");
    const rangeW = await cdp.eval("getComputedStyle(document.querySelector('.range-fill')).width");
    results.push([`Adivina`, `input=${hasInput} intentos=${chips} rango=${rangeW}`, hasInput && chips === 3]);
    await shot(cdp, "01-adivina");
    await close();
  }

  // ---- Memoria ----
  {
    const { cdp, close } = await openPage(base + "games/memoria.html");
    const n = await cdp.eval("document.querySelectorAll('.mcard').length");
    const before = await cdp.eval("document.querySelector('#statMoves').textContent");
    await cdp.eval("document.querySelectorAll('.mcard')[0].click()");
    await sleep(120);
    await cdp.eval("document.querySelectorAll('.mcard')[1].click()");
    await sleep(1000);
    const after = await cdp.eval("document.querySelector('#statMoves').textContent");
    const flipped = await cdp.eval("document.querySelectorAll('.mcard.flipped, .mcard.matched').length");
    results.push([`Memoria`, `${n} cartas, intentos ${before}→${after}, visibles=${flipped}`, n === 16 && after === "1"]);
    await shot(cdp, "02-memoria");
    await close();
  }

  // ---- Bloques ----
  {
    const { cdp, close } = await openPage(base + "games/bloques.html");
    const hasCanvas = await cdp.eval("!!document.querySelector('#world')");
    const before = await cdp.eval("document.querySelector('#statBlocks').textContent");
    const rect = await cdp.eval("(() => { const r = document.querySelector('#world').getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height}; })()");
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx, y: cy, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx, y: cy, button: "left", clickCount: 1 });
    await sleep(300);
    const after = await cdp.eval("document.querySelector('#statBlocks').textContent");
    const palette = await cdp.eval("document.querySelectorAll('.swatch').length");
    const actions = await cdp.eval("document.querySelector('#statActions').textContent");
    results.push([`Bloques`, `canvas=${hasCanvas} bloques ${before}→${after} acciones=${actions} materiales=${palette}`, hasCanvas && Number(after) > Number(before) && palette === 9]);
    await shot(cdp, "03-bloques");
    await close();
  }

  // ---- Reiniciar récords (hub) ----
  {
    const { cdp, close } = await openPage(base);
    const hasBtn = await cdp.eval("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Reiniciar'))");
    results.push([`Hub`, `botón reiniciar récords=${hasBtn}`, hasBtn]);
    await close();
  }

  // ---- Vista móvil (390×844): sin desbordes horizontales ----
  for (const page of ["", "games/adivina.html", "games/memoria.html", "games/bloques.html"]) {
    const { cdp, close } = await openPage(base + page);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(400);
    const info = await cdp.eval(`(() => {
      const de = document.documentElement;
      const over = [...document.querySelectorAll('body *')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.right > window.innerWidth + 1.5 || r.left < -1.5);
      }).slice(0, 4).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : ''));
      return { scroll: de.scrollWidth, inner: window.innerWidth, over };
    })()`);
    const ok = info.scroll <= info.inner + 1 && info.over.length === 0;
    results.push([`Móvil ${page ? path.basename(page) : "inicio"}`, `ancho ${info.scroll}/${info.inner}${info.over.length ? " → " + info.over.join(", ") : ""}`, ok]);
    await close();
  }

  // ---- Rendimiento: FPS del canvas de bloques al arrastrar ----
  {
    const { cdp, close } = await openPage(base + "games/bloques.html");
    const fps = await cdp.eval(`new Promise((resolve) => {
      const c = document.querySelector('#world');
      const r = c.getBoundingClientRect();
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
      let frames = 0; const t0 = performance.now();
      const tick = () => { frames++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else resolve(Math.round(frames / ((performance.now() - t0) / 1000))); };
      requestAnimationFrame(tick);
      let i = 0;
      const id = setInterval(() => {
        i++;
        c.dispatchEvent(new PointerEvent('pointermove', { clientX: cx + (i % 20) - 10, clientY: cy + (i % 15) - 7, bubbles: true, pointerId: 1 }));
        if (i > 40) clearInterval(id);
      }, 16);
    })`);
    results.push([`Rendimiento`, `~${fps} FPS arrastrando el mundo`, fps >= 50]);
    await close();
  }

  chrome.kill();
  server.close();
  try { fs.rmSync(userData, { recursive: true, force: true }); } catch (_) {}

  console.log("\n=== Prueba de humo ===");
  let failed = 0;
  for (const [page, detail, ok] of results) {
    console.log(`${ok ? "✓" : "✗"} ${page.padEnd(10)} ${detail}`);
    if (!ok) failed++;
  }
  if (errors.length) {
    console.log("\n--- Errores de ejecución ---");
    for (const e of [...new Set(errors)]) console.log("  ! " + e);
    failed += errors.length;
  } else {
    console.log("\n✓ Sin errores de consola ni excepciones");
  }
  if (SHOTS) console.log(`\nCapturas en docs/screenshots/`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); chrome?.kill?.(); server.close(); process.exit(1); });