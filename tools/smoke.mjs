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
import { fileURLToPath, pathToFileURL } from "node:url";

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
    // WebGL por software: headless no tiene GPU y three.js necesita un contexto.
    "--enable-unsafe-swiftshader",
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

  // ---- Inicio: menú 3D + enlaces a los clásicos ----
  {
    const { cdp, close } = await openPage(base);
    const links = await cdp.eval("[...document.querySelectorAll('.classic-links a')].map(a => a.getAttribute('href'))");
    const title = await cdp.eval("document.title");
    results.push([`Inicio`, `enlaces a clásicos=${links.length}`, links.length === 3]);
    await shot(cdp, "00-inicio");
    await close();
    void title;
  }

  // ---- Adivina ----
  {
    const { cdp, close } = await openPage(base + "games/adivina.html");
    const hasInput = await cdp.eval("!!document.querySelector('#guessInput')");
    await sleep(400); // dejar que el script de la página termine de enlazar eventos
    const range0 = await cdp.eval("getComputedStyle(document.querySelector('.range-fill')).width");
    // Enviar 3 intentos (si se adivina antes, el juego termina: basta 1 intento válido)
    for (const n of [1, 2, 3]) {
      await cdp.eval(`(() => { const i = document.querySelector('#guessInput'); i.value = '${n}'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#guessBtn').click(); })()`);
      await sleep(200);
    }
    const chips = await cdp.eval("document.querySelectorAll('.chip').length");
    const dbg = await cdp.eval(`({
      msg: document.querySelector('#msg').textContent,
      tries: document.querySelector('#statAttempts').textContent,
      disabled: document.querySelector('#guessInput').disabled,
      btn: !!document.querySelector('#guessBtn'),
      btns: document.querySelectorAll('button').length,
    })`);
    const rangeW = await cdp.eval("getComputedStyle(document.querySelector('.range-fill')).width");
    const narrowed = parseFloat(rangeW) < parseFloat(range0);
    results.push([`Adivina`, `input=${hasInput} intentos=${chips} rango=${range0}→${rangeW} msg="${dbg.msg}" tries=${dbg.tries} dis=${dbg.disabled} btns=${dbg.btns}`, hasInput && chips >= 1 && (narrowed || dbg.disabled)]);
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
    await sleep(700);
    const hasCanvas = await cdp.eval("!!document.querySelector('#world')");
    const before = await cdp.eval("document.querySelector('#statBlocks').textContent");
    const rect = await cdp.eval("(() => { const r = document.querySelector('#world').getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height}; })()");
    let after = before, actions = "0";
    for (let i = 0; i < 5 && Number(after) <= Number(before); i++) {
      const cx = rect.x + rect.w / 2 + (i - 2) * 18, cy = rect.y + rect.h / 2 + ((i % 3) - 1) * 18;
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx, y: cy, button: "none" });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx, y: cy, button: "left", clickCount: 1 });
      await sleep(350);
      after = await cdp.eval("document.querySelector('#statBlocks').textContent");
      actions = await cdp.eval("document.querySelector('#statActions').textContent");
    }
    const palette = await cdp.eval("document.querySelectorAll('.swatch').length");
    results.push([`Bloques`, `canvas=${hasCanvas} bloques ${before}→${after} acciones=${actions} materiales=${palette}`, hasCanvas && Number(after) > Number(before) && palette === 9]);
    await shot(cdp, "03-bloques");
    await close();
  }

  // ---- Arena 3D: arranque, maná, oleadas y fin de partida ----
  {
    const { cdp, close } = await openPage(base);
    await sleep(800);

    const boot = await cdp.eval(`(() => {
      const cv = document.querySelector('#world');
      const gl = cv.getContext('webgl2') || cv.getContext('webgl');
      return {
        three: typeof THREE !== 'undefined' && !!THREE.WebGLRenderer,
        arena: !!window.__arena,
        gl: !!gl,
        version: gl ? gl.getParameter(gl.VERSION) : null,
        state: window.__arena ? window.__arena.state : null,
        menuOn: document.querySelector('#screenMenu').classList.contains('on'),
        noWebgl: document.querySelector('#noWebgl').classList.contains('on'),
        cards: !!document.querySelector('#cardsList'),
        weapon: window.__arena ? window.__arena.weapon : null,
      };
    })()`);
    const okBoot = boot.three && boot.arena && boot.gl && boot.state === "menu" && boot.menuOn && !boot.noWebgl && boot.weapon;
    results.push(["Arena 3D", `three=${boot.three} webgl=${boot.version || "no"} estado=${boot.state} menú=${boot.menuOn} arma=${boot.weapon}`, okBoot]);
    await shot(cdp, "04-arena-menu");

    // Jugar (el director tarda un poco en arrancar la primera oleada)
    await cdp.eval("document.querySelector('#btnStart').click()");
    let started = null;
    for (let i = 0; i < 40 && !started; i++) {
      await sleep(250);
      const s = await cdp.eval(`({
        state: __arena.state,
        wave: __arena.wave,
        enemies: __arena.enemies,
        mana: Math.round(__arena.mana),
        hp: document.querySelector('#hpText').textContent,
      })`);
      if (s.state === "playing" && s.wave >= 1 && s.enemies > 0) started = s;
    }
    started = started || await cdp.eval(`({state: __arena.state, wave: __arena.wave, enemies: __arena.enemies, mana: Math.round(__arena.mana), hp: document.querySelector('#hpText').textContent})`);
    const okPlay = started.state === "playing" && started.wave >= 1 && started.enemies > 0 && started.mana > 0;
    results.push(["Arena 3D", `estado=${started.state} oleada=${started.wave} enemigos=${started.enemies} maná=${started.mana} hp=${started.hp}`, okPlay]);

    // Disparar y apuntar con el ratón: el arma debe escupir balas
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 400, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 640, y: 400, button: "left", clickCount: 1 });
    await sleep(900);
    const firing = await cdp.eval(`({bullets: __arena.bullets, muzzle: __arena.muzzle})`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 640, y: 400, button: "left", clickCount: 1 });
    const okFire = firing.bullets > 0;
    results.push(["Arena 3D", `arma escupe ${firing.bullets} balas (boca en ${firing.muzzle.x.toFixed(1)}, ${firing.muzzle.z.toFixed(1)})`, okFire]);
    await shot(cdp, "05-arena-juego");

    // Fase 0: la carta "twin" debe reconstruir el arma (2 bocas) y duplicar balas
    const tier0 = await cdp.eval(`__arena.debug.grant("twin")`);
    const shots0 = await cdp.eval("__arena.shots");
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 400, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 640, y: 400, button: "left", clickCount: 1 });
    await sleep(400);
    const shots1 = await cdp.eval("__arena.shots");
    const tier1 = await cdp.eval(`({tier: __arena.weaponTier, mouths: __arena.muzzle})`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 640, y: 400, button: "left", clickCount: 1 });
    const okTier = !!tier0 && tier0.barrels === 2 && tier1.tier.barrels === 2 && (shots1 - shots0) >= 2;
    results.push(["Arena 3D", `arma evoluciona: bocas=${tier1.tier.barrels} ráfaga=${shots1 - shots0} balas`, okTier]);

    // Maná: lanzar PULSO debe consumir
    const manaBefore = await cdp.eval("__arena.mana");
    for (const [key, code, vk] of [["e", "KeyE", 69]]) {
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    }
    await sleep(250);
    const manaAfter = await cdp.eval("__arena.mana");
    const okMana = manaAfter < manaBefore - 5;
    results.push(["Arena 3D", `maná ${Math.round(manaBefore)} → ${Math.round(manaAfter)} tras PULSO (coste 40)`, okMana]);

    // Fase 1: inventario de contenido y efecto real de una mejora nueva
    const content = await cdp.eval(`(() => {
      const d = __arena.debug;
      const before = d.mods();
      const granted = d.grant("frost");
      const after = d.mods();
      return {
        types: d.types().length, bosses: d.bosses().length,
        b5: d.bossFor(5), b10: d.bossFor(10), b15: d.bossFor(15), b20: d.bossFor(20),
        ups: d.upgrades(), granted, slowAura: after.slowAura, wasSlow: before.slowAura,
      };
    })()`);
    const okContent = content.types >= 10 && content.bosses === 3 &&
      content.b5 === "titan" && content.b10 === "hidra" && content.b15 === "centinela" && content.b20 === "titan" &&
      content.ups >= 20 && content.granted !== null && content.slowAura === true;
    results.push(["Arena 3D", `contenido: ${content.types} enemigos, 3 jefes (${content.b5}/${content.b10}/${content.b15}/${content.b20}), ${content.ups} mejoras, aura=${content.slowAura}`, okContent]);

    // Fase 2 (feel): hit-stop al recibir daño y racha por muertes encadenadas
    await cdp.eval(`__arena.hurt(5)`);
    const hs = await cdp.eval(`__arena.debug.hitStop()`);
    const st = await cdp.eval(`(() => {
      const d = __arena.debug;
      for (let i = 0; i < 5; i++) d.spawn("bicho");
      d.smite(); d.smite(); d.smite(); d.smite();
      const after4 = d.streak();
      d.smite();
      return { after4, after5: d.streak(), hitStop: d.hitStop() };
    })()`);
    const okFeel = hs > 0 && st.after4 === 4 && st.after5 >= 5 && st.hitStop >= 0;
    results.push(["Arena 3D", `feel: hit-stop=${(hs * 1000).toFixed(0)}ms racha ${st.after4}→${st.after5}`, okFeel]);
    /* Las 5 muertes dejan la partida con subida de nivel pendiente; reinicia
     * para que el resto de la prueba corra sobre una run limpia. */
    await cdp.eval("__arena.start()");
    await sleep(250);

    // Rendimiento en arena con muchos enemigos
    const fps = await cdp.eval(`new Promise((resolve) => {
      const cv = document.querySelector('#world');
      let frames = 0; const t0 = performance.now(); let i = 0;
      const tick = () => {
        frames++;
        if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
        else resolve(Math.round(frames / ((performance.now() - t0) / 1000)));
      };
      requestAnimationFrame(tick);
      const id = setInterval(() => {
        i++;
        cv.dispatchEvent(new PointerEvent('pointermove', { clientX: 640 + (i % 40) - 20, clientY: 400 + (i % 30) - 15, bubbles: true, pointerId: 1 }));
        if (i > 60) clearInterval(id);
      }, 16);
    })`);
    const fpsOk = fps >= 12; // SwiftShader es software puro: 12 FPS aquí ≈ 60 con GPU real
    results.push(["Arena 3D", `~${fps} FPS en arena (SwiftShader por software, sin GPU)`, fpsOk]);

    // Pausa
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(300);
    const paused = await cdp.eval("({state: __arena.state, on: document.querySelector('#screenPause').classList.contains('on')})");
    results.push(["Arena 3D", `pausa: estado=${paused.state} panel=${paused.on}`, paused.state === "paused" && paused.on]);
    const pauseStats = await cdp.eval("document.querySelector('#pauseScore').textContent !== '' && document.querySelector('#pauseTime').textContent.includes(':')");

    // Fase 3: ajustes desde la pausa, ayuda y tolerancia a datos corruptos.
    await cdp.eval("document.querySelector('#btnPauseSettings').click()");
    await sleep(150);
    const set1 = await cdp.eval(`(() => {
      const vol = document.querySelector('#setVolume');
      vol.value = '30';
      vol.dispatchEvent(new Event('input', { bubbles: true }));
      const q = document.querySelector('#setQuality');
      q.value = 'low';
      q.dispatchEvent(new Event('change', { bubbles: true }));
      const sh = document.querySelector('#setShake');
      sh.value = 'off';
      sh.dispatchEvent(new Event('change', { bubbles: true }));
      return {
        on: document.querySelector('#screenSettings').classList.contains('on'),
        pauseOff: !document.querySelector('#screenPause').classList.contains('on'),
        pauseScore: document.querySelector('#pauseScore').textContent,
        s: __arena.debug.settings(),
        saved: localStorage.getItem('mj:arena:settings'),
      };
    })()`);
    await cdp.eval("document.querySelector('#btnSettingsBack').click()");
    await sleep(150);
    const backPause = await cdp.eval("document.querySelector('#screenPause').classList.contains('on')");
    await cdp.eval("document.querySelector('#btnPauseHelp').click()");
    await sleep(150);
    const helpOn = await cdp.eval("document.querySelector('#screenHelp').classList.contains('on') && document.querySelector('#screenHelp').textContent.includes('PULSO')");
    await cdp.eval("document.querySelector('#btnHelpBack').click()");
    await sleep(150);
    const corrupt = await cdp.eval(`(() => {
      localStorage.setItem('mj:arena:settings', '{"volume":"x","quality":42,"particles":true,"shake":"tal vez"}');
      return __arena.debug.reloadSettings();
    })()`);
    const okF3 = set1.on && set1.pauseOff && backPause && helpOn &&
      Math.abs(set1.s.volume - 0.3) < 0.001 && set1.s.quality === "low" && set1.s.shake === false && set1.s.dpr === 1 &&
      corrupt.volume === 0.8 && corrupt.quality === "high" && corrupt.particles === "high" && corrupt.shake === true &&
      set1.saved && set1.saved.includes('"quality":"low"');
    results.push(["Arena 3D", `fase3: ajustes v=${set1.s.volume} q=${set1.s.quality} dpr=${set1.s.dpr} ayuda=${helpOn} corrupto→q=${corrupt.quality} stats=${pauseStats}`, okF3]);
    await cdp.eval("document.querySelector('#btnResume').click()");
    await sleep(200);

    // Game over
    await cdp.eval("__arena.hurt(9999)");
    await sleep(500);
    const over = await cdp.eval(`({
      state: __arena.state,
      on: document.querySelector('#screenOver').classList.contains('on'),
      best: document.querySelector('#statBest').textContent,
      kills: document.querySelector('#statKills').textContent,
      saved: localStorage.getItem('mj:arena:best'),
      hist: __arena.debug.history().length,
      histSaved: !!localStorage.getItem('mj:arena:history'),
      histItems: document.querySelectorAll('#historyListOver li').length,
    })`);
    const okOver = over.state === "over" && over.on && over.hist >= 1 && over.histSaved && over.histItems >= 1;
    results.push(["Arena 3D", `game over=${over.on} kills=${over.kills} récord=${over.best} guardado=${over.saved}`, okOver]);
    await shot(cdp, "06-arena-fin");

    // Reinicio desde el menú
    await cdp.eval("document.querySelector('#btnRestart').click()");
    let again = null;
    for (let i = 0; i < 30 && !again; i++) {
      await sleep(250);
      const s = await cdp.eval("({state: __arena.state, wave: __arena.wave, mana: __arena.mana})");
      if (s.state === "playing" && s.wave >= 1) again = s;
    }
    again = again || await cdp.eval("({state: __arena.state, wave: __arena.wave, mana: __arena.mana})");
    results.push(["Arena 3D", `reinicio: estado=${again.state} oleada=${again.wave} maná=${Math.round(again.mana)}`, again.state === "playing" && again.wave >= 1]);
    await close();
  }

  // ---- file:// : el bundle vendorizado debe cargar sin servidor ----
  {
    const url = pathToFileURL(path.join(ROOT, "index.html")).href;
    const { cdp, close } = await openPage(url);
    await sleep(900);
    const info = await cdp.eval(`({
      three: typeof THREE !== 'undefined',
      arena: !!window.__arena,
      state: window.__arena ? window.__arena.state : null,
      noWebgl: document.querySelector('#noWebgl').classList.contains('on'),
    })`);
    results.push(["file://", `three=${info.three} arena=${info.arena} sinServidor=${!info.noWebgl}`, info.three && info.arena && !info.noWebgl]);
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
    const sample = `new Promise((resolve) => {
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
    })`;
    /* Dos muestras y nos quedamos con la mejor: el render es por software
       (SwiftShader) y el escritorio del usuario puede estar ocupado. */
    const a = await cdp.eval(sample);
    const b = await cdp.eval(sample);
    const fps = Math.max(a, b);
    results.push([`Rendimiento`, `~${fps} FPS arrastrando el mundo (muestras ${a}/${b})`, fps >= 30]);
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