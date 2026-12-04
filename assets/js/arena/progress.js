/* arena/progress.js — cristales de experiencia, subida de nivel,
 * mejoras y director de oleadas (con TITÁN cada 5). */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  A.UPGRADES = [
    { id: "twin", name: "Disparo doble", desc: "+1 proyectil por ráfaga", apply: function (p) { p.mods.bullets = (p.mods.bullets || 1) + 1; } },
    { id: "rapid", name: "Gatillo rápido", desc: "+18% cadencia de tiro", apply: function (p) { p.mods.fireRate *= 1.18; } },
    { id: "heavy", name: "Munición pesada", desc: "+25% daño", apply: function (p) { p.mods.damage *= 1.25; } },
    { id: "bounce", name: "Goma elástica", desc: "+1 rebote en pared", apply: function (p) { p.mods.bounces += 1; } },
    { id: "speed", name: "Botas de luz", desc: "+12% velocidad", apply: function (p) { p.mods.speed *= 1.12; } },
    { id: "dash", name: "Dash recargado", desc: "-30% recarga de dash", apply: function (p) { p.mods.dashCd *= 0.7; } },
    { id: "mana", name: "Flujo de maná", desc: "+40% regeneración", apply: function (p) { p.mods.manaRegen *= 1.4; } },
    { id: "vessel", name: "Vasija arcana", desc: "+40 maná máximo", apply: function (p) { p.maxMana += 40; p.mana = p.maxMana; } },
    { id: "heart", name: "Blindaje", desc: "+30 vida máxima y cura", apply: function (p) { p.maxHp += 30; p.hp = p.maxHp; } },
    { id: "leech", name: "Vampirismo", desc: "Cada kill cura 2", apply: function (p) { p.mods.lifesteal += 2; } },
    { id: "pierce", name: "Perforación", desc: "Los tiros atraviesan +1", apply: function (p) { p.mods.pierce += 1; } },
    { id: "crit", name: "Punto débil", desc: "+12% probabilidad de crítico", apply: function (p) { p.mods.crit += 0.12; } },
    { id: "magnet", name: "Imán", desc: "+2 m de atracción", apply: function (p) { p.mods.magnet += 2; } },
    { id: "velvet", name: "Bala sedosa", desc: "+20% velocidad de bala", apply: function (p) { p.mods.bulletSpeed *= 1.2; } },
    { id: "sed", name: "Sed arcana", desc: "+2 maná por enemigo vencido", apply: function (p) { p.mods.manaOnKill += 2; } },
    { id: "glass", name: "Filo de cristal", desc: "+35% daño, -15% vida máxima", apply: function (p) {
        p.mods.damage *= 1.35;
        p.maxHp = Math.max(20, Math.round(p.maxHp * 0.85));
        p.hp = Math.min(p.hp, p.maxHp);
      } },
    { id: "regen", name: "Regeneración", desc: "+1 vida por segundo", apply: function (p) { p.mods.regen += 1; } },
    { id: "frost", name: "Aura de escarcha", desc: "Enemigos cercanos -20% velocidad", apply: function (p) { p.mods.slowAura = true; } },
    { id: "sabio", name: "Sabiduría arcana", desc: "+25% experiencia", apply: function (p) { p.mods.xpMul *= 1.25; } },
    { id: "guard", name: "Piel de piedra", desc: "-20% daño recibido", apply: function (p) { p.mods.armor = Math.min(0.6, p.mods.armor + 0.2); } },
  ];

  A.createProgress = function (scene, player, enemies, hooks) {
    var root = new THREE.Group();
    scene.add(root);

    var gemGeo = new THREE.OctahedronGeometry(0.26, 0);
    var gemMat = new THREE.MeshBasicMaterial({ color: 0x9dff5c });
    var gems = [];

    function spawnGem(x, z, value) {
      var m = new THREE.Mesh(gemGeo, gemMat);
      m.position.set(x, 0.5, z);
      root.add(m);
      gems.push({ mesh: m, vx: U.rand(-2, 2), vz: U.rand(-2, 2), v: value || 1, t: Math.random() * 6 });
    }

    var P = {
      level: 1,
      xp: 0,
      xpNeed: 8,
      wave: 0,
      waveState: "idle",
      waveT: 0,
      budget: 0,
      spawnT: 0,
      pending: 0,
      gems: gems,
      spawnGem: spawnGem,

      reset: function () {
        for (var i = gems.length - 1; i >= 0; i--) { root.remove(gems[i].mesh); }
        gems.length = 0;
        P.level = 1; P.xp = 0; P.xpNeed = 8;
        P.wave = 0; P.waveState = "idle"; P.waveT = 0; P.budget = 0; P.spawnT = 0; P.pending = 0;
      },

      addXp: function (n) {
        P.xp += n * (player.mods.xpMul || 1);
        while (P.xp >= P.xpNeed) {
          P.xp -= P.xpNeed;
          P.level++;
          P.xpNeed = 8 + (P.level - 1) * 5;
          P.pending++;
          if (hooks.onLevelUp) hooks.onLevelUp(P.rollUpgrades());
        }
      },

      rollUpgrades: function () {
        var pool = U.shuffle(A.UPGRADES.slice()).slice(0, 3);
        return pool;
      },

      applyUpgrade: function (id) {
        for (var i = 0; i < A.UPGRADES.length; i++) {
          if (A.UPGRADES[i].id === id) {
            A.UPGRADES[i].apply(player);
            /* El arma se reconstruye según las mejoras (bocas, grosor, aro...). */
            if (player.onUpgrade) player.onUpgrade(id);
            return true;
          }
        }
        return false;
      },

      startWave: function (n) {
        P.wave = n;
        P.waveState = "active";
        P.budget = 4 + Math.floor(n * 2.2);
        P.spawnT = 0;
        if (n % 5 === 0) {
          /* rota entre TITÁN, HIDRA y CENTINELA */
          enemies.spawn(A.bossForWave(n), n);
          if (hooks.onBoss) hooks.onBoss(n);
        }
        if (hooks.onWave) hooks.onWave(n);
      },

      update: function (dt, t) {
        /* --- cristales --- */
        for (var i = gems.length - 1; i >= 0; i--) {
          var g = gems[i];
          var dx = player.pos.x - g.mesh.position.x, dz = player.pos.z - g.mesh.position.z;
          var d = Math.hypot(dx, dz) || 0.0001;
          g.t += dt * 3;
          if (d < player.mods.magnet) {
            var pull = 14 * dt;
            g.mesh.position.x += (dx / d) * pull;
            g.mesh.position.z += (dz / d) * pull;
          } else {
            g.mesh.position.x += g.vx * dt;
            g.mesh.position.z += g.vz * dt;
            g.vx *= 0.9; g.vz *= 0.9;
          }
          g.mesh.position.y = 0.5 + Math.sin(g.t) * 0.12;
          g.mesh.rotation.y += dt * 2.5;
          if (d < 0.9) {
            player.addMana(2);
            if (hooks.onGem) hooks.onGem(g.v);
            P.addXp(g.v);
            root.remove(g.mesh);
            gems.splice(i, 1);
          } else if (d > 90) {
            root.remove(g.mesh);
            gems.splice(i, 1);
          }
        }

        /* --- director de oleadas --- */
        if (P.waveState === "idle") {
          P.waveT -= dt;
          if (P.waveT <= 0) P.startWave(P.wave + 1);
          return;
        }

        if (P.waveState === "active") {
          P.spawnT -= dt;
          if (P.budget > 0 && P.spawnT <= 0 && enemies.list.length < 70) {
            P.spawnT = Math.max(0.22, 0.95 - P.wave * 0.05);
            P.budget--;
            /* mezcla ponderada: cada tipo nuevo entra en su oleada */
            var pool = [["bicho", 1]];
            if (P.wave >= 2) pool.push(["torreta", 0.8]);
            if (P.wave >= 3) pool.push(["cargador", 0.7]);
            if (P.wave >= 4) pool.push(["fantasma", 0.6]);
            if (P.wave >= 5) pool.push(["estallido", 0.55]);
            if (P.wave >= 6) pool.push(["medico", 0.4]);
            if (P.wave >= 7) pool.push(["taladro", 0.5]);
            var total = 0, k;
            for (k = 0; k < pool.length; k++) total += pool[k][1];
            var pick = Math.random() * total, type = pool[0][0];
            for (k = 0; k < pool.length; k++) {
              pick -= pool[k][1];
              if (pick <= 0) { type = pool[k][0]; break; }
            }
            var e = enemies.spawn(type, P.wave);
            var ang = Math.random() * U.TAU;
            var R = A.WORLD.half - 3;
            e.pos.set(Math.cos(ang) * R * U.rand(0.7, 1), 0, Math.sin(ang) * R * U.rand(0.7, 1));
          }
          if (P.budget <= 0 && enemies.list.length === 0) {
            P.waveState = "break";
            P.waveT = 2.2;
            if (hooks.onWaveClear) hooks.onWaveClear(P.wave);
          }
        } else if (P.waveState === "break") {
          P.waveT -= dt;
          if (P.waveT <= 0) { P.waveState = "idle"; P.waveT = 0.6; }
        }
      },
    };

    P.reset();
    return P;
  };
})();