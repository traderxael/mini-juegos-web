/* arena/enemies.js — cuatro tipos de máquina + TITÁN, con modelos
 * caritaturescos, IA y oleadas. */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  var TYPES = {
    bicho: { hp: 30, speed: 4.5, dmg: 10, radius: 0.55, color: 0xff4fd8, score: 10, gems: 1 },
    torreta: { hp: 45, speed: 2.0, dmg: 12, radius: 0.6, color: 0xffc857, score: 18, gems: 2 },
    cargador: { hp: 60, speed: 3.2, dmg: 18, radius: 0.7, color: 0x9dff5c, score: 24, gems: 2 },
    titan: { hp: 1200, speed: 2.2, dmg: 26, radius: 2.1, color: 0x9d7bff, score: 400, gems: 12 },
  };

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

  var BUILDERS = { bicho: modelBicho, torreta: modelTorreta, cargador: modelCargador, titan: modelTitan };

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
        };
        list.push(e);
        return e;
      },
      remove: function (i) {
        var e = list[i];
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
              if (M.onSummon) M.onSummon("bicho", 3);
            }
            if (e.cd <= 0) {
              e.cd = e.phase === 2 ? 2.4 : 3.6;
              var n = e.phase === 2 ? 16 : 12;
              for (var k = 0; k < n; k++) {
                var a = (k / n) * U.TAU + t;
                if (M.onShoot) M.onShoot(e.pos, Math.cos(a), Math.sin(a), 16, e.dmg * 0.6);
              }
            }
          }

          e.pos.x += e.vel.x * dt;
          e.pos.z += e.vel.z * dt;
          var B = A.WORLD.half - e.radius - 0.5;
          e.pos.x = U.clamp(e.pos.x, -B, B);
          e.pos.z = U.clamp(e.pos.z, -B, B);

          /* contacto */
          var rr = e.radius + player.radius;
          if (d < rr && player.alive) {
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
          if (e.state === "wind") e.mesh.scale.setScalar(1 + Math.sin(t * 40) * 0.06);
        }
      },
    };
    return M;
  };

  A.ENEMY_TYPES = TYPES;
})();