# 🎮 Mini Juegos Web

**NEÓN ARENA** — arena survival 3D en el navegador — más tres clásicos 2D.
Todo en **HTML + CSS + JavaScript puro**, sin build y sin CDN: funciona offline abriendo `index.html`.

![NEÓN ARENA](docs/screenshots/04-arena-menu.png)

## 🎯 Juegos

| Juego | Descripción | Controles |
|---|---|---|
| ⚡ **NEÓN ARENA** (3D) | Arena survival twin-stick: oleadas, 4 enemigos + TITÁN cada 5 oleadas, 14 mejoras, maná y hechizos, tiros con rebote. | `WASD` mover · ratón apuntar · clic disparar · `Espacio` dash · `E/Q/F` hechizos |
| 🔢 **Adivina el Número** | 4 dificultades, rango que se estrecha, pistas de cercanía, pista de paridad y racha. | Teclado / ratón |
| 🧱 **Bloques** | Constructor isométrico: 9 materiales, colocar/romper, deshacer, zoom, autoguardado. | Ratón / touch |
| 🃏 **Memoria** | Parejas con 3 dificultades, combos, vistazo de ayuda y puntuación por tiempo. | Ratón / touch / teclado |

### Capturas

| | |
|---|---|
| ![Adivina](docs/screenshots/01-adivina.png) | ![Memoria](docs/screenshots/02-memoria.png) |
| ![Bloques](docs/screenshots/03-bloques.png) | ![Arena en juego](docs/screenshots/05-arena-juego.png) |

## ⚡ NEÓN ARENA

Arena circular con rejilla neón, cámara 3/4 que sigue al jugador y enemigos caricaturescos
(cápsulas redondeadas, ojos grandes, contorno negro tipo *toon*).

**Bucle:** aguantar oleadas → recoger gemas de XP → elegir 1 de 3 mejoras → subir de nivel →
cada 5 oleadas aparece el **TITÁN** (2 fases, invoca bichos y dispara ráfagas radiales).

**Maná** (barra azul, máx. 100, +6/s de regen):

| Hechizo | Tecla | Coste | Efecto |
|---|---|---|---|
| 🔵 PULSO | `E` | 40 | Onda que daña y empuja a todo lo cercano; rebota en paredes y daña el doble a los que golpea de rebote. |
| 🛡️ ESCUDO | `Q` | 30 | Absorbe daño durante unos segundos. |
| 💚 CURAR | `F` | 50 | Recupera vida. |

Se gana maná con el tiempo, con cada gema (+2), cada muerte (+1) y al limpiar oleada (+15).
Sin maná no se lanza nada: el indicador se apaga y el juego avisa.

**Rebote (mecánica firma):** los disparos rebotan 1 vez en las paredes. Un impacto tras rebote
hace **×1.5 de daño**, da **+4 de maná** y sube el combo.

**Arma:** blaster caricaturesco en la mano derecha (cuerpo ámbar, cañón azul marino, aro de
energía cian y célula verde) que apunta siempre al cursor. Escupe desde la boca real del cañón:
0.14 s de cadencia, 45 m/s, 12 de daño, con retroceso del cañón, fogonazo cónico y una patada
leve de cámara. La mejora **Disparo doble** abre un abanico de proyectiles.

**Controles:** `WASD` mover · ratón apuntar · clic mantener disparar · `Espacio`/clic derecho dash
(0.16 s de invulnerabilidad, 1.6 s de recarga) · `E/Q/F` hechizos · `Esc` pausa · `1 2 3` elegir mejora ·
`R` reiniciar · `M` sonido.

## 🚀 Cómo jugar

### Opción 1 — Abrir directo
Doble clic en `index.html`. No necesitas servidor (three.js va vendorizado, no por CDN).

### Opción 2 — Servidor local
```bash
python -m http.server 8000
# o: npx serve .
```
Luego abre <http://localhost:8000>.

### Opción 3 — GitHub Pages
El workflow de `.github/workflows/deploy.yml` publica el hub en GitHub Pages en cada push a `main`.
En vivo: <https://traderxael.github.io/mini-juegos-web/>.

## 📁 Estructura

```
mini-juegos/
├── index.html              # Hub 3D (NEÓN ARENA) + enlaces a los clásicos
├── assets/
│   ├── css/shared.css      # Sistema visual compartido + HUD de la arena
│   ├── js/shared.js        # Utilidades (audio, storage, confeti)
│   └── js/arena/           # Motor de la arena (scripts clásicos, window.Arena)
│       ├── util.js         #   toon/outline/eyes/pools/helpers
│       ├── world.js        #   arena, luces,-grid, portales, estrellas
│       ├── player.js       #   jugador caricaturesco + arma + maná + hechizos
│       ├── enemies.js      #   4 enemigos + TITÁN
│       ├── progress.js     #   oleadas, XP, gemas, 14 mejoras
│       ├── audio.js        #   SFX sintetizados
│       ├── hud.js          #   HUD/DOM, números de daño, cartas
│       └── main.js         #   bucle, input, cámara, colisiones
├── games/                  # Clásicos 2D (adivina, bloques, memoria)
├── vendor/three.global.js  # three.js r187 empaquetado como script clásico
├── tools/                  # build-vendor.mjs, check.js, smoke.mjs
├── docs/screenshots/       # Capturas generadas por el smoke test
└── .github/workflows/      # Deploy automático a GitHub Pages
```

## 🛠️ Tecnología

- **three.js r187 vendorizado** (`vendor/three.global.js`): el build oficial es ESM y rompería
  `file://`; `tools/build-vendor.mjs` lo reempaqueta como script clásico con `window.THREE`.
  Es la única dependencia del proyecto y está versionada en el repo (MIT, ver `vendor/THREE-LICENSE.txt`).
- **Sin frameworks ni build**: HTML5, CSS3 (Grid, Flexbox, Custom Properties) y ES6+.
- **Canvas 2D** para Bloques (render isométrico con `devicePixelRatio`).
- **Web Audio API** para efectos sintetizados (sin archivos de audio).
- **LocalStorage** para récords (`mj:`) y el mundo de Bloques.
- **Accesible**: navegación por teclado, `prefers-reduced-motion`, contraste alto, y enlace a los
  clásicos 2D si el navegador no da WebGL.

## 🧪 Pruebas

No hace falta instalar nada:

```bash
# Estático: sintaxis, orden de scripts y 37 ids del HUD
node tools/check.js

# Humo en Chrome/Edge headless real (requiere Chrome o Edge instalado)
node tools/smoke.mjs
```

`tools/smoke.mjs` levanta un servidor local, abre cada página en Chrome headless, **juega de verdad**
(clic, ratón, teclas `E`/`Esc`/`R`), comprueba maná, oleadas, pausa, game over y reinicio, verifica que
`file://` carga el three.js vendorizado, mide FPS y desbordes en móvil (390 px), guarda capturas en
`docs/screenshots/` y sale con código 1 si algo falla. Los FPS se miden con SwiftShader (sin GPU), así
que son una cota baja, no un benchmark real.

## 📜 Licencia

MIT — ver [LICENSE](LICENSE).