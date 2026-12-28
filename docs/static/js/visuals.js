// FactoryCore v4 — Non-Primitive Interactive Data Sculptures & Motion Physics
// 1. 3D Rolling Drum Odometer
// 2. Optical Relay Pipeline (Canvas droplets + live packet injection + shockwaves)
// 3. Fluid Glass Sankey Money River (AI Pinch-Valves + Optical Magnifying Loupe)
// 4. Spatial Pulse Torus Ring, Radial Speedometer Gauge, Iridescent AI Waveform

import { fmtMoney, fmtPct, esc } from "./format.js";

/* ==================== 1. 3D TACTILE ROLLING DRUM ODOMETER ==================== */

export function renderOdometerHtml(text, { boxed = false, id = "" } = {}) {
  const str = String(text ?? "");
  const cls = boxed ? "odometer odometer-box" : "odometer";
  const idAttr = id ? ` id="${esc(id)}"` : "";
  const inner = buildOdometerInner(str);
  return `<span class="${cls}"${idAttr} data-odo-val="${esc(str)}" aria-label="${esc(str)}">${inner}</span>`;
}

function buildOdometerInner(str) {
  let html = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch >= "0" && ch <= "9") {
      const d = Number(ch);
      const offsetEm = (-d * 1.06).toFixed(3);
      let spans = "";
      for (let k = 0; k <= 9; k++) spans += `<span${k === d ? "" : ' aria-hidden="true"'}>${k}</span>`;
      html += `<span class="odo-digit-col" aria-hidden="true"><span class="odo-ribbon" style="transform:translate3d(0,${offsetEm}em,0)" data-digit="${d}">${spans}</span></span>`;
    } else {
      const safe = ch === " " || ch === "\u202F" || ch === "\u00A0" ? "&nbsp;" : esc(ch);
      html += `<span class="odo-static" aria-hidden="true">${safe}</span>`;
    }
  }
  return html;
}

export function updateOdometer(el, nextText) {
  if (!el) return;
  const nextStr = String(nextText ?? "");
  const prevStr = el.getAttribute("data-odo-val") || "";
  if (nextStr === prevStr) return;
  el.setAttribute("data-odo-val", nextStr);
  el.setAttribute("aria-label", nextStr);

  // If digit mask structure matches, animate existing ribbons smoothly in place!
  const prevMask = prevStr.replace(/\d/g, "D");
  const nextMask = nextStr.replace(/\d/g, "D");
  const ribbons = el.querySelectorAll(".odo-ribbon");

  if (prevMask === nextMask && ribbons.length > 0) {
    let rIdx = 0;
    for (let i = 0; i < nextStr.length; i++) {
      const ch = nextStr[i];
      if (ch >= "0" && ch <= "9") {
        const d = Number(ch);
        const rib = ribbons[rIdx++];
        if (rib) {
          rib.style.transform = `translate3d(0,${(-d * 1.06).toFixed(3)}em,0)`;
        }
      }
    }
    return;
  }

  // Structure changed (e.g. 9 -> 10 digits): rebuild at previous/zero & roll on next frame
  const zeroMask = nextStr.replace(/\d/g, "0");
  el.innerHTML = buildOdometerInner(zeroMask);
  const freshRibbons = el.querySelectorAll(".odo-ribbon");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      let rIdx = 0;
      for (let i = 0; i < nextStr.length; i++) {
        const ch = nextStr[i];
        if (ch >= "0" && ch <= "9") {
          const d = Number(ch);
          const rib = freshRibbons[rIdx++];
          if (rib) rib.style.transform = `translate3d(0,${(-d * 1.06).toFixed(3)}em,0)`;
        }
      }
    });
  });
}

/* ==================== 2. OPTICAL LIQUID RELAY PIPELINE ==================== */

export function mountOpticalPipeline(canvas, stationEls, { onAmbientPass } = {}) {
  if (!canvas) return { injectPacket() {}, destroy() {} };
  const ctx = canvas.getContext("2d");
  let rafId = 0;
  let destroyed = false;
  let width = 0;
  let height = 0;
  let dpr = 1;

  // Ambient continuous autopilot droplets
  const ambientDroplets = [
    { t: 0.08, speed: 0.0023, color: "#0a84ff", size: 4.2 },
    { t: 0.36, speed: 0.0020, color: "#30d158", size: 3.8 },
    { t: 0.64, speed: 0.0025, color: "#0a84ff", size: 4.0 },
    { t: 0.87, speed: 0.0021, color: "#30d158", size: 4.4 },
  ];

  // Hero injected packets + magnetic shockwaves
  const heroPackets = [];
  const shockwaves = [];

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, rect.width);
    height = Math.max(140, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getAnchors() {
    const cRect = canvas.getBoundingClientRect();
    if (!stationEls || stationEls.length < 4 || cRect.width < 50) {
      const y = height * 0.5;
      return [0.125, 0.375, 0.625, 0.875].map((fx) => ({ x: width * fx, y }));
    }
    return Array.from(stationEls).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.left - cRect.left + r.width * 0.5,
        y: r.top - cRect.top + r.height * 0.5,
      };
    });
  }

  function pointAlongAnchors(anchors, t) {
    const clamped = Math.max(0, Math.min(0.9999, t));
    const segs = anchors.length - 1;
    const scaled = clamped * segs;
    const idx = Math.min(segs - 1, Math.floor(scaled));
    const localT = scaled - idx;
    const a = anchors[idx];
    const b = anchors[idx + 1];
    // Smooth S-curve cubic interpolation between stations
    const cx1 = a.x + (b.x - a.x) * 0.5;
    const cy1 = a.y;
    const cx2 = a.x + (b.x - a.x) * 0.5;
    const cy2 = b.y;
    const u = 1 - localT;
    const x = u * u * u * a.x + 3 * u * u * localT * cx1 + 3 * u * localT * localT * cx2 + localT * localT * localT * b.x;
    const y = u * u * u * a.y + 3 * u * u * localT * cy1 + 3 * u * localT * localT * cy2 + localT * localT * localT * b.y;
    return { x, y, segIndex: idx };
  }

  function pulseStation(idx) {
    const el = stationEls && stationEls[idx];
    if (!el) return;
    el.classList.remove("is-pulsing");
    void el.offsetWidth;
    el.classList.add("is-pulsing");
  }

  function drawFrame() {
    if (destroyed) return;
    ctx.clearRect(0, 0, width, height);
    const anchors = getAnchors();
    const isDark = document.documentElement.getAttribute("data-theme") === "titanium";

    // 1. Draw refractive glass tube segments connecting stations
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      const midX = a.x + (b.x - a.x) * 0.5;

      // Outer soft glass tube body
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(midX, a.y, midX, b.y, b.x, b.y);
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.11)" : "rgba(15,23,42,0.09)";
      ctx.lineWidth = 12;
      ctx.lineCap = "round";
      ctx.stroke();

      // Inner specular glass highlight filament
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 2);
      ctx.bezierCurveTo(midX, a.y - 2, midX, b.y - 2, b.x, b.y - 2);
      ctx.strokeStyle = isDark ? "rgba(160,210,255,0.26)" : "rgba(255,255,255,0.85)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 2. Update & draw ambient autopilot droplets
    for (const d of ambientDroplets) {
      const prevT = d.t;
      d.t += d.speed;
      if (d.t >= 1) {
        d.t -= 1;
        if (onAmbientPass) onAmbientPass();
      }
      // Subtle station pulse check
      if (prevT < 0.98 && d.t >= 0.98) pulseStation(3);

      const pt = pointAlongAnchors(anchors, d.t);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, d.size * 3.4);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.35, d.color);
      grad.addColorStop(1, "rgba(10,132,255,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, d.size * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Update & draw hero injected packets (live user simulation!)
    for (let i = heroPackets.length - 1; i >= 0; i--) {
      const p = heroPackets[i];
      p.t += p.speed;
      const stopT = p.stopStationIndex / (anchors.length - 1);

      // Trigger station hits along the journey
      const currentStation = Math.round(p.t * (anchors.length - 1));
      if (Math.abs(p.t * (anchors.length - 1) - currentStation) < 0.04 && !p.hitSet.has(currentStation)) {
        p.hitSet.add(currentStation);
        pulseStation(currentStation);
        if (p.onStationHit) p.onStationHit(currentStation);
      }

      if (p.t >= stopT) {
        const endPt = pointAlongAnchors(anchors, stopT);
        shockwaves.push({
          x: endPt.x,
          y: endPt.y,
          r: 12,
          alpha: 0.95,
          color: p.isClean ? "#30d158" : "#ff453a",
        });
        pulseStation(p.stopStationIndex);
        if (p.onComplete) p.onComplete();
        heroPackets.splice(i, 1);
        continue;
      }

      const pt = pointAlongAnchors(anchors, p.t);
      // Trail
      for (let tr = 1; tr <= 4; tr++) {
        const tp = pointAlongAnchors(anchors, Math.max(0, p.t - tr * 0.018));
        ctx.fillStyle = p.isClean ? `rgba(48,209,88,${0.32 - tr * 0.06})` : `rgba(255,149,10,${0.34 - tr * 0.06})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 7 - tr, 0, Math.PI * 2);
        ctx.fill();
      }
      // Bright core comet
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 20);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.35, p.isClean ? "#30d158" : "#ff9f0a");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Shockwave rings
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.r += 2.2;
      s.alpha *= 0.92;
      if (s.alpha < 0.04) {
        shockwaves.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = s.alpha;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    rafId = requestAnimationFrame(drawFrame);
  }

  resize();
  window.addEventListener("resize", resize);
  rafId = requestAnimationFrame(drawFrame);

  return {
    injectPacket({ isClean = true, stopStationIndex = 3, onStationHit, onComplete } = {}) {
      heroPackets.push({
        t: 0,
        speed: 0.014,
        isClean,
        stopStationIndex,
        hitSet: new Set([0]),
        onStationHit,
        onComplete,
      });
      pulseStation(0);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    },
  };
}

/* ==================== 3. FLUID GLASS SANKEY MONEY RIVER ==================== */

export function mountFluidSankey(container, { revenueRub, streams, aiClamped = true, onSelectStream } = {}) {
  // Interactive SVG Volumetric River with glowing AI pinch-valves & cursor magnifying loupe
  const W = 960;
  const H = 286;

  // Compute branch thickness visually
  const items = streams || [];
  let activeIdx = 0;

  function buildSvg(clamped) {
    const mainRightThick = clamped ? 88 : 56;
    const branchOffsets = [
      { yStart: 108, yValve: 50, yEnd: 26, xValve: 325, labelX: 235, labelY: 28 },
      { yStart: 126, yValve: 78, yEnd: 66, xValve: 505, labelX: 435, labelY: 54 },
      { yStart: 162, yValve: 222, yEnd: 248, xValve: 375, labelX: 295, labelY: 264 },
      { yStart: 176, yValve: 238, yEnd: 262, xValve: 575, labelX: 505, labelY: 274 },
    ];

    let branchesSvg = "";
    let valvesSvg = "";

    items.slice(0, 4).forEach((st, idx) => {
      const pos = branchOffsets[idx];
      const preW = Math.max(12, Math.min(24, st.lossMln * 1.05));
      const postW = clamped ? Math.max(3.5, preW * (1 - st.captureRate)) : preW;
      const savedW = clamped ? Math.max(5, preW - postW) : 0;
      const color = idx % 2 === 0 ? "#ff453a" : "#ff9f0a";

      // Branch from trunk (x=140) to AI Valve (x=pos.xValve)
      branchesSvg += `
        <path class="sankey-branch" data-stream-idx="${idx}"
          d="M 140 ${pos.yStart} C ${140 + (pos.xValve - 140) * 0.55} ${pos.yStart}, ${pos.xValve - 70} ${pos.yValve}, ${pos.xValve} ${pos.yValve}"
          fill="none" stroke="url(#gradLeak${idx})" stroke-width="${preW.toFixed(1)}" stroke-linecap="round" opacity="0.76" />
      `;

      // Residual leak after valve
      branchesSvg += `
        <path class="sankey-branch" data-stream-idx="${idx}"
          d="M ${pos.xValve} ${pos.yValve} C ${pos.xValve + 65} ${pos.yValve}, ${pos.xValve + 110} ${pos.yEnd}, ${pos.xValve + 165} ${pos.yEnd}"
          fill="none" stroke="${color}" stroke-width="${postW.toFixed(1)}" stroke-linecap="round" opacity="${clamped ? "0.24" : "0.78"}" />
      `;

      // Saved margin green return stream curving back into Clean Profit River when AI Valve is ON!
      if (clamped) {
        branchesSvg += `
          <path class="sankey-return" data-stream-idx="${idx}"
            d="M ${pos.xValve} ${pos.yValve} C ${pos.xValve + 85} ${pos.yValve}, ${pos.xValve + 135} 143, 778 143"
            fill="none" stroke="url(#gradSaved)" stroke-width="${savedW.toFixed(1)}" stroke-linecap="round" stroke-dasharray="1 0" opacity="0.78" />
        `;
      }

      // Sculptural Glass AI Pinch-Valve Widget
      valvesSvg += `
        <g class="sankey-valve-node" data-stream-idx="${idx}" style="cursor:pointer">
          <circle cx="${pos.xValve}" cy="${pos.yValve}" r="16" fill="${clamped ? "rgba(23,156,73,0.22)" : "rgba(255,69,58,0.22)"}"
            stroke="${clamped ? "#30d158" : color}" stroke-width="2" />
          <circle cx="${pos.xValve}" cy="${pos.yValve}" r="6" fill="${clamped ? "#30d158" : color}" />
          <rect x="${pos.labelX - 8}" y="${pos.labelY - 15}" rx="10" ry="10" width="${Math.max(122, st.shortTitle.length * 7.6 + 20)}" height="22"
            fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.32)" stroke-width="0.8" />
          <text x="${pos.labelX + 2}" y="${pos.labelY}" font-size="11.5" font-weight="600" fill="currentColor">${esc(st.shortTitle)}</text>
        </g>
      `;
    });

    return `
      <svg class="sankey-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="gradMainRiver" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0a84ff" stop-opacity="0.42" />
            <stop offset="48%" stop-color="#38bdf8" stop-opacity="0.52" />
            <stop offset="100%" stop-color="#30d158" stop-opacity="0.72" />
          </linearGradient>
          <linearGradient id="gradSaved" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.55" />
            <stop offset="100%" stop-color="#30d158" stop-opacity="0.88" />
          </linearGradient>
          <linearGradient id="gradLeak0" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0a84ff" stop-opacity="0.35" />
            <stop offset="100%" stop-color="#ff453a" stop-opacity="0.85" />
          </linearGradient>
          <linearGradient id="gradLeak1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35" />
            <stop offset="100%" stop-color="#ff9f0a" stop-opacity="0.85" />
          </linearGradient>
          <linearGradient id="gradLeak2" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0a84ff" stop-opacity="0.35" />
            <stop offset="100%" stop-color="#ff453a" stop-opacity="0.85" />
          </linearGradient>
          <linearGradient id="gradLeak3" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35" />
            <stop offset="100%" stop-color="#ff9f0a" stop-opacity="0.85" />
          </linearGradient>
        </defs>

        <!-- Left Intake Gate Bar -->
        <rect x="122" y="92" width="7" height="102" rx="3.5" fill="#0a84ff" opacity="0.75" />
        <text x="14" y="138" font-size="19" font-weight="650" fill="currentColor">${esc(fmtMoney(revenueRub))}</text>
        <text x="14" y="157" font-size="11.5" opacity="0.65" fill="currentColor">Годовой поток</text>

        <!-- Main Translucent Glass River -->
        <path d="M 132 143 C 330 143, 540 143, 782 143"
          fill="none" stroke="url(#gradMainRiver)" stroke-width="${mainRightThick}" stroke-linecap="butt" />
        <!-- Specular Top Edge along Main River -->
        <path d="M 132 ${143 - mainRightThick * 0.46} C 330 ${143 - mainRightThick * 0.46}, 540 ${143 - mainRightThick * 0.46}, 782 ${143 - mainRightThick * 0.46}"
          fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="1.8" />

        ${branchesSvg}
        ${valvesSvg}

        <!-- Right Protected Profit Gate -->
        <rect x="784" y="${143 - mainRightThick * 0.5}" width="8" height="${mainRightThick}" rx="4" fill="#30d158" />
        <text x="802" y="138" font-size="14.5" font-weight="650" fill="currentColor">${clamped ? "Чистый поток" : "Поток с утечкой"}</text>
        <text x="802" y="157" font-size="11.5" fill="${clamped ? "#30d158" : "#ff453a"}" font-weight="600">${clamped ? "ИИ-защита активна" : "Клапаны открыты"}</text>
      </svg>
      <div class="sankey-lens-ring" id="sankeyLensRing" style="left:64%;top:50%"></div>
      <div class="glass-card glass-refractive sankey-loupe" id="sankeyLoupe" style="left:66%;top:52%">
        <div class="t-micro" id="loupeEyebrow">Наведите линзу на поток или клапан</div>
        <div class="t-title-md" style="margin:3px 0 6px" id="loupeTitle">—</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          ${renderOdometerHtml("+0 ₽", { boxed: true, id: "loupeOdo" })}
          <span class="exc-pill tone-ok" id="loupeBadge">ИИ клапан</span>
        </div>
      </div>
    `;
  }

  let currentClamped = aiClamped;
  container.innerHTML = buildSvg(currentClamped);

  function setLoupeStream(idx, clientX, clientY) {
    const st = items[idx] || items[0];
    if (!st) return;
    activeIdx = idx;
    const loupe = container.querySelector("#sankeyLoupe");
    const ring = container.querySelector("#sankeyLensRing");
    const titleEl = container.querySelector("#loupeTitle");
    const eyeEl = container.querySelector("#loupeEyebrow");
    const badgeEl = container.querySelector("#loupeBadge");
    const odoEl = container.querySelector("#loupeOdo");

    if (titleEl) titleEl.textContent = st.shortTitle;
    if (eyeEl) {
      eyeEl.textContent = currentClamped
        ? `Утечка ${fmtMoney(st.lossRub)} → пережата ИИ`
        : `Без ИИ утекает в год`;
    }
    if (odoEl) {
      updateOdometer(odoEl, currentClamped ? `+${fmtMoney(st.savedRub)}` : `−${fmtMoney(st.lossRub)}`);
    }
    if (badgeEl) {
      badgeEl.className = `exc-pill ${currentClamped ? "tone-ok" : "tone-critical"}`;
      badgeEl.textContent = currentClamped ? `Спасено ${Math.round(st.captureRate * 100)}%` : "Клапан открыт";
    }

    if (clientX !== undefined && clientY !== undefined) {
      const rect = container.getBoundingClientRect();
      const xPct = Math.max(18, Math.min(82, ((clientX - rect.left) / Math.max(rect.width, 1)) * 100));
      const yPct = Math.max(26, Math.min(84, ((clientY - rect.top) / Math.max(rect.height, 1)) * 100));
      if (ring) {
        ring.style.left = `${xPct}%`;
        ring.style.top = `${yPct}%`;
      }
      if (loupe) {
        loupe.style.left = `${xPct}%`;
        loupe.style.top = `${Math.max(30, yPct - 4)}%`;
      }
    }
    if (onSelectStream) onSelectStream(st, idx);
  }

  function wireEvents() {
    container.querySelectorAll("[data-stream-idx]").forEach((el) => {
      el.addEventListener("pointerenter", (e) => {
        setLoupeStream(Number(el.getAttribute("data-stream-idx")), e.clientX, e.clientY);
      });
      el.addEventListener("click", (e) => {
        setLoupeStream(Number(el.getAttribute("data-stream-idx")), e.clientX, e.clientY);
      });
    });
    container.addEventListener("pointermove", (e) => {
      const target = e.target.closest("[data-stream-idx]");
      const idx = target ? Number(target.getAttribute("data-stream-idx")) : activeIdx;
      setLoupeStream(idx, e.clientX, e.clientY);
    });
    setLoupeStream(activeIdx);
  }

  wireEvents();

  return {
    setClamped(nextClamped) {
      currentClamped = Boolean(nextClamped);
      container.innerHTML = buildSvg(currentClamped);
      wireEvents();
    },
  };
}

/* ==================== 4. PULSE TORUS RING & RADIAL SPEEDOMETER ==================== */

export function renderPulseLensHtml({ eyebrow, heroValue, subValue, badgeText, odoId = "heroPulseOdo" }) {
  return `
    <div class="pulse-orb-stage">
      <div class="pulse-lens-torus glass-refractive">
        <svg class="pulse-torus-svg" viewBox="0 0 320 320">
          <defs>
            <linearGradient id="torusEmerald" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#30d158" />
              <stop offset="100%" stop-color="#0a84ff" />
            </linearGradient>
            <linearGradient id="torusAmber" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#ff9f0a" />
              <stop offset="100%" stop-color="#ff453a" />
            </linearGradient>
          </defs>
          <circle cx="160" cy="160" r="144" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="10" />
          <circle cx="160" cy="160" r="144" fill="none" stroke="url(#torusEmerald)" stroke-width="6.5"
            stroke-linecap="round" stroke-dasharray="540 910" stroke-dashoffset="40" opacity="0.92" />
          <circle cx="160" cy="160" r="131" fill="none" stroke="url(#torusAmber)" stroke-width="4"
            stroke-linecap="round" stroke-dasharray="210 830" stroke-dashoffset="-310" opacity="0.82" />
        </svg>
        <div class="t-micro" style="margin-bottom:6px">${esc(eyebrow)}</div>
        <div class="t-hero-num">${renderOdometerHtml(heroValue, { id: odoId })}</div>
        <div class="t-caption" style="margin-top:8px">${esc(subValue)}</div>
        ${badgeText ? `<div class="live-pulse-badge" style="margin-top:10px;font-size:0.72rem;padding:4px 10px"><span class="pulse-dot"></span>${esc(badgeText)}</div>` : ""}
      </div>
    </div>
  `;
}

export function renderRadialGaugeSvg({ valuePct, normPct = 3.4, maxPct = 14 }) {
  const clamped = Math.max(0, Math.min(maxPct, valuePct));
  const startAngle = -210;
  const sweep = 240;
  const valAngle = startAngle + (clamped / maxPct) * sweep;
  const normAngle = startAngle + (normPct / maxPct) * sweep;

  const polar = (cx, cy, r, deg) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const arcPath = (r, a0, a1) => {
    const p0 = polar(46, 48, r, a0);
    const p1 = polar(46, 48, r, a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  };

  const needleTip = polar(46, 48, 28, valAngle);
  const normPt = polar(46, 48, 36, normAngle);
  const isAlert = valuePct > normPct * 1.35;

  return `
    <svg width="92" height="84" viewBox="0 0 92 84" style="flex-shrink:0">
      <path d="${arcPath(36, startAngle, startAngle + sweep)}" fill="none" stroke="rgba(148,163,184,0.25)" stroke-width="7" stroke-linecap="round" />
      <path d="${arcPath(36, startAngle, valAngle)}" fill="none" stroke="${isAlert ? "#ff453a" : "#30d158"}" stroke-width="7" stroke-linecap="round" />
      <circle cx="${normPt.x.toFixed(1)}" cy="${normPt.y.toFixed(1)}" r="3.5" fill="#30d158" />
      <line x1="46" y1="48" x2="${needleTip.x.toFixed(1)}" y2="${needleTip.y.toFixed(1)}" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
      <circle cx="46" cy="48" r="4.5" fill="currentColor" />
      <text x="46" y="75" text-anchor="middle" font-size="10.5" opacity="0.65" fill="currentColor">норма ${fmtPct(normPct)}</text>
    </svg>
  `;
}

/* ==================== 5. APPLE INTELLIGENCE WAVEFORM CANVAS ==================== */

export function mountAiWaveform(canvas) {
  if (!canvas) return { excite() {}, destroy() {} };
  const ctx = canvas.getContext("2d");
  let rafId = 0;
  let destroyed = false;
  let phase = 0;
  let energy = 0.35;

  const waves = [
    { color: "rgba(10, 132, 255, 0.85)", freq: 0.11, speed: 0.065, amp: 1.0 },
    { color: "rgba(191, 90, 242, 0.75)", freq: 0.15, speed: -0.05, amp: 0.78 },
    { color: "rgba(48, 209, 88, 0.75)", freq: 0.09, speed: 0.045, amp: 0.65 },
  ];

  function draw() {
    if (destroyed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 56;
    const h = 32;
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    ctx.clearRect(0, 0, w, h);
    phase += 1;
    energy += (0.35 - energy) * 0.045;

    for (const wv of waves) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const env = Math.sin((x / w) * Math.PI); // Smooth tapered ends
        const y = h * 0.5 + Math.sin(x * wv.freq + phase * wv.speed) * (h * 0.38 * wv.amp * energy * env);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = wv.color;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    rafId = requestAnimationFrame(draw);
  }

  rafId = requestAnimationFrame(draw);
  return {
    excite() {
      energy = 1.15;
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
