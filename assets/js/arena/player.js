/* arena/player.js — el dron de luz: modelo caritaturesco, movimiento,
 * apuntado, disparo con rebotes, dash, HP y maná. */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  A.SPELLS = {
    pulse: { cost: 40, key: "E", name: "PULSO" },
    shield: { cost: 30, key: "Q", name: "ESCUDO" },
    heal: { cost: 50, key: "F", name: "CURAR" },
  };

  A.createPlayer = function (scene) {
    var group = new THREE.Group();
    scene.add(group);

    var rig = new THREE.Group();
    group.add(rig);

    /* Cuerpo: cápsula redondeada + contorno grueso. */
    var body = U.body(new THREE.CapsuleGeometry(0.52, 0.62, 8, 16), 0x35e6ff, 1.09);
    body.material = body.material.clone(); /* propio: el emisor cambia con el escudo */
    body.position.y = 0.95;
    rig.add(body);

    /* Visor oscuro y ojos saltones. */
    var visor = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), U.toon(0x101a34));
    visor.scale.set(1, 0.62, 0.55);
    visor.position.set(0, 1.12, 0.34);
    rig.add(visor);
    U.eyes(rig, { sep: 0.17, y: 1.14, z: 0.52, r: 0.13 });

    /* Antena con bombilla. */
    var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6), U.toon(0x2a3560));
    stalk.position.set(0, 1.52, 0);
    rig.add(stalk);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc857 }));
    bulb.position.set(0, 1.72, 0);
    rig.add(bulb);

    /* Chorro del jet (se estira al moverse). */
    var jet = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.7, 10), new THREE.MeshBasicMaterial({ color: 0x9d7bff, transparent: true, opacity: 0.85 }));
    jet.rotation.x = Math.PI;
    jet.position.y = 0.42;
    rig.add(jet);

    var shadow = A.blobShadow(0.85);
    group.add(shadow);

    var p = {
      group: group,
      rig: rig,
      body: body,
      jet: jet,
      pos: new THREE.Vector3(0, 0, 0),
      vel: new THREE.Vector3(),
      aim: new THREE.Vector3(0, 0, 1),
      radius: 0.62,
      hp: 100,
      maxHp: 100,
      mana: 100,
      maxMana: 100,
      shield: 0,
      iframes: 0,
      dashCd: 0,
      dashTime: 0,
      dashDir: new THREE.Vector3(0, 0, 1),
      fireCd: 0,
      alive: true,
      walk: 0,
      recoil: 0,
      mods: {
        speed: 1, fireRate: 1, damage: 1, bulletSpeed: 1, bounces: 1,
        manaRegen: 1, dashCd: 1, lifesteal: 0, magnet: 3.6, pierce: 0, crit: 0.05,
      },
      onFire: null,
      onDash: null,
      onCast: null,
      onHurt: null,
    };

    p.reset = function () {
      p.pos.set(0, 0, 0);
      p.vel.set(0, 0, 0);
      p.hp = p.maxHp = 100;
      p.mana = p.maxMana = 100;
      p.shield = 0; p.iframes = 0; p.dashCd = 0; p.dashTime = 0; p.fireCd = 0;
      p.alive = true;
      p.mods.speed = 1; p.mods.fireRate = 1; p.mods.damage = 1; p.mods.bulletSpeed = 1;
      p.mods.bounces = 1; p.mods.manaRegen = 1; p.mods.dashCd = 1; p.mods.lifesteal = 0;
      p.mods.magnet = 3.6; p.mods.pierce = 0; p.mods.crit = 0.05;
      group.position.set(0, 0, 0);
      group.visible = true;
    };

    p.addMana = function (n) { p.mana = U.clamp(p.mana + n, 0, p.maxMana); };

    p.hurt = function (amount) {
      if (!p.alive || p.iframes > 0) return false;
      if (p.shield > 0) { p.shield = 0; p.iframes = 0.5; if (p.onHurt) p.onHurt(0, true); return false; }
      p.hp -= amount;
      p.iframes = 0.6;
      if (p.onHurt) p.onHurt(amount, false);
      if (p.hp <= 0) { p.hp = 0; p.alive = false; }
      return true;
    };

    p.heal = function (n) { p.hp = U.clamp(p.hp + n, 0, p.maxHp); };

    p.tryCast = function (kind) {
      var s = A.SPELLS[kind];
      if (!s || p.mana < s.cost || !p.alive) return false;
      p.mana -= s.cost;
      if (p.onCast) p.onCast(kind);
      return true;
    };

    p.update = function (dt, input) {
      if (!p.alive) {
        p.rig.rotation.z = U.damp(p.rig.rotation.z, Math.PI / 2, 6, dt);
        p.rig.position.y = U.damp(p.rig.position.y, -0.35, 6, dt);
        return;
      }

      /* --- movimiento --- */
      var mx = input.moveX, mz = input.moveZ;
      var len = Math.hypot(mx, mz);
      if (len > 1) { mx /= len; mz /= len; }

      if (p.dashTime > 0) {
        p.dashTime -= dt;
        p.vel.copy(p.dashDir).multiplyScalar(26);
      } else {
        var target = 9 * p.mods.speed;
        p.vel.x = U.damp(p.vel.x, mx * target, 14, dt);
        p.vel.z = U.damp(p.vel.z, mz * target, 14, dt);
      }
      p.pos.x += p.vel.x * dt;
      p.pos.z += p.vel.z * dt;

      /* --- límites de la arena --- */
      var B = A.WORLD.half - p.radius - 0.4;
      if (p.pos.x < -B) { p.pos.x = -B; p.vel.x = 0; }
      if (p.pos.x > B) { p.pos.x = B; p.vel.x = 0; }
      if (p.pos.z < -B) { p.pos.z = -B; p.vel.z = 0; }
      if (p.pos.z > B) { p.pos.z = B; p.vel.z = 0; }

      /* --- apuntado --- */
      if (input.hasAim) p.aim.set(input.aimX, 0, input.aimZ);
      if (p.aim.lengthSq() < 0.0001) p.aim.set(0, 0, 1);
      p.aim.normalize();

      /* --- timers --- */
      p.iframes = Math.max(0, p.iframes - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);
      p.fireCd = Math.max(0, p.fireCd - dt);
      p.mana = U.clamp(p.mana + 6 * p.mods.manaRegen * dt, 0, p.maxMana);

      /* --- dash --- */
      if (input.dash && p.dashCd <= 0) {
        p.dashDir.set(mx || p.aim.x, 0, mz || p.aim.z);
        if (p.dashDir.lengthSq() < 0.001) p.dashDir.copy(p.aim);
        p.dashDir.normalize();
        p.dashTime = 0.16;
        p.iframes = Math.max(p.iframes, 0.32);
        p.dashCd = 1.6 * p.mods.dashCd;
        if (p.onDash) p.onDash();
      }

      /* --- disparo --- */
      if (input.firing && p.fireCd <= 0) {
        p.fireCd = 0.14 / p.mods.fireRate;
        p.recoil = 1;
        if (p.onFire) p.onFire(p.pos, p.aim);
      }

      /* --- transform --- */
      group.position.set(p.pos.x, 0, p.pos.z);
      var want = Math.atan2(p.aim.x, p.aim.z);
      rig.rotation.y = U.lerpAngle(rig.rotation.y, want, 1 - Math.exp(-18 * dt));

      p.walk += dt * (2 + Math.hypot(p.vel.x, p.vel.z) * 1.4);
      p.recoil = U.damp(p.recoil, 0, 12, dt);
      rig.position.y = Math.sin(p.walk * 2) * 0.05 + p.recoil * 0.06;
      body.scale.set(1 + p.recoil * 0.06, 1 - p.recoil * 0.08, 1 + p.recoil * 0.06);
      jet.scale.y = 0.7 + Math.min(1.4, Math.hypot(p.vel.x, p.vel.z) * 0.12) + Math.sin(p.walk * 6) * 0.08;

      /* Parpadeo al recibir daño. */
      rig.visible = p.iframes > 0 ? Math.floor(p.iframes * 20) % 2 === 0 : true;
      if (p.shield > 0) {
        p.shield -= dt;
        body.material.emissive.setHex(0x1a4a80);
      } else {
        body.material.emissive.setHex(0x000000);
      }
    };

    p.reset();
    return p;
  };
})();