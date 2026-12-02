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

if (errors.length) {
  console.error("✗ Problemas encontrados:");
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log("✓ Sintaxis y referencias correctas en " + pages.length + " páginas");