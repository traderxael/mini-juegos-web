#!/usr/bin/env node
/* Comprobación ligera sin dependencias:
   - Los archivos referenciados (css/js) existen.
   - El JavaScript se analiza sintácticamente (new Function).
   Uso: node tools/check.js
*/
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const errors = [];
const pages = ["index.html", "games/adivina.html", "games/bloques.html", "games/memoria.html"];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

for (const page of pages) {
  const full = path.join(ROOT, page);
  if (!fs.existsSync(full)) {
    errors.push(`${page}: no existe`);
    continue;
  }
  const html = fs.readFileSync(full, "utf8");

  // 1) Referencias locales existentes
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(https?:|data:|mailto:|javascript:)/.test(ref)) continue;
    const target = path.resolve(path.dirname(full), ref);
    if (!fs.existsSync(target)) errors.push(`${page}: referencia rota → ${ref}`);
  }

  // 2) Scripts en línea
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  inline.forEach((code, i) => {
    try {
      new Function(code);
    } catch (e) {
      errors.push(`${page}: script en línea #${i + 1} → ${e.message}`);
    }
  });

  // 3) Archivos JS externos
  const scripts = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  for (const src of scripts) {
    if (/^(https?:)?\/\//.test(src)) continue;
    const file = path.resolve(path.dirname(full), src);
    if (!fs.existsSync(file)) continue; // ya reportado arriba
    try {
      new Function(fs.readFileSync(file, "utf8"));
    } catch (e) {
      errors.push(`${page}: ${src} → ${e.message}`);
    }
  }
}

/* ---------- Comprobaciones específicas del juego 3D ---------- */
const ARENA_SCRIPTS = [
  "vendor/three.global.js",
  "assets/js/shared.js",
  "assets/js/arena/util.js",
  "assets/js/arena/world.js",
  "assets/js/arena/player.js",
  "assets/js/arena/enemies.js",
  "assets/js/arena/progress.js",
  "assets/js/arena/audio.js",
  "assets/js/arena/hud.js",
  "assets/js/arena/main.js",
];

// El bundle de three.js debe existir, ser grande y no depender de la red.
const vendorPath = path.join(ROOT, "vendor/three.global.js");
if (!fs.existsSync(vendorPath)) {
  errors.push("index.html: falta vendor/three.global.js (ejecuta node tools/build-vendor.mjs)");
} else {
  const vendor = fs.readFileSync(vendorPath, "utf8");
  if (vendor.length < 200000) errors.push(`vendor/three.global.js: sospechosamente pequeño (${vendor.length} bytes)`);
  if (!/window\.THREE\s*=/.test(vendor)) errors.push("vendor/three.global.js: no exporta window.THREE");
  if (/^\s*import\s+/m.test(vendor) || /^\s*export\s+/m.test(vendor)) {
    errors.push("vendor/three.global.js: contiene sentencias import/export (rompería file://)");
  }
}

// Orden de carga y anclas del DOM que hud.js/main.js esperan.
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const loaded = [...indexHtml.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
const missing = ARENA_SCRIPTS.filter((s) => !loaded.includes(s));
if (missing.length) errors.push("index.html: no carga → " + missing.join(", "));
const order = loaded.filter((s) => ARENA_SCRIPTS.includes(s));
if (order.join("|") !== ARENA_SCRIPTS.join("|")) {
  errors.push("index.html: orden de scripts incorrecto → " + order.join(" → "));
}

const REQUIRED_IDS = [
  "world", "noWebgl", "hud", "hpFill", "hpText", "manaFill", "manaText",
  "scoreVal", "bestVal", "waveVal", "timeVal", "levelVal", "xpFill", "comboVal",
  "spellPulse", "spellShield", "spellHeal", "banner", "dmgLayer",
  "screenMenu", "screenPause", "screenOver", "screenCards", "cardsList",
  "statKills", "statWave", "statScore", "statTime", "statBest", "newBest",
  "bossBar", "bossFill", "btnStart", "btnResume", "btnRestart", "btnMenu", "btnSound",
  "screenHelp", "screenSettings", "btnHelp", "btnSettings", "btnHelpBack", "btnSettingsBack",
  "btnPauseHelp", "btnPauseSettings", "pauseScore", "pauseWave", "pauseKills", "pauseTime",
  "historyList", "historyListOver", "setVolume", "setVolumeVal", "setQuality", "setShake", "setParticles",
];
for (const id of REQUIRED_IDS) {
  if (!new RegExp(`id="${id}"`).test(indexHtml)) errors.push(`index.html: falta el id #${id}`);
}

if (errors.length) {
  console.error("✗ Problemas encontrados:");
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log("✓ Sintaxis y referencias correctas en " + pages.length + " páginas");
console.log("✓ Arena 3D: " + ARENA_SCRIPTS.length + " scripts en orden, " + REQUIRED_IDS.length + " ids del HUD presentes");