/* ============================================================
   Mini Juegos Web — Utilidades compartidas
   Sin dependencias. Todo expuesto en window.MJ.
   ============================================================ */
(function () {
  "use strict";

  /* ---------------------------------------------------------
     Almacenamiento seguro (evita excepciones en modo privado)
     --------------------------------------------------------- */
  const Store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem("mj:" + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (_) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem("mj:" + key, JSON.stringify(value));
        return true;
      } catch (_) {
        return false;
      }
    },
    remove(key) {
      try { localStorage.removeItem("mj:" + key); } catch (_) {}
    },
    // Récord numérico: solo guarda si es mejor que el actual.
    best(key, value, higherIsBetter = true) {
      const prev = this.get(key, null);
      const better = prev === null || (higherIsBetter ? value > prev : value < prev);
      if (better) this.set(key, value);
      return better ? value : prev;
    },
  };

  /* ---------------------------------------------------------
     Audio sintetizado (Web Audio API) — sin archivos
     --------------------------------------------------------- */
  const Sound = {
    ctx: null,
    enabled: Store.get("sound", true) !== false,
    _ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    },
    setEnabled(on) {
      this.enabled = !!on;
      Store.set("sound", this.enabled);
      if (this.enabled) this._ensure();
    },
    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    },
    // Tono base con envolvente ADSR simplificada.
    tone(freq, dur = 0.12, type = "sine", gain = 0.12, slideTo = null) {
      const ctx = this._ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    },
    noise(dur = 0.18, gain = 0.08, hp = 800) {
      const ctx = this._ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = hp;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(t);
    },
    // Efectos con nombre
    click()   { this.tone(520, 0.06, "square", 0.05); },
    hover()   { this.tone(880, 0.03, "sine", 0.02); },
    correct() { this.tone(660, 0.1, "triangle", 0.12); setTimeout(() => this.tone(990, 0.16, "triangle", 0.12), 90); },
    wrong()   { this.tone(200, 0.18, "sawtooth", 0.1, 120); },
    win()     { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, "triangle", 0.12), i * 110)); },
    lose()    { [400, 320, 240, 160].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, "sawtooth", 0.1), i * 130)); },
    flip()    { this.tone(440, 0.05, "sine", 0.05, 620); },
    place()   { this.tone(180, 0.07, "square", 0.08, 120); this.noise(0.05, 0.03, 1200); },
    remove()  { this.tone(140, 0.09, "square", 0.07, 90); },
    tick()    { this.tone(1200, 0.03, "square", 0.03); },
  };

  /* ---------------------------------------------------------
     Confeti (canvas overlay, se autodestruye)
     --------------------------------------------------------- */
  function confetti(opts = {}) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const count = opts.count || 140;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:95";
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = Math.floor(innerWidth * dpr);
      canvas.height = Math.floor(innerHeight * dpr);
      canvas.style.width = innerWidth + "px";
      canvas.style.height = innerHeight + "px";
    };
    resize();
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const colors = ["#35e6ff", "#ff4fd8", "#9dff5c", "#ffc857", "#9d7bff", "#ff5d6c"];
    const parts = Array.from({ length: count }, () => ({
      x: Math.random() * innerWidth,
      y: -20 - Math.random() * innerHeight * 0.4,
      vx: (Math.random() - 0.5) * 3.2,
      vy: 2.4 + Math.random() * 3.6,
      w: 6 + Math.random() * 7,
      h: 4 + Math.random() * 6,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.28,
      color: colors[(Math.random() * colors.length) | 0],
      sway: Math.random() * Math.PI * 2,
    }));

    const start = performance.now();
    const DURATION = opts.duration || 2600;
    let raf;
    function frame(now) {
      const elapsed = now - start;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of parts) {
        p.sway += 0.06;
        p.x += p.vx + Math.sin(p.sway) * 0.6;
        p.y += p.vy;
        p.vy += 0.045;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, 1 - elapsed / DURATION);
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (elapsed < DURATION) {
        raf = requestAnimationFrame(frame);
      } else {
        cancelAnimationFrame(raf);
        canvas.remove();
        window.removeEventListener("resize", resize);
      }
    }
    raf = requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------
     Toast
     --------------------------------------------------------- */
  let toastEl = null;
  let toastTimer = null;
  function toast(msg, ms = 2200) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    requestAnimationFrame(() => toastEl.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  /* ---------------------------------------------------------
     Modal genérico
     --------------------------------------------------------- */
  function modal({ title, body, actions }) {
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop";
      backdrop.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-label="${title || "Diálogo"}">
          ${title ? `<h2>${title}</h2>` : ""}
          <div class="modal-body">${body || ""}</div>
          <div class="modal-actions"></div>
        </div>`;
      const actionsEl = backdrop.querySelector(".modal-actions");
      const close = (val) => {
        backdrop.classList.remove("open");
        document.removeEventListener("keydown", onKey);
        setTimeout(() => { backdrop.remove(); resolve(val); }, 220);
      };
      (actions || [{ label: "Aceptar", value: true, primary: true }]).forEach((a) => {
        const b = document.createElement("button");
        b.className = "btn " + (a.primary ? "btn-primary" : "btn-ghost");
        b.textContent = a.label;
        b.addEventListener("click", () => { Sound.click(); close(a.value); });
        actionsEl.appendChild(b);
      });
      const onKey = (e) => { if (e.key === "Escape") close(null); };
      document.addEventListener("keydown", onKey);
      backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(null); });
      document.body.appendChild(backdrop);
      requestAnimationFrame(() => backdrop.classList.add("open"));
    });
  }

  /* ---------------------------------------------------------
     Varios
     --------------------------------------------------------- */
  const fmtTime = (ms) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Barra de sonido global (botón flotante opcional)
  function soundButton() {
    const b = document.createElement("button");
    b.className = "btn btn-icon btn-ghost";
    b.type = "button";
    b.title = "Activar / desactivar sonido";
    b.setAttribute("aria-label", "Activar o desactivar sonido");
    const paint = () => { b.textContent = Sound.enabled ? "🔊" : "🔇"; };
    paint();
    b.addEventListener("click", () => { Sound.toggle(); paint(); if (Sound.enabled) Sound.click(); });
    return b;
  }

  window.MJ = { Store, Sound, confetti, toast, modal, fmtTime, shuffle, clamp, soundButton };
})();