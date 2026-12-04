/* arena/enemies.js — cuatro tipos de máquina + TITÁN, con modelos
 * caritaturescos, IA y oleadas. */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  var TYPES = {
    bicho: { hp: 30, speed: 4.5, dmg: 10, radius: 0.55, color: 0xff4fd8, score: 10, gems: 1 },
    torreta: { hp: 45, speed: 2.0, dmg: 12, radius: 0.6, color: 0xffc857, score: 18, gems: 2 },
    cargador: { hp: 60, speed: 3.2, dmg: 18, radius: 0.7, color: 0x9dff5c, score: 24, gems: 2 },
    /* Fase 1 — cuatro caras nuevas */
    fantasma: { hp: 26, speed: 3.6, dmg: 9, radius: 0.55, color: 0x7cf9ff, score: 16, gems: 1 },
    medico: { hp: 44, speed: 2.8, dmg: 8, radius: 0.55, color: 0x8affc1, score: 22, gems: 2 },
    estallido: { hp: 34, speed: 3.0, dmg: 14, radius: 0.6, color: 0xff8a3d, score: 20, gems: 2 },
    taladro: { hp: 70, speed: 2.6, dmg: 20, radius: 0.65, color: 0xff5c8a, score: 26, gems: 3 },
    /* Jefes: el TITÁN ya existía; ahora rotan tres */
    titan: { hp: 1200, speed: 2.2, dmg: 26, radius: 2.1, color: 0x9d7bff, score: 400, gems: 12 },
    hidra: { hp: 950, speed: 2.8, dmg: 22, radius: 1.8, color: 0x5cffb0, score: 350, gems: 10 },
    centinela: { hp: 1100, speed: 1.9, dmg: 24, radius: 1.7, color: 0xffc857, score: 375, gems: 11 },
  };

  /* Jefes por oleada: 5 → TITÁN, 10 → HIDRA, 15 → CENTINELA, 20 → TITÁN... */
  A.BOSSES = ["titan", "hidra", "centinela"];
  A.isBoss = function (type) { return A.BOSSES.indexOf(type) >= 0; };
  A.bossForWave = function (n) { return A.BOSSES[(Math.max(1, Math.floor(n / 5)) - 1) % A.BOSSES.length]; };
  A.TYPES = TYPES;

  /* ---------- modelos ---------- */
  function modelBicho() {
    var g = new THREE.Group();
    var b = U.body(new THREE.SphereGeometry(0.55, 14, 12), 0xff4fd8, 1.1);
    b.position.y = 0.62;
    g.add(b);
    for (var i = 0; i < 4; i++) {
      var leg = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 6), U.toon(0x2a1030));
      var a = (i / 4) * U.TAU + Math.PI / 4;
      leg.position.set(Math.cos(a) * 0.5, 0.22, Math.sin(a) * 0.5);
      leg.rotation.z = Math.cos(a) * 0.5;
      leg.rotation.x = -Math.sin(a) * 0.5;
      g.add(leg);
    }
    U.eyes(g, { sep: 0.2, y: 0.72, z: 0.44, r: 0.16 });
    return g;
  }

  function modelTorreta() {
    var g = new THREE.Group();
    var base = U.body(new THREE.CylinderGeometry(0.42, 0.6, 0.5, 12), 0x6b4a12, 1.08);
    base.position.y = 0.25;
    g.add(base);
    var dome = U.body(new THREE.SphereGeometry(0.45, 14, 12), 0xffc857, 1.1);
    dome.position.y = 0.72;
    g.add(dome);
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.6, 8), U.toon(0x2a2030));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.74, 0.42);
    g.add(barrel);
    U.eyes(g, { sep: 0.15, y: 0.78, z: 0.3, r: 0.1 });
    return g;
  }

  function modelCargador() {
    var g = new THREE.Group();
    var b = U.body(new THREE.CapsuleGeometry(0.5, 0.5, 6, 14), 0x9dff5c, 1.09);
    b.rotation.z = Math.PI / 2;
    b.position.y = 0.62;
    g.add(b);
    [-1, 1].forEach(function (s) {
      var horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 8), U.toon(0xfff3c4));
      horn.position.set(0.1 * s, 1.02, 0.34);
      horn.rotation.x = -0.5;
      g.add(horn);
    });
    U.eyes(g, { sep: 0.19, y: 0.72, z: 0.46, r: 0.15 });
    return g;
  }

  /* --- Fase 1: cuatro modelos nuevos, misma receta caritaturesca --- */
  function modelFantasma() {
    var g = new THREE.Group();
    var b = U.body(new THREE.SphereGeometry(0.52, 14, 12), 0x7cf9ff, 1.1);
    b.position.y = 0.78;
    g.add(b);
    var tail = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.75, 12), U.toon(0x4fd8ff));
    tail.position.y = 0.3;
    tail.rotation.x = Math.PI;
    g.add(tail);
    U.eyes(g, { sep: 0.18, y: 0.84, z: 0.44, r: 0.15 });
    return g;
  }

  function modelMedico() {
    var g = new THREE.Group();
    var b = U.body(new THREE.CapsuleGeometry(0.42, 0.4, 6, 12), 0x8affc1, 1.09);
    b.position.y = 0.72;
    g.add(b);
    var crossMat = U.toon(0xffffff);
    var c1 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.08), crossMat);
    c1.position.set(0, 0.8, 0.44);
    g.add(c1);
    var c2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.08), crossMat);
    c2.position.set(0, 0.8, 0.44);
    g.add(c2);
    U.eyes(g, { sep: 0.17, y: 0.6, z: 0.4, r: 0.12 });
    return g;
  }

  function modelEstallido() {
    var g = new THREE.Group();
    var b = U.body(new THREE.SphereGeometry(0.5, 14, 12), 0xff8a3d, 1.1);
    b.position.y = 0.6;
    g.add(b);
    for (var i = 0; i < 6; i++) {
      var sp = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 6), U.toon(0xffd166));
      var a = (i / 6) * U.TAU;
      sp.position.set(Math.cos(a) * 0.46, 0.6 + Math.sin(a) * 0.46, 0);
      sp.rotation.z = -a + Math.PI / 2;
      g.add(sp);
    }
    U.eyes(g, { sep: 0.16, y: 0.66, z: 0.42, r: 0.13 });
    return g;
  }

  function modelTaladro() {
    var g = new THREE.Group();
    var b = U.body(new THREE.CapsuleGeometry(0.44, 0.44, 6, 12), 0xff5c8a, 1.09);
    b.rotation.x = Math.PI / 2;
    b.position.y = 0.6;
    g.add(b);
    var nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 10), U.toon(0xfff3c4));
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.6, 0.72);
    g.add(nose);
    [-1, 1].forEach(function (s) {
      var tread = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.7), U.toon(0x3a2030));
      tread.position.set(0.42 * s, 0.24, 0);
      g.add(tread);
    });
    U.eyes(g, { sep: 0.18, y: 0.68, z: 0.4, r: 0.13 });
    return g;
  }

  function modelHidra() {
    var g = new THREE.Group();
    var body = U.body(new THREE.SphereGeometry(1.1, 18, 14), 0x5cffb0, 1.06);
    body.position.y = 1.5;
    g.add(body);
    for (var i = 0; i < 3; i++) {
      var a = (i / 3) * U.TAU + Math.PI / 6;
      var neck = U.body(new THREE.CapsuleGeometry(0.22, 0.8, 5, 8), 0x3ad98a, 1.08);
      neck.position.set(Math.cos(a) * 0.75, 2.5, Math.sin(a) * 0.75);
      neck.rotation.z = -Math.cos(a) * 0.5;
      neck.rotation.x = Math.sin(a) * 0.5;
      g.add(neck);
      var head = U.body(new THREE.SphereGeometry(0.42, 12, 10), 0x8affc1, 1.1);
      head.position.set(Math.cos(a) * 1.05, 3.05, Math.sin(a) * 1.05);
      g.add(head);
    }
    U.eyes(g, { sep: 0.34, y: 1.7, z: 0.95, r: 0.24 });
    return g;
  }

  function modelCentinela() {
    var g = new THREE.Group();
    var core = U.body(new THREE.OctahedronGeometry(0.95, 0), 0xffc857, 1.08);
    core.position.y = 2.0;
    g.add(core);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 8, 28), U.toon(0xfff3c4));
    ring.position.y = 2.0;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    for (var i = 0; i < 3; i++) {
      var a = (i / 3) * U.TAU;
      var orb = U.body(new THREE.SphereGeometry(0.24, 10, 8), 0xff8a3d, 1.1);
      orb.position.set(Math.cos(a) * 1.45, 2.0, Math.sin(a) * 1.45);
      g.add(orb);
    }
    U.eyes(g, { sep: 0.3, y: 2.1, z: 0.78, r: 0.2 });
    return g;
  }

  function modelTitan() {
    var g = new THREE.Group();
    var b = U.body(new THREE.SphereGeometry(1.9, 20, 16), 0x9d7bff, 1.05);
    b.position.y = 2.2;
    g.add(b);
    [-1, 1].forEach(function (s) {
      var sh = U.body(new THREE.SphereGeometry(0.75, 14, 12), 0x6a4fd0, 1.07);
      sh.position.set(1.85 * s, 2.7, 0);
      g.add(sh);
      var leg = U.body(new THREE.CapsuleGeometry(0.42, 0.7, 6, 10), 0x4a3a90, 1.08);
      leg.position.set(0.8 * s, 0.62, 0);
      g.add(leg);
    });
    for (var i = 0; i < 5; i++) {
      var spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 6), new THREE.MeshBasicMaterial({ color: 0xffc857 }));
      var a = (i / 5) * U.TAU;
      spike.position.set(Math.cos(a) * 0.9, 4.05, Math.sin(a) * 0.9);
      g.add(spike);
    }
    U.eyes(g, { sep: 0.62, y: 2.5, z: 1.55, r: 0.42 });
    return g;
  }

  var BUILDERS = {
    bicho: modelBicho, torreta: modelTorreta, cargador: modelCargador,
    fantasma: modelFantasma, medico: modelMedico, estallido: modelEstallido, taladro: modelTaladro,
    titan: modelTitan, hidra: modelHidra, centinela: modelCentinela,
  };

  A.createEnemies = function (scene) {
    var list = [];
    var root = new THREE.Group();
    scene.add(root);

    var M = {
      list: list,
      onShoot: null,
      onSummon: null,
      onDeath: null,
      spawn: function (type, wave) {
        var T = TYPES[type];
        var g = BUILDERS[type]();
        var shadow = A.blobShadow(T.radius * 1.15);
        g.add(shadow);
        shadow.position.y = 0.02;
        root.add(g);
        var hpScale = 1 + 0.12 * (wave - 1);
        var e = {
          type: type, mesh: g, shadow: shadow,
          pos: new THREE.Vector3(), vel: new THREE.Vector3(),
          hp: T.hp * hpScale, maxHp: T.hp * hpScale,
          speed: T.speed * (1 + 0.02 * (wave - 1)), dmg: T.dmg * (1 + 0.05 * (wave - 1)),
          radius: T.radius, color: T.color, score: T.score, gems: T.gems,
          cd: U.rand(0.4, 1.6), state: "seek", stateT: 0, flash: 0, slow: 0, phase: 1,
          wob: Math.random() * U.TAU,
          /* campos nuevos de la fase 1 */
          intang: 0, healT: U.rand(0.3, 0.8), blinkT: U.rand(3, 5), arm: Math.random() * U.TAU,
          ghostMat: null, ghostLine: null,
        };
        /* El fantasma necesita material propio para parpadear su opacidad. */
        if (type === "fantasma") {
          var body = g.children[0];
          if (body && body.material) {
            body.material = body.material.clone();
            body.material.transparent = true;
            e.ghostMat = body.material;
            /* el contorno negro también se desvanece */
            var ol = body.children[0];
            if (ol && ol.material) {
              ol.material = ol.material.clone();
              ol.material.transparent = true;
              e.ghostLine = ol.material;
            }
          }
        }
        list.push(e);
        return e;
      },
      remove: function (i) {
        var e = list[i];
        if (e.ghostMat) { e.ghostMat.dispose(); e.ghostMat = null; }
        if (e.ghostLine) { e.ghostLine.dispose(); e.ghostLine = null; }
        root.remove(e.mesh);
        list.splice(i, 1);
      },
      clear: function () {
        while (list.length) M.remove(list.length - 1);
      },
      update: function (dt, player, t) {
        for (var i = list.length - 1; i >= 0; i--) {
          var e = list[i];
          var dx = player.pos.x - e.pos.x, dz = player.pos.z - e.pos.z;
          var d = Math.hypot(dx, dz) || 0.0001;
          var nx = dx / d, nz = dz / d;
          e.cd -= dt;
          e.flash = Math.max(0, e.flash - dt * 4);
          e.slow = Math.max(0, e.slow - dt);
          var sp = e.speed * (e.slow > 0 ? 0.45 : 1);
          /* aura de escarcha (mejora): frena a los que se acercan */
          if (player.mods.slowAura && d < 36) sp *= 0.8;

          if (e.type === "bicho") {
            e.vel.x = nx * sp; e.vel.z = nz * sp;
          } else if (e.type === "torreta") {
            var want = d > 15 ? 1 : d < 11 ? -1 : 0;
            e.vel.x = nx * sp * want; e.vel.z = nz * sp * want;
            if (e.cd <= 0 && d < 26) {
              e.cd = 1.8;
              if (M.onShoot) M.onShoot(e.pos, nx, nz, 22, e.dmg);
            }
          } else if (e.type === "cargador") {
            if (e.state === "seek") {
              e.vel.x = nx * sp; e.vel.z = nz * sp;
              if (d < 14 && e.cd <= 0) { e.state = "wind"; e.stateT = 0.55; e.cd = 2.6; }
            } else if (e.state === "wind") {
              e.vel.set(0, 0, 0);
              e.stateT -= dt;
              if (e.stateT <= 0) {
                e.state = "charge"; e.stateT = 0.55;
                e.chargeX = nx; e.chargeZ = nz;
              }
            } else {
              e.vel.x = e.chargeX * 20; e.vel.z = e.chargeZ * 20;
              e.stateT -= dt;
              if (e.stateT <= 0) { e.state = "seek"; }
            }
          } else if (e.type === "titan") {
            e.vel.x = nx * sp; e.vel.z = nz * sp;
            if (e.hp < e.maxHp * 0.5 && e.phase === 1) {
              e.phase = 2;
              e.speed *= 1.35;
              if (M.onSummon) M.onSummon("bicho", 3, e.pos);
            }
            if (e.cd <= 0) {
              e.cd = e.phase === 2 ? 2.4 : 3.6;
              var n = e.phase === 2 ? 16 : 12;
              for (var k = 0; k < n; k++) {
                var a = (k / n) * U.TAU + t;
                if (M.onShoot) M.onShoot(e.pos, Math.cos(a), Math.sin(a), 16, e.dmg * 0.6);
              }
            }
          } else if (e.type === "fantasma") {
            /* Intangible por turnos: 1,4 s de fase, 3,2 s tangible. El ciclo
             * garantiza que la oleada nunca se quede sin forma de matarlo. */
            e.stateT -= dt;
            if (e.stateT <= 0) {
              e.intang = e.intang > 0 ? 0 : 1.4;
              e.stateT = e.intang > 0 ? 1.4 : 3.2;
            }
            var gs = e.intang > 0 ? 1.55 : 1;
            e.vel.x = nx * sp * gs; e.vel.z = nz * sp * gs;
          } else if (e.type === "medico") {
            /* Huye y cura a los aliados cercanos, con tope en su vida máxima. */
            var wantM = d > 11 ? 1 : d < 8 ? -1 : 0;
            e.vel.x = nx * sp * wantM; e.vel.z = nz * sp * wantM;
            e.healT -= dt;
            if (e.healT <= 0) {
              e.healT = 0.5;
              for (var h = 0; h < list.length; h++) {
                var o = list[h];
                if (o === e || o.hp >= o.maxHp) continue;
                if (U.dist2(o.pos.x, o.pos.z, e.pos.x, e.pos.z) < 81) o.hp = Math.min(o.maxHp, o.hp + 6);
              }
            }
          } else if (e.type === "estallido") {
            e.vel.x = nx * sp; e.vel.z = nz * sp;
          } else if (e.type === "taladro") {
            if (e.state === "seek") {
              e.vel.x = nx * sp; e.vel.z = nz * sp;
              if (d < 17 && e.cd <= 0) { e.state = "wind"; e.stateT = 0.7; e.cd = 3.0; }
            } else if (e.state === "wind") {
              e.vel.set(0, 0, 0);
              e.stateT -= dt;
              if (e.stateT <= 0) { e.state = "charge"; e.stateT = 0.7; e.chargeX = nx; e.chargeZ = nz; }
            } else {
              e.vel.x = e.chargeX * 26; e.vel.z = e.chargeZ * 26;
              e.stateT -= dt;
              if (e.stateT <= 0) e.state = "seek";
            }
          } else if (e.type === "hidra") {
            /* Jefe espiral: brazos rotatorios; en fase 2, tres brazos. */
            var keep = d > 16 ? 1 : 0.2;
            e.vel.x = nx * sp * keep; e.vel.z = nz * sp * keep;
            if (e.hp < e.maxHp * 0.5 && e.phase === 1) {
              e.phase = 2; e.speed *= 1.3;
              if (M.onSummon) M.onSummon("bicho", 2, e.pos);
            }
            e.arm += dt * (e.phase === 2 ? 3.4 : 2.2);
            if (e.cd <= 0) {
              e.cd = e.phase === 2 ? 0.22 : 0.34;
              var arms = e.phase === 2 ? 3 : 2;
              for (var a2 = 0; a2 < arms; a2++) {
                var ang = e.arm + (a2 / arms) * U.TAU;
                if (M.onShoot) M.onShoot(e.pos, Math.cos(ang), Math.sin(ang), 15, e.dmg * 0.5);
              }
            }
          } else if (e.type === "centinela") {
            /* Jefe que parpadea cerca del jugador y dispara anillos. */
            var keepC = d > 12 ? 1 : -0.4;
            e.vel.x = nx * sp * keepC; e.vel.z = nz * sp * keepC;
            e.blinkT -= dt;
            if (e.blinkT <= 0) {
              e.blinkT = e.phase === 2 ? 3.0 : 4.8;
              var ba = U.rand(0, U.TAU), bd = U.rand(9, 14), BC = A.WORLD.half - 3;
              e.pos.x = U.clamp(player.pos.x + Math.cos(ba) * bd, -BC, BC);
              e.pos.z = U.clamp(player.pos.z + Math.sin(ba) * bd, -BC, BC);
              e.flash = 1;
            }
            if (e.hp < e.maxHp * 0.5 && e.phase === 1) { e.phase = 2; e.speed *= 1.2; }
            if (e.cd <= 0) {
              e.cd = e.phase === 2 ? 1.6 : 2.4;
              var n3 = e.phase === 2 ? 14 : 10;
              for (var k3 = 0; k3 < n3; k3++) {
                var a3 = (k3 / n3) * U.TAU + t;
                if (M.onShoot) M.onShoot(e.pos, Math.cos(a3), Math.sin(a3), 18, e.dmg * 0.55);
              }
            }
          }

          e.pos.x += e.vel.x * dt;
          e.pos.z += e.vel.z * dt;
          var B = A.WORLD.half - e.radius - 0.5;
          e.pos.x = U.clamp(e.pos.x, -B, B);
          e.pos.z = U.clamp(e.pos.z, -B, B);

          /* contacto (el fantasma intangible no empuja ni daña) */
          var rr = e.radius + player.radius;
          if (e.intang <= 0 && d < rr && player.alive) {
            if (player.hurt(e.dmg)) e.flash = 1;
            if (e.type === "bicho") { e.pos.x -= nx * 1.2; e.pos.z -= nz * 1.2; }
          }

          /* transform + animación */
          e.mesh.position.set(e.pos.x, 0, e.pos.z);
          var face = e.state === "charge" ? Math.atan2(e.chargeX, e.chargeZ) : Math.atan2(nx, nz);
          e.mesh.rotation.y = U.lerpAngle(e.mesh.rotation.y, face, 1 - Math.exp(-10 * dt));
          e.wob += dt * (e.type === "cargador" ? 9 : 5);
          var punch = 1 + e.flash * 0.16 + Math.sin(e.wob) * 0.03;
          e.mesh.scale.set(punch, 1 / punch, punch);
          e.mesh.position.y = Math.abs(Math.sin(e.wob)) * (e.type === "bicho" ? 0.12 : 0.05);
          /* flotación y parpadeo de fase */
          if (e.type === "fantasma") {
            e.mesh.position.y = 0.18 + Math.sin(t * 3 + e.wob) * 0.12;
            if (e.ghostMat) e.ghostMat.opacity = e.intang > 0 ? 0.28 : 1;
            if (e.ghostLine) e.ghostLine.opacity = e.intang > 0 ? 0.2 : 1;
            e.mesh.scale.set(punch * 1.1, (1 / punch) * 0.9, punch * 1.1);
          }
          if (e.type === "centinela" || e.type === "hidra") e.mesh.position.y = 0.35 + Math.sin(t * 1.6 + e.wob) * 0.14;
          if (e.state === "wind" || e.type === "taladro" && e.state === "charge") {
            e.mesh.scale.setScalar(1 + Math.sin(t * 40) * (e.type === "taladro" ? 0.1 : 0.06));
          }
          /* la torreta y el médico apuntan al jugador aunque se retiren */
          if (e.type === "medico") e.mesh.rotation.y = U.lerpAngle(e.mesh.rotation.y, Math.atan2(nx, nz), 1 - Math.exp(-6 * dt));
        }
      },
    };
    return M;
  };

  A.ENEMY_TYPES = TYPES;
})();