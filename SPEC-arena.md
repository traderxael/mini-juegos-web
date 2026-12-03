# SPEC — NEÓN ARENA (mini-juegos-web)

Estado: aprobada · Última actualización: 2026-12-02

## 1. Resumen

Juego 3D de arena survival para navegador (desktop), hecho con three.js
vendorizado y sin build. El jugador es un dron de luz caritaturesco atrapado en
una arena de neón: sobrevive oleadas de máquinas, encadena rebotes en las
paredes, sube de nivel eligiendo mejoras y enfrenta al TITÁN cada 5 oleadas.
El proyecto `mini-juegos-web` pasa a ser 3D; los tres juegos 2D anteriores se
conservan intactos y accesibles desde el menú “Clásicos”.

## 2. Objetivos de negocio

- Convertir el proyecto en un juego 3D con identidad visual propia (caritaturesco).
- Mantener la promesa de “abrir con doble clic, sin instalar nada”.
- Reutilizar el sistema visual y de audio ya existente (tokens neón, SFX sintetizados).

## 3. Personas / uso

Jugador casual de escritorio que abre el archivo y juega partidas de 2 a 10 min.

## 4. Comportamiento

### 4.1 Bucle
Mover → apuntar → disparar (con rebotes) → esquivar con dash → juntar gemas y
maná → subir de nivel y elegir mejora → repetir. Cada 5 oleadas: TITÁN.

### 4.2 Controles
| Acción | Entrada |
|---|---|
| Mover | `WASD` / flechas |
| Apuntar | Mouse (raycast al plano del suelo) |
| Disparar | Click izquierdo (mantener) |
| Dash | `Espacio` / click derecho |
| Púlsar (40 maná) | `E` |
| Escudo (30 maná) | `Q` |
| Curar (50 maná) | `F` |
| Pausa · elegir mejora · reiniciar | `Esc` · `1` `2` `3` · `R` |

### 4.3 Jugador
100 HP · 100 maná (regen 6/s) · 9 m/s · i-frames 0.6 s · dash 7 m / 0.16 s /
cd 1.6 s / 25 dmg. Arma: 0.14 s de cadencia, 45 m/s, 12 dmg, 1 rebote.

### 4.4 Maná
Recurso azul que se regenera con el tiempo, con cada gema (+2) y con cada kill
(+1). Se gasta en PULSO (40), ESCUDO (30) y CURAR (50). Sin maná no se lanza.

### 4.5 Enemigos
Bicho (30 HP, 4.5 m/s, 10 dmg), Torreta (45 HP, 2.0 m/s, 12 dmg, dispara),
Cargador (60 HP, 3.2 m/s, 18 dmg, embiste), TITÁN (1200 HP, 2 fases).
Escalado por oleada: HP ×(1+0.12·o), daño ×(1+0.05·o).

### 4.6 Progresión
Gemas 1–3 con imán 3.5 m; XP; nivel → 3 cartas de mejora (12 mejoras).

### 4.7 Puntaje
kills × combo (ventana 2.5 s, +0.05/kill, tope ×5) + bonus por rebote letal.
Récord en `mj:arena:best`.

### 4.8 Modelos 3D caritaturescos
Geometría primitiva redondeada (cápsulas, esferas, conos), sombreado cel
(`MeshToonMaterial` con degradado de 3 pasos), contorno negro por casco
invertido, ojos grandes blancos con pupila negra y colores planos brillantes.

### 4.9 HUD y menús
HUD DOM: HP, maná, oleada + timer, score/best, XP/nivel, dash (radial), hechizos.
Menús: título (arena girando de fondo), cómo jugar, clásicos, pausa, game over.

### 4.10 Arte/audio
Todo generado por código, sin texturas ni assets externos. SFX con Web Audio
(`MJ.Sound`) + loop procedural opcional. Mute persistente.

## 5. Diagrama de flujo

```
Título ──JUGAR──> Oleada N ──> (subir nivel: 3 cartas) ──> Oleada N+1
   │                    │
   └──CLÁSICOS──> 2D     └── TITÁN cada 5 ──> Game Over ──R──> Oleada 1
```

## 6. Casos borde

- Sin WebGL: mensaje claro y enlace a los clásicos 2D.
- Pestaña en segundo plano: pausa automática.
- `prefers-reduced-motion`: sin shake, menos partículas.
- Partida abandonada a mitad: no se guarda (solo el récord).
- Repositorio abierto por `file://`: debe funcionar (three va como script clásico).

## 7. Restricciones

- Desktop con teclado + mouse. Sin controles táctiles.
- Sin CDN, sin npm install, sin build. three.js vendorizado en `vendor/`.
- No romper los juegos 2D existentes ni el despliegue de GitHub Pages.

## 8. Criterios de éxito

- El juego arranca en < 2 s y sostiene ≥ 50 FPS en Chrome headless (SwiftShader).
- Cero errores de consola y cero excepciones en el smoke test.
- Se puede jugar, pausar, morir y reiniciar; el récord persiste tras recargar.
- `node tools/check.js` y `node tools/smoke.mjs` en verde; CI y Pages en verde.

## 9. Fuera de alcance

`PulsoNeon/`, `NeonRush/`, `juego_minecraft.html`, los clásicos 2D (solo se enlazan),
assets de terceros, controles móviles, multijugador.

## 10. Mapa de capacidades

| id | Responsabilidad | Depende de |
|---|---|---|
| `arena-core` | renderer, escena, cámara, bucle, input, pausa | — |
| `arena-world` | suelo, grilla, paredes, portales, luces, niebla | `arena-core` |
| `arena-player` | movimiento, apuntado, disparo, dash, HP, maná | `arena-core`, `arena-world` |
| `arena-enemies` | 4 tipos + TITÁN, oleadas, escalado | `arena-world`, `arena-player` |
| `arena-progress` | gemas, XP, cartas, 12 mejoras | `arena-enemies` |
| `arena-hud` | HUD, menús, récords, hechizos | `arena-core` |
| `arena-audio` | SFX + loop procedural + mute | `arena-core` |
| `arena-verify` | check estático y smoke WebGL | todos |

Orden: `arena-core` → `arena-world` → `arena-player` → `arena-enemies` →
`arena-progress` → `arena-hud`, `arena-audio` → `arena-verify`.