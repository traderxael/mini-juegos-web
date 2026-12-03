#!/usr/bin/env node
/**
 * build-vendor.mjs — empaqueta three.js como un único script clásico.
 *
 * three.js (>= r160) ya no publica build UMD: solo ESM (`three.module.js` +
 * `three.core.js`). Un juego que deba abrirse con doble clic (`file://`) no
 * puede usar `<script type="module">` (CORS lo bloquea), así que este script
 * descarga los dos archivos, quita sus sentencias `import`/`export` y los
 * concatena dentro de una IIFE que expone `window.THREE`.
 *
 * Uso:  node tools/build-vendor.mjs [--version 0.187.0]
 * Requiere red solo la primera vez; el resultado queda commiteado.
 */
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const VENDOR = join(ROOT, "vendor");

const args = process.argv.slice(2);
const verIdx = args.indexOf("--version");
const VERSION = verIdx >= 0 ? args[verIdx + 1] : "0.187.0";
const BASE = `https://cdn.jsdelivr.net/npm/three@${VERSION}/`;

/** Quita sentencias import/export y devuelve los nombres exportados. */
function stripModuleSyntax(src) {
  const exported = [];
  let out = src;

  // export { A, B as C } from './x.js';   |   export { A, B };
  out = out.replace(/export\s*\{([^}]*)\}\s*(?:from\s*['"][^'"]*['"])?\s*;?/g, (_, body) => {
    for (const raw of body.split(",")) {
      const item = raw.trim();
      if (!item) continue;
      const m = /^(\S+)(?:\s+as\s+(\S+))?$/.exec(item);
      if (!m) continue;
      exported.push(m[2] ? `${m[2]}: ${m[1]}` : m[1]);
    }
    return "";
  });

  // import { A, B } from './x.js';   |   import * as ns from './x.js';
  out = out.replace(/import\s+(?:\*\s+as\s+\w+|\{[^}]*\})\s*from\s*['"][^'"]*['"]\s*;?/g, "");
  out = out.replace(/import\s+['"][^'"]*['"]\s*;?/g, "");

  // export default / export class / export function / export const ...
  out = out.replace(/export\s+default\s+/g, "");
  out = out.replace(/export\s+(?=(class|function|const|let|var|async)\b)/g, "");

  return { code: out, exported };
}

async function grab(path) {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
}

const { code: coreCode, exported: coreNames } = stripModuleSyntax(await grab("build/three.core.js"));
const { code: modCode, exported: modNames } = stripModuleSyntax(await grab("build/three.module.js"));

const banner = `/*! three.js r${VERSION} — empaquetado como script clásico por tools/build-vendor.mjs
 *  Licencia MIT: https://github.com/mrdoob/three.js/blob/dev/LICENSE
 *  No editar a mano: regenerar con "node tools/build-vendor.mjs". */\n`;

const bundle = `${banner}(function () {\n"use strict";\nvar __core = (function () {\n"use strict";\n${coreCode}\nreturn { ${coreNames.join(", ")} };\n})();\nconst { ${coreNames.join(", ")} } = __core;\n${modCode}\nwindow.THREE = Object.assign({}, __core, { ${modNames.join(", ")} });\n})();\n`;

await mkdir(VENDOR, { recursive: true });
await writeFile(join(VENDOR, "three.global.js"), bundle, "utf8");

try {
  const lic = await grab("LICENSE");
  await writeFile(join(VENDOR, "THREE-LICENSE.txt"), lic, "utf8");
} catch {
  await writeFile(
    join(VENDOR, "THREE-LICENSE.txt"),
    "three.js — MIT License\nCopyright © 2010-2025 three.js authors\nhttps://github.com/mrdoob/three.js/blob/dev/LICENSE\n",
    "utf8",
  );
}

const kb = (Buffer.byteLength(bundle) / 1024).toFixed(0);
console.log(`✓ vendor/three.global.js (${kb} KB) · THREE r${VERSION}`);
console.log(`  exports: ${coreNames.length} desde core + ${modNames.length} desde module`);

// Comprobación rápida: el archivo debe ser sintácticamente válido.
await import("node:vm").then(({ Script }) => new Script(bundle));
console.log("✓ sintaxis del bundle validada");