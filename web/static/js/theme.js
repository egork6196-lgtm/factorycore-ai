// FactoryCore Spatial AI — Dual Reference Palette Controller
// Theme A ("daylight"): Apple Park Daylight & iOS 26 Pure Clear Optical Liquid Glass
// Theme B ("obsidian"): Fey / Linear Pure Mineral Obsidian (#08090B) & Brushed Titanium Silver

const LS_THEME_KEY = "fc_palette_theme_v2";
const listeners = new Set();

export function getTheme() {
  try {
    const saved = localStorage.getItem(LS_THEME_KEY);
    if (saved === "daylight" || saved === "obsidian") return saved;
  } catch (_) {}
  const domAttr = document.documentElement.getAttribute("data-theme");
  if (domAttr === "daylight" || domAttr === "obsidian") return domAttr;
  return "daylight";
}

export function isDaylightTheme() {
  return document.documentElement.getAttribute("data-theme") === "daylight";
}

export function applyTheme(nextTheme, { persist = true } = {}) {
  const clean = nextTheme === "obsidian" ? "obsidian" : "daylight";
  document.documentElement.setAttribute("data-theme", clean);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", clean === "daylight" ? "#eceef2" : "#08090b");
  }
  if (persist) {
    try {
      localStorage.setItem(LS_THEME_KEY, clean);
    } catch (_) {}
  }
  listeners.forEach((fn) => {
    try {
      fn(clean);
    } catch (_) {}
  });
  return clean;
}

export function onThemeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function renderThemeSegmentHtml(activeTheme = getTheme()) {
  const isDay = activeTheme === "daylight";
  return `
    <div class="theme-seg-pill" role="group" aria-label="Выбор цветовой палитры">
      <button
        type="button"
        class="theme-seg-btn ${isDay ? "is-active" : ""}"
        data-set-theme="daylight"
        title="Референс А: Светлый архитектурный день и белое жидкое стекло iOS 26"
      >
        <span>☀</span><span>А · Кварц</span>
      </button>
      <button
        type="button"
        class="theme-seg-btn ${!isDay ? "is-active" : ""}"
        data-set-theme="obsidian"
        title="Референс Б: Чёрный обсидиан Fey / Linear и матовый титан"
      >
        <span>☾</span><span>Б · Обсидиан</span>
      </button>
    </div>
  `;
}

export function bindThemeSegmentEvents(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll("[data-set-theme]").forEach((btn) => {
    btn.onclick = () => {
      const next = btn.getAttribute("data-set-theme");
      applyTheme(next);
    };
  });
}
