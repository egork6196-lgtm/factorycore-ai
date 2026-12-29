// FactoryCore Spatial AI — Концепт №2: 60 FPS WebGL2 Digital Twin Shader + Seamless 4K-Supersampled Video Flight Engine
// Обеспечивает:
// 1. Живое 3D-освещение от курсора мыши (screen-space Sobel normals + Blinn-Phong + хроматическая дисперсия Френеля)
// 2. Бегущие фотонные импульсы по световым линиям цеха, мостам между корпусами и лазерным воротам весовой прямо в GLSL
// 3. Бесшовный (zero-flicker, frame-locked) переход WebGL2(K0) -> <video>(fly_0_to_i.mp4) -> WebGL2(Ki) и обратно!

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
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_resolution;
uniform int u_zone;        // 0 = K0 masterplan, 1..5 = rooms K1..K5
uniform float u_parallax;  // 1.0 when resting, smoothly 0.0 right before video flight so frame 0 aligns 1:1!
uniform vec4 u_shock;      // xy = origin, z = radius, w = strength
uniform vec3 u_shockColor;

float getLuma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  // 1. Damped mouse camera parallax (fades to 0 at edges AND smoothly locks to 0 during flight handoff)
  float edgeFade = smoothstep(0.0, 0.11, v_uv.x) * smoothstep(1.0, 0.89, v_uv.x)
                 * smoothstep(0.0, 0.11, v_uv.y) * smoothstep(1.0, 0.89, v_uv.y);
  vec2 parallax = (u_mouse - vec2(0.5)) * vec2(-0.0034, -0.0028) * edgeFade * u_parallax;
  vec2 uv = clamp(v_uv + parallax, vec2(0.001), vec2(0.999));

  // 2. Refractive optical click shockwave
  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 toShock = (uv - u_shock.xy) * aspect;
  float distShock = length(toShock);
  float ring = exp(-pow((distShock - u_shock.z) * 28.0, 2.0)) * u_shock.w;
  if (ring > 0.0005 && distShock > 0.001) {
    uv = clamp(uv + normalize(uv - u_shock.xy) * ring * 0.012, vec2(0.001), vec2(0.999));
  }

  vec3 base = texture(u_tex, uv).rgb;

  // 3. Screen-space Sobel normal extraction for architectural glass skylights, steel towers & walnut desk bevels
  vec2 texel = 1.35 / max(u_resolution, vec2(1.0));
  float lL = getLuma(texture(u_tex, clamp(uv - vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb);
  float lR = getLuma(texture(u_tex, clamp(uv + vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb);
  float lU = getLuma(texture(u_tex, clamp(uv - vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb);
  float lD = getLuma(texture(u_tex, clamp(uv + vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb);

  vec2 grad = vec2(lL - lR, lU - lD);
  float edgeStrength = clamp(length(grad) * 4.0, 0.0, 1.0);

  // Subtle chromatic dispersion along sharp glass rims under cursor light
  vec2 mDelta = (u_mouse - uv) * aspect;
  float mDist = length(mDelta);
  float attenMouse = exp(-mDist * mDist * 5.2);
  vec2 disp = grad * 0.0016 * attenMouse;
  vec3 col = vec3(
    texture(u_tex, clamp(uv + disp, vec2(0.001), vec2(0.999))).r,
    base.g,
    texture(u_tex, clamp(uv - disp, vec2(0.001), vec2(0.999))).b
  );

  // 4. Live travelling optical pulses along the cyan/emerald floor tracks & warm-amber Extrusion Line #3
  float maxC = max(col.r, max(col.g, col.b));
  float cyanTrack = smoothstep(0.06, 0.24, (col.b + col.g) * 0.5 - col.r) * smoothstep(0.16, 0.45, maxC);
  float amberGlow = smoothstep(0.07, 0.25, col.r - col.b) * smoothstep(0.14, 0.42, col.g);

  float flowWave = pow(0.5 + 0.5 * sin((uv.x * 20.0 + uv.y * 14.0) - u_time * 3.4), 5.0);
  float amberPulse = 0.5 + 0.5 * sin(u_time * 3.1 + uv.y * 10.0);

  col += vec3(0.28, 0.88, 1.0) * cyanTrack * flowWave * 0.22 * u_parallax;
  col += vec3(1.0, 0.66, 0.20) * amberGlow * amberPulse * 0.16 * u_parallax;

  // 5. 3D Blinn-Phong mouse studio spotlight on architectural glass edges
  vec3 N = normalize(vec3(grad * 6.0, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(mDelta, 0.26));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 34.0) * edgeStrength;

  col += vec3(0.85, 0.96, 1.0) * spec * attenMouse * 0.72 * u_parallax;
  col += vec3(0.36, 0.78, 1.0) * attenMouse * 0.038 * u_parallax;
  col += u_shockColor * ring * 0.65;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export function mountTwinStageEngine({ canvas, videoEl, plateUrls, videoUrls }) {
  const gl = canvas ? canvas.getContext("webgl2", { alpha: false, antialias: true }) : null;

  let currZone = 0;
  let parallaxWeight = 1.0;
  let targetParallax = 1.0;
  let destroyed = false;
  let rafId = 0;
  let flightToken = 0;

  const mouse = { tx: 0.5, ty: 0.48, x: 0.5, y: 0.48 };
  const shock = { x: 0.5, y: 0.5, r: 0.0, strength: 0.0, color: [0.36, 0.88, 1.0] };

  // Warm HTTP cache for flight MP4s without triggering unsupported <link as="video"> console warnings
  const preloadedLinkSet = new Set();
  function warmVideoCache(url) {
    if (!url || preloadedLinkSet.has(url)) return;
    preloadedLinkSet.add(url);
    fetch(url, { headers: { Range: "bytes=0-65535" } }).catch(() => {});
  }
  Object.values(videoUrls || {}).forEach(warmVideoCache);

  let setZoneImmediate = (zoneInt) => {
    currZone = zoneInt;
    if (canvas && plateUrls[zoneInt]) {
      canvas.style.backgroundSize = "100% 100%";
      canvas.style.backgroundImage = `url("${plateUrls[zoneInt]}")`;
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
      time: gl.getUniformLocation(prog, "u_time"),
      mouse: gl.getUniformLocation(prog, "u_mouse"),
      res: gl.getUniformLocation(prog, "u_resolution"),
      zone: gl.getUniformLocation(prog, "u_zone"),
      parallax: gl.getUniformLocation(prog, "u_parallax"),
      shock: gl.getUniformLocation(prog, "u_shock"),
      shockColor: gl.getUniformLocation(prog, "u_shockColor"),
    };

    const anisoExt =
      gl.getExtension("EXT_texture_filter_anisotropic") ||
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");

    const createPlaceholder = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([13, 17, 24, 255]));
      return tex;
    };

    const placeholder = createPlaceholder();
    const textures = {};

    Object.entries(plateUrls).forEach(([zKey, url]) => {
      const tex = createPlaceholder();
      textures[zKey] = tex;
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

      if (shock.strength > 0.002) {
        shock.r += 0.024;
        shock.strength *= 0.935;
      } else {
        shock.strength = 0.0;
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures[currZone] || placeholder);
      gl.uniform1i(locs.tex, 0);
      gl.uniform1f(locs.time, t);
      gl.uniform2f(locs.mouse, mouse.x, mouse.y);
      gl.uniform2f(locs.res, canvas.width, canvas.height);
      gl.uniform1i(locs.zone, Number(currZone));
      gl.uniform1f(locs.parallax, parallaxWeight);
      gl.uniform4f(locs.shock, shock.x, shock.y, shock.r, shock.strength);
      gl.uniform3fv(locs.shockColor, shock.color);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(render);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    rafId = requestAnimationFrame(render);

    setZoneImmediate = (zoneInt) => {
      currZone = Number(zoneInt);
    };
  }

  async function playSingleClip(clipKey, destZone, playbackRate = 1.25) {
    const url = videoUrls[clipKey];
    if (!videoEl || !url) {
      setZoneImmediate(destZone);
      return;
    }

    const myToken = ++flightToken;
    targetParallax = 0.0;

    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        cleanupListeners();
        if (myToken !== flightToken) {
          resolve(false);
          return;
        }
        setZoneImmediate(destZone);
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
        videoEl.classList.add("is-active");
        // Switch underlying WebGL texture while video covers the stage so landing is 0ms instant!
        setTimeout(() => {
          if (myToken === flightToken) setZoneImmediate(destZone);
        }, 220);
      };

      const onEnded = () => finish();
      const onError = () => finish();
      const safetyTimer = setTimeout(finish, 7500);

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
      videoEl.currentTime = 0;
      videoEl.muted = true;
      videoEl.playbackRate = playbackRate;
      const p = videoEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => finish());
      }
    });
  }

  return {
    getZone() {
      return currZone;
    },
    setZoneInstant(zoneInt) {
      flightToken++;
      if (videoEl) {
        videoEl.classList.remove("is-active");
        videoEl.pause();
      }
      targetParallax = 1.0;
      setZoneImmediate(zoneInt);
    },
    async flyToZone(targetZone) {
      const dest = Number(targetZone);
      const from = Number(currZone);
      if (dest === from) return true;

      if (from === 0 && dest >= 1 && dest <= 5) {
        return playSingleClip(`0_to_${dest}`, dest, 1.22);
      }
      if (from >= 1 && from <= 5 && dest === 0) {
        return playSingleClip(`${from}_to_0`, 0, 1.28);
      }
      // Room A -> Room B: fast smooth ascent to K0 then immediate dive into Room B!
      if (from >= 1 && from <= 5 && dest >= 1 && dest <= 5) {
        const okUp = await playSingleClip(`${from}_to_0`, 0, 1.65);
        if (!okUp) return false;
        return playSingleClip(`0_to_${dest}`, dest, 1.32);
      }
      setZoneImmediate(dest);
      return true;
    },
    triggerShockwave(clientX, clientY, rgb = [0.36, 0.88, 1.0]) {
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      shock.x = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      shock.y = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
      shock.r = 0.02;
      shock.strength = 1.0;
      shock.color = rgb;
    },
    destroy() {
      destroyed = true;
      flightToken++;
      cancelAnimationFrame(rafId);
    },
  };
}
