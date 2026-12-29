// FactoryCore Spatial AI — Authentic Apple WWDC25 Optical Liquid Glass & 3D Parallax Engine
// 1. Procedurally synthesizes mathematical convex rounded-bevel normal maps (<feImage> + <feDisplacementMap>)
//    so `backdrop-filter: url(#appleLiquidLens)` physically bends and refracts live moving 3D factory video
//    around curved crystal rims while keeping the central typography safe-zone distortion-free.
// 2. Drives spring-damped 60 FPS 3D tilt parallax (--rx, --ry, --tx, --ty), dynamic caustic shadow offset (--sx, --sy),
//    and internal Fresnel specular reflection coordinates (--mx, --my) across all floating Liquid Glass slabs.

function buildConvexRoundedLensDataUrl(width, height, radiusPx, bevelPx) {
  const cv = document.createElement("canvas");
  cv.width = width;
  cv.height = height;
  const ctx = cv.getContext("2d");
  const img = ctx.createImageData(width, height);
  const data = img.data;

  const hw = width * 0.5;
  const hh = height * 0.5;
  const rad = Math.min(radiusPx, hw - 2, hh - 2);
  const bx = hw - rad;
  const by = hh - rad;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hw;
      const py = y + 0.5 - hh;

      // Signed distance to rounded rectangle boundary (negative inside, 0 at edge)
      const qx = Math.abs(px) - bx;
      const qy = Math.abs(py) - by;
      const outLen = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const inMax = Math.min(Math.max(qx, qy), 0);
      const sdf = outLen + inMax - rad;

      let nx = 0;
      let ny = 0;

      if (sdf < 0 && sdf > -bevelPx) {
        // Normalized rim penetration u: 0 at inner flat boundary -> 1 at outer crystal edge
        const u = 1 + sdf / bevelPx;
        // Smooth physical quarter-circle optical crown-glass meniscus profile
        const mag = Math.pow(u, 1.72);

        let gx = 0;
        let gy = 0;
        if (qx > 0 && qy > 0) {
          const inv = 1 / Math.max(1e-4, outLen);
          gx = Math.sign(px) * qx * inv;
          gy = Math.sign(py) * qy * inv;
        } else if (qx > qy) {
          gx = Math.sign(px);
        } else {
          gy = Math.sign(py);
        }

        // Convex lens bends background inward near edges (magnifying optical refraction)
        nx = -gx * mag;
        ny = -gy * mag;
      }

      const idx = (y * width + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + nx * 125)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * 125)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}

let lensMounted = false;

export function mountOpticalLiquidGlass() {
  if (lensMounted) return;
  lensMounted = true;

  // 1. Inject mathematical SVG optical displacement filters into document body
  const cardMapUrl = buildConvexRoundedLensDataUrl(260, 176, 38, 40);
  const pillMapUrl = buildConvexRoundedLensDataUrl(360, 76, 37, 26);

  let svgHolder = document.getElementById("appleLiquidGlassSvgDefs");
  if (!svgHolder) {
    svgHolder = document.createElement("div");
    svgHolder.id = "appleLiquidGlassSvgDefs";
    svgHolder.style.cssText =
      "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;z-index:-1";
    document.body.prepend(svgHolder);
  }

  svgHolder.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true">
      <defs>
        <filter id="appleLiquidLens" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.35" result="preSoft" />
          <feImage href="${cardMapUrl}" x="0%" y="0%" width="100%" height="100%" preserveAspectRatio="none" result="lensMap" />
          <feDisplacementMap in="preSoft" in2="lensMap" scale="28" xChannelSelector="R" yChannelSelector="G" result="refracted" />
        </filter>
        <filter id="appleLiquidPillLens" x="-2%" y="-6%" width="104%" height="112%" color-interpolation-filters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.15" result="preSoftPill" />
          <feImage href="${pillMapUrl}" x="0%" y="0%" width="100%" height="100%" preserveAspectRatio="none" result="pillMap" />
          <feDisplacementMap in="preSoftPill" in2="pillMap" scale="20" xChannelSelector="R" yChannelSelector="G" result="refractedPill" />
        </filter>
      </defs>
    </svg>
  `;

  // 2. 60 FPS Spring-Damped 3D Parallax Tilt + Fresnel Specular Glare + Shifting Caustic Drop Shadows
  const ptr = {
    tx: window.innerWidth * 0.5,
    ty: window.innerHeight * 0.42,
    x: window.innerWidth * 0.5,
    y: window.innerHeight * 0.42,
  };

  const onPointer = (e) => {
    ptr.tx = e.clientX;
    ptr.ty = e.clientY;
  };

  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerdown", onPointer, { passive: true });

  function tickParallax() {
    ptr.x += (ptr.tx - ptr.x) * 0.11;
    ptr.y += (ptr.ty - ptr.y) * 0.11;

    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const isDesktop = vw > 920;

    // Global normalized cursor (-1 .. +1)
    const gnx = (ptr.x / vw) * 2 - 1;
    const gny = (ptr.y / vh) * 2 - 1;

    const slabs = document.querySelectorAll(
      ".wet-slab, .twin-beacon, .director-ai-liquid-dock, .director-ai-popover, .c1-mob-slab, .top-chrome-bar, .ai-bottom-dock"
    );

    for (let i = 0; i < slabs.length; i++) {
      const el = slabs[i];
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;

      // Local specular spotlight coordinates inside the glass surface
      const lx = Math.round(ptr.x - r.left);
      const ly = Math.round(ptr.y - r.top);
      el.style.setProperty("--mx", `${lx}px`);
      el.style.setProperty("--my", `${ly}px`);

      const isDockOrBar =
        el.classList.contains("director-ai-liquid-dock") ||
        el.classList.contains("top-chrome-bar") ||
        el.classList.contains("ai-bottom-dock");

      if (isDesktop && !isDockOrBar) {
        // Local card 3D tilt toward cursor + spatial float parallax + opposite caustic shadow shift
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const dx = Math.max(-1, Math.min(1, (ptr.x - cx) / Math.max(240, vw * 0.34)));
        const dy = Math.max(-1, Math.min(1, (ptr.y - cy) / Math.max(190, vh * 0.34)));

        const isBeacon = el.classList.contains("twin-beacon");
        const tiltScale = isBeacon ? 0.82 : 1.0;

        const rx = (-dy * 3.4 * tiltScale).toFixed(2);
        const ry = (dx * 4.0 * tiltScale).toFixed(2);
        const tx = (gnx * 3.6 * tiltScale).toFixed(1);
        const ty = (gny * 2.6 * tiltScale).toFixed(1);
        const sx = (-dx * 11).toFixed(1);
        const sy = (-dy * 8).toFixed(1);

        el.style.setProperty("--rx", `${rx}deg`);
        el.style.setProperty("--ry", `${ry}deg`);
        el.style.setProperty("--tx", `${tx}px`);
        el.style.setProperty("--ty", `${ty}px`);
        el.style.setProperty("--sx", `${sx}px`);
        el.style.setProperty("--sy", `${sy}px`);
      } else {
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
        el.style.setProperty("--tx", "0px");
        el.style.setProperty("--ty", "0px");
        el.style.setProperty("--sx", "0px");
        el.style.setProperty("--sy", "0px");
      }
    }

    requestAnimationFrame(tickParallax);
  }

  requestAnimationFrame(tickParallax);
}
