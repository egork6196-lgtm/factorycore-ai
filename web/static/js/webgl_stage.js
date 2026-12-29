// FactoryCore Spatial AI v7 — Dual-Palette WebGL2 Optical Quartz & Smoked Obsidian Shader Engine
// Supports instant GPU crossfades between:
// - Reference A ("daylight"): Apple Park Daylight Alabaster & Pure Clear iOS 26 Liquid Glass
// - Reference B ("obsidian"): Fey / Linear Pure Mineral Obsidian (#08090B) & Brushed Titanium Silver
// Zero cyan/yellow color casts: pure neutral Blinn-Phong specular relighting & colorless fluid refraction.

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

uniform sampler2D u_texCurr;
uniform sampler2D u_texPrev;
uniform float u_mix;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_resolution;
uniform int u_mode;         // 0 = portal, 1 = flow1a, 2 = gpro3, 3 = ai_solo
uniform float u_daylight;   // 1.0 = Daylight A, 0.0 = Obsidian B
uniform vec4 u_shock;
uniform vec3 u_shockColor;

float getLuma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 sampleBlended(vec2 uv) {
  vec2 cUv = clamp(uv, vec2(0.001), vec2(0.999));
  vec3 c1 = texture(u_texCurr, cUv).rgb;
  if (u_mix >= 0.999) return c1;
  vec3 c0 = texture(u_texPrev, cUv).rgb;
  return mix(c0, c1, u_mix);
}

void main() {
  float edgeFade = smoothstep(0.0, 0.12, v_uv.x) * smoothstep(1.0, 0.88, v_uv.x)
                 * smoothstep(0.0, 0.12, v_uv.y) * smoothstep(1.0, 0.88, v_uv.y);
  vec2 parallax = (u_mouse - vec2(0.5)) * vec2(-0.0030, -0.0026) * edgeFade;
  vec2 uv = v_uv + parallax;

  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 toShock = (uv - u_shock.xy) * aspect;
  float distShock = length(toShock);
  float ring = exp(-pow((distShock - u_shock.z) * 26.0, 2.0)) * u_shock.w;
  if (ring > 0.0005 && distShock > 0.001) {
    uv += normalize(uv - u_shock.xy) * ring * 0.013;
  }

  vec3 rawCol = sampleBlended(uv);
  float luma = getLuma(rawCol);
  // Detect glass/water structure contrast cleanly in both Daylight and Obsidian
  float structureMask = mix(smoothstep(0.10, 0.42, luma), smoothstep(0.03, 0.22, abs(luma - 0.88)), u_daylight);

  vec2 flowOffset = vec2(0.0);
  vec3 shimmer = vec3(0.0);

  if (u_mode == 1) {
    float n1 = noise2(vec2(uv.x * 16.0 - u_time * 2.0, uv.y * 22.0 + sin(u_time * 0.8)));
    float n2 = noise2(vec2(uv.x * 28.0 - u_time * 3.1, uv.y * 30.0));
    float ripple = (n1 - 0.5) * 0.0042 + (n2 - 0.5) * 0.0022;

    float dMouse = length((uv - u_mouse) * aspect);
    float mouseWake = exp(-dMouse * dMouse * 55.0) * sin(dMouse * 55.0 - u_time * 7.0) * 0.0036;

    float mainBand = smoothstep(0.18, 0.26, uv.y) * smoothstep(0.60, 0.48, uv.y)
                   * smoothstep(0.12, 0.20, uv.x) * smoothstep(0.84, 0.74, uv.x);
    flowOffset.y += (ripple + mouseWake) * structureMask * mainBand;
    flowOffset.x += (n2 - 0.5) * 0.0024 * structureMask * mainBand;

    float crest = pow(0.5 + 0.5 * sin(uv.x * 22.0 - u_time * 3.4 + n1 * 3.0), 6.0);
    shimmer += vec3(1.0) * crest * structureMask * mainBand * mix(0.16, 0.10, u_daylight);
  } else if (u_mode == 2) {
    float midSlabs = smoothstep(0.24, 0.34, uv.y) * smoothstep(0.86, 0.72, uv.y);
    float slosh = sin(uv.x * 32.0 + u_time * 2.3) * cos(uv.y * 26.0 - u_time * 1.8) * 0.0018;
    float beakerZone = smoothstep(0.32, 0.36, uv.x) * smoothstep(0.46, 0.42, uv.x);
    flowOffset += vec2(slosh, slosh * 0.8) * midSlabs * beakerZone;
  }

  vec2 texel = 1.4 / max(u_resolution, vec2(1.0));
  float lL = getLuma(sampleBlended(uv + flowOffset - vec2(texel.x, 0.0)));
  float lR = getLuma(sampleBlended(uv + flowOffset + vec2(texel.x, 0.0)));
  float lU = getLuma(sampleBlended(uv + flowOffset - vec2(0.0, texel.y)));
  float lD = getLuma(sampleBlended(uv + flowOffset + vec2(0.0, texel.y)));

  vec2 grad = vec2(lL - lR, lU - lD);
  float edgeStrength = clamp(length(grad) * 4.0, 0.0, 1.0);

  // Subtle pure optical dispersion along thick crystal rims
  vec2 dispDir = grad * 0.0014;
  vec3 col = vec3(
    sampleBlended(uv + flowOffset + dispDir).r,
    sampleBlended(uv + flowOffset).g,
    sampleBlended(uv + flowOffset - dispDir).b
  );

  // Pure neutral studio Blinn-Phong specular relighting (zero blue/yellow tint!)
  vec3 N = normalize(vec3(grad * 6.2, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec2 mDelta = (u_mouse - uv) * aspect;
  float mDist = length(mDelta);
  vec3 L_mouse = normalize(vec3(mDelta, 0.25));
  vec3 H_mouse = normalize(L_mouse + V);
  float specMouse = pow(max(dot(N, H_mouse), 0.0), 38.0) * edgeStrength;
  float attenMouse = exp(-mDist * mDist * 5.0);

  col += vec3(0.98, 0.99, 1.0) * specMouse * attenMouse * mix(0.78, 0.52, u_daylight);
  col += vec3(1.0) * attenMouse * mix(0.026, 0.032, u_daylight);
  col += shimmer;
  col += u_shockColor * ring * 0.45;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export function mountRaytracedWebGLStage(canvas, plateBanks, initialTheme = "daylight") {
  const getBank = (th) => (plateBanks && plateBanks[th]) || plateBanks.daylight || plateBanks;

  if (!canvas) {
    return { setScene() {}, setTheme() {}, triggerShockwave() {}, destroy() {} };
  }

  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
  });

  let activeTheme = initialTheme === "obsidian" ? "obsidian" : "daylight";
  let sceneName = "portal";

  if (!gl) {
    canvas.style.backgroundSize = "100% 100%";
    canvas.style.backgroundRepeat = "no-repeat";
    const applyBg = () => {
      const bank = getBank(activeTheme);
      if (bank[sceneName]) canvas.style.backgroundImage = `url("${bank[sceneName]}")`;
    };
    return {
      setScene(key) {
        sceneName = key;
        applyBg();
      },
      setTheme(th) {
        activeTheme = th === "obsidian" ? "obsidian" : "daylight";
        applyBg();
      },
      triggerShockwave() {},
      destroy() {},
    };
  }

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("WebGL2 shader error:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const locs = {
    texCurr: gl.getUniformLocation(prog, "u_texCurr"),
    texPrev: gl.getUniformLocation(prog, "u_texPrev"),
    mix: gl.getUniformLocation(prog, "u_mix"),
    time: gl.getUniformLocation(prog, "u_time"),
    mouse: gl.getUniformLocation(prog, "u_mouse"),
    res: gl.getUniformLocation(prog, "u_resolution"),
    mode: gl.getUniformLocation(prog, "u_mode"),
    daylight: gl.getUniformLocation(prog, "u_daylight"),
    shock: gl.getUniformLocation(prog, "u_shock"),
    shockColor: gl.getUniformLocation(prog, "u_shockColor"),
  };

  const anisoExt =
    gl.getExtension("EXT_texture_filter_anisotropic") ||
    gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");

  function createPlaceholderTex(rgb) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...rgb, 255]));
    return tex;
  }

  const placeholderDark = createPlaceholderTex([9, 10, 12]);
  const placeholderLight = createPlaceholderTex([236, 238, 242]);
  const textures = {};

  function loadPlateTexture(compositeKey, url, isDay) {
    const tex = createPlaceholderTex(isDay ? [236, 238, 242] : [9, 10, 12]);
    textures[compositeKey] = tex;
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
        const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
        gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
      }
    };
    img.src = url;
  }

  ["daylight", "obsidian"].forEach((th) => {
    const bank = plateBanks[th] || {};
    Object.entries(bank).forEach(([k, u]) => loadPlateTexture(`${th}:${k}`, u, th === "daylight"));
  });

  let currKey = `${activeTheme}:portal`;
  let prevKey = currKey;
  let mixVal = 1.0;
  let activeMode = 0;
  let daylightUniform = activeTheme === "daylight" ? 1.0 : 0.0;
  let width = 1280;
  let height = 720;
  let rafId = 0;
  let destroyed = false;

  const mouse = { tx: 0.5, ty: 0.45, x: 0.5, y: 0.45 };
  const shock = { x: 0.5, y: 0.5, r: 0.0, strength: 0.0, color: [0.9, 0.92, 0.96] };

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, Math.round(r.width * dpr));
    height = Math.max(180, Math.round(r.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function onPointerMove(e) {
    const r = canvas.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    mouse.tx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    mouse.ty = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  }

  function transitionToComposite(nextComp) {
    if (nextComp !== currKey) {
      prevKey = currKey;
      currKey = nextComp;
      mixVal = 0.0;
    }
  }

  function renderFrame(now) {
    if (destroyed) return;
    resize();
    const t = now * 0.001;

    mouse.x += (mouse.tx - mouse.x) * 0.085;
    mouse.y += (mouse.ty - mouse.y) * 0.085;
    const targetDay = activeTheme === "daylight" ? 1.0 : 0.0;
    daylightUniform += (targetDay - daylightUniform) * 0.12;

    if (mixVal < 1.0) {
      mixVal = Math.min(1.0, mixVal + 0.065);
    }

    if (shock.strength > 0.002) {
      shock.r += 0.022;
      shock.strength *= 0.94;
    } else {
      shock.strength = 0.0;
    }

    const fallback = activeTheme === "daylight" ? placeholderLight : placeholderDark;

    gl.viewport(0, 0, width, height);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[currKey] || fallback);
    gl.uniform1i(locs.texCurr, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures[prevKey] || fallback);
    gl.uniform1i(locs.texPrev, 1);

    gl.uniform1f(locs.mix, mixVal);
    gl.uniform1f(locs.time, t);
    gl.uniform2f(locs.mouse, mouse.x, mouse.y);
    gl.uniform2f(locs.res, width, height);
    gl.uniform1i(locs.mode, activeMode);
    gl.uniform1f(locs.daylight, daylightUniform);
    gl.uniform4f(locs.shock, shock.x, shock.y, shock.r, shock.strength);
    gl.uniform3fv(locs.shockColor, shock.color);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    rafId = requestAnimationFrame(renderFrame);
  }

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerMove, { passive: true });
  rafId = requestAnimationFrame(renderFrame);

  return {
    setScene(nextScene, modeInt = 0) {
      sceneName = nextScene;
      activeMode = modeInt;
      transitionToComposite(`${activeTheme}:${sceneName}`);
    },
    setTheme(nextTheme) {
      const clean = nextTheme === "obsidian" ? "obsidian" : "daylight";
      if (clean === activeTheme) return;
      activeTheme = clean;
      transitionToComposite(`${activeTheme}:${sceneName}`);
    },
    triggerShockwave(clientX, clientY, rgb = [0.92, 0.94, 0.98]) {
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
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerMove);
    },
  };
}
