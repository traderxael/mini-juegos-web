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

    /* Arma: blaster caricaturesco en la mano derecha. El cañón apunta a +Z
     * (el rig ya gira hacia el apuntado), con aro emisor, célula de energía,
     * empuñadura, fogonazo y retroceso. */
    var weapon = new THREE.Group();
    weapon.position.set(0.44, 0.98, 0.3);
    rig.add(weapon);

    var gunBody = U.body(new THREE.BoxGeometry(0.24, 0.22, 0.46), 0xffc857, 1.08);
    gunBody.position.z = 0.12;
    weapon.add(gunBody);

    /* Cañones: uno por boca de la ráfaga (máximo 3 a la vista). Cada grupo
     * lleva su tubo y su aro emisor; los extra se encienden con "twin". */
    var barrels = [];
    var ringGeo = new THREE.TorusGeometry(0.1, 0.028, 8, 14);
    for (var bi = 0; bi < 3; bi++) {
      var bgrp = new THREE.Group();
      bgrp.position.set((bi - 1) * 0.16, 0, 0);
      var tube = U.body(new THREE.CylinderGeometry(0.075, 0.095, 0.4, 10), 0x2a3560, 1.08);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, 0.02, 0.44);
      var bring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x35e6ff }));
      bring.position.set(0, 0.02, 0.63);
      bgrp.add(tube); bgrp.add(bring);
      bgrp.visible = bi === 1; /* el central arranca activo */
      weapon.add(bgrp);
      barrels.push({ group: bgrp, ring: bring, tube: tube });
    }

    /* Aro extra: se enciende al mejorar los rebotes. */
    var ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 8, 16), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
    ring2.position.set(0, 0.02, 0.5);
    ring2.visible = false;
    weapon.add(ring2);

    var cell = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9dff5c }));
    cell.position.set(0, 0.17, 0.02);
    weapon.add(cell);

    var grip = U.body(new THREE.BoxGeometry(0.11, 0.2, 0.13), 0x1b2244, 1.08);
    grip.position.set(0, -0.18, -0.02);
    grip.rotation.x = -0.25;
    weapon.add(grip);

    /* Punta del cañón: de aquí salen las balas (posición local del muzzle). */
    var muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.02, 0.72);
    weapon.add(muzzle);

    var flash = new THREE.Mesh(
      new THREE.ConeGeometry(0.17, 0.36, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.9 })
    );
    flash.rotation.x = Math.PI / 2; /* el cono apunta a +Z */
    flash.position.set(0, 0.02, 0.88);
    flash.visible = false;
    weapon.add(flash);

    var shadow = A.blobShadow(0.85);
    group.add(shadow);

    var p = {
      group: group,
      rig: rig,
      body: body,
      jet: jet,
      weapon: weapon,
      barrels: barrels,
      ring2: ring2,
      muzzle: muzzle,
      flash: flash,
      muzzleOffset: { x: 0.44, z: 1.02 },
      weaponTier: { barrels: 1, heavy: 0, rapid: 0, bounce: 0, pierce: 0, crit: 0 },
      _offsets: [{ x: 0.44, z: 1.02 }],
      flashT: 0,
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

    /* Posición mundial de la boca del cañón. Se deriva del apuntado (no de la
     * matriz del rig, que aún no se ha actualizado en este frame) para que las
     * balas salgan exactamente por el cañón. `i` elige la boca (0 = central). */
    p.muzzlePos = function (out, i) {
      var o = p._offsets[i || 0] || p._offsets[0];
      var ang = Math.atan2(p.aim.x, p.aim.z);
      var ca = Math.cos(ang), sa = Math.sin(ang);
      out.x = p.pos.x + o.x * ca + o.z * sa;
      out.y = 0.95;
      out.z = p.pos.z - o.x * sa + o.z * ca;
      return out;
    };

    p.muzzleOffsets = function () { return p._offsets; };

    /* Reconstruye el arma a partir de las mejoras: número de bocas, grosor del
     * cuerpo, longitud del cañón, aro extra y tamaño de la célula. Barato: solo
     * toca visibilidad/escala, no crea geometría nueva. */
    p.refreshWeapon = function () {
      var m = p.mods;
      var count = Math.max(1, Math.min(3, m.bullets || 1));
      var heavy = Math.max(0, m.damage - 1);
      var rapid = Math.max(0, m.fireRate - 1);
      p.weaponTier = {
        barrels: count,
        heavy: heavy > 0 ? 1 : 0,
        rapid: rapid > 0 ? 1 : 0,
        bounce: m.bounces > 1 ? 1 : 0,
        pierce: m.pierce > 0 ? 1 : 0,
        crit: m.crit > 0.05 ? 1 : 0,
      };

      for (var i = 0; i < barrels.length; i++) {
        barrels[i].group.visible = i < count;
        barrels[i].group.scale.z = 1 + (m.pierce > 0 ? 0.2 : 0);
        barrels[i].ring.material.color.setHex(m.crit > 0.05 ? 0xff4fd8 : 0x35e6ff);
      }
      ring2.visible = m.bounces > 1;
      gunBody.scale.set(1 + heavy * 0.35, 1 + heavy * 0.3, 1 + heavy * 0.15);
      cell.scale.setScalar(1 + rapid * 0.5);

      p._offsets.length = 0;
      for (i = 0; i < count; i++) {
        var bx = count === 1 ? 0 : (i - (count - 1) / 2) * 0.16;
        p._offsets.push({ x: 0.44 + bx, z: 1.02 + (m.pierce > 0 ? 0.1 : 0) });
      }
      p.muzzleOffset.x = p._offsets[0].x;
      p.muzzleOffset.z = p._offsets[0].z;
      return p.weaponTier;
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
      p.mods.magnet = 3.6; p.mods.pierce = 0; p.mods.crit = 0.05; p.mods.bullets = 1;
      /* mejoras de la fase 1 */
      p.mods.regen = 0; p.mods.armor = 0; p.mods.manaOnKill = 0;
      p.mods.xpMul = 1; p.mods.slowAura = false;
      p.recoil = 0; p.flashT = 0;
      flash.visible = false;
      weapon.position.set(0.44, 0.98, 0.3);
      weapon.rotation.set(0, 0, 0);
      p.refreshWeapon();
      group.position.set(0, 0, 0);
      group.visible = true;
    };

    p.addMana = function (n) { p.mana = U.clamp(p.mana + n, 0, p.maxMana); };

    p.hurt = function (amount) {
      if (!p.alive || p.iframes > 0) return false;
      if (p.shield > 0) { p.shield = 0; p.iframes = 0.5; if (p.onHurt) p.onHurt(0, true); return false; }
      p.hp -= amount * (1 - p.mods.armor);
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
        p.flashT = 0;
        flash.visible = false;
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
      if (p.mods.regen > 0) p.hp = U.clamp(p.hp + p.mods.regen * dt, 0, p.maxHp);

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
        p.flashT = 0.055;
        flash.rotation.z = U.rand(0, U.TAU);
        flash.scale.setScalar(U.rand(0.8, 1.25));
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

      /* Arma: retroceso hacia atrás y culatazo hacia arriba, más el fogonazo. */
      weapon.position.set(0.44, 0.98 + Math.sin(p.walk * 2) * 0.02, 0.3 - p.recoil * 0.11);
      weapon.rotation.x = -p.recoil * 0.34;
      if (p.flashT > 0) {
        p.flashT -= dt;
        if (p.flashT <= 0) { p.flashT = 0; flash.visible = false; }
      }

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