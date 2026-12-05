/* arena/main.js — núcleo del juego: render, cámara, entrada, combate,
 * puntuación y máquina de estados. */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  var canvas = document.getElementById("world");
  var renderer = null;
  try {
    // Sin MSAA a propósito: con la estética neón el borde duro casi no se nota y
    // `setPixelRatio` hasta 1.5 ya hace de suavizado en pantallas HiDPI. En
    // renderizado por software (SwiftShader, sin GPU) MSAA costaba ~30% de FPS.
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  } catch (err) {
    document.getElementById("noWebgl").classList.add("on");
    return;
  }

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 220);
  var world = A.createWorld(scene);
  var player = A.createPlayer(scene);
  var enemies = A.createEnemies(scene);
  var hud = A.createHUD(null);

  var raycaster = new THREE.Raycaster();
  var aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  var ndc = new THREE.Vector2();
  var aimPoint = new THREE.Vector3();

  var keys = {};
  var input = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 1, hasAim: false, firing: false, dash: false };
  var state = "menu";
  var score = 0, best = MJ.Store.get("arena:best", 0), kills = 0;
  var combo = 1, comboT = 0, comboKills = 0;
  var elapsed = 0, shake = 0, time = 0;
  /* Fase 2 (feel): hit-stop congela la física unos ms al golpear/matar, y la
   * racha premia encadenar muertes sin dejar de disparar. */
  var hitStop = 0, streak = 0, streakT = 0;
  var fps = 60, frames = 0, fpsT = 0;
  var bossRef = null;

  /* ---------- Fase 3: ajustes + historial ----------
   * Se guardan como un solo objeto JSON en mj:arena:settings. Todo valor
   * inválido (JSON roto, tipos raros, fuera de rango) cae a los valores por
   * defecto: nunca romper el arranque por un localStorage corrupto. */
  var DEFAULT_SETTINGS = { volume: 0.8, quality: "high", shake: true, particles: "high" };
  function sanitizeSettings(raw) {
    var s = { volume: DEFAULT_SETTINGS.volume, quality: DEFAULT_SETTINGS.quality, shake: true, particles: DEFAULT_SETTINGS.particles };
    if (!raw || typeof raw !== "object") return s;
    var v = Number(raw.volume);
    if (isFinite(v)) s.volume = Math.max(0, Math.min(1, v));
    if (raw.quality === "high" || raw.quality === "med" || raw.quality === "low") s.quality = raw.quality;
    if (raw.shake === true || raw.shake === false) s.shake = raw.shake;
    if (raw.particles === "high" || raw.particles === "low" || raw.particles === "off") s.particles = raw.particles;
    return s;
  }
  var settings = sanitizeSettings(MJ.Store.get("arena:settings", null));
  function saveSettings() { MJ.Store.set("arena:settings", settings); }

  function qualityDprCap() {
    var dpr = window.devicePixelRatio || 1;
    if (settings.quality === "low") return 1;
    if (settings.quality === "med") return Math.min(dpr, 1.25);
    return Math.min(dpr, 2);
  }
  function applyQuality() {
    renderer.setPixelRatio(qualityDprCap());
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  function particleFactor() {
    if (settings.particles === "off") return 0;
    if (settings.particles === "low") return 0.45;
    return 1;
  }
  function shakeMul() { return settings.shake ? 1 : 0; }

  /* Historial de partidas: máx. 8, solo entradas saneadas. */
  function sanitizeHistory(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    for (var i = 0; i < raw.length && out.length < 8; i++) {
      var e = raw[i];
      if (!e || typeof e !== "object") continue;
      var sc = Number(e.score), wv = Number(e.wave), kl = Number(e.kills), tm = Number(e.time);
      if (!isFinite(sc) || !isFinite(wv)) continue;
      out.push({ score: Math.floor(sc), wave: Math.floor(wv), kills: isFinite(kl) ? Math.floor(kl) : 0, time: isFinite(tm) ? tm : 0, date: typeof e.date === "string" ? e.date : "" });
    }
    return out;
  }
  var history = sanitizeHistory(MJ.Store.get("arena:history", null));
  function renderHistory() {
    var lists = [hud.el.historyList, hud.el.historyListOver];
    for (var q = 0; q < lists.length; q++) {
      var ul = lists[q];
      if (!ul) continue;
      ul.innerHTML = "";
      if (!history.length) {
        var li0 = document.createElement("li");
        li0.className = "history-empty";
        li0.textContent = "Aún no hay partidas guardadas. ¡Juega la primera!";
        ul.appendChild(li0);
        continue;
      }
      for (var i = 0; i < history.length; i++) {
        var h = history[i];
        var li = document.createElement("li");
        var left = document.createElement("span");
        left.textContent = "Oleada " + h.wave + " · " + h.kills + " bichos · " + MJ.fmtTime(h.time);
        var right = document.createElement("b");
        right.textContent = h.score;
        li.appendChild(left); li.appendChild(right);
        ul.appendChild(li);
      }
    }
  }

  var bullets = [], eBullets = [], parts = [];
  var bulletGeo = new THREE.SphereGeometry(0.16, 8, 6);
  var bulletMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  /* Estela: un prisma fino que apunta hacia atrás. Comparte geometría y
   * material entre todas las balas (un solo material, cero coste extra). */
  var trailGeo = new THREE.BoxGeometry(0.07, 0.07, 1.1);
  trailGeo.translate(0, 0, -0.55);
  var trailMat = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.5 });
  var eBulletGeo = new THREE.SphereGeometry(0.22, 8, 6);
  var eBulletMat = new THREE.MeshBasicMaterial({ color: 0xff5d6c });
  var partGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  var partMats = {
    cyan: new THREE.MeshBasicMaterial({ color: 0x35e6ff }),
    magenta: new THREE.MeshBasicMaterial({ color: 0xff4fd8 }),
    lime: new THREE.MeshBasicMaterial({ color: 0x9dff5c }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffc857 }),
    violet: new THREE.MeshBasicMaterial({ color: 0x9d7bff }),
  };

  /* ---------- efectos ---------- */
  function burst(x, y, z, color, n, power) {
    var pf = particleFactor();
    if (pf <= 0) return;
    var mat = partMats[color] || partMats.cyan;
    var count = Math.ceil((U.reducedMotion() ? n / 3 : n) * pf);
    for (var i = 0; i < count && parts.length < 110; i++) {
      var m = new THREE.Mesh(partGeo, mat);
      m.position.set(x, y, z);
      scene.add(m);
      parts.push({ mesh: m, vx: U.rand(-1, 1) * power, vy: U.rand(0.4, 1.4) * power, vz: U.rand(-1, 1) * power, life: U.rand(0.3, 0.7) });
    }
  }

  function updateParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      p.vy -= 12 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 4;
      p.mesh.scale.setScalar(Math.max(0.01, p.life * 1.6));
      if (p.life <= 0 || p.mesh.position.y < 0) {
        scene.remove(p.mesh);
        parts.splice(i, 1);
      }
    }
  }

  /* ---------- disparos ---------- */
  var shotsFired = 0;
  function spawnBullet(x, z, dx, dz) {
    if (bullets.length > 220) return;
    shotsFired++;
    var m = new THREE.Mesh(bulletGeo, bulletMat);
    m.position.set(x, 0.95, z);
    /* Estela orientada: el prisma cuelga hacia -z local, así que basta con
     * girarlo al ángulo del disparo. */
    var tr = new THREE.Mesh(trailGeo, trailMat);
    tr.rotation.y = Math.atan2(dx, dz);
    m.add(tr);
    scene.add(m);
    var crit = Math.random() < player.mods.crit;
    bullets.push({
      mesh: m, x: x, z: z,
      vx: dx * 45 * player.mods.bulletSpeed, vz: dz * 45 * player.mods.bulletSpeed,
      dmg: 12 * player.mods.damage * (crit ? 2 : 1), crit: crit,
      bounces: player.mods.bounces, pierce: player.mods.pierce, banked: false, life: 2.4,
    });
  }

  /* ---------- arma del jugador ---------- */
  /* El cañón escupe desde su boca real (no desde el centro del jugador), con
   * abanico si hay mejora de disparo doble, fogonazo, sonido y leve patada de
   * cámara. Sin esto el jugador quedaba sin disparos. */
  var muzzleWorld = new THREE.Vector3();
  player.onFire = function (pos, aim) {
    var mouths = player.muzzleOffsets();
    var n = player.mods.bullets || 1;
    var base = Math.atan2(aim.x, aim.z);
    for (var i = 0; i < n; i++) {
      /* Reparte la ráfaga entre las bocas visibles (1, 2 o 3 cañones). */
      player.muzzlePos(muzzleWorld, i % mouths.length);
      var off = n === 1 ? 0 : (i - (n - 1) / 2) * 0.09;
      var a = base + off;
      spawnBullet(muzzleWorld.x, muzzleWorld.z, Math.sin(a), Math.cos(a));
    }
    player.muzzlePos(muzzleWorld, 0);
    burst(muzzleWorld.x, 1.0, muzzleWorld.z, "amber", 2, 2.2);
    A.Audio.shoot();
    shake = Math.max(shake, 0.05);
  };
  /* Al elegir carta, el arma cambia de forma (bocas, grosor, aro, célula). */
  player.onUpgrade = function () { player.refreshWeapon(); };
  /* Recibir daño también congela un instante (salvo si el escudo absorbe). */
  player.onHurt = function (amount, blocked) {
    if (!blocked && amount > 0) hitStop = Math.max(hitStop, 0.08);
  };

  /* ---- ganchos de enemigos (fase 1) ---- */
  enemies.onShoot = function (pos, dx, dz, speed, dmg) {
    spawnEBullet(pos.x, pos.z, dx, dz, speed, dmg);
  };
  enemies.onSummon = function (type, count, pos) {
    for (var s = 0; s < count; s++) {
      var a = (s / count) * U.TAU + Math.random() * 0.5;
      var e = enemies.spawn(type, 1);
      if (!e) continue;
      e.pos.x = U.clamp(pos.x + Math.cos(a) * 3.4, -A.WORLD.half + 1, A.WORLD.half - 1);
      e.pos.z = U.clamp(pos.z + Math.sin(a) * 3.4, -A.WORLD.half + 1, A.WORLD.half - 1);
      e.mesh.position.copy(e.pos);
    }
  };
  enemies.onDeath = function (e) {
    /* el estallido revienta en una corona de balas */
    if (e.type !== "estallido") return;
    for (var s = 0; s < 8; s++) {
      var a = (s / 8) * U.TAU;
      spawnEBullet(e.pos.x, e.pos.z, Math.sin(a), Math.cos(a), 16, e.dmg * 0.7);
    }
  };

  function spawnEBullet(x, z, dx, dz, speed, dmg) {
    if (eBullets.length > 160) return;
    var m = new THREE.Mesh(eBulletGeo, eBulletMat);
    m.position.set(x, 0.9, z);
    scene.add(m);
    eBullets.push({ mesh: m, x: x, z: z, vx: dx * speed, vz: dz * speed, dmg: dmg, life: 4 });
  }

  function killBullet(i) {
    scene.remove(bullets[i].mesh);
    bullets.splice(i, 1);
  }
  function killEBullet(i) {
    scene.remove(eBullets[i].mesh);
    eBullets.splice(i, 1);
  }

  /* ---------- progreso / oleadas ---------- */
  var progress = A.createProgress(scene, player, enemies, {
    onLevelUp: function (cards) {
      if (state !== "playing") return;
      state = "cards";
      hud.show("cards");
      renderCards(cards);
      A.Audio.levelUp();
    },
    onWave: function (n) {
      hud.banner("OLEADA " + n, n % 5 === 0 ? "boss" : "");
      A.Audio.wave();
      if (n % 5 === 0) A.Audio.boss();
    },
    onWaveClear: function (n) {
      player.heal(8);
      player.addMana(15);
      hud.banner("OLEADA " + n + " SUPERADA", "good");
    },
    onBoss: function () {
      bossRef = enemies.list[enemies.list.length - 1];
      hud.el.bossBar.classList.add("on");
    },
    onGem: function () { score += 1; A.Audio.gem(); },
  });

  function renderCards(cards) {
    hud.el.cardsList.innerHTML = "";
    cards.forEach(function (c, i) {
      var b = document.createElement("button");
      b.className = "arena-card";
      b.innerHTML = '<span class="k">' + (i + 1) + "</span><b>" + c.name + "</b><em>" + c.desc + "</em>";
      b.addEventListener("click", function () { chooseUpgrade(c.id); });
      hud.el.cardsList.appendChild(b);
    });
  }

  function chooseUpgrade(id) {
    if (state !== "cards") return;
    progress.applyUpgrade(id);
    A.Audio.click();
    progress.pending--;
    if (progress.pending > 0) {
      renderCards(progress.rollUpgrades());
      return;
    }
    state = "playing";
    hud.show(null);
  }

  /* ---------- daño ---------- */
  function damageEnemy(e, dmg, crit, index) {
    if (e.intang > 0) return; /* intangible: inmune */
    e.hp -= dmg;
    e.flash = 1;
    hud.damage(e.pos, Math.round(dmg), crit);
    if (e.hp <= 0) {
      var i = enemies.list.indexOf(e);
      if (i >= 0) {
        burst(e.pos.x, 0.8, e.pos.z, e.type === "bicho" ? "magenta" : e.type === "cargador" ? "lime" : e.type === "titan" ? "violet" : "amber", e.type === "titan" ? 40 : 10, e.type === "titan" ? 9 : 4);
        enemies.remove(i);
        if (enemies.onDeath) enemies.onDeath(e);
        if (A.isBoss(e.type)) { bossRef = null; hud.el.bossBar.classList.remove("on"); shake = 1.2; }
        kills++;
        comboKills++;
        comboT = 2.5;
        combo = Math.min(5, 1 + comboKills * 0.05);
        score += Math.round(e.score * combo);
        /* Racha: muertes encadenadas en 2.6 s. Cada 5 suma bonus y avisa. */
        streak++; streakT = 2.6;
        if (streak === 5 || streak === 10 || streak === 15 || (streak > 15 && streak % 5 === 0)) {
          score += streak * 4;
          hud.banner("¡RACHA x" + streak + "!", "good");
          A.Audio.levelUp();
        }
        /* Hit-stop: el golpe se siente (0.035 s, 0.12 s si es jefe). */
        hitStop = Math.max(hitStop, A.isBoss(e.type) ? 0.12 : 0.035);
        player.addMana(1 + (player.mods.manaOnKill || 0));
        if (player.mods.lifesteal) player.heal(player.mods.lifesteal);
        for (var g = 0; g < e.gems; g++) progress.spawnGem(e.pos.x + U.rand(-0.6, 0.6), e.pos.z + U.rand(-0.6, 0.6), 1);
        A.Audio.kill();
        shake = Math.max(shake, e.type === "titan" ? 1.2 : 0.22);
      }
    } else {
      A.Audio.hit();
    }
  }

  /* ---------- update ---------- */
  function updateBullets(dt) {
    var B = A.WORLD.half - 0.6;
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;

      var bounced = false;
      if (b.x < -B) { b.x = -B; b.vx = Math.abs(b.vx); bounced = true; }
      else if (b.x > B) { b.x = B; b.vx = -Math.abs(b.vx); bounced = true; }
      if (b.z < -B) { b.z = -B; b.vz = Math.abs(b.vz); bounced = true; }
      else if (b.z > B) { b.z = B; b.vz = -Math.abs(b.vz); bounced = true; }
      if (bounced) {
        if (b.bounces > 0) {
          b.bounces--;
          b.banked = true;
          burst(b.x, 0.9, b.z, "cyan", 4, 3);
          A.Audio.hit();
        } else {
          killBullet(i);
          continue;
        }
      }

      b.mesh.position.set(b.x, 0.95, b.z);

      var hit = false;
      for (var j = enemies.list.length - 1; j >= 0; j--) {
        var e = enemies.list[j];
        var rr = e.radius + 0.28;
        if (e.intang > 0) continue; /* fantasma intangible: los tiros pasan de largo */
        if (U.dist2(b.x, b.z, e.pos.x, e.pos.z) < rr * rr) {
          var mult = b.banked ? 1.5 : 1;
          damageEnemy(e, b.dmg * mult, b.crit, j);
          if (b.banked) {
            player.addMana(4);
            score += 5;
            hud.banner("¡BANCO!", "good");
          }
          hit = true;
          break;
        }
      }
      if (hit) {
        if (b.pierce > 0) { b.pierce--; } else { killBullet(i); continue; }
      }
      if (b.life <= 0) killBullet(i);
    }

    for (var k = eBullets.length - 1; k >= 0; k--) {
      var eb = eBullets[k];
      eb.life -= dt;
      eb.x += eb.vx * dt;
      eb.z += eb.vz * dt;
      eb.mesh.position.set(eb.x, 0.9, eb.z);
      var rad = player.radius + 0.3;
      if (player.alive && U.dist2(eb.x, eb.z, player.pos.x, player.pos.z) < rad * rad) {
        player.hurt(eb.dmg);
        burst(eb.x, 0.9, eb.z, "magenta", 5, 3);
        killEBullet(k);
        continue;
      }
      if (eb.life <= 0 || Math.abs(eb.x) > A.WORLD.half || Math.abs(eb.z) > A.WORLD.half) killEBullet(k);
    }
  }

  function updateCamera(dt) {
    var tx = player.pos.x + player.aim.x * 2.2;
    var tz = player.pos.z + player.aim.z * 2.2;
    var offY = 23, offZ = 17;
    var wantX = tx, wantZ = tz + offZ;
    camera.position.x = U.damp(camera.position.x, wantX, 6, dt);
    camera.position.z = U.damp(camera.position.z, wantZ, 6, dt);
    camera.position.y = U.damp(camera.position.y, offY, 6, dt);
    if (shake > 0.001) {
      var sm = shakeMul();
      camera.position.x += U.rand(-1, 1) * shake * 0.6 * sm;
      camera.position.y += U.rand(-1, 1) * shake * 0.4 * sm;
      shake = U.damp(shake, 0, 7, dt);
    }
    camera.lookAt(tx, 0.6, tz - 1.5);
  }

  function updateHUD() {
    hud.el.hpFill.style.width = (player.hp / player.maxHp) * 100 + "%";
    hud.el.hpText.textContent = Math.ceil(player.hp) + " / " + player.maxHp;
    hud.el.manaFill.style.width = (player.mana / player.maxMana) * 100 + "%";
    hud.el.manaText.textContent = Math.floor(player.mana) + " / " + player.maxMana;
    hud.el.score.textContent = score;
    hud.el.best.textContent = Math.max(best, score);
    hud.el.wave.textContent = progress.wave;
    hud.el.time.textContent = MJ.fmtTime(elapsed);
    hud.el.level.textContent = progress.level;
    hud.el.xpFill.style.width = (progress.xp / progress.xpNeed) * 100 + "%";
    hud.el.combo.textContent = combo > 1 ? "x" + combo.toFixed(2) : "";
    hud.setSpells(player);
    if (bossRef && enemies.list.indexOf(bossRef) >= 0) {
      hud.el.bossFill.style.width = Math.max(0, bossRef.hp / bossRef.maxHp) * 100 + "%";
    }
  }

  /* ---------- flujo ---------- */
  function startGame() {
    A.Audio.unlock();
    player.reset();
    enemies.clear();
    progress.reset();
    for (var i = bullets.length - 1; i >= 0; i--) killBullet(i);
    for (var k = eBullets.length - 1; k >= 0; k--) killEBullet(k);
    for (var p = parts.length - 1; p >= 0; p--) { scene.remove(parts[p].mesh); }
    parts.length = 0;
    score = 0; kills = 0; combo = 1; comboKills = 0; comboT = 0; elapsed = 0;
    shake = 0; bossRef = null; hitStop = 0; streak = 0; streakT = 0;
    hud.el.bossBar.classList.remove("on");
    hud.show(null);
    state = "playing";
    progress.waveState = "idle";
    progress.waveT = 1.2;
    hud.banner("¡A LA ARENA!", "good");
  }

  function gameOver() {
    state = "over";
    A.Audio.over();
    var isBest = score > best;
    if (isBest) { best = score; MJ.Store.set("arena:best", best); }
    hud.el.statKills.textContent = kills;
    hud.el.statWave.textContent = progress.wave;
    hud.el.statScore.textContent = score;
    hud.el.statTime.textContent = MJ.fmtTime(elapsed);
    hud.el.statBest.textContent = best;
    hud.el.newBest.classList.toggle("on", isBest);
    /* Fase 3: la partida entra en el historial (máx. 8, lo más reciente primero). */
    history.unshift({ score: score, wave: progress.wave, kills: kills, time: Math.round(elapsed), date: new Date().toISOString() });
    history = history.slice(0, 8);
    MJ.Store.set("arena:history", history);
    renderHistory();
    hud.show("over");
    burst(player.pos.x, 1, player.pos.z, "cyan", 24, 6);
  }

  function togglePause(force) {
    if (state === "playing" && force !== false) {
      state = "paused";
      /* Fase 3: resumen en vivo de la partida al pausar. */
      hud.el.pauseScore.textContent = score;
      hud.el.pauseWave.textContent = progress.wave;
      hud.el.pauseKills.textContent = kills;
      hud.el.pauseTime.textContent = MJ.fmtTime(elapsed);
      hud.show("pause");
    } else if (state === "paused" && force !== true) {
      state = "playing";
      hud.show(null);
    }
  }

  /* ---------- entrada ---------- */
  function updateAim() {
    raycaster.setFromCamera(ndc, camera);
    if (raycaster.ray.intersectPlane(aimPlane, aimPoint)) {
      input.aimX = aimPoint.x - player.pos.x;
      input.aimZ = aimPoint.z - player.pos.z;
      input.hasAim = true;
    }
  }

  window.addEventListener("keydown", function (e) {
    keys[e.code] = true;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(e.code) >= 0) e.preventDefault();
    if (e.code === "Space") input.dash = true;
    if (e.code === "KeyE") { if (player.tryCast("pulse")) doPulse(); }
    if (e.code === "KeyQ") { if (player.tryCast("shield")) doShield(); }
    if (e.code === "KeyF") { if (player.tryCast("heal")) doHeal(); }
    if (e.code === "Escape") {
      if (state === "playing" || state === "paused") togglePause();
    }
    if (state === "cards" && ["Digit1", "Digit2", "Digit3"].indexOf(e.code) >= 0) {
      var idx = Number(e.code.slice(5)) - 1;
      var btn = hud.el.cardsList.children[idx];
      if (btn) btn.click();
    }
    if (e.code === "KeyR" && (state === "over" || state === "paused")) startGame();
    if (e.code === "KeyM") toggleSound();
  });
  window.addEventListener("keyup", function (e) { keys[e.code] = false; });
  window.addEventListener("blur", function () { if (state === "playing") togglePause(true); });

  canvas.addEventListener("pointermove", function (e) {
    ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
    ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  });
  canvas.addEventListener("pointerdown", function (e) {
    A.Audio.unlock();
    if (e.button === 0) input.firing = true;
    if (e.button === 2) input.dash = true;
  });
  window.addEventListener("pointerup", function (e) { if (e.button === 0) input.firing = false; });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  function doPulse() {
    A.Audio.pulse();
    shake = 0.8;
    burst(player.pos.x, 1, player.pos.z, "cyan", 26, 8);
    for (var i = enemies.list.length - 1; i >= 0; i--) {
      var e = enemies.list[i];
      var d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
      if (d < 14) {
        damageEnemy(e, 60 * player.mods.damage, false, i);
        if (enemies.list.indexOf(e) >= 0) {
          var k = 6 / (d + 1);
          e.pos.x += (e.pos.x - player.pos.x) * k * 0.4;
          e.pos.z += (e.pos.z - player.pos.z) * k * 0.4;
          e.slow = 1.6;
        }
      }
    }
    for (var b = eBullets.length - 1; b >= 0; b--) {
      var eb = eBullets[b];
      if (U.dist2(eb.x, eb.z, player.pos.x, player.pos.z) < 196) killEBullet(b);
    }
    hud.banner("PULSO", "good");
  }
  function doShield() {
    player.shield = 8;
    A.Audio.shield();
    burst(player.pos.x, 1, player.pos.z, "violet", 14, 4);
    hud.banner("ESCUDO", "good");
  }
  function doHeal() {
    player.heal(40);
    A.Audio.heal();
    burst(player.pos.x, 1, player.pos.z, "lime", 16, 4);
    hud.banner("CURAR", "good");
  }

  /* ---------- botones ---------- */
  function toggleSound() {
    var m = !A.Audio.isMuted();
    A.Audio.setMuted(m);
    MJ.Store.set("arena:muted", m);
    var b = document.getElementById("btnSound");
    if (b) b.textContent = m ? "🔇" : "🔊";
  }
  document.getElementById("btnStart").addEventListener("click", function () { A.Audio.click(); startGame(); });
  document.getElementById("btnResume").addEventListener("click", function () { A.Audio.click(); togglePause(); });
  document.getElementById("btnRestart").addEventListener("click", function () { A.Audio.click(); startGame(); });
  document.getElementById("btnMenu").addEventListener("click", function () {
    A.Audio.click();
    state = "menu";
    hud.show("menu");
    player.reset();
    enemies.clear();
  });
  document.getElementById("btnSound").addEventListener("click", toggleSound);

  /* ---------- Fase 3: pantallas de ayuda/ajustes ---------- */
  var panelReturn = "menu"; /* a qué pantalla volver desde ayuda/ajustes */
  function openPanel(name, from) {
    panelReturn = from;
    A.Audio.click();
    syncSettingsUI();
    hud.show(name);
  }
  function closePanel() {
    A.Audio.click();
    if (panelReturn === "paused" && state === "paused") hud.show("pause");
    else if (state === "menu") hud.show("menu");
    else if (state === "over") hud.show("over");
    else hud.show(panelReturn === "paused" ? "pause" : "menu");
  }
  document.getElementById("btnHelp").addEventListener("click", function () { openPanel("help", "menu"); });
  document.getElementById("btnSettings").addEventListener("click", function () { openPanel("settings", "menu"); });
  document.getElementById("btnPauseHelp").addEventListener("click", function () { openPanel("help", "paused"); });
  document.getElementById("btnPauseSettings").addEventListener("click", function () { openPanel("settings", "paused"); });
  document.getElementById("btnHelpBack").addEventListener("click", closePanel);
  document.getElementById("btnSettingsBack").addEventListener("click", closePanel);

  var elVolume = document.getElementById("setVolume");
  var elVolumeVal = document.getElementById("setVolumeVal");
  var elQuality = document.getElementById("setQuality");
  var elShake = document.getElementById("setShake");
  var elParticles = document.getElementById("setParticles");
  function syncSettingsUI() {
    if (elVolume) elVolume.value = String(Math.round(settings.volume * 100));
    if (elVolumeVal) elVolumeVal.textContent = Math.round(settings.volume * 100) + "%";
    if (elQuality) elQuality.value = settings.quality;
    if (elShake) elShake.value = settings.shake ? "on" : "off";
    if (elParticles) elParticles.value = settings.particles;
  }
  function applySettings() {
    A.Audio.setVolume(settings.volume);
    applyQuality();
    saveSettings();
  }
  if (elVolume) elVolume.addEventListener("input", function () {
    settings.volume = Math.max(0, Math.min(100, Number(elVolume.value) || 0)) / 100;
    if (elVolumeVal) elVolumeVal.textContent = Math.round(settings.volume * 100) + "%";
    A.Audio.setVolume(settings.volume);
    /* Volumen 0 equivale a silencio para el botón del menú. */
    var m = settings.volume <= 0;
    if (A.Audio.isMuted() !== m) { A.Audio.setMuted(m); MJ.Store.set("arena:muted", m); var b = document.getElementById("btnSound"); if (b) b.textContent = m ? "🔇" : "🔊"; }
    else if (settings.volume > 0) A.Audio.setVolume(settings.volume);
    saveSettings();
  });
  if (elQuality) elQuality.addEventListener("change", function () { settings.quality = elQuality.value; applySettings(); });
  if (elShake) elShake.addEventListener("change", function () { settings.shake = elShake.value === "on"; applySettings(); });
  if (elParticles) elParticles.addEventListener("change", function () { settings.particles = elParticles.value; applySettings(); });

  /* Arranque: aplicar ajustes guardados (o defaults si el JSON estaba roto). */
  A.Audio.setVolume(settings.volume);
  applyQuality();
  syncSettingsUI();
  renderHistory();
  if (MJ.Store.get("arena:muted", false)) {
    A.Audio.setMuted(true);
    document.getElementById("btnSound").textContent = "🔇";
  }

  /* ---------- bucle ---------- */
  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    frames++; fpsT += dt;
    if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }

    if (state === "playing") {
      elapsed += dt;
      /* Hit-stop: la física va a cámara lenta ~40 ms; el maná y el reloj de
       * oleada siguen con el dt real para no regalar tiempo al jugador. */
      var gdt = dt;
      if (hitStop > 0) {
        hitStop -= dt;
        gdt = dt * 0.12;
        player.addMana(6 * player.mods.manaRegen * (dt - gdt));
      }
      input.moveX = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      input.moveZ = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
      if (!input.hasAim) { input.aimX = 0; input.aimZ = 1; }
      updateAim();
      player.update(gdt, input);
      input.dash = false;

      enemies.update(gdt, player, time);
      progress.update(dt, time);
      updateBullets(gdt);
      updateParts(gdt);

      if (streakT > 0) {
        streakT -= dt;
        if (streakT <= 0) streak = 0;
      }
      if (comboT > 0) {
        comboT -= dt;
        if (comboT <= 0) { combo = 1; comboKills = 0; }
      }
      if (!player.alive) { updateParts(dt); gameOver(); }
    } else {
      /* Menús: la arena sigue viva, pero sin combate. */
      world.update(dt, time);
      updateParts(dt);
      if (state === "menu") {
        player.rig.rotation.y += dt * 0.6;
        player.rig.position.y = Math.sin(time * 2) * 0.08;
      }
      if (state === "cards" || state === "paused" || state === "over") {
        enemies.update(0, player, time);
      }
    }

    world.update(dt, time);
    updateCamera(dt);
    hud.update(dt, camera);
    updateHUD();
    renderer.render(scene, camera);
  }

  window.addEventListener("resize", function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyQuality();
  });

  /* Expuesto para pruebas automatizadas (smoke test). */
  window.__arena = {
    get state() { return state; },
    get fps() { return fps; },
    get score() { return score; },
    get wave() { return progress.wave; },
    get enemies() { return enemies.list.length; },
    get mana() { return player.mana; },
    get bullets() { return bullets.length; },
    get shots() { return shotsFired; },
    get weapon() { return !!player.weapon; },
    get weaponTier() { return player.weaponTier; },
    get muzzle() { return { x: player.muzzlePos(muzzleWorld).x, y: muzzleWorld.y, z: muzzleWorld.z }; },
    start: startGame,
    hurt: function (n) { player.hurt(n); },
    /* Atajos para pruebas: aplicar una mejora sin pasar por las cartas. */
    debug: {
      grant: function (id) {
        if (!progress.applyUpgrade(id)) return null;
        player.refreshWeapon();
        return player.weaponTier;
      },
      tier: function () { return player.weaponTier; },
      /* Inventario de contenido (fase 1) para las pruebas. */
      types: function () { return Object.keys(A.TYPES); },
      bosses: function () { return A.BOSSES.slice(); },
      bossFor: function (n) { return A.bossForWave(n); },
      upgrades: function () { return A.UPGRADES.length; },
      mods: function () { return JSON.parse(JSON.stringify(player.mods)); },
      /* Fase 2: ganchos para probar el feel (hit-stop y rachas). */
      spawn: function (type) {
        var e = enemies.spawn(type || "bicho", 1);
        if (e) { e.pos.x = player.pos.x + 2.2; e.pos.z = player.pos.z; e.mesh.position.copy(e.pos); }
        return enemies.list.length;
      },
      smite: function () {
        var e = enemies.list[0];
        if (!e) return 0;
        damageEnemy(e, 1e9, false, 0);
        return streak;
      },
      hitStop: function () { return hitStop; },
      streak: function () { return streak; },
      /* Fase 3: ajustes/historial para las pruebas. */
      settings: function () { return { volume: settings.volume, quality: settings.quality, shake: settings.shake, particles: settings.particles, dpr: renderer.getPixelRatio() }; },
      history: function () { return history.slice(); },
      openPanel: function (name, from) { openPanel(name, from || "menu"); },
      closePanel: function () { closePanel(); },
      reloadSettings: function () {
        settings = sanitizeSettings(MJ.Store.get("arena:settings", null));
        A.Audio.setVolume(settings.volume);
        applyQuality();
        syncSettingsUI();
        return { volume: settings.volume, quality: settings.quality, shake: settings.shake, particles: settings.particles };
      },
    },
  };

  camera.position.set(0, 23, 17);
  camera.lookAt(0, 0, 0);
  requestAnimationFrame(frame);
})();