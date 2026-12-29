// FactoryCore Spatial AI — Концепт №2: Non-Stop Living Factory Loops + 3D FPV Flights WebGL2 Engine
// - Streams BOTH continuous passive ambient Flow video loops (idle_k0..k5.mp4) AND 3D camera dolly-zoom flights
//   (fly_0_to_1..5.mp4 / fly_1..5_to_0.mp4) directly into 60 FPS WebGL2 textures in BOTH Theme A ("daylight") & Theme B ("obsidian")!
// - Zero frozen static frames after landing: K0 streams & extrusion lines animate passively on the main screen,
//   fly seamlessly through open-top roof cutaways, and immediately hand off into living room loops upon landing.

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

uniform sampler2D u_tex;        // Instant static plate poster (k0..k5.jpg)
uniform sampler2D u_texAlt;     // Target static plate for theme crossfade or GPU dolly fallback
uniform sampler2D u_texIdle;    // Live 60 FPS continuous passive ambient video loop (idle_k0..k5.mp4)
uniform sampler2D u_texFlight;  // Live 60 FPS 3D camera dolly-zoom flight video (fly_0_to_i.mp4)

uniform float u_altMix;         // 0..1 static crossfade or GPU optical dolly-zoom fallback
uniform float u_idleMix;        // 0..1 smooth blend from static poster onto living idle video loop
uniform float u_flightMix;      // 0..1 smooth blend onto active 3D flight video
uniform int u_dollyMode;        // 0 = pure crossfade, 1 = dive in, -1 = fly out (GPU fallback)
uniform vec2 u_dollyAnchor;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_resolution;
uniform float u_parallax;
uniform float u_daylight;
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

vec3 evalStaticOrFallback(vec2 uv) {
  if (u_altMix <= 0.0005) {
    return texture(u_tex, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
  }
  if (u_dollyMode == 0) {
    vec3 c0 = texture(u_tex, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
    vec3 c1 = texture(u_texAlt, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
    return mix(c0, c1, u_altMix);
  }

  float p = u_altMix;
  float motionBell = sin(p * 3.14159265);
  float blurAmt = motionBell * 0.085;

  if (u_dollyMode == 1) {
    float k0Zoom = mix(1.0, 2.95, p * p * (3.0 - 2.0 * p));
    vec2 uvK0 = (uv - u_dollyAnchor) / k0Zoom + u_dollyAnchor;
    float roomZoom = mix(0.46, 1.0, 1.0 - pow(1.0 - p, 2.2));
    vec2 uvRoom = (uv - vec2(0.5)) / roomZoom + vec2(0.5);

    vec3 cK0 = sampleRadialBlur(u_tex, uvK0, u_dollyAnchor, blurAmt);
    vec3 cRoom = sampleRadialBlur(u_texAlt, uvRoom, vec2(0.5), blurAmt * 0.75);
    float blend = smoothstep(0.16, 0.86, p);
    return mix(cK0, cRoom, blend);
  } else {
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

vec3 evalSceneColor(vec2 uv) {
  vec2 clamped = clamp(uv, vec2(0.001), vec2(0.999));
  vec3 baseCol = evalStaticOrFallback(clamped);

  if (u_idleMix > 0.001) {
    vec3 idleCol = texture(u_texIdle, clamped).rgb;
    baseCol = mix(baseCol, idleCol, u_idleMix);
  }

  if (u_flightMix > 0.001) {
    vec3 flyCol = texture(u_texFlight, clamped).rgb;
    baseCol = mix(baseCol, flyCol, u_flightMix);
  }

  return baseCol;
}

void main() {
  float edgeFade = smoothstep(0.0, 0.11, v_uv.x) * smoothstep(1.0, 0.89, v_uv.x)
                 * smoothstep(0.0, 0.11, v_uv.y) * smoothstep(1.0, 0.89, v_uv.y);
  vec2 parallax = (u_mouse - vec2(0.5)) * vec2(-0.0034, -0.0028) * edgeFade * u_parallax;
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

  // Pure neutral studio Blinn-Phong specular highlight (ZERO blue/cyan/orange tint)
  vec3 N = normalize(vec3(grad * 5.8, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(mDelta, 0.26));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 36.0) * edgeStrength;

  col += vec3(0.98, 0.99, 1.0) * spec * attenMouse * mix(0.68, 0.45, u_daylight) * u_parallax;
  col += vec3(1.0) * attenMouse * mix(0.024, 0.028, u_daylight) * u_parallax;
  col += u_shockColor * ring * 0.42;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const ZONE_ANCHORS = {
  1: [0.150, 0.545],
  2: [0.348, 0.395],
  3: [0.490, 0.575],
  4: [0.708, 0.732],
  5: [0.492, 0.245],
};

export function mountTwinStageEngine({
  canvas,
  flightVideoEl,
  idleVideoEl,
  plateBanks,
  flightVideoBanks,
  idleVideoBanks,
  initialTheme = "daylight",
}) {
  const gl = canvas ? canvas.getContext("webgl2", { alpha: false, antialias: true }) : null;

  let activeTheme = initialTheme === "obsidian" ? "obsidian" : "daylight";
  let currZone = 0;
  let baseTexKey = `${activeTheme}:0`;
  let altTexKey = `${activeTheme}:0`;
  let altMix = 0.0;
  let idleMix = 0.0;
  let targetIdleMix = 0.0;
  let flightMix = 0.0;
  let targetFlightMix = 0.0;
  let dollyMode = 0;
  let dollyAnchor = [0.5, 0.5];
  let parallaxWeight = 1.0;
  let targetParallax = 1.0;
  let daylightUniform = activeTheme === "daylight" ? 1.0 : 0.0;
  let destroyed = false;
  let rafId = 0;
  let flightToken = 0;
  let idleToken = 0;
  let currentIdleUrl = "";

  const mouse = { tx: 0.5, ty: 0.48, x: 0.5, y: 0.48 };
  const shock = { x: 0.5, y: 0.5, r: 0.0, strength: 0.0, color: [0.92, 0.94, 0.98] };

  const preloadedLinkSet = new Set();
  function warmVideoCache(url) {
    if (!url || preloadedLinkSet.has(url)) return;
    preloadedLinkSet.add(url);
    fetch(url, { headers: { Range: "bytes=0-131071" } }).catch(() => {});
  }

  function warmThemeVideos(th) {
    const idleBank = (idleVideoBanks && idleVideoBanks[th]) || {};
    const flyBank = (flightVideoBanks && flightVideoBanks[th]) || {};
    Object.values(idleBank).forEach(warmVideoCache);
    Object.values(flyBank).forEach(warmVideoCache);
  }
  warmThemeVideos(activeTheme);

  function startIdleLoop(themeName, zoneInt) {
    if (!idleVideoEl) return;
    const url = idleVideoBanks && idleVideoBanks[themeName] && idleVideoBanks[themeName][zoneInt];
    if (!url) {
      targetIdleMix = 0.0;
      return;
    }
    if (currentIdleUrl === url && !idleVideoEl.paused && idleVideoEl.readyState >= 2) {
      targetIdleMix = 1.0;
      return;
    }

    const myIdle = ++idleToken;
    currentIdleUrl = url;
    // Fade gracefully to matching poster frame while new loop decodes (~60-110ms)
    idleMix = 0.0;
    targetIdleMix = 0.0;

    const onReady = () => {
      if (destroyed || myIdle !== idleToken) return;
      targetIdleMix = 1.0;
    };

    idleVideoEl.pause();
    idleVideoEl.loop = true;
    idleVideoEl.muted = true;
    idleVideoEl.playsInline = true;
    idleVideoEl.setAttribute("playsinline", "");
    idleVideoEl.setAttribute("webkit-playsinline", "");
    idleVideoEl.src = url;
    idleVideoEl.playbackRate = 1.0;
    idleVideoEl.addEventListener("playing", onReady, { once: true });
    idleVideoEl.addEventListener("canplay", onReady, { once: true });

    const p = idleVideoEl.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        if (myIdle === idleToken) targetIdleMix = 0.0;
      });
    }
  }

  // Auto-resume passive idle loop on first user touch if mobile battery-saver deferred initial autoplay
  const unlockIdleOnGesture = () => {
    if (idleVideoEl && currentIdleUrl && idleVideoEl.paused) {
      const p = idleVideoEl.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          targetIdleMix = 1.0;
        }).catch(() => {});
      }
    }
  };
  window.addEventListener("pointerdown", unlockIdleOnGesture, { passive: true });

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
      texIdle: gl.getUniformLocation(prog, "u_texIdle"),
      texFlight: gl.getUniformLocation(prog, "u_texFlight"),
      altMix: gl.getUniformLocation(prog, "u_altMix"),
      idleMix: gl.getUniformLocation(prog, "u_idleMix"),
      flightMix: gl.getUniformLocation(prog, "u_flightMix"),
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

    const createDynamicTex = (rgb) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([...rgb, 255])
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };

    const placeholderDark = createDynamicTex([8, 9, 11]);
    const placeholderLight = createDynamicTex([236, 238, 242]);
    const liveIdleTex = createDynamicTex([128, 130, 135]);
    const liveFlightTex = createDynamicTex([128, 130, 135]);
    const textures = {};

    ["daylight", "obsidian"].forEach((th) => {
      const bank = (plateBanks && plateBanks[th]) || {};
      Object.entries(bank).forEach(([zKey, url]) => {
        const tex = createDynamicTex(th === "daylight" ? [236, 238, 242] : [8, 9, 11]);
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

    function uploadVideoFrame(tex, vidEl) {
      if (!vidEl || vidEl.readyState < 2 || vidEl.videoWidth <= 0) return false;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vidEl);
        return true;
      } catch (_) {
        return false;
      }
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

      if (dollyMode === 0 && altMix > 0.0 && altMix < 1.0) {
        altMix = Math.min(1.0, altMix + 0.08);
        if (altMix >= 1.0) {
          baseTexKey = altTexKey;
          altMix = 0.0;
        }
      }

      // Upload live passive idle video loop frame into GPU texture
      const hasIdleFrame =
        idleVideoEl && !idleVideoEl.paused && uploadVideoFrame(liveIdleTex, idleVideoEl);
      if (hasIdleFrame && targetIdleMix > 0.5) {
        idleMix = Math.min(1.0, idleMix + 0.085);
      } else if (!hasIdleFrame) {
        idleMix = Math.max(0.0, idleMix - 0.12);
      }

      // Upload live 3D flight video frame into GPU texture
      const hasFlightFrame =
        targetFlightMix > 0.01 || flightMix > 0.01
          ? uploadVideoFrame(liveFlightTex, flightVideoEl)
          : false;
      if (targetFlightMix > 0.5 && hasFlightFrame) {
        flightMix = Math.min(1.0, flightMix + 0.22);
      } else if (targetFlightMix < 0.5) {
        flightMix = Math.max(0.0, flightMix - 0.16);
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

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, liveIdleTex);
      gl.uniform1i(locs.texIdle, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, liveFlightTex);
      gl.uniform1i(locs.texFlight, 3);

      gl.uniform1f(locs.altMix, altMix);
      gl.uniform1f(locs.idleMix, idleMix);
      gl.uniform1f(locs.flightMix, flightMix);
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

  function setZoneStateImmediate(zoneInt, { restartIdle = true } = {}) {
    currZone = Number(zoneInt);
    baseTexKey = `${activeTheme}:${currZone}`;
    altTexKey = baseTexKey;
    altMix = 0.0;
    dollyMode = 0;
    applyCssFallback();
    if (restartIdle) {
      startIdleLoop(activeTheme, currZone);
    }
  }

  function playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, durationMs = 1320) {
    if (!gl) {
      setZoneStateImmediate(destZone);
      return Promise.resolve(true);
    }
    const myToken = ++flightToken;
    targetParallax = 0.0;
    targetFlightMix = 0.0;
    baseTexKey = `${activeTheme}:${fromZone}`;
    altTexKey = `${activeTheme}:${destZone}`;
    dollyMode = modeDir;
    dollyAnchor = anchorPt || [0.5, 0.5];
    altMix = 0.001;
    startIdleLoop(activeTheme, destZone);

    return new Promise((resolve) => {
      const tStart = performance.now();
      function step(now) {
        if (destroyed || myToken !== flightToken) {
          resolve(false);
          return;
        }
        const raw = Math.min(1.0, (now - tStart) / durationMs);
        const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
        altMix = Math.max(0.001, eased);
        if (raw < 1.0) {
          requestAnimationFrame(step);
        } else {
          setZoneStateImmediate(destZone, { restartIdle: false });
          targetParallax = 1.0;
          resolve(true);
        }
      }
      requestAnimationFrame(step);
    });
  }

  async function playThemeFlightClip(clipKey, fromZone, destZone, modeDir, anchorPt, playbackRate = 1.25) {
    const bank = flightVideoBanks && flightVideoBanks[activeTheme];
    const url = bank && bank[clipKey];
    if (!flightVideoEl || !url || !gl) {
      return playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, 1250);
    }

    const myToken = ++flightToken;
    targetParallax = 0.15;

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
          targetFlightMix = 0.0;
          flightToken--;
          playGpuOpticalDolly(fromZone, destZone, modeDir, anchorPt, 1250).then(resolve);
          return;
        }
        // Destination idle loop is already decoded and running underneath!
        setZoneStateImmediate(destZone, { restartIdle: false });
        startIdleLoop(activeTheme, destZone);
        targetFlightMix = 0.0;
        setTimeout(() => {
          if (myToken === flightToken) {
            flightVideoEl.pause();
            targetParallax = 1.0;
          }
        }, 180);
        resolve(true);
      };

      const onPlaying = () => {
        if (myToken !== flightToken) return;
        startedPlaying = true;
        targetFlightMix = 1.0;
        // Pre-spin destination room's continuous idle loop while the 3D camera is mid-flight!
        setTimeout(() => {
          if (myToken === flightToken) {
            currZone = Number(destZone);
            baseTexKey = `${activeTheme}:${currZone}`;
            altTexKey = baseTexKey;
            startIdleLoop(activeTheme, currZone);
          }
        }, 260);
      };

      const onEnded = () => finish(false);
      const onError = () => finish(true);
      const safetyTimer = setTimeout(() => finish(!startedPlaying), 7500);

      function cleanupListeners() {
        clearTimeout(safetyTimer);
        flightVideoEl.removeEventListener("playing", onPlaying);
        flightVideoEl.removeEventListener("ended", onEnded);
        flightVideoEl.removeEventListener("error", onError);
      }

      flightVideoEl.pause();
      flightVideoEl.addEventListener("playing", onPlaying, { once: true });
      flightVideoEl.addEventListener("ended", onEnded, { once: true });
      flightVideoEl.addEventListener("error", onError, { once: true });

      flightVideoEl.src = url;
      flightVideoEl.muted = true;
      flightVideoEl.playsInline = true;
      flightVideoEl.setAttribute("playsinline", "");
      flightVideoEl.setAttribute("webkit-playsinline", "");
      flightVideoEl.playbackRate = playbackRate;
      const p = flightVideoEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => finish(true));
      }
    });
  }

  async function runSingleHop(fromZone, destZone, clipKey, modeDir, anchorPt, rate) {
    return playThemeFlightClip(clipKey, fromZone, destZone, modeDir, anchorPt, rate);
  }

  return {
    getZone() {
      return currZone;
    },
    setTheme(nextTheme) {
      const clean = nextTheme === "obsidian" ? "obsidian" : "daylight";
      if (clean === activeTheme) return;
      activeTheme = clean;
      warmThemeVideos(activeTheme);
      targetFlightMix = 0.0;
      if (flightVideoEl) flightVideoEl.pause();
      if (gl) {
        altTexKey = `${activeTheme}:${currZone}`;
        dollyMode = 0;
        altMix = 0.02;
      } else {
        applyCssFallback();
      }
      startIdleLoop(activeTheme, currZone);
    },
    setZoneInstant(zoneInt) {
      flightToken++;
      targetFlightMix = 0.0;
      flightMix = 0.0;
      if (flightVideoEl) flightVideoEl.pause();
      targetParallax = 1.0;
      setZoneStateImmediate(zoneInt, { restartIdle: true });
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
      setZoneStateImmediate(dest, { restartIdle: true });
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
      idleToken++;
      window.removeEventListener("pointerdown", unlockIdleOnGesture);
      cancelAnimationFrame(rafId);
    },
  };
}
