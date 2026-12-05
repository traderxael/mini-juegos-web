/* arena/hud.js — HUD, números de daño flotantes, avisos y menús. */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  A.createHUD = function (game) {
    var $ = function (id) { return document.getElementById(id); };
    var el = {
      hud: $("hud"),
      hpFill: $("hpFill"), hpText: $("hpText"),
      manaFill: $("manaFill"), manaText: $("manaText"),
      score: $("scoreVal"), best: $("bestVal"),
      wave: $("waveVal"), time: $("timeVal"),
      level: $("levelVal"), xpFill: $("xpFill"),
      combo: $("comboVal"),
      spellPulse: $("spellPulse"), spellShield: $("spellShield"), spellHeal: $("spellHeal"),
      banner: $("banner"),
      dmg: $("dmgLayer"),
      menu: $("screenMenu"), pause: $("screenPause"), over: $("screenOver"), cards: $("screenCards"),
      help: $("screenHelp"), settings: $("screenSettings"),
      cardsList: $("cardsList"),
      statKills: $("statKills"), statWave: $("statWave"), statScore: $("statScore"),
      statTime: $("statTime"), statBest: $("statBest"), newBest: $("newBest"),
      pauseScore: $("pauseScore"), pauseWave: $("pauseWave"), pauseKills: $("pauseKills"), pauseTime: $("pauseTime"),
      historyList: $("historyList"), historyListOver: $("historyListOver"),
      bossBar: $("bossBar"), bossFill: $("bossFill"),
    };

    var dmgPool = [];
    for (var i = 0; i < 26; i++) {
      var d = document.createElement("span");
      d.className = "dmg";
      d.style.opacity = "0";
      el.dmg.appendChild(d);
      dmgPool.push({ node: d, life: 0, x: 0, y: 0, z: 0, vy: 0 });
    }
    var dmgIdx = 0;

    var v = new THREE.Vector3();

    var H = {
      el: el,
      show: function (name) {
        el.menu.classList.toggle("on", name === "menu");
        el.pause.classList.toggle("on", name === "pause");
        el.over.classList.toggle("on", name === "over");
        el.cards.classList.toggle("on", name === "cards");
        el.help.classList.toggle("on", name === "help");
        el.settings.classList.toggle("on", name === "settings");
        el.hud.classList.toggle("dim", name === "menu" || name === "over" || name === "help" || name === "settings");
      },
      banner: function (text, kind) {
        el.banner.textContent = text;
        el.banner.className = "arena-banner on " + (kind || "");
        clearTimeout(H._bt);
        H._bt = setTimeout(function () { el.banner.className = "arena-banner"; }, 1500);
      },
      damage: function (pos, amount, crit) {
        var d = dmgPool[dmgIdx];
        dmgIdx = (dmgIdx + 1) % dmgPool.length;
        d.x = pos.x; d.y = pos.y + 1.4; d.z = pos.z;
        d.life = 0.9; d.vy = 2.4;
        d.node.textContent = crit ? amount + "!" : amount;
        d.node.className = "dmg on" + (crit ? " crit" : "");
      },
      update: function (dt, camera) {
        for (var i = 0; i < dmgPool.length; i++) {
          var d = dmgPool[i];
          if (d.life <= 0) continue;
          d.life -= dt;
          d.y += d.vy * dt;
          d.vy -= 6 * dt;
          v.set(d.x, d.y, d.z).project(camera);
          if (v.z > 1) { d.node.style.opacity = "0"; continue; }
          d.node.style.transform =
            "translate(-50%,-50%) translate(" + ((v.x * 0.5 + 0.5) * 100).toFixed(2) + "vw," +
            ((-v.y * 0.5 + 0.5) * 100).toFixed(2) + "vh)";
          d.node.style.opacity = String(Math.max(0, Math.min(1, d.life * 2)));
        }
      },
      setSpells: function (p) {
        var map = [[el.spellPulse, "pulse"], [el.spellShield, "shield"], [el.spellHeal, "heal"]];
        for (var i = 0; i < map.length; i++) {
          var node = map[i][0], s = A.SPELLS[map[i][1]];
          var ok = p.mana >= s.cost && p.alive;
          node.classList.toggle("ready", ok);
          node.classList.toggle("poor", !ok);
        }
      },
    };

    H.show("menu");
    return H;
  };
})();