# 🎮 Mini Juegos Web

Colección de mini-juegos hechos con **HTML + CSS + JavaScript puro** (sin dependencias, sin build). Funcionan offline con solo abrir `index.html` en el navegador.

![Hub](docs/screenshots/00-inicio.png)

## 🎯 Juegos

| Juego | Descripción | Controles |
|---|---|---|
| 🔢 **Adivina el Número** | 4 dificultades, rango que se estrecha, pistas de cercanía, pista de paridad y racha. | Teclado / ratón |
| 🧱 **Bloques** | Constructor isométrico 3D: 9 materiales, colocar/romper, deshacer, zoom, autoguardado. | Ratón / touch |
| 🃏 **Memoria** | Parejas con 3 dificultades, combos, vistazo de ayuda y puntuación por tiempo. | Ratón / touch / teclado |

### Capturas

| | |
|---|---|
| ![Adivina](docs/screenshots/01-adivina.png) | ![Memoria](docs/screenshots/02-memoria.png) |
| ![Bloques](docs/screenshots/03-bloques.png) | |

## 🚀 Cómo jugar

### Opción 1 — Abrir directo
Haz doble clic en `index.html`. No necesitas servidor.

### Opción 2 — Servidor local (recomendado)
```bash
# Con Python
python -m http.server 8000

# O con Node
npx serve .
```
Luego abre <http://localhost:8000>.

### Opción 3 — GitHub Pages
El repositorio incluye un workflow que publica el hub en GitHub Pages automáticamente al hacer push a `main`. Actívalo en **Settings → Pages → Source: GitHub Actions**.

## 📁 Estructura

```
mini-juegos/
├── index.html              # Hub / launcher
├── assets/
│   ├── css/shared.css      # Sistema visual compartido
│   └── js/shared.js        # Utilidades (audio, storage, confeti)
├── games/
│   ├── adivina.html        # 🔢 Adivina el Número
│   ├── bloques.html        # 🧱 Bloques (constructor isométrico)
│   └── memoria.html        # 🃏 Memoria
├── docs/                   # Capturas y documentación
└── .github/workflows/      # Deploy automático a GitHub Pages
```

## 🛠️ Tecnología

- **Sin frameworks**: HTML5, CSS3 (Grid, Flexbox, Custom Properties) y ES6+.
- **Canvas 2D** para el juego de bloques (render isométrico con `devicePixelRatio`).
- **Web Audio API** para efectos de sonido sintetizados (sin archivos de audio).
- **LocalStorage** para récords y partidas guardadas.
- **Accesible**: navegación por teclado, `prefers-reduced-motion`, contraste alto.

## 🧪 Pruebas

No hace falta instalar nada:

```bash
# Comprobación estática: sintaxis JS y rutas locales de las 4 páginas
node tools/check.js

# Prueba de humo en Chrome/Edge headless (requiere Chrome o Edge instalado)
node tools/smoke.mjs
```

`tools/smoke.mjs` levanta un servidor local, abre cada juego en Chrome headless real, hace clic/arrastra de verdad, comprueba que no haya errores de consola ni desbordes en móvil (390 px), mide los FPS del canvas y guarda capturas en `docs/screenshots/`. Sale con código 1 si algo falla, así que sirve tal cual como paso de CI.

## 📜 Licencia

MIT — ver [LICENSE](LICENSE).