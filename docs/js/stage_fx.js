// FactoryCore Spatial AI v6 — Calibrated Live Photon, Liquid Comet, Radar & Iridescent Wave Layer
// Рисует живые световые частицы, импульсы в световодах, луч радара и волну ИИ строго по снятым 16:9 координатам 3D-сцен.

function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    y: uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  };
}

export function mountStageFxOverlay(canvas) {
  if (!canvas) {
    return {
      setMode() {},
      fireFlowPacket() {},
      fireResolveSurge() {},
      exciteAiWave() {},
      destroy() {},
    };
  }

  const ctx = canvas.getContext("2d");
  let width = 1280;
  let height = 720;
  let dpr = 1;
  let mode = 0; // 0 = portal, 1 = flow1a, 2 = gpro3, 3 = ai_solo
  let waveEnergy = 1.0;
  let rafId = 0;
  let destroyed = false;

  // Exact calibrated curves on plate_flow1a.jpg (normalized 0..1)
  const FLOW1A_SOURCES = [
    [0.172, 0.300],
    [0.162, 0.400],
    [0.146, 0.500],
  ];

  // 3 downward surgical coral splash curves on plate_flow1a.jpg
  const FLOW1A_WISPS = [
    { p0: [0.365, 0.445], p1: [0.435, 0.535], p2: [0.275, 0.610], p3: [0.246, 0.715] },
    { p0: [0.372, 0.435], p1: [0.425, 0.545], p2: [0.485, 0.615], p3: [0.496, 0.715] },
    { p0: [0.674, 0.442], p1: [0.735, 0.485], p2: [0.708, 0.605], p3: [0.752, 0.715] },
  ];

  // 4 curved glass conduits on plate_gpro3.jpg (normalized 0..1)
  const GPRO3_CONDUITS = [
    { p0: [0.430, 0.215], p1: [0.430, 0.475], p2: [0.225, 0.430], p3: [0.210, 0.542], kind: "emerald" },
    { p0: [0.475, 0.215], p1: [0.478, 0.455], p2: [0.415, 0.465], p3: [0.402, 0.542], kind: "neutral" },
    { p0: [0.522, 0.215], p1: [0.522, 0.455], p2: [0.585, 0.465], p3: [0.592, 0.542], kind: "coral" },
    { p0: [0.568, 0.215], p1: [0.575, 0.455], p2: [0.770, 0.435], p3: [0.788, 0.542], kind: "neutral" },
  ];

  // Ambient river photons for Flow 1A
  const riverPhotons = Array.from({ length: 24 }, (_, i) => ({
    u: (i / 24) % 1,
    speed: 0.0020 + (i % 5) * 0.00038,
    srcIdx: i % 3,
    archDir: i % 2 === 0 ? -1 : 1, // upper splash arch vs lower splash arch between Block 1 and Block 2!
    r: 1.4 + (i % 3) * 0.7,
  }));

  const wispPhotons = Array.from({ length: 9 }, (_, i) => ({
    wIdx: i % 3,
    t: (i * 0.31) % 1,
    speed: 0.0046 + (i % 3) * 0.0011,
  }));

  const conduitPhotons = Array.from({ length: 8 }, (_, i) => ({
    cIdx: i % 4,
    t: (i * 0.48) % 1,
    speed: 0.0052 + (i % 2) * 0.0012,
  }));

  const heroPackets = [];
  const resolveSurges = [];

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, r.width);
    height = Math.max(180, r.height);
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Evaluates exact normalized (0..1) path across Flow 1A's sculpted 3D water river!
  function evalFlow1APath(u, srcIdx, archDir, time) {
    const src = FLOW1A_SOURCES[srcIdx] || FLOW1A_SOURCES[1];
    // Segment 1 (u: 0 .. 0.32): Source pill -> gathered inside Block 1 (x: 0.26..0.36, y: 0.39)
    if (u < 0.32) {
      const t = u / 0.32;
      const p = evalCubicBezier(src, [0.215, src[1] + Math.sin(time * 2 + srcIdx) * 0.02], [0.245, 0.392], [0.362, 0.392], t);
      return p;
    }
    // Segment 2 (u: 0.32 .. 0.68): Chaotic double-arch water swirl between Block 1 (0.362) and Block 2 (0.572) -> through Block 2 (0.672)
    if (u < 0.68) {
      const t = (u - 0.32) / 0.36;
      const archY = archDir < 0 ? 0.295 : 0.485;
      return evalCubicBezier([0.362, 0.392], [0.445, archY], [0.515, 0.392 - archDir * 0.055], [0.672, 0.396], t);
    }
    // Segment 3 (u: 0.68 .. 1.0): Calm laminar emerald stream from Block 2 (0.672) -> Block 3 drum entrance (0.785, 0.402)
    const t = (u - 0.68) / 0.32;
    return {
      x: 0.672 + (0.785 - 0.672) * t,
      y: 0.396 + (0.402 - 0.396) * t + Math.sin(t * 6 - time * 4) * 0.004,
    };
  }

  function drawGlowOrb(nx, ny, radius, innerHex, midRgba) {
    const px = nx * width;
    const py = ny * height;
    const g = ctx.createRadialGradient(px, py, 0.4, px, py, radius);
    g.addColorStop(0, innerHex);
    g.addColorStop(0.38, midRgba);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function renderFrame(now) {
    if (destroyed) return;
    resize();
    const t = now * 0.001;
    ctx.clearRect(0, 0, width, height);

    const isDay = document.documentElement.getAttribute("data-theme") === "daylight";
    ctx.save();
    ctx.globalCompositeOperation = isDay ? "source-over" : "lighter";

    if (mode === 1) {
      // 1. Flow 1A horizontal stream photons (pure silver/slate -> refined emerald)
      for (const p of riverPhotons) {
        p.u = (p.u + p.speed) % 1;
        const pt = evalFlow1APath(p.u, p.srcIdx, p.archDir, t);
        const core = isDay ? "rgba(17, 19, 24, 0.65)" : "rgba(255, 255, 255, 0.92)";
        const halo =
          p.u > 0.64
            ? isDay
              ? "rgba(5, 150, 105, 0.46)"
              : "rgba(52, 211, 153, 0.64)"
            : isDay
              ? "rgba(100, 108, 122, 0.28)"
              : "rgba(226, 230, 238, 0.52)";
        drawGlowOrb(pt.x, pt.y, p.r * 3.8, core, halo);
      }

      // 2. Downward surgical coral wisp droplets
      for (const wp of wispPhotons) {
        wp.t = (wp.t + wp.speed) % 1;
        const w = FLOW1A_WISPS[wp.wIdx];
        const pt = evalCubicBezier(w.p0, w.p1, w.p2, w.p3, wp.t);
        drawGlowOrb(
          pt.x,
          pt.y,
          7.0,
          isDay ? "rgba(180, 35, 24, 0.85)" : "#fff5f2",
          isDay ? "rgba(217, 56, 30, 0.42)" : "rgba(255, 107, 74, 0.68)"
        );
      }

      // 3. Hero WhatsApp injected packet comets
      for (let i = heroPackets.length - 1; i >= 0; i--) {
        const hp = heroPackets[i];
        hp.u += 0.015;
        if (hp.u >= hp.stopU) {
          if (hp.onDone) hp.onDone();
          heroPackets.splice(i, 1);
          continue;
        }
        const pt = evalFlow1APath(hp.u, 0, -1, t);
        const rgb = hp.isClean ? (isDay ? "5, 150, 105" : "52, 211, 153") : isDay ? "217, 56, 30" : "255, 107, 74";
        for (let tr = 1; tr <= 4; tr++) {
          const prev = evalFlow1APath(Math.max(0, hp.u - tr * 0.022), 0, -1, t);
          drawGlowOrb(prev.x, prev.y, 13 - tr * 2, "rgba(255,255,255,0.6)", `rgba(${rgb}, ${0.4 - tr * 0.08})`);
        }
        drawGlowOrb(pt.x, pt.y, 20, "#ffffff", `rgba(${rgb}, 0.9)`);
      }

      // 4. Upward emerald resolution surges into 1C Crystal Drum (0.855, 0.405)
      for (let i = resolveSurges.length - 1; i >= 0; i--) {
        const sg = resolveSurges[i];
        sg.t += 0.028;
        if (sg.t >= 1) {
          if (sg.onDone) sg.onDone();
          resolveSurges.splice(i, 1);
          continue;
        }
        const u = sg.t * sg.t * (3 - 2 * sg.t);
        const nx = sg.nx + (0.855 - sg.nx) * u;
        const ny = sg.ny + (0.405 - sg.ny) * u - Math.sin(sg.t * Math.PI) * 0.08;
        drawGlowOrb(nx, ny, 20, "#ffffff", isDay ? "rgba(5, 150, 105, 0.85)" : "rgba(52, 211, 153, 0.9)");
      }
    } else if (mode === 2) {
      // 1. Concept Г-Pro 3: Flowing neutral titanium/emerald/coral photons down the 4 curved 3D glass conduits
      for (const cp of conduitPhotons) {
        cp.t = (cp.t + cp.speed) % 1;
        const c = GPRO3_CONDUITS[cp.cIdx];
        const pt = evalCubicBezier(c.p0, c.p1, c.p2, c.p3, cp.t);
        const rgb =
          c.kind === "emerald"
            ? isDay ? "5, 150, 105" : "52, 211, 153"
            : c.kind === "coral"
              ? isDay ? "217, 56, 30" : "255, 107, 74"
              : isDay ? "55, 62, 74" : "235, 238, 245";
        drawGlowOrb(pt.x, pt.y, 8.5, isDay ? `rgba(${rgb}, 0.85)` : "#ffffff", `rgba(${rgb}, ${isDay ? 0.36 : 0.62})`);
      }

      // 2. Rotating neutral titanium/slate radar sweep inside Block 4's etched 3D glass radar (center 0.810, 0.675)
      const rcx = 0.810 * width;
      const rcy = 0.675 * height;
      const rx = 0.062 * width;
      const ry = 0.076 * height;
      const angle = (t * 1.15) % (Math.PI * 2);

      ctx.save();
      ctx.translate(rcx, rcy);
      ctx.scale(1, ry / Math.max(1, rx));
      ctx.rotate(angle);
      const sweepGrad = ctx.createLinearGradient(0, 0, rx, 0);
      if (isDay) {
        sweepGrad.addColorStop(0, "rgba(17, 19, 24, 0.02)");
        sweepGrad.addColorStop(1, "rgba(17, 19, 24, 0.16)");
      } else {
        sweepGrad.addColorStop(0, "rgba(244, 245, 248, 0.03)");
        sweepGrad.addColorStop(1, "rgba(244, 245, 248, 0.22)");
      }
      ctx.fillStyle = sweepGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rx, -0.45, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (mode === 3) {
      // Solo AI Screen: Refined titanium-silver & subtle emerald/coral harmonic ribbon inside curved 3D crystal slab
      waveEnergy += (1.0 - waveEnergy) * 0.045;
      const x0 = width * 0.19;
      const x1 = width * 0.81;
      const midY = height * 0.365;
      const ampBase = height * 0.042 * waveEnergy;

      const ribbons = isDay
        ? [
            { col: "rgba(17, 19, 23, 0.62)", freq: 2.1, spd: 1.9, amp: 1.0, ph: 0 },
            { col: "rgba(110, 118, 132, 0.45)", freq: 2.7, spd: -1.5, amp: 0.82, ph: 1.3 },
            { col: "rgba(5, 150, 105, 0.56)", freq: 1.7, spd: 1.3, amp: 0.74, ph: 2.5 },
            { col: "rgba(217, 56, 30, 0.48)", freq: 3.1, spd: 2.2, amp: 0.56, ph: 3.8 },
          ]
        : [
            { col: "rgba(244, 245, 248, 0.78)", freq: 2.1, spd: 1.9, amp: 1.0, ph: 0 },
            { col: "rgba(155, 162, 176, 0.55)", freq: 2.7, spd: -1.5, amp: 0.82, ph: 1.3 },
            { col: "rgba(52, 211, 153, 0.60)", freq: 1.7, spd: 1.3, amp: 0.74, ph: 2.5 },
            { col: "rgba(255, 107, 74, 0.50)", freq: 3.1, spd: 2.2, amp: 0.56, ph: 3.8 },
          ];

      for (const rb of ribbons) {
        ctx.beginPath();
        const steps = 76;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = x0 + (x1 - x0) * u;
          const env = Math.sin(u * Math.PI);
          const y =
            midY +
            Math.sin(u * Math.PI * rb.freq * 2 + t * rb.spd + rb.ph) *
              (ampBase * rb.amp * env * env);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rb.col;
        ctx.lineWidth = 2.3;
        ctx.stroke();
      }
    }

    ctx.restore();
    rafId = requestAnimationFrame(renderFrame);
  }

  window.addEventListener("resize", resize);
  rafId = requestAnimationFrame(renderFrame);

  return {
    setMode(nextMode) {
      mode = nextMode;
    },
    fireFlowPacket({ isClean = true, onDone } = {}) {
      heroPackets.push({
        u: 0,
        stopU: isClean ? 0.98 : 0.34,
        isClean,
        onDone,
      });
    },
    fireResolveSurge({ slotIndex = 0, onDone } = {}) {
      const slotCentersX = [0.24, 0.50, 0.76];
      resolveSurges.push({
        nx: slotCentersX[slotIndex] || 0.5,
        ny: 0.78,
        t: 0,
        onDone,
      });
    },
    exciteAiWave() {
      waveEnergy = 1.95;
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    },
  };
}
