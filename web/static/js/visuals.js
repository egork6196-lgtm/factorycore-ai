// FactoryCore Spatial AI v5 — Interactive Optical & Fluid Physics Engine
// 1. mountAmbientSpatialBackdrop: Пассивно-анимированный + реагирующий на мышь графитовый фон с деликатной пром-символикой
// 2. mountLivingFluidRiver: Поток 1А — свободный чуть хаотичный поток жидкости без труб, подсобирающийся на хрустальных блоках
// 3. 3D Cylindrical Crystal Drum Odometer, 3D Bifurcated Margin Split, 4 Curved Optical Glass Conduits, Iridescent AI Wave

import { esc } from "./format.js";

/* ==================== 1. 3D CYLINDRICAL CRYSTAL DRUM ODOMETER ==================== */

export function renderOdometerHtml(text, { drum = true, id = "" } = {}) {
  const str = String(text ?? "");
  const idAttr = id ? ` id="${esc(id)}"` : "";
  const inner = buildOdometerInner(str);
  const core = `<span class="odometer"${idAttr} data-odo-val="${esc(str)}" aria-label="${esc(str)}">${inner}</span>`;
  return drum ? `<div class="crystal-drum">${core}</div>` : core;
}

function buildOdometerInner(str) {
  let html = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch >= "0" && ch <= "9") {
      const d = Number(ch);
      const offsetEm = (-d * 1.06).toFixed(3);
      let spans = "";
      for (let k = 0; k <= 9; k++) {
        spans += `<span${k === d ? "" : ' aria-hidden="true"'}>${k}</span>`;
      }
      html += `<span class="odo-digit-col" aria-hidden="true"><span class="odo-ribbon" style="transform:translate3d(0,${offsetEm}em,0)">${spans}</span></span>`;
    } else {
      const safe = ch === " " || ch === "\u202F" || ch === "\u00A0" ? "&nbsp;" : esc(ch);
      html += `<span class="odo-static" aria-hidden="true">${safe}</span>`;
    }
  }
  return html;
}

export function updateOdometer(el, nextText) {
  if (!el) return;
  const target = el.classList.contains("odometer") ? el : el.querySelector(".odometer");
  if (!target) return;
  const nextStr = String(nextText ?? "");
  const prevStr = target.getAttribute("data-odo-val") || "";
  if (nextStr === prevStr) return;
  target.setAttribute("data-odo-val", nextStr);
  target.setAttribute("aria-label", nextStr);

  const prevMask = prevStr.replace(/\d/g, "D");
  const nextMask = nextStr.replace(/\d/g, "D");
  const ribbons = target.querySelectorAll(".odo-ribbon");

  if (prevMask === nextMask && ribbons.length > 0) {
    let rIdx = 0;
    for (let i = 0; i < nextStr.length; i++) {
      const ch = nextStr[i];
      if (ch >= "0" && ch <= "9") {
        const d = Number(ch);
        const rib = ribbons[rIdx++];
        if (rib) rib.style.transform = `translate3d(0,${(-d * 1.06).toFixed(3)}em,0)`;
      }
    }
    return;
  }

  const zeroMask = nextStr.replace(/\d/g, "0");
  target.innerHTML = buildOdometerInner(zeroMask);
  const fresh = target.querySelectorAll(".odo-ribbon");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      let rIdx = 0;
      for (let i = 0; i < nextStr.length; i++) {
        const ch = nextStr[i];
        if (ch >= "0" && ch <= "9") {
          const d = Number(ch);
          const rib = fresh[rIdx++];
          if (rib) rib.style.transform = `translate3d(0,${(-d * 1.06).toFixed(3)}em,0)`;
        }
      }
    });
  });
}

/* ==================== 2. PASSIVE + MOUSE-REACTIVE GRAPHITE BACKDROP & INDUSTRIAL RELIEFS ==================== */

export function mountAmbientSpatialBackdrop(canvas) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let destroyed = false;

  const pointer = {
    tx: 0.5,
    ty: 0.45,
    x: 0.5,
    y: 0.45,
    vx: 0,
    vy: 0,
    active: false,
  };

  const ripples = [];
  let lastRippleAt = 0;

  // Subtle floating achromatic optical dust motes (zero yellow/cyan tint)
  const motes = Array.from({ length: 24 }, (_, i) => ({
    x: ((i * 37) % 100) / 100,
    y: ((i * 61) % 100) / 100,
    r: 0.85 + (i % 3) * 0.45,
    vx: (i % 2 === 0 ? 1 : -1) * (0.00007 + (i % 4) * 0.000025),
    vy: -0.0001 - (i % 5) * 0.000025,
  }));

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, window.innerWidth);
    height = Math.max(320, window.innerHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function onPointerMove(e) {
    const nx = e.clientX / Math.max(1, width);
    const ny = e.clientY / Math.max(1, height);
    const dx = nx - pointer.tx;
    const dy = ny - pointer.ty;
    pointer.tx = nx;
    pointer.ty = ny;
    pointer.active = true;

    const now = performance.now();
    if (Math.hypot(dx, dy) > 0.032 && now - lastRippleAt > 260 && ripples.length < 5) {
      lastRippleAt = now;
      ripples.push({ x: e.clientX, y: e.clientY, r: 18, alpha: 0.14 });
    }
  }

  // Subtle architectural CAD etching: Left = Blown-Film Extruder Tower; Right = Roll Winder & Platform Scale
  function drawIndustrialReliefs(t, mxPx, myPx, isDay) {
    const pxOffset = (pointer.x - 0.5) * -18;
    const pyOffset = (pointer.y - 0.5) * -12;
    const strokeRgb = isDay ? "17, 19, 24" : "244, 245, 248";

    // 1. Left Margin Relief: Blown-film extrusion line (экструдер рукавной плёнки)
    const lx = width * 0.065 + pxOffset;
    const ly = height * 0.54 + pyOffset;
    const distLeft = Math.hypot(mxPx - lx, myPx - ly);
    const leftBoost = Math.max(0, 1 - distLeft / 420) * (isDay ? 0.065 : 0.075);
    const leftAlpha = (isDay ? 0.038 : 0.032) + leftBoost;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.strokeStyle = `rgba(${strokeRgb}, ${leftAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.1;

    // Extruder base & hopper
    ctx.strokeRect(-42, 74, 84, 28);
    ctx.beginPath();
    ctx.moveTo(-26, 74);
    ctx.lineTo(-38, 44);
    ctx.lineTo(-10, 44);
    ctx.lineTo(-18, 74);
    // Extrusion die head
    ctx.rect(-18, 56, 36, 18);
    // Rising polymer film bubble (дышащий рукав плёнки)
    const breathe = Math.sin(t * 1.4) * 2.2;
    ctx.moveTo(-13, 56);
    ctx.bezierCurveTo(-18, 22, -32 - breathe, -4, -30 - breathe, -68);
    ctx.lineTo(-12, -112);
    ctx.moveTo(13, 56);
    ctx.bezierCurveTo(18, 22, 32 + breathe, -4, 30 + breathe, -68);
    ctx.lineTo(12, -112);
    // Tower frame lines
    ctx.moveTo(-54, 102);
    ctx.lineTo(-54, -126);
    ctx.lineTo(54, -126);
    ctx.lineTo(54, 102);
    ctx.stroke();

    // Top nip rollers (медленно вращающиеся валы вытяжки)
    for (const rx of [-11, 11]) {
      ctx.beginPath();
      ctx.arc(rx, -114, 9, 0, Math.PI * 2);
      const ang = t * (rx < 0 ? 1.1 : -1.1);
      ctx.moveTo(rx, -114);
      ctx.lineTo(rx + Math.cos(ang) * 8, -114 + Math.sin(ang) * 8);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Right Margin Relief: Jumbo Roll Winder + Electronic Platform Scale (намотчик рулона и весы)
    const rx = width * 0.93 + pxOffset;
    const ry = height * 0.57 + pyOffset;
    const distRight = Math.hypot(mxPx - rx, myPx - ry);
    const rightBoost = Math.max(0, 1 - distRight / 420) * (isDay ? 0.065 : 0.075);
    const rightAlpha = (isDay ? 0.038 : 0.032) + rightBoost;

    ctx.save();
    ctx.translate(rx, ry);
    ctx.strokeStyle = `rgba(${strokeRgb}, ${rightAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.1;

    // Jumbo polymer roll (концентрические витки рулона + шпуля Ø76мм)
    for (const rad of [46, 33, 18, 9]) {
      ctx.beginPath();
      ctx.arc(0, -24, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Rotating core spokes
    for (let k = 0; k < 3; k++) {
      const a = t * 0.85 + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9, -24 + Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a) * 46, -24 + Math.sin(a) * 46);
      ctx.stroke();
    }
    // Electronic platform scale beneath roll
    ctx.strokeRect(-56, 38, 112, 12);
    ctx.beginPath();
    ctx.moveTo(-42, 50);
    ctx.lineTo(-42, 62);
    ctx.moveTo(42, 50);
    ctx.lineTo(42, 62);
    ctx.moveTo(-64, 62);
    ctx.lineTo(64, 62);
    // Scale terminal stand
    ctx.moveTo(46, 38);
    ctx.lineTo(46, -4);
    ctx.rect(34, -22, 24, 18);
    ctx.stroke();
    ctx.restore();
  }

  function frame(now) {
    if (destroyed) return;
    const t = now * 0.001;
    ctx.clearRect(0, 0, width, height);

    // Spring-smooth cursor interpolation
    pointer.x += (pointer.tx - pointer.x) * 0.065;
    pointer.y += (pointer.ty - pointer.y) * 0.065;

    const mxPx = pointer.x * width;
    const myPx = pointer.y * height;
    const isDay = document.documentElement.getAttribute("data-theme") === "daylight";

    // 1. Pure neutral overhead architectural softbox / daylight skylight pool (ZERO orange, ZERO blue!)
    const softX = width * (0.5 + Math.sin(t * 0.25) * 0.04) + (pointer.x - 0.5) * 28;
    const softY = height * (0.12 + Math.cos(t * 0.21) * 0.03) + (pointer.y - 0.5) * 20;
    const gSoft = ctx.createRadialGradient(softX, softY, 10, softX, softY, Math.max(width, height) * 0.56);
    if (isDay) {
      gSoft.addColorStop(0, "rgba(255, 255, 255, 0.72)");
      gSoft.addColorStop(0.55, "rgba(255, 255, 255, 0.22)");
      gSoft.addColorStop(1, "rgba(255, 255, 255, 0)");
    } else {
      gSoft.addColorStop(0, "rgba(255, 255, 255, 0.042)");
      gSoft.addColorStop(0.5, "rgba(240, 242, 247, 0.014)");
      gSoft.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.fillStyle = gSoft;
    ctx.fillRect(0, 0, width, height);

    // 2. Mouse-reactive pure neutral specular studio spotlight
    const gCursor = ctx.createRadialGradient(mxPx, myPx, 4, mxPx, myPx, 340);
    if (isDay) {
      gCursor.addColorStop(0, "rgba(255, 255, 255, 0.55)");
      gCursor.addColorStop(0.5, "rgba(255, 255, 255, 0.14)");
      gCursor.addColorStop(1, "rgba(255, 255, 255, 0)");
    } else {
      gCursor.addColorStop(0, "rgba(255, 255, 255, 0.048)");
      gCursor.addColorStop(0.48, "rgba(240, 242, 248, 0.015)");
      gCursor.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.fillStyle = gCursor;
    ctx.fillRect(0, 0, width, height);

    // 3. Delicate Industrial CAD Silhouettes (Extruder Tower & Roll/Scale)
    drawIndustrialReliefs(t, mxPx, myPx, isDay);

    // 4. Mouse-triggered neutral optical ripples
    const rippleRgb = isDay ? "17, 19, 24" : "244, 245, 248";
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 2.4;
      rp.alpha *= 0.965;
      if (rp.alpha < 0.006) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rippleRgb}, ${(rp.alpha * (isDay ? 0.45 : 0.75)).toFixed(3)})`;
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }

    // 5. Floating achromatic optical micro-motes
    const moteRgb = isDay ? "72, 78, 90" : "240, 242, 247";
    for (const m of motes) {
      m.x = (m.x + m.vx + 1) % 1;
      m.y = (m.y + m.vy + 1) % 1;
      const px = m.x * width;
      const py = m.y * height;
      const near = Math.max(0, 1 - Math.hypot(px - mxPx, py - myPx) / 280);
      const alpha = (isDay ? 0.06 : 0.07) + near * 0.16;
      ctx.fillStyle = `rgba(${moteRgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, m.r + near * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    rafId = requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  rafId = requestAnimationFrame(frame);

  return () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onPointerMove);
  };
}

/* ==================== 3. NODE 1 (ПОТОК 1А): CHAOTIC-TO-GATHERED LIVING FLUID RIVER ==================== */

export function mountLivingFluidRiver(canvas, getAnchorsFn, { onAmbient1C } = {}) {
  if (!canvas) return { injectPacket() {}, triggerResolveSurge() {}, destroy() {} };
  const ctx = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let destroyed = false;

  const cursor = { x: -999, y: -999 };

  // 18 organic open-air fluid ribbons (NO PIPES — chaotic between blocks, tightly gathered inside blocks!)
  const strands = Array.from({ length: 18 }, (_, i) => ({
    sourceIdx: i % 3,
    normOffset: (i / 17) * 2 - 1, // -1 .. +1
    freq1: 1.5 + (i % 5) * 0.42,
    freq2: 2.8 + (i % 4) * 0.55,
    phase: i * 0.73,
    speed: 1.55 + (i % 6) * 0.18,
    width: 1.4 + (i % 3) * 0.85,
    alpha: 0.24 + (i % 4) * 0.08,
  }));

  // Sparkling liquid splash droplets riding the chaotic regions
  const droplets = Array.from({ length: 34 }, (_, i) => ({
    u: (i / 34) % 1,
    speed: 0.0022 + (i % 5) * 0.00045,
    strandIdx: i % 18,
    radialJitter: ((i % 7) - 3) * 7.5,
    r: 1.3 + (i % 3) * 0.9,
  }));

  // Droplets trickling down the 3 amber/coral exception wisps
  const wispDrops = Array.from({ length: 12 }, (_, i) => ({
    excIdx: i % 3,
    t: (i * 0.27) % 1,
    speed: 0.0055 + (i % 3) * 0.0014,
  }));

  const heroComets = [];
  const resolveSurges = [];
  let ambientTick = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, window.innerWidth);
    height = Math.max(320, window.innerHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function onMove(e) {
    cursor.x = e.clientX;
    cursor.y = e.clientY;
  }

  // Smooth Gaussian pinch: returns 0.16 inside crystal info blocks ("подсобраннее"), 1.0 in open chaotic gaps!
  function spreadFactorAtX(x, blocks) {
    let spread = 1.0;
    for (const b of blocks) {
      const halfW = Math.max(58, b.w * 0.56);
      const dist = (x - b.cx) / halfW;
      const gaussian = Math.exp(-dist * dist * 1.65);
      spread *= 1 - 0.83 * gaussian;
    }
    return Math.max(0.14, spread);
  }

  // Baseline Y spine interpolating from source pill -> Block 1 -> Block 2 -> Block 3 (1C)
  function spineYAtX(x, sourcePt, blocks) {
    const [b1, b2, b3] = blocks;
    if (x <= b1.cx) {
      const u = Math.max(0, Math.min(1, (x - sourcePt.x) / Math.max(1, b1.cx - sourcePt.x)));
      const s = u * u * (3 - 2 * u);
      return sourcePt.y + (b1.cy - sourcePt.y) * s;
    }
    if (x <= b2.cx) {
      const u = (x - b1.cx) / Math.max(1, b2.cx - b1.cx);
      const s = u * u * (3 - 2 * u);
      return b1.cy + (b2.cy - b1.cy) * s;
    }
    const u = Math.max(0, Math.min(1, (x - b2.cx) / Math.max(1, b3.cx - b2.cx)));
    const s = u * u * (3 - 2 * u);
    return b2.cy + (b3.cy - b2.cy) * s;
  }

  function evalStrandPoint(strand, u, time, layout) {
    const src = layout.sources[strand.sourceIdx] || layout.sources[0];
    const b3 = layout.blocks[2];
    const xStart = src.x;
    const xEnd = b3.cx - b3.w * 0.16;
    const x = xStart + (xEnd - xStart) * u;

    const spread = spreadFactorAtX(x, layout.blocks);
    const baseY = spineYAtX(x, src, layout.blocks);

    // Organic slightly chaotic fluid turbulence in open air, calming smoothly inside blocks
    const chaosWave =
      Math.sin(u * Math.PI * strand.freq1 * 2.2 - time * strand.speed + strand.phase) * 24 +
      Math.cos(u * Math.PI * strand.freq2 * 2.6 - time * (strand.speed * 0.8) - strand.phase) * 14;

    // Laminar tight band offset inside blocks + wider fan in open space
    const bandOffset = strand.normOffset * (11 + 26 * spread);
    let y = baseY + bandOffset + chaosWave * spread;

    // Subtle mouse fluid wake in open gaps
    const dx = x - cursor.x;
    const dy = y - cursor.y;
    const d = Math.hypot(dx, dy);
    if (d < 130 && d > 1) {
      const push = ((130 - d) / 130) * 18 * spread;
      y += (dy / d) * push;
    }

    return { x, y, spread };
  }

  function drawExceptionWisps(time, layout) {
    const [b1, b2] = layout.blocks;
    const excList = layout.exceptions;
    if (!excList || excList.length === 0) return;

    const origins = [
      { x: b1.cx + b1.w * 0.16, y: b1.cy + b1.h * 0.34, color: "251, 176, 59" },
      { x: b1.cx + b1.w * 0.28, y: b1.cy + b1.h * 0.32, color: "251, 146, 60" },
      { x: b2.cx + b2.w * 0.18, y: b2.cy + b2.h * 0.34, color: "248, 113, 113" },
    ];

    excList.forEach((target, idx) => {
      const orig = origins[idx] || origins[0];
      // Draw 3 intertwined organic liquid filaments peeling down into the gathered exception crystal slab
      for (let f = -1; f <= 1; f++) {
        ctx.beginPath();
        const steps = 22;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const ease = t * t * (3 - 2 * t);
          // Pinch at origin & at target card entrance, slightly wavy in between!
          const midSpread = Math.sin(t * Math.PI);
          const wave = Math.sin(t * 7 - time * 2.3 + f * 1.4 + idx) * 11 * midSpread;
          const px = orig.x + (target.x - orig.x) * ease + wave + f * 5 * midSpread;
          const py = orig.y + (target.y - orig.y) * t;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `rgba(${orig.color}, ${f === 0 ? 0.52 : 0.24})`;
        ctx.lineWidth = f === 0 ? 2.4 : 1.3;
        ctx.lineCap = "round";
        ctx.stroke();
      }
    });

    // Trickling amber/coral droplets along wisps
    for (const wd of wispDrops) {
      const target = excList[wd.excIdx];
      if (!target) continue;
      const orig = origins[wd.excIdx] || origins[0];
      wd.t = (wd.t + wd.speed) % 1;
      const t = wd.t;
      const ease = t * t * (3 - 2 * t);
      const midSpread = Math.sin(t * Math.PI);
      const px = orig.x + (target.x - orig.x) * ease + Math.sin(t * 7 - time * 2.3 + wd.excIdx) * 9 * midSpread;
      const py = orig.y + (target.y - orig.y) * t;

      const g = ctx.createRadialGradient(px, py, 0.5, px, py, 8);
      g.addColorStop(0, "#fffbeb");
      g.addColorStop(0.4, `rgba(${orig.color}, 0.85)`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function frame(now) {
    if (destroyed) return;
    const time = now * 0.001;
    ctx.clearRect(0, 0, width, height);

    const layout = getAnchorsFn();
    if (!layout || layout.blocks.length < 3 || layout.sources.length === 0) {
      rafId = requestAnimationFrame(frame);
      return;
    }

    const xLeft = layout.sources[0].x;
    const xRight = layout.blocks[2].cx;

    // Horizontal sapphire -> cyan -> emerald river gradient (exact Concept 1A palette)
    const riverGrad = ctx.createLinearGradient(xLeft, 0, xRight, 0);
    riverGrad.addColorStop(0, "rgba(56, 152, 255, 0.72)");
    riverGrad.addColorStop(0.42, "rgba(76, 201, 240, 0.78)");
    riverGrad.addColorStop(0.75, "rgba(45, 212, 191, 0.82)");
    riverGrad.addColorStop(1, "rgba(52, 211, 153, 0.9)");

    // Soft ambient volumetric glow behind the stream
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // 1. Draw the 18 chaotic-to-gathered fluid ribbons
    for (let sIdx = 0; sIdx < strands.length; sIdx++) {
      const st = strands[sIdx];
      ctx.beginPath();
      const samples = 44;
      for (let k = 0; k <= samples; k++) {
        const u = k / samples;
        const pt = evalStrandPoint(st, u, time, layout);
        if (k === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = riverGrad;
      ctx.globalAlpha = st.alpha;
      ctx.lineWidth = st.width;
      ctx.lineCap = "round";
      ctx.stroke();

      // Bright inner specular water filament on every 3rd strand
      if (sIdx % 3 === 0) {
        ctx.strokeStyle = "rgba(224, 247, 255, 0.34)";
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;

    // 2. Sparkling splash droplets in the chaotic open-air zones
    for (const d of droplets) {
      d.u += d.speed;
      if (d.u >= 1) {
        d.u -= 1;
        ambientTick++;
        if (ambientTick % 26 === 0 && onAmbient1C) onAmbient1C();
      }
      const st = strands[d.strandIdx];
      const pt = evalStrandPoint(st, d.u, time, layout);
      const ySplash = pt.y + d.radialJitter * pt.spread;

      const g = ctx.createRadialGradient(pt.x, ySplash, 0.4, pt.x, ySplash, d.r * 3.8);
      g.addColorStop(0, "rgba(255,255,255,0.92)");
      g.addColorStop(0.38, d.u > 0.66 ? "rgba(52,211,153,0.68)" : "rgba(76,201,240,0.68)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, ySplash, d.r * 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Draw peeling amber/coral exception wisps down to bottom crystal slabs
    drawExceptionWisps(time, layout);

    // 4. Hero user-injected WhatsApp packets
    for (let i = heroComets.length - 1; i >= 0; i--) {
      const c = heroComets[i];
      c.u += c.speed;
      if (c.u >= c.stopU) {
        if (c.onComplete) c.onComplete();
        heroComets.splice(i, 1);
        continue;
      }
      const pt = evalStrandPoint(strands[8], c.u, time, layout);
      const col = c.isClean ? "52, 211, 153" : "251, 176, 59";
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 24);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.36, `rgba(${col}, 0.95)`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 24, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Resolution surges flying from a resolved Exception Crystal Slab up into Block 3 (1C)!
    for (let i = resolveSurges.length - 1; i >= 0; i--) {
      const sg = resolveSurges[i];
      sg.t += 0.028;
      if (sg.t >= 1) {
        if (sg.onDone) sg.onDone();
        resolveSurges.splice(i, 1);
        continue;
      }
      const target1C = layout.blocks[2];
      const u = sg.t * sg.t * (3 - 2 * sg.t);
      const px = sg.fromX + (target1C.cx - sg.fromX) * u;
      const py = sg.fromY + (target1C.cy - sg.fromY) * u - Math.sin(sg.t * Math.PI) * 44;

      const g = ctx.createRadialGradient(px, py, 1, px, py, 22);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.4, "rgba(52, 211, 153, 0.95)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    rafId = requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onMove, { passive: true });
  rafId = requestAnimationFrame(frame);

  return {
    injectPacket({ isClean = true, onComplete } = {}) {
      heroComets.push({
        u: 0,
        speed: 0.015,
        stopU: isClean ? 0.99 : 0.42,
        isClean,
        onComplete,
      });
    },
    triggerResolveSurge({ fromX, fromY, onDone }) {
      resolveSurges.push({ fromX, fromY, t: 0, onDone });
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    },
  };
}

/* ==================== 4. NODE 2 (Г-PRO 3): 3D BIFURCATED MARGIN SPLIT SVG ==================== */

export function renderMarginSplitSvg({ topLabel = "Маржа 21,4%", bottomLabel = "Демпинг −11,8 млн ₽" } = {}) {
  return `
    <svg viewBox="0 0 250 112" width="100%" height="108" style="overflow:visible" aria-hidden="true">
      <defs>
        <linearGradient id="splitCyan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.78" />
          <stop offset="100%" stop-color="#34d399" stop-opacity="0.9" />
        </linearGradient>
        <linearGradient id="splitAmber" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45" />
          <stop offset="52%" stop-color="#fb923c" stop-opacity="0.88" />
          <stop offset="100%" stop-color="#fbbf24" stop-opacity="0.92" />
        </linearGradient>
      </defs>

      <!-- Upper clean margin glass branch -->
      <path d="M 10 47 H 76 C 108 47, 118 20, 156 20 H 166"
            fill="none" stroke="url(#splitCyan)" stroke-width="17" stroke-linecap="round" />
      <path d="M 12 42 H 76 C 108 42, 118 15, 156 15 H 164"
            fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="2" stroke-linecap="round" />

      <!-- Lower pinched dumping amber branch (with visible AI constriction pinch!) -->
      <path d="M 74 53 C 96 53, 108 75, 124 81"
            fill="none" stroke="url(#splitAmber)" stroke-width="9" stroke-linecap="round" />
      <path d="M 124 81 C 138 86, 148 88, 165 88"
            fill="none" stroke="url(#splitAmber)" stroke-width="14" stroke-linecap="round" />
      <!-- AI pinch ring -->
      <ellipse cx="123" cy="80" rx="4.5" ry="7.5" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1.6" />

      <!-- Crisp Apple typography callouts -->
      <text x="176" y="23" fill="rgba(167,243,208,0.96)" font-size="11.5" font-weight="600">${esc(topLabel)}</text>
      <text x="176" y="91" fill="rgba(253,230,138,0.95)" font-size="11.2" font-weight="560">${esc(bottomLabel)}</text>
    </svg>
  `;
}

/* ==================== 5. NODE 2 (Г-PRO 3): 4 CURVED 3D OPTICAL GLASS CONDUITS ==================== */

export function renderConduitsManifoldSvg() {
  // Connects central top optical manifold (x: 41%..59%, y: 2) smoothly to the 4 crystal slab centers (12.5%, 37.5%, 62.5%, 87.5%, y: 76)
  const paths = [
    { d: "M 425 0 C 425 38, 125 26, 125 76", core: "#fbbf24" },
    { d: "M 475 0 C 475 36, 375 30, 375 76", core: "#4cc9f0" },
    { d: "M 525 0 C 525 36, 625 30, 625 76", core: "#fb923c" },
    { d: "M 575 0 C 575 38, 875 26, 875 76", core: "#3898ff" },
  ];

  return `
    <svg class="conduits-svg" viewBox="0 0 1000 76" preserveAspectRatio="none" aria-hidden="true">
      <!-- Sleek upper crystal collector socket -->
      <rect x="395" y="-4" width="210" height="10" rx="5" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.38)" stroke-width="1" />
      ${paths
        .map(
          (p, idx) => `
        <!-- Outer thick glass conduit body -->
        <path d="${p.d}" fill="none" stroke="rgba(210, 232, 255, 0.16)" stroke-width="13" stroke-linecap="round" />
        <!-- Inner dark refractive channel -->
        <path d="${p.d}" fill="none" stroke="rgba(10, 15, 24, 0.55)" stroke-width="7" stroke-linecap="round" />
        <!-- Specular glass rim highlight -->
        <path d="${p.d}" fill="none" stroke="rgba(255, 255, 255, 0.52)" stroke-width="1.6" stroke-linecap="round" />
        <!-- Animated glowing optical energy pulse inside glass tube -->
        <path d="${p.d}" class="conduit-pulse-dash" style="animation-delay:${(-idx * 0.75).toFixed(2)}s"
              fill="none" stroke="${p.core}" stroke-width="3.2" stroke-linecap="round" opacity="0.9" />
        <!-- Socket flange on top of each crystal block -->
        <ellipse cx="${125 + idx * 250}" cy="75" rx="14" ry="4.5" fill="rgba(186,230,253,0.22)" stroke="rgba(255,255,255,0.55)" stroke-width="1.1" />
      `
        )
        .join("")}
    </svg>
  `;
}

/* ==================== 6. IRIDESCENT APPLE INTELLIGENCE WAVEFORM (SOLO AI BRIDGE) ==================== */

export function mountAiWaveform(canvas) {
  if (!canvas) return { excite() {}, destroy() {} };
  const ctx = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let destroyed = false;
  let energy = 1.0;

  const ribbonsObsidian = [
    { color: "rgba(244, 245, 248, 0.82)", freq: 2.1, speed: 1.9, amp: 0.34, phase: 0 },
    { color: "rgba(160, 168, 182, 0.58)", freq: 2.7, speed: -1.5, amp: 0.28, phase: 1.3 },
    { color: "rgba(52, 211, 153, 0.64)", freq: 1.7, speed: 1.3, amp: 0.25, phase: 2.5 },
    { color: "rgba(255, 107, 74, 0.52)", freq: 3.2, speed: 2.2, amp: 0.19, phase: 3.9 },
  ];

  const ribbonsDaylight = [
    { color: "rgba(17, 19, 23, 0.76)", freq: 2.1, speed: 1.9, amp: 0.34, phase: 0 },
    { color: "rgba(100, 108, 122, 0.52)", freq: 2.7, speed: -1.5, amp: 0.28, phase: 1.3 },
    { color: "rgba(5, 150, 105, 0.68)", freq: 1.7, speed: 1.3, amp: 0.25, phase: 2.5 },
    { color: "rgba(217, 56, 30, 0.56)", freq: 3.2, speed: 2.2, amp: 0.19, phase: 3.9 },
  ];

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(200, r.width);
    height = Math.max(42, r.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now) {
    if (destroyed) return;
    const t = now * 0.001;
    const isDay = document.documentElement.getAttribute("data-theme") === "daylight";
    energy += (1.0 - energy) * 0.04;
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.globalCompositeOperation = isDay ? "source-over" : "lighter";
    const midY = height * 0.5;
    const ribbons = isDay ? ribbonsDaylight : ribbonsObsidian;

    for (const rb of ribbons) {
      ctx.beginPath();
      const steps = 72;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * width;
        const bell = Math.sin(u * Math.PI);
        const y =
          midY +
          Math.sin(u * Math.PI * rb.freq * 2 + t * rb.speed + rb.phase) *
            (height * rb.amp * bell * bell * energy);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rb.color;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.restore();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  rafId = requestAnimationFrame(frame);

  return {
    excite() {
      energy = 1.95;
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    },
  };
}
