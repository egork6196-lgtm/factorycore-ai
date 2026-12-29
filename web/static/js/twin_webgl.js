// FactoryCore Spatial AI — Концепт №2: Dual-Palette 60 FPS WebGL2 Digital Twin + Flight Engine
// - Theme A ("daylight"): Apple Park Daylight Alabaster 3D plates + 60 FPS GPU Optical Camera Dolly-Zoom Dive directly into roof cutaways
// - Theme B ("obsidian"): Fey Pure Mineral Obsidian (#08090B) & Brushed Titanium 3D plates + 4K-mastered Monochrome Obsidian FPV Video Flights

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0,  1.0)
);
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform sampler2D u_texAlt;
uniform float u_altMix;       // 0.0 = resting on u_tex, 0..1 = crossfade / optical dolly-zoom flight
uniform int u_dollyMode;      // 0 = pure crossfade (theme toggle), 1 = dive in (K0 -> Ki), -1 = fly out (Ki -> K0)
uniform vec2 u_dollyAnchor;   // Normalized (ax, ay) building roof cutaway center on K0
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_resolution;
uniform float u_parallax;
uniform float u_daylight;     // 1.0 = Daylight A, 0.0 = Obsidian B
uniform vec4 u_shock;
uniform vec3 u_shockColor;

float getLuma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 sampleRadialBlur(sampler2D samp, vec2 uv, vec2 pivot, float strength) {
  if (strength < 0.0005) {
    return texture(samp, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
  }
  vec2 dir = uv - pivot;
  vec3 acc = vec3(0.0);
  acc += texture(samp, clamp(uv - dir * strength * 0.45, vec2(0.001), vec2(0.999))).rgb * 0.22;
  acc += texture(samp, clamp(uv - dir * strength * 0.18, vec2(0.001), vec2(0.999))).rgb * 0.28;
  acc += texture(samp, clamp(uv, vec2(0.001), vec2(0.999))).rgb * 0.28;
  acc += texture(samp, clamp(uv + dir * strength * 0.22, vec2(0.001), vec2(0.999))).rgb * 0.22;
  return acc;
}

vec3 evalSceneColor(vec2 uv) {
  if (u_altMix <= 0.0005) {
    return texture(u_tex, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
  }
  if (u_dollyMode == 0) {
    vec3 c0 = texture(u_tex, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
    vec3 c1 = texture(u_texAlt, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
    return mix(c0, c1, u_altMix);
  }

  // Smooth 60 FPS Optical Camera Dolly-Zoom straight through the open-top roof cutaway!
  float p = u_altMix;
  float motionBell = sin(p * 3.14159265);
  float blurAmt = motionBell * 0.085;

  if (u_dollyMode == 1) {
    // Diving from K0 (u_tex) into Building (u_texAlt) around u_dollyAnchor
    float k0Zoom = mix(1.0, 2.95, p * p * (3.0 - 2.0 * p));
    vec2 uvK0 = (uv - u_dollyAnchor) / k0Zoom + u_dollyAnchor;
    float roomZoom = mix(0.46, 1.0, 1.0 - pow(1.0 - p, 2.2));
    vec2 uvRoom = (uv - vec2(0.5)) / roomZoom + vec2(0.5);

    vec3 cK0 = sampleRadialBlur(u_tex, uvK0, u_dollyAnchor, blurAmt);
    vec3 cRoom = sampleRadialBlur(u_texAlt, uvRoom, vec2(0.5), blurAmt * 0.75);
    float blend = smoothstep(0.16, 0.86, p);
    return mix(cK0, cRoom, blend);
  } else {
    // Ascending from Building (u_tex) out to K0 (u_texAlt)
    float roomZoom = mix(1.0, 0.48, p * p);
    vec2 uvRoom = (uv - vec2(0.5)) / max(0.25, roomZoom) + vec2(0.5);
    float k0Zoom = mix(2.85, 1.0, 1.0 - pow(1.0 - p, 2.3));
    vec2 uvK0 = (uv - u_dollyAnchor) / k0Zoom + u_dollyAnchor;

    vec3 cRoom = sampleRadialBlur(u_tex, uvRoom, vec2(0.5), blurAmt * 0.75);
    vec3 cK0 = sampleRadialBlur(u_texAlt, uvK0, u_dollyAnchor, blurAmt);
    float blend = smoothstep(0.14, 0.84, p);
    return mix(cRoom, cK0, blend);
  }
}

void main() {
  float edgeFade = smoothstep(0.0, 0.11, v_uv.x) * smoothstep(1.0, 0.89, v_uv.x)
                 * smoothstep(0.0, 0.11, v_uv.y) * smoothstep(1.0, 0.89, v_uv.y);
  vec2 parallax = (u_mouse - vec2(0.5)) * vec2(-0.0032, -0.0026) * edgeFade * u_parallax;
  vec2 uv = clamp(v_uv + parallax, vec2(0.001), vec2(0.999));

  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 toShock = (uv - u_shock.xy) * aspect;
  float distShock = length(toShock);
  float ring = exp(-pow((distShock - u_shock.z) * 28.0, 2.0)) * u_shock.w;
  if (ring > 0.0005 && distShock > 0.001) {
    uv = clamp(uv + normalize(uv - u_shock.xy) * ring * 0.011, vec2(0.001), vec2(0.999));
  }

  vec3 col = evalSceneColor(uv);

  // Screen-space Sobel normal extraction for architectural glass skylights & brushed steel towers
  vec2 texel = 1.35 / max(u_resolution, vec2(1.0));
  float lL = getLuma(evalSceneColor(uv - vec2(texel.x, 0.0)));
  float lR = getLuma(evalSceneColor(uv + vec2(texel.x, 0.0)));
  float lU = getLuma(evalSceneColor(uv - vec2(0.0, texel.y)));
  float lD = getLuma(evalSceneColor(uv + vec2(0.0, texel.y)));

  vec2 grad = vec2(lL - lR, lU - lD);
  float edgeStrength = clamp(length(grad) * 3.8, 0.0, 1.0);

  vec2 mDelta = (u_mouse - uv) * aspect;
  float mDist = length(mDelta);
  float attenMouse = exp(-mDist * mDist * 5.2);

  // Pure neutral studio Blinn-Phong specular highlight (ZERO blue/cyan/orange tint!)
  vec3 N = normalize(vec3(grad * 5.8, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(mDelta, 0.26));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 36.0) * edgeStrength;

  col += vec3(0.98, 0.99, 1.0) * spec * attenMouse * mix(0.68, 0.45, u_daylight) * u_parallax;
  col += vec3(1.0) * attenMouse * mix(0.025, 0.030, u_daylight) * u_parallax;
  col += u_shockColor * ring * 0.42;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// Exact normalized building cutaway centers on K0 for optical camera dolly-zoom dives
const ZONE_ANCHORS = {
  1: [0.150, 0.545],
  2: [0.348, 0.395],
  3: [0.490, 0.575],
  4: [0.708, 0.732],
  5: [0.492, 0.245],
};

export function mountTwinStageEngine({
  canvas,
  videoEl,
  plateBanks,
  videoUrlsObsidian,
  initialTheme = "daylight",
}) {
  const gl = canvas ? canvas.getContext("webgl2", { alpha: false, antialias: true }) : null;

  let activeTheme = initialTheme === "obsidian" ? "obsidian" : "daylight";
  let currZone = 0;
  let baseTexKey = `${activeTheme}:0`;
  let altTexKey = `${activeTheme}:0`;
  let altMix = 0.0;
  let dollyMode = 0;
  let dollyAnchor = [0.5, 0.5];
  let parallaxWeight = 1.0;
  let targetParallax = 1.0;
  let daylightUniform = activeTheme === "daylight" ? 1.0 : 0.0;
  let destroyed = false;
  let rafId = 0;
  let flightToken = 0;

  const mouse = { tx: 0.5, ty: 0.48, x: 0.5, y: 0.48 };
  const shock = { x: 0.5, y: 0.5, r: 0.0, strength: 0.0, color: [0.92, 0.94, 0.98] };

  const preloadedLinkSet = new Set();
  function warmVideoCache(url) {
    if (!url || preloadedLinkSet.has(url)) return;
    preloadedLinkSet.add(url);
    fetch(url, { headers: { Range: "bytes=0-65535" } }).catch(() => {});
  }
  Object.values(videoUrlsObsidian || {}).forEach(warmVideoCache);

  let applyCssFallback = () => {
    if (canvas && plateBanks[activeTheme] && plateBanks[activeTheme][currZone]) {
      canvas.style.backgroundSize = "100% 100%";
      canvas.style.backgroundImage = `url("${plateBanks[activeTheme][currZone]}")`;
    }
  };

  if (gl) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error("Twin WebGL2 shader error:", gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const locs = {
      tex: gl.getUniformLocation(prog, "u_tex"),
      texAlt: gl.getUniformLocation(prog, "u_texAlt"),
      altMix: gl.getUniformLocation(prog, "u_altMix"),
      dollyMode: gl.getUniformLocation(prog, "u_dollyMode"),
      dollyAnchor: gl.getUniformLocation(prog, "u_dollyAnchor"),
      time: gl.getUniformLocation(prog, "u_time"),
      mouse: gl.getUniformLocation(prog, "u_mouse"),
      res: gl.getUniformLocation(prog, "u_resolution"),
      parallax: gl.getUniformLocation(prog, "u_parallax"),
      daylight: gl.getUniformLocation(prog, "u_daylight"),
      shock: gl.getUniformLocation(prog, "u_shock"),
      shockColor: gl.getUniformLocation(prog, "u_shockColor"),
    };

    const anisoExt =
      gl.getExtension("EXT_texture_filter_anisotropic") ||
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");

    const createPlaceholder = (rgb) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...rgb, 255]));
      return tex;
    };

    const placeholderDark = createPlaceholder([8, 9, 11]);
    const placeholderLight = createPlaceholder([236, 238, 242]);
    const textures = {};

    ["daylight", "obsidian"].forEach((th) => {
      const bank = (plateBanks && plateBanks[th]) || {};
      Object.entries(bank).forEach(([zKey, url]) => {
        const tex = createPlaceholder(th === "daylight" ? [236, 238, 242] : [8, 9, 11]);
        textures[`${th}:${zKey}`] = tex;
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (destroyed) return;
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (anisoExt) {
            const maxA = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
            gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
          }
        };
        img.src = url;
      });
    });

    function resize() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.round(r.width * dpr));
      const h = Math.max(180, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }

    function onMove(e) {
      const r = canvas.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      mouse.tx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      mouse.ty = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    }

    function render(now) {
      if (destroyed) return;
      resize();
      const t = now * 0.001;
      mouse.x += (mouse.tx - mouse.x) * 0.09;
      mouse.y += (mouse.ty - mouse.y) * 0.09;
      parallaxWeight += (targetParallax - parallaxWeight) * 0.18;
      const targetDay = activeTheme === "daylight" ? 1.0 : 0.0;
      daylightUniform += (targetDay - daylightUniform) * 0.12;

      // Advance pure theme crossfade automatically when dollyMode === 0
      if (dollyMode === 0 && altMix > 0.0 && altMix < 1.0) {
        altMix = Math.min(1.0, altMix + 0.075);
        if (altMix >= 1.0) {
          baseTexKey = altTexKey;
          altMix = 0.0;
        }
      }

      if (shock.strength > 0.002) {
        shock.r += 0.024;
        shock.strength *= 0.935;
      } else {
        shock.strength = 0.0;
      }

      const fallback = activeTheme === "daylight" ? placeholderLight : placeholderDark;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures[baseTexKey] || fallback);
      gl.uniform1i(locs.tex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, textures[altTexKey] || fallback);
      gl.uniform1i(locs.texAlt, 1);

      gl.uniform1f(locs.altMix, altMix);
      gl.uniform1i(locs.dollyMode, dollyMode);
      gl.uniform2f(locs.dollyAnchor, dollyAnchor[0], dollyAnchor[1]);
      gl.uniform1f(locs.time, t);
      gl.uniform2f(locs.mouse, mouse.x, mouse.y);
      gl.uniform2f(locs.res, canvas.width, canvas.height);
      gl.uniform1f(locs.parallax, parallaxWeight);
      gl.uniform1f(locs.daylight, daylightUniform);
      gl.uniform4f(locs.shock, shock.x, shock.y, shock.r, shock.strength);
      gl.uniform3fv(locs.shockColor, shock.color);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(render);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    rafId = requestAnimationFrame(render);

    applyCssFallback = () => {};
  }

  function setZoneStateImmediate(zoneInt) {
    currZone = Number(zoneInt);
    baseTexKey = `${activeTheme}:${currZone}`;
    altTexKey = baseTexKey;
    altMix = 0.0;
    dollyMode = 0;
    applyCssFallback();
  }

  // Smooth 60 FPS GPU Optical Camera Dolly-Zoom for Daylight Mode (and instant fallback if video blocked on iOS Low Power Mode!)
  function playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, durationMs = 1320) {
    if (!gl) {
      setZoneStateImmediate(destZone);
      return Promise.resolve(true);
    }
    const myToken = ++flightToken;
    targetParallax = 0.0;
    baseTexKey = `${activeTheme}:${fromZone}`;
    altTexKey = `${activeTheme}:${destZone}`;
    dollyMode = modeDir;
    dollyAnchor = anchorPt || [0.5, 0.5];
    altMix = 0.001;

    return new Promise((resolve) => {
      const tStart = performance.now();
      function step(now) {
        if (destroyed || myToken !== flightToken) {
          resolve(false);
          return;
        }
        const raw = Math.min(1.0, (now - tStart) / durationMs);
        // Apple spring-cubic ease-in-out
        const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
        altMix = Math.max(0.001, eased);
        if (raw < 1.0) {
          requestAnimationFrame(step);
        } else {
          setZoneStateImmediate(destZone);
          targetParallax = 1.0;
          resolve(true);
        }
      }
      requestAnimationFrame(step);
    });
  }

  async function playObsidianVideoClip(clipKey, fromZone, destZone, modeDir, anchorPt, playbackRate = 1.25) {
    const url = videoUrlsObsidian && videoUrlsObsidian[clipKey];
    if (!videoEl || !url) {
      return playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, 1250);
    }

    const myToken = ++flightToken;
    targetParallax = 0.0;

    return new Promise((resolve) => {
      let settled = false;
      let startedPlaying = false;

      const finish = (useGpuFallback = false) => {
        if (settled) return;
        settled = true;
        cleanupListeners();
        if (myToken !== flightToken) {
          resolve(false);
          return;
        }
        if (useGpuFallback && !startedPlaying) {
          // If iOS Low Power Mode blocked <video>.play(), seamlessly run 60fps GPU Optical Dolly-Zoom instead!
          videoEl.classList.remove("is-active");
          flightToken--; // preserve sequence
          playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, 1250).then(resolve);
          return;
        }
        setZoneStateImmediate(destZone);
        videoEl.classList.remove("is-active");
        setTimeout(() => {
          if (myToken === flightToken) {
            videoEl.pause();
            targetParallax = 1.0;
          }
        }, 140);
        resolve(true);
      };

      const onPlaying = () => {
        if (myToken !== flightToken) return;
        startedPlaying = true;
        videoEl.classList.add("is-active");
        setTimeout(() => {
          if (myToken === flightToken) setZoneStateImmediate(destZone);
        }, 220);
      };

      const onEnded = () => finish(false);
      const onError = () => finish(true);
      const safetyTimer = setTimeout(() => finish(!startedPlaying), 7500);

      function cleanupListeners() {
        clearTimeout(safetyTimer);
        videoEl.removeEventListener("playing", onPlaying);
        videoEl.removeEventListener("ended", onEnded);
        videoEl.removeEventListener("error", onError);
      }

      videoEl.pause();
      videoEl.addEventListener("playing", onPlaying, { once: true });
      videoEl.addEventListener("ended", onEnded, { once: true });
      videoEl.addEventListener("error", onError, { once: true });

      videoEl.src = url;
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.playbackRate = playbackRate;
      const p = videoEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => finish(true));
      }
    });
  }

  async function runSingleHop(fromZone, destZone, clipKey, modeDir, anchorPt, rate) {
    if (activeTheme === "daylight") {
      return playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, rate > 1.4 ? 860 : 1320);
    }
    return playObsidianVideoClip(clipKey, fromZone, destZone, modeDir, anchorPt, rate);
  }

  return {
    getZone() {
      return currZone;
    },
    setTheme(nextTheme) {
      const clean = nextTheme === "obsidian" ? "obsidian" : "daylight";
      if (clean === activeTheme) return;
      activeTheme = clean;
      if (videoEl) {
        videoEl.classList.remove("is-active");
        videoEl.pause();
      }
      if (gl) {
        altTexKey = `${activeTheme}:${currZone}`;
        dollyMode = 0;
        altMix = 0.02;
      } else {
        applyCssFallback();
      }
    },
    setZoneInstant(zoneInt) {
      flightToken++;
      if (videoEl) {
        videoEl.classList.remove("is-active");
        videoEl.pause();
      }
      targetParallax = 1.0;
      setZoneStateImmediate(zoneInt);
    },
    async flyToZone(targetZone) {
      const dest = Number(targetZone);
      const from = Number(currZone);
      if (dest === from) return true;

      if (from === 0 && dest >= 1 && dest <= 5) {
        return runSingleHop(0, dest, `0_to_${dest}`, 1, ZONE_ANCHORS[dest], 1.24);
      }
      if (from >= 1 && from <= 5 && dest === 0) {
        return runSingleHop(from, 0, `${from}_to_0`, -1, ZONE_ANCHORS[from], 1.28);
      }
      if (from >= 1 && from <= 5 && dest >= 1 && dest <= 5) {
        const okUp = await runSingleHop(from, 0, `${from}_to_0`, -1, ZONE_ANCHORS[from], 1.65);
        if (!okUp) return false;
        return runSingleHop(0, dest, `0_to_${dest}`, 1, ZONE_ANCHORS[dest], 1.32);
      }
      setZoneStateImmediate(dest);
      return true;
    },
    triggerShockwave(clientX, clientY, rgb = [0.92, 0.94, 0.98]) {
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      shock.x = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      shock.y = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
      shock.r = 0.02;
      shock.strength = 0.85;
      shock.color = rgb;
    },
    destroy() {
      destroyed = true;
      flightToken++;
      cancelAnimationFrame(rafId);
    },
  };
}
