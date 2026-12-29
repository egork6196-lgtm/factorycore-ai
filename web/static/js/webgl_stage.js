// FactoryCore Spatial AI v6 — Custom WebGL2 Ray-Traced Liquid Glass & Fluid Shader Engine
// Оживляет ray-traced 3D хрустальные сцены (Поток 1А, Концепт Г-Pro 3, Чистый экран ИИ, Вход) в реальном времени (60 FPS):
// 1. Screen-space Sobel normal extraction -> физический 3D блик (Blinn-Phong + дисперсия Френеля) от курсора мыши по фаскам стекла
// 2. Хроматическая маска воды/жидкости -> живое течение, рябь и бегущие каустики внутри 3D-струй Потока 1А, стакана банка и световодов
// 3. Пассивное дыхание студийного янтарного и сапфирового света + интерактивные преломляющие волны (shockwaves) при кликах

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
  // Flip Y so UV (0,0) = top-left matching DOM percentage coordinates!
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
uniform vec2 u_mouse;       // Normalized (0..1, 0..1) inside 16:9 stage
uniform vec2 u_resolution;
uniform int u_mode;         // 0 = portal, 1 = flow1a, 2 = gpro3, 3 = ai_solo
uniform vec4 u_shock;       // xy = origin, z = radius (0..1.5), w = strength
uniform vec3 u_shockColor;

float getLuma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// Smooth 2D value noise for organic fluid advection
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
  // 1. Subtle damped 3D tabletop parallax towards mouse cursor (clamped smoothly to 0 at borders so DOM stays aligned!)
  float edgeFade = smoothstep(0.0, 0.12, v_uv.x) * smoothstep(1.0, 0.88, v_uv.x)
                 * smoothstep(0.0, 0.12, v_uv.y) * smoothstep(1.0, 0.88, v_uv.y);
  vec2 parallax = (u_mouse - vec2(0.5)) * vec2(-0.0032, -0.0028) * edgeFade;
  vec2 uv = v_uv + parallax;

  // 2. Click / injection refractive glass shockwave
  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 toShock = (uv - u_shock.xy) * aspect;
  float distShock = length(toShock);
  float ring = exp(-pow((distShock - u_shock.z) * 26.0, 2.0)) * u_shock.w;
  if (ring > 0.0005 && distShock > 0.001) {
    uv += normalize(uv - u_shock.xy) * ring * 0.014;
  }

  // Initial base sample to detect crystal bevels & colored liquid streams
  vec3 rawCol = sampleBlended(uv);
  float maxC = max(rawCol.r, max(rawCol.g, rawCol.b));
  float minC = min(rawCol.r, min(rawCol.g, rawCol.b));
  float sat = maxC - minC;

  // Detect cyan/sapphire/emerald water & amber/coral liquid wisps directly from ray-traced pixels!
  float cyanLiquid = smoothstep(0.05, 0.24, (rawCol.b + rawCol.g) * 0.5 - rawCol.r) * smoothstep(0.08, 0.35, maxC);
  float amberLiquid = smoothstep(0.06, 0.25, rawCol.r - rawCol.b) * smoothstep(0.10, 0.38, rawCol.g);

  // 3. Mode-specific live fluid advection & optical refraction
  vec2 flowOffset = vec2(0.0);
  vec3 extraGlow = vec3(0.0);

  if (u_mode == 1) {
    // NODE 1 (ПОТОК 1А): Horizontal water stream advection + vertical downward amber wisp flow
    float n1 = noise2(vec2(uv.x * 16.0 - u_time * 2.1, uv.y * 22.0 + sin(u_time * 0.8)));
    float n2 = noise2(vec2(uv.x * 28.0 - u_time * 3.2, uv.y * 30.0));
    float ripple = (n1 - 0.5) * 0.0055 + (n2 - 0.5) * 0.0028;

    // Mouse wake when brushing through the living stream
    float dMouse = length((uv - u_mouse) * aspect);
    float mouseWake = exp(-dMouse * dMouse * 55.0) * sin(dMouse * 55.0 - u_time * 7.0) * 0.0045;

    // Horizontal main stream (y ~ 0.20 .. 0.56)
    float mainBand = smoothstep(0.16, 0.24, uv.y) * smoothstep(0.62, 0.50, uv.y);
    flowOffset.y += (ripple + mouseWake) * cyanLiquid * mainBand;
    flowOffset.x += (n2 - 0.5) * 0.003 * cyanLiquid * mainBand;

    // Downward amber/coral exception splashes (y ~ 0.44 .. 0.78)
    float nDown = noise2(vec2(uv.x * 24.0, uv.y * 18.0 - u_time * 2.6));
    float lowBand = smoothstep(0.40, 0.48, uv.y) * smoothstep(0.82, 0.72, uv.y);
    flowOffset.x += (nDown - 0.5) * 0.0045 * amberLiquid * lowBand;
    flowOffset.y += (nDown - 0.5) * 0.003 * amberLiquid * lowBand;

    // Travelling caustic light crests along the water river & downward splashes
    float riverPulse = pow(0.5 + 0.5 * sin(uv.x * 22.0 - u_time * 3.6 + n1 * 3.2), 5.0);
    extraGlow += vec3(0.32, 0.85, 0.98) * riverPulse * cyanLiquid * mainBand * 0.34;

    float dropPulse = pow(0.5 + 0.5 * sin(uv.y * 24.0 - u_time * 4.2 + uv.x * 8.0), 6.0);
    extraGlow += vec3(1.0, 0.68, 0.25) * dropPulse * amberLiquid * lowBand * 0.38;
  } else if (u_mode == 2) {
    // NODE 2 (КОНЦЕПТ Г-PRO 3): 4 top curved glass conduits + standing cyan liquid beaker + torus + radar
    float topConduits = smoothstep(0.34, 0.24, uv.y);
    float conduitPulse = pow(0.5 + 0.5 * sin((uv.y * 16.0 - u_time * 3.2) + abs(uv.x - 0.5) * 10.0), 6.0);
    float conduitMask = (cyanLiquid + amberLiquid + smoothstep(0.28, 0.55, getLuma(rawCol))) * topConduits;
    extraGlow += mix(vec3(0.28, 0.82, 1.0), vec3(1.0, 0.72, 0.28), amberLiquid) * conduitPulse * conduitMask * 0.26;

    // Gentle liquid slosh inside Block 2's standing cyan glass beaker & Block 1's split tube
    float midSlabs = smoothstep(0.24, 0.34, uv.y) * smoothstep(0.86, 0.72, uv.y);
    float slosh = sin(uv.x * 34.0 + u_time * 2.5) * cos(uv.y * 28.0 - u_time * 1.9) * 0.0026;
    flowOffset += vec2(slosh, slosh * 0.8) * (cyanLiquid + amberLiquid * 0.6) * midSlabs;
    extraGlow += vec3(0.22, 0.78, 1.0) * (0.5 + 0.5 * sin(u_time * 2.1 + uv.y * 12.0)) * cyanLiquid * midSlabs * 0.14;
  } else if (u_mode == 3) {
    // SOLO AI SCREEN: Dreamy iridescent internal crystal caustics
    float iri = sin(uv.x * 9.0 + u_time * 1.3) * cos(uv.y * 7.0 - u_time * 1.0);
    flowOffset += vec2(iri * 0.0018, -iri * 0.0014) * sat;
    vec3 rainbow = 0.5 + 0.5 * cos(u_time * 0.9 + uv.xyx * 5.5 + vec3(0.0, 2.1, 4.2));
    extraGlow += rainbow * sat * 0.14;
  }

  // Re-sample with subtle chromatic dispersion at bright crystal bevels + fluid offset
  vec2 texel = 1.5 / max(u_resolution, vec2(1.0));
  float lL = getLuma(sampleBlended(uv + flowOffset - vec2(texel.x, 0.0)));
  float lR = getLuma(sampleBlended(uv + flowOffset + vec2(texel.x, 0.0)));
  float lU = getLuma(sampleBlended(uv + flowOffset - vec2(0.0, texel.y)));
  float lD = getLuma(sampleBlended(uv + flowOffset + vec2(0.0, texel.y)));

  vec2 grad = vec2(lL - lR, lU - lD);
  float edgeStrength = clamp(length(grad) * 4.2, 0.0, 1.0);

  // Subtle rainbow refraction along thick crystal rims
  vec2 dispDir = grad * 0.0022;
  float colR = sampleBlended(uv + flowOffset + dispDir).r;
  float colG = sampleBlended(uv + flowOffset).g;
  float colB = sampleBlended(uv + flowOffset - dispDir).b;
  vec3 col = vec3(colR, colG, colB);

  // 4. Physical 3D Blinn-Phong Mouse-Cursor Specular Relighting on Crystal Bevels & Graphite Desk
  vec3 N = normalize(vec3(grad * 6.5, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);

  // Mouse studio point light
  vec2 mDelta = (u_mouse - uv) * aspect;
  float mDist = length(mDelta);
  vec3 L_mouse = normalize(vec3(mDelta, 0.24));
  vec3 H_mouse = normalize(L_mouse + V);
  float specMouse = pow(max(dot(N, H_mouse), 0.0), 36.0) * edgeStrength;
  float attenMouse = exp(-mDist * mDist * 4.8);

  // Passive orbiting studio lights (warm amber top-left + cool sapphire bottom-right)
  vec2 ambPos = vec2(0.18 + sin(u_time * 0.35) * 0.07, 0.16 + cos(u_time * 0.28) * 0.06);
  vec2 sapPos = vec2(0.82 + cos(u_time * 0.31) * 0.07, 0.78 + sin(u_time * 0.38) * 0.06);
  float ambGlow = exp(-dot((uv - ambPos) * aspect, (uv - ambPos) * aspect) * 3.2) * (0.035 + 0.015 * sin(u_time * 0.9));
  float sapGlow = exp(-dot((uv - sapPos) * aspect, (uv - sapPos) * aspect) * 3.2) * (0.035 + 0.015 * cos(u_time * 0.8));

  // Add physical bevel glint + subtle graphite floor grazing light under cursor
  col += vec3(0.86, 0.95, 1.0) * specMouse * attenMouse * 0.85;
  col += vec3(0.38, 0.76, 1.0) * attenMouse * 0.048;
  col += vec3(1.0, 0.68, 0.28) * ambGlow;
  col += vec3(0.24, 0.72, 1.0) * sapGlow;
  col += extraGlow;
  col += u_shockColor * ring * 0.65;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export function mountRaytracedWebGLStage(canvas, plateUrls) {
  if (!canvas) {
    return {
      setScene() {},
      triggerShockwave() {},
      destroy() {},
    };
  }

  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
  });

  // Graceful fallback to <img> background if headless/legacy browser lacks WebGL2
  if (!gl) {
    canvas.style.backgroundSize = "100% 100%";
    canvas.style.backgroundRepeat = "no-repeat";
    return {
      setScene(key) {
        if (plateUrls[key]) canvas.style.backgroundImage = `url("${plateUrls[key]}")`;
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
    shock: gl.getUniformLocation(prog, "u_shock"),
    shockColor: gl.getUniformLocation(prog, "u_shockColor"),
  };

  const anisoExt =
    gl.getExtension("EXT_texture_filter_anisotropic") ||
    gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");

  // Default 1x1 dark graphite texture before plates load
  function createPlaceholderTex() {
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
      new Uint8Array([14, 18, 26, 255])
    );
    return tex;
  }

  const placeholderTex = createPlaceholderTex();
  const textures = {};

  function loadPlateTexture(key, url) {
    const tex = createPlaceholderTex();
    textures[key] = tex;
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

  Object.entries(plateUrls).forEach(([k, u]) => loadPlateTexture(k, u));

  let currKey = "portal";
  let prevKey = "portal";
  let mixVal = 1.0;
  let activeMode = 0;
  let width = 1280;
  let height = 720;
  let rafId = 0;
  let destroyed = false;

  const mouse = { tx: 0.5, ty: 0.45, x: 0.5, y: 0.45 };
  const shock = { x: 0.5, y: 0.5, r: 0.0, strength: 0.0, color: [0.3, 0.85, 1.0] };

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

  function renderFrame(now) {
    if (destroyed) return;
    resize();
    const t = now * 0.001;

    mouse.x += (mouse.tx - mouse.x) * 0.085;
    mouse.y += (mouse.ty - mouse.y) * 0.085;

    if (mixVal < 1.0) {
      mixVal = Math.min(1.0, mixVal + 0.055);
    }

    if (shock.strength > 0.002) {
      shock.r += 0.022;
      shock.strength *= 0.94;
    } else {
      shock.strength = 0.0;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[currKey] || placeholderTex);
    gl.uniform1i(locs.texCurr, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures[prevKey] || placeholderTex);
    gl.uniform1i(locs.texPrev, 1);

    gl.uniform1f(locs.mix, mixVal);
    gl.uniform1f(locs.time, t);
    gl.uniform2f(locs.mouse, mouse.x, mouse.y);
    gl.uniform2f(locs.res, width, height);
    gl.uniform1i(locs.mode, activeMode);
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
    setScene(nextKey, modeInt = 0) {
      if (nextKey !== currKey) {
        prevKey = currKey;
        currKey = nextKey;
        mixVal = 0.0;
      }
      activeMode = modeInt;
    },
    triggerShockwave(clientX, clientY, rgb = [0.22, 0.88, 0.65]) {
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
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerMove);
    },
  };
}
