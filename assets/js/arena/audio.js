/* arena/audio.js — efectos sintetizados (sin archivos) para el arena. */
(function () {
  "use strict";
  var A = window.Arena;

  var ctx = null, master = null, muted = false, volume = 0.8;

  function applyGain() {
    if (master) master.gain.value = muted ? 0 : 0.5 * volume;
  }

  function ensure() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    applyGain();
    master.connect(ctx.destination);
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    var c = ensure();
    if (!c) return;
    if (c.state === "suspended") c.resume();
    var t0 = c.currentTime + (delay || 0);
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol == null ? 0.18 : vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, hp) {
    if (muted) return;
    var c = ensure();
    if (!c) return;
    var n = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, n, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp || 600;
    var g = c.createGain(); g.gain.value = vol == null ? 0.2 : vol;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
  }

  A.Audio = {
    unlock: function () { var c = ensure(); if (c && c.state === "suspended") c.resume(); },
    setMuted: function (m) {
      muted = !!m;
      applyGain();
    },
    isMuted: function () { return muted; },
    setVolume: function (v) {
      volume = Math.max(0, Math.min(1, Number(v) || 0));
      applyGain();
    },
    getVolume: function () { return volume; },
    shoot: function () { tone(760, 0.07, "square", 0.05, 320); },
    hit: function () { tone(240, 0.05, "square", 0.06, 160); },
    kill: function () { noise(0.16, 0.16, 500); tone(180, 0.16, "sawtooth", 0.07, 60); },
    gem: function () { tone(1180, 0.06, "triangle", 0.05, 1560); },
    dash: function () { tone(420, 0.16, "sine", 0.09, 900); },
    hurt: function () { tone(150, 0.22, "sawtooth", 0.14, 60); },
    shield: function () { tone(520, 0.3, "sine", 0.1, 780); },
    heal: function () { tone(660, 0.18, "triangle", 0.09, 990); tone(990, 0.2, "triangle", 0.06, 1320, 0.08); },
    pulse: function () { tone(90, 0.5, "sine", 0.22, 40); noise(0.4, 0.14, 300); },
    levelUp: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.16, "triangle", 0.1, null, i * 0.07); }); },
    wave: function () { tone(300, 0.12, "square", 0.07, 500); },
    boss: function () { tone(70, 0.9, "sawtooth", 0.2, 42); },
    over: function () { [440, 330, 262, 196].forEach(function (f, i) { tone(f, 0.3, "triangle", 0.11, null, i * 0.14); }); },
    click: function () { tone(620, 0.05, "square", 0.05, 720); },
  };
})();