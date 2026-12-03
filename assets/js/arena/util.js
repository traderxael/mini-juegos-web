/* Utilidades compartidas del arena 3D: matemáticas, pools y helpers de
 * aspecto "caritaturesco" (sombreado cel + contorno por casco invertido). */
(function () {
  "use strict";
  var A = (window.Arena = window.Arena || {});
  var U = (A.util = {});

  U.TAU = Math.PI * 2;
  U.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.damp = function (a, b, lambda, dt) { return U.lerp(a, b, 1 - Math.exp(-lambda * dt)); };
  U.rand = function (a, b) { return a + Math.random() * (b - a); };
  U.randInt = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
  U.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  U.shuffle = function (arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };
  U.lerpAngle = function (a, b, t) {
    var d = ((b - a + Math.PI) % U.TAU) - Math.PI;
    if (d < -Math.PI) d += U.TAU;
    return a + d * t;
  };
  U.dist2 = function (ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };

  /* Pool reutilizable: evita basura (GC) en el bucle de 60 FPS. */
  U.Pool = function (factory, cap) {
    this.factory = factory;
    this.cap = cap;
    this.free = [];
    this.live = [];
  };
  U.Pool.prototype.spawn = function () {
    var o = this.free.length ? this.free.pop() : this.factory();
    this.live.push(o);
    return o;
  };
  U.Pool.prototype.release = function (o) {
    var i = this.live.indexOf(o);
    if (i >= 0) this.live.splice(i, 1);
    if (this.free.length < this.cap) this.free.push(o);
  };
  U.Pool.prototype.clear = function () {
    while (this.live.length) this.release(this.live[this.live.length - 1]);
  };

  /* Sombreado cel: 3 tonos duros en lugar de degradado suave. */
  var gradient = null;
  U.gradientMap = function () {
    if (gradient) return gradient;
    var data = new Uint8Array([70, 150, 255]);
    gradient = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    gradient.minFilter = THREE.NearestFilter;
    gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
    return gradient;
  };

  var toonCache = {};
  U.toon = function (color, opts) {
    var key = color + "|" + (opts ? JSON.stringify(opts) : "");
    if (toonCache[key]) return toonCache[key];
    var o = opts || {};
    var m = new THREE.MeshToonMaterial({
      color: color,
      gradientMap: U.gradientMap(),
      emissive: o.emissive || 0x000000,
      emissiveIntensity: o.emissiveIntensity == null ? 1 : o.emissiveIntensity,
      transparent: !!o.transparent,
      opacity: o.opacity == null ? 1 : o.opacity,
    });
    toonCache[key] = m;
    return m;
  };

  var outlineMat = null;
  U.outlineMaterial = function () {
    if (!outlineMat) outlineMat = new THREE.MeshBasicMaterial({ color: 0x0a0a16, side: THREE.BackSide });
    return outlineMat;
  };

  /* Contorno negro: copia del mesh con BackSide y escala algo mayor. */
  U.outline = function (mesh, thickness) {
    var s = thickness || 1.07;
    var o = new THREE.Mesh(mesh.geometry, U.outlineMaterial());
    o.scale.setScalar(s);
    o.renderOrder = -1;
    mesh.add(o);
    return mesh;
  };

  /* Ojos cartoon: dos esferas blancas con pupila negra que miran a +Z. */
  U.eyes = function (parent, opts) {
    var o = opts || {};
    var sep = o.sep || 0.22;
    var y = o.y == null ? 0.18 : o.y;
    var z = o.z == null ? 0.42 : o.z;
    var r = o.r || 0.15;
    var g = new THREE.Group();
    var white = U.toon(0xffffff);
    var black = U.toon(0x101024);
    [-1, 1].forEach(function (s) {
      var e = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), white);
      e.position.set(sep * s, y, z);
      g.add(e);
      var p = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 10, 8), black);
      p.position.set(sep * s, y, z + r * 0.72);
      g.add(p);
    });
    parent.add(g);
    return g;
  };

  /* Cuerpo redondeado con contorno, listo para armar un personaje. */
  U.body = function (geometry, color, thickness) {
    var m = new THREE.Mesh(geometry, U.toon(color));
    U.outline(m, thickness);
    return m;
  };

  U.reducedMotion = function () {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  };
})();