// FactoryCore Spatial AI — Концепт №2: Цифровой 3D-Генплан Завода + 4K-Supersampled FPV-Пролёты + Volumetric Wet Liquid Glass
// Сохраняет 100% канонических данных бэктеста (342 761 запись, 1 757,33 млн ₽ выручка, 75,72 млн ₽ потерь, +39,55 млн ₽/год возврат)
// и работает параллельно с Концептом №1 (переключатель в 1 клик в верхней панели).

import {
  loadAllData,
  getData,
  parseIntake,
  addCreatedOrder,
  isPaymentConfirmed,
  confirmPayment,
  getPendingDecisions,
  resolveDecision,
  undoDecision,
  askQuestion,
  resetDemoDay,
  getTgConfig,
  saveTgConfig,
  sendTgDigest,
} from "./data.js";
import {
  fmtMoney,
  fmtInt,
  fmtPct,
  fmtTons,
  fmtWeight,
  humanAdmin,
  humanBrigade,
  esc,
} from "./format.js";
import { glyph } from "./icons.js?v=18";
import {
  mountAiWaveform,
  renderOdometerHtml,
  updateOdometer,
} from "./visuals.js?v=18";
import { mountTwinStageEngine, ZONE_ANCHORS } from "./twin_webgl.js?v=18";
import {
  getTheme,
  applyTheme,
  onThemeChange,
  isDaylightTheme,
  renderThemeSegmentHtml,
  bindThemeSegmentEvents,
} from "./theme.js?v=18";

const PLATE_BANKS = {
  daylight: {
    0: "./assets/twin_daylight/k0.jpg?v=18",
    1: "./assets/twin_daylight/k1.jpg?v=18",
    2: "./assets/twin_daylight/k2.jpg?v=18",
    3: "./assets/twin_daylight/k3.jpg?v=18",
    4: "./assets/twin_daylight/k4.jpg?v=18",
    5: "./assets/twin_daylight/k5.jpg?v=18",
  },
  obsidian: {
    0: "./assets/twin_obsidian/k0.jpg?v=18",
    1: "./assets/twin_obsidian/k1.jpg?v=18",
    2: "./assets/twin_obsidian/k2.jpg?v=18",
    3: "./assets/twin_obsidian/k3.jpg?v=18",
    4: "./assets/twin_obsidian/k4.jpg?v=18",
    5: "./assets/twin_obsidian/k5.jpg?v=18",
  },
};

const FLIGHT_VIDEO_BANKS = {
  daylight: {
    "0_to_1": "./assets/twin_daylight/fly_0_to_1.mp4?v=18",
    "0_to_2": "./assets/twin_daylight/fly_0_to_2.mp4?v=18",
    "0_to_3": "./assets/twin_daylight/fly_0_to_3.mp4?v=18",
    "0_to_4": "./assets/twin_daylight/fly_0_to_4.mp4?v=18",
    "0_to_5": "./assets/twin_daylight/fly_0_to_5.mp4?v=18",
    "1_to_0": "./assets/twin_daylight/fly_1_to_0.mp4?v=18",
    "2_to_0": "./assets/twin_daylight/fly_2_to_0.mp4?v=18",
    "3_to_0": "./assets/twin_daylight/fly_3_to_0.mp4?v=18",
    "4_to_0": "./assets/twin_daylight/fly_4_to_0.mp4?v=18",
    "5_to_0": "./assets/twin_daylight/fly_5_to_0.mp4?v=18",
  },
  obsidian: {
    "0_to_1": "./assets/twin_obsidian/fly_0_to_1.mp4?v=18",
    "0_to_2": "./assets/twin_obsidian/fly_0_to_2.mp4?v=18",
    "0_to_3": "./assets/twin_obsidian/fly_0_to_3.mp4?v=18",
    "0_to_4": "./assets/twin_obsidian/fly_0_to_4.mp4?v=18",
    "0_to_5": "./assets/twin_obsidian/fly_0_to_5.mp4?v=18",
    "1_to_0": "./assets/twin_obsidian/fly_1_to_0.mp4?v=18",
    "2_to_0": "./assets/twin_obsidian/fly_2_to_0.mp4?v=18",
    "3_to_0": "./assets/twin_obsidian/fly_3_to_0.mp4?v=18",
    "4_to_0": "./assets/twin_obsidian/fly_4_to_0.mp4?v=18",
    "5_to_0": "./assets/twin_obsidian/fly_5_to_0.mp4?v=18",
  },
};

const IDLE_VIDEO_BANKS = {
  daylight: {
    0: "./assets/twin_daylight/idle_k0.mp4?v=18",
    1: "./assets/twin_daylight/idle_k1.mp4?v=18",
    2: "./assets/twin_daylight/idle_k2.mp4?v=18",
    3: "./assets/twin_daylight/idle_k3.mp4?v=18",
    4: "./assets/twin_daylight/idle_k4.mp4?v=18",
    5: "./assets/twin_daylight/idle_k5.mp4?v=18",
  },
  obsidian: {
    0: "./assets/twin_obsidian/idle_k0.mp4?v=18",
    1: "./assets/twin_obsidian/idle_k1.mp4?v=18",
    2: "./assets/twin_obsidian/idle_k2.mp4?v=18",
    3: "./assets/twin_obsidian/idle_k3.mp4?v=18",
    4: "./assets/twin_obsidian/idle_k4.mp4?v=18",
    5: "./assets/twin_obsidian/idle_k5.mp4?v=18",
  },
};

const TWIN_ZONES = [
  {
    id: 0,
    short: "Генплан 3D",
    title: "Цифровой генплан 3D",
    roleTitle: "Обзор территории",
  },
  {
    id: 1,
    short: "1. Офис Админа",
    title: "Корпус 1 · Офис Админа",
    anchorK0: { x: 14.8, y: 54.5, bx: 15.2, by: 42.5 },
  },
  {
    id: 2,
    short: "2. Бухгалтерия",
    title: "Корпус 2 · Бухгалтерия",
    anchorK0: { x: 34.6, y: 39.8, bx: 28.5, by: 26.5 },
  },
  {
    id: 3,
    short: "3. Цех экструзии",
    title: "Корпус 3 · Цех экструзии (6 линий)",
    alert: true,
    anchorK0: { x: 49.5, y: 56.5, bx: 51.5, by: 45.0 },
  },
  {
    id: 4,
    short: "4. Весовая и QR-Склад",
    title: "Корпус 4 · Весовая и QR-склад",
    alert: true,
    anchorK0: { x: 71.2, y: 73.5, bx: 78.0, by: 58.0 },
  },
  {
    id: 5,
    short: "5. Кабинет Директора",
    title: "Корпус 5 · Кабинет Директора и ИИ",
    anchorK0: { x: 49.2, y: 24.5, bx: 53.5, by: 19.2 },
  },
];

const TWIN_ROLES = [
  { id: "director", label: "Гендиректор · Ершов А. П.", homeZone: 0 },
  { id: "admin", label: "Администратор · Соколова Е.", homeZone: 1 },
  { id: "accountant", label: "Бухгалтер · Белова О.", homeZone: 2 },
  { id: "production", label: "Нач. производства · Алексеев С.", homeZone: 3 },
  { id: "warehouse", label: "Нач. склада · Фролов Д.", homeZone: 4 },
  { id: "sales", label: "РОП · Морозова А.", homeZone: 5 },
  { id: "chief_accountant", label: "Главбух · Орлова Т.", homeZone: 2 },
];

const EXTRUSION_LINES = [
  {
    num: 1,
    name: "Линия №1 · Стрейч 500×23",
    brigade: "Бригада 1 (Алексеев)",
    scrap: "3,1%",
    kwh: "0,58 кВт·ч/кг",
    kgh: "318 кг/ч",
    status: "В норме · Автокалибровка мкм",
    anchor: { x: 27.5, y: 67.0 },
    ok: true,
  },
  {
    num: 2,
    name: "Линия №2 · ПВД термоусадка",
    brigade: "Бригада 2 (Савельев)",
    scrap: "3,3%",
    kwh: "0,61 кВт·ч/кг",
    kgh: "304 кг/ч",
    status: "В норме · Шпуля Ø 76 мм",
    anchor: { x: 36.8, y: 58.0 },
    ok: true,
  },
  {
    num: 3,
    name: "Линия №3 · Рукав ПВД/ЛПЭНП",
    brigade: "Бригада 3 (Громов)",
    scrap: "10,3%",
    kwh: "0,84 кВт·ч/кг",
    kgh: "238 кг/ч (ночь)",
    status: "Аномалия: брак в 3× выше нормы (3,4%) + 27 ночных перерасходов кВт·ч",
    anchor: { x: 46.2, y: 48.5 },
    ok: false,
  },
  {
    num: 4,
    name: "Линия №4 · Агрострейч 750",
    brigade: "Бригада 4 (Ковалёв)",
    scrap: "3,5%",
    kwh: "0,60 кВт·ч/кг",
    kgh: "312 кг/ч",
    status: "В норме · QR-принтер намотчика ОК",
    anchor: { x: 55.4, y: 40.5 },
    ok: true,
  },
  {
    num: 5,
    name: "Линия №5 · Флексооснова CI-6",
    brigade: "Бригада 1 (Алексеев)",
    scrap: "2,9%",
    kwh: "0,62 кВт·ч/кг",
    kgh: "296 кг/ч",
    status: "Коронация 42 дин/см активна",
    anchor: { x: 64.5, y: 32.5 },
    ok: true,
  },
  {
    num: 6,
    name: "Линия №6 · Джамбо-рулон",
    brigade: "Бригада 2 (Савельев)",
    scrap: "3,2%",
    kwh: "0,59 кВт·ч/кг",
    kgh: "334 кг/ч",
    status: "В норме · Тензодатчик вала ОК",
    anchor: { x: 73.5, y: 24.5 },
    ok: true,
  },
];

let activeRole = TWIN_ROLES[0];
let activeZone = 0;
let isFlying = false;
let stageEngine = null;
let roomCleanup = null;

// Interactive session state inside rooms
let selectedExtLine = 3;
let adminAutoOrders = 41;
let accCashRub = 7110000;
let accSavedRub = 11420000;
let sibBarrierBlocked = false;
let qrManualWeightLocked = false;
let roiTurnoverMln = 1757.33;
const resolvedRoomItems = new Set();
let lastDirectorAi = null;
let dockPopoverOpen = false;
let aiIslandExpanded = false;
let aimedZone = 3;
let lastLandingAt = 0;

function fmtMln(rub) {
  return `${(Number(rub || 0) / 1e6).toFixed(2).replace(".", ",")}\u00A0млн\u00A0₽`;
}

function cleanAiText(md) {
  return String(md || "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\bADM-[1-5]\b/g, (c) => humanAdmin(c))
    .replace(/\bBR-[1-4]\b/g, (c) => humanBrigade(c))
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, "")
    .trim();
}

/* ==================== TOAST & FORENSIC / TG / SEARCH MODALS ==================== */

function showToast(message, { onUndo } = {}) {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = "glass-toast materialize";
  el.innerHTML = `
    <span>${esc(message)}</span>
    ${onUndo ? `<button class="glass-btn glass-btn-primary" style="padding:3px 10px;min-height:24px;font-size:0.74rem">Отменить</button>` : ""}
  `;
  stack.appendChild(el);
  let undone = false;
  if (onUndo) {
    el.querySelector("button").onclick = () => {
      if (undone) return;
      undone = true;
      onUndo();
      el.remove();
    };
  }
  setTimeout(() => {
    if (el.parentNode) {
      el.classList.add("is-flying-out");
      setTimeout(() => el.remove(), 240);
    }
  }, 4800);
}

function openForensicModal({ pill, title, raw, diagnosis }) {
  const mount = document.getElementById("modalMount");
  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <span class="exc-pill tone-warning">${esc(pill)}</span>
            <h2 class="t-title-md" style="margin-top:7px">${esc(title)}</h2>
          </div>
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>
        <div class="ai-metric-pill">
          <div class="t-micro">Первоисточник (WhatsApp / Тензовесы / QR-сканер / 1С)</div>
          <div class="t-body" style="margin-top:4px;color:var(--label-secondary)">${esc(raw)}</div>
        </div>
        <div class="ai-metric-pill" style="border-left:2px solid var(--sys-cyan)">
          <div class="t-micro">Решение ИИ-ядра FactoryCore</div>
          <div class="t-body" style="margin-top:4px">${esc(diagnosis)}</div>
        </div>
      </div>
    </div>
  `;
  const close = () => (mount.innerHTML = "");
  mount.querySelector("#btnCloseModal").onclick = close;
  mount.querySelector("#modalBg").onclick = (e) => {
    if (e.target.id === "modalBg") close();
  };
}

function openTelegramModal() {
  const mount = document.getElementById("modalMount");
  const cfg = getTgConfig();
  const store = getData();
  const p = store.today.periods.today;
  const scReal = store.overview.roi.scenarios.realistic;

  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <div class="t-micro">Прямая отправка сводки с 3D-завода на телефон</div>
            <h2 class="t-title-md">Telegram-мост ИИ-Ассистента</h2>
          </div>
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>

        <div class="ai-metric-pill">
          <div class="t-micro">Сводка (${esc(activeRole.label)})</div>
          <div class="t-body" style="margin-top:5px;white-space:pre-line;color:var(--label-secondary)">ООО «УралПолимерПак» · 3D Spatial Twin
• Банк сегодня: +${fmtMoney(p.cash_rub)} (${fmtInt(p.cash_count)} плат.)
• Цех экструзии: Линия №3 (Громов) — брак 10,3% (требует ревизии)
• Весовая: перехват перевеса +195 кг (+6,68 млн ₽/год)
• Защищённый резерв прибыли ИИ: +${fmtMoney(scReal.annual_run_rate_rub)} / год</div>
        </div>

        <div class="tg-input-grid">
          <input type="password" id="tgTokenIn" class="glass-input" placeholder="Токен @BotFather (123456:AAF...)" value="${esc(cfg.bot_token || "")}" />
          <input type="text" id="tgChatIn" class="glass-input" placeholder="Ваш Chat ID" value="${esc(cfg.chat_id || "")}" />
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="t-caption" id="tgModalStatus">Подключите токен для отправки живого пуша в Telegram</span>
          <div style="display:flex;gap:8px">
            <button class="glass-btn" id="btnSaveTgCfg">Сохранить</button>
            <button class="glass-btn glass-btn-primary" id="btnPushTgNow">Отправить сейчас →</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const statusEl = mount.querySelector("#tgModalStatus");
  mount.querySelector("#btnSaveTgCfg").onclick = async () => {
    await saveTgConfig({
      bot_token: mount.querySelector("#tgTokenIn").value,
      chat_id: mount.querySelector("#tgChatIn").value,
    });
    statusEl.textContent = "Сохранено";
    showToast("Настройки Telegram-моста сохранены");
  };
  mount.querySelector("#btnPushTgNow").onclick = async () => {
    const token = mount.querySelector("#tgTokenIn").value;
    const chat = mount.querySelector("#tgChatIn").value;
    await saveTgConfig({ bot_token: token, chat_id: chat });
    statusEl.textContent = "Отправка через Telegram Bot API...";
    const roleKey = activeRole.id === "chief_accountant" ? "accountant" : activeRole.id;
    const res = await sendTgDigest(roleKey, { bot_token: token, chat_id: chat });
    statusEl.textContent = res.message;
    showToast(res.message);
  };
  const close = () => (mount.innerHTML = "");
  mount.querySelector("#btnCloseModal").onclick = close;
  mount.querySelector("#modalBg").onclick = (e) => {
    if (e.target.id === "modalBg") close();
  };
}

const EN_TO_RU_MAP = {
  q: "й", w: "ц", e: "у", r: "к", t: "е", y: "н", u: "г", i: "ш", o: "щ", p: "з", "[": "х", "]": "ъ",
  a: "ф", s: "ы", d: "в", f: "а", g: "п", h: "р", j: "о", k: "л", l: "д", ";": "ж", "'": "э",
  z: "я", x: "ч", c: "с", v: "м", b: "и", n: "т", m: "ь", ",": "б", ".": "ю",
};

function openSearchLens() {
  const mount = document.getElementById("modalMount");
  const store = getData();
  const clients = (store.entities && store.entities.clients) || [];
  const payments = (store.today && store.today.payments_today) || [];

  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:center;gap:10px">
          <input
            type="text"
            id="lensSearchInput"
            class="glass-input"
            style="flex:1;padding:10px 15px"
            placeholder="Поиск контрагента, ИНН, платежа или QR-партии (понимает cb,cyf, → СибСнаб)..."
          />
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>
        <div class="search-hit-list" id="lensSearchHits"></div>
      </div>
    </div>
  `;

  const input = mount.querySelector("#lensSearchInput");
  const hitsEl = mount.querySelector("#lensSearchHits");

  function renderHits(q) {
    const raw = String(q || "").toLowerCase().trim();
    const swapped = raw.split("").map((c) => EN_TO_RU_MAP[c] || c).join("");
    const clean = (s) => s.replace(/ё/g, "е").replace(/[«»"'\-\s]+/g, "");
    const cRaw = clean(raw);
    const cSwap = clean(swapped);
    const digits = String(q || "").replace(/\s+/g, "");

    const matched = (cRaw
      ? clients.filter((c) => {
          const hay = clean(`${c.name} ${c.inn || ""}`.toLowerCase());
          return hay.includes(cRaw) || hay.includes(cSwap);
        })
      : [...clients]
    )
      .sort((a, b) => (b.overdue_rub || 0) - (a.overdue_rub || 0))
      .slice(0, 6);

    const payHits =
      digits.length >= 3
        ? payments.filter((p) => String(Math.round(p.amount_rub)).includes(digits)).slice(0, 3)
        : [];

    hitsEl.innerHTML =
      payHits
        .map(
          (p) => `
        <div class="search-hit-item">
          <div>
            <div style="font-weight:600">Платёж +${fmtMoney(p.amount_rub)} · ${esc(p.payer_name)}</div>
            <div class="t-micro">${esc(p.matched_upd_code || "Автосцепка")} · Бухгалтерия (Корпус 2)</div>
          </div>
          <span class="exc-pill tone-ok">Банк</span>
        </div>`
        )
        .join("") +
        matched
          .map(
            (c) => `
        <div class="search-hit-item">
          <div>
            <div style="font-weight:600">${esc(c.name)}</div>
            <div class="t-micro">ИНН ${esc(c.inn || "—")} · Годовой оборот ${fmtMoney(c.annual_revenue_rub || 0)}</div>
          </div>
          <span class="exc-pill ${c.overdue_rub > 0 ? "tone-critical" : "tone-ok"}">
            ${c.overdue_rub > 0 ? `Просрочка ${fmtMoney(c.overdue_rub)}` : "В лимите"}
          </span>
        </div>`
          )
          .join("") || `<div class="t-caption" style="padding:14px;text-align:center">Совпадений не найдено</div>`;
  }

  renderHits("");
  input.focus();
  input.oninput = () => renderHits(input.value);
  const close = () => (mount.innerHTML = "");
  mount.querySelector("#btnCloseModal").onclick = close;
  mount.querySelector("#modalBg").onclick = (e) => {
    if (e.target.id === "modalBg") close();
  };
}

/* ==================== SHELL & NAVIGATION CONTROLLER ==================== */

function ensureTwinShell() {
  const appEl = document.getElementById("app");
  if (appEl.querySelector("#twinStageFrame")) return;

  appEl.innerHTML = `
    <header id="topChromeSlot" class="top-chrome-bar"></header>

    <main class="rt-stage-slot">
      <div id="twinStageFrame" class="rt-stage-frame">
        <div id="twinVisualViewport" class="twin-visual-viewport">
          <canvas id="twinWebglCanvas" class="rt-webgl-canvas"></canvas>
          <video id="twinIdleVideo" class="twin-offscreen-video" muted loop playsinline webkit-playsinline preload="auto"></video>
          <video id="twinFlightVideo" class="twin-flight-video" muted playsinline webkit-playsinline preload="auto"></video>
          <svg id="twinArSvg" class="twin-ar-svg" viewBox="0 0 1000 562.5" preserveAspectRatio="none" aria-hidden="true"></svg>
          <div id="twinMobilePins" class="twin-mobile-pins"></div>
        </div>
        <div id="twinDomLayer" class="rt-dom-layer"></div>
        <div id="twinAiIslandLayer" class="ai-island-layer"></div>
      </div>
    </main>
  `;

  const stageFrameEl = appEl.querySelector("#twinStageFrame");
  stageEngine = mountTwinStageEngine({
    canvas: appEl.querySelector("#twinWebglCanvas"),
    domLayerEl: appEl.querySelector("#twinDomLayer"),
    flightVideoEl: appEl.querySelector("#twinFlightVideo"),
    idleVideoEl: appEl.querySelector("#twinIdleVideo"),
    plateBanks: PLATE_BANKS,
    flightVideoBanks: FLIGHT_VIDEO_BANKS,
    idleVideoBanks: IDLE_VIDEO_BANKS,
    initialTheme: getTheme(),
  });

  bindSpatialScrollZoom(stageFrameEl);
  mountAiIslandShell();
}

function resolveNearestBuildingZone(nx, ny) {
  let bestZ = 3;
  let bestDist = Infinity;
  for (let z = 1; z <= 5; z++) {
    const a = ZONE_ANCHORS[z];
    // Slightly larger catchment radius for the central Extrusion Hall (zone 3)
    const w = z === 3 ? 0.86 : 1.0;
    const d = Math.hypot((nx - a[0]) * 1.15, ny - a[1]) * w;
    if (d < bestDist) {
      bestDist = d;
      bestZ = z;
    }
  }
  return bestZ;
}

function updateAimedBeaconHighlight(nextZone) {
  if (nextZone === aimedZone) return;
  aimedZone = nextZone;
  document.querySelectorAll("#twinDomLayer .twin-beacon").forEach((b) => {
    const bz = Number(b.getAttribute("data-fly-zone"));
    b.classList.toggle("is-aimed", bz === aimedZone);
  });
  if (stageEngine) stageEngine.syncGlassLenses();
}

function bindSpatialScrollZoom(stageFrameEl) {
  if (!stageFrameEl) return;

  let wheelInAccum = 0;
  let wheelOutAccum = 0;
  let relaxTimer = 0;

  stageFrameEl.addEventListener(
    "pointermove",
    (e) => {
      if (window.innerWidth <= 920 || activeZone !== 0 || isFlying) return;
      const hitBeacon = e.target.closest("[data-fly-zone]");
      if (hitBeacon) {
        updateAimedBeaconHighlight(Number(hitBeacon.getAttribute("data-fly-zone")));
        return;
      }
      const r = stageFrameEl.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) return;
      const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      updateAimedBeaconHighlight(resolveNearestBuildingZone(nx, ny));
    },
    { passive: true }
  );

  stageFrameEl.addEventListener(
    "wheel",
    (e) => {
      if (window.innerWidth <= 920) return;
      // Allow normal vertical scroll inside scrollable text answer boxes
      if (e.target.closest("#dirAiAnswerBox, .director-ai-popover-well, .modal-backdrop")) {
        return;
      }
      if (isFlying || performance.now() - lastLandingAt < 380) {
        e.preventDefault();
        return;
      }

      // 1) Scroll Forward on Masterplan (K0) -> Dive smoothly into aimed building!
      if (activeZone === 0 && e.deltaY < -1) {
        e.preventDefault();
        const hitBeacon = e.target.closest("[data-fly-zone]");
        let targetZ = aimedZone || 3;
        if (hitBeacon) {
          targetZ = Number(hitBeacon.getAttribute("data-fly-zone"));
        } else {
          const r = stageFrameEl.getBoundingClientRect();
          if (r.width > 40) {
            const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
            const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
            targetZ = resolveNearestBuildingZone(nx, ny);
          }
        }
        updateAimedBeaconHighlight(targetZ);

        wheelOutAccum = 0;
        wheelInAccum += Math.abs(e.deltaY);
        const anchor = ZONE_ANCHORS[targetZ] || [0.5, 0.5];
        if (stageEngine) {
          stageEngine.nudgeScrollZoom(1.0 + Math.min(0.22, wheelInAccum / 210), anchor);
        }

        clearTimeout(relaxTimer);
        if (wheelInAccum >= 34) {
          wheelInAccum = 0;
          navigateToZone(targetZ, { clientX: e.clientX, clientY: e.clientY });
        } else {
          relaxTimer = setTimeout(() => {
            wheelInAccum = 0;
            if (!isFlying && stageEngine) stageEngine.nudgeScrollZoom(1.0, anchor);
          }, 220);
        }
        return;
      }

      // 2) Scroll Backward inside any Section (K1..K5) -> Fly smoothly out to Masterplan (K0)!
      if (activeZone !== 0 && e.deltaY > 1) {
        e.preventDefault();
        wheelInAccum = 0;
        wheelOutAccum += Math.abs(e.deltaY);
        if (stageEngine) {
          stageEngine.nudgeScrollZoom(1.0 - Math.min(0.09, wheelOutAccum / 360), [0.5, 0.5]);
        }

        clearTimeout(relaxTimer);
        if (wheelOutAccum >= 34) {
          wheelOutAccum = 0;
          navigateToZone(0, { clientX: e.clientX, clientY: e.clientY });
        } else {
          relaxTimer = setTimeout(() => {
            wheelOutAccum = 0;
            if (!isFlying && stageEngine) stageEngine.nudgeScrollZoom(1.0, [0.5, 0.5]);
          }, 220);
        }
      }
    },
    { passive: false }
  );
}

function scrollStageTopOnMobile() {
  if (window.innerWidth <= 920) {
    const slot = document.querySelector(".rt-stage-slot");
    if (slot && slot.scrollTop > 6) {
      slot.scrollTo({ top: 0, behavior: "smooth" });
    }
  }
}

function setMobilePinsHtml(html = "") {
  const pinsEl = document.getElementById("twinMobilePins");
  if (pinsEl) pinsEl.innerHTML = html;
}

function renderMobileAnchorDots(points = []) {
  setMobilePinsHtml(
    points
      .map((p) => {
        const tone = p.amber ? "is-amber" : p.emerald ? "is-emerald" : "is-cyan";
        return `<span class="mob-ar-dot ${tone}" style="left:${p.ax}%;top:${p.ay}%"></span>`;
      })
      .join("")
  );
}

async function navigateToZone(targetZone, { clientX, clientY } = {}) {
  const dest = Number(targetZone);
  if (isFlying || dest === activeZone) return;

  scrollStageTopOnMobile();

  if (clientX !== undefined && stageEngine) {
    stageEngine.triggerShockwave(clientX, clientY, dest === 3 || dest === 4 ? [0.96, 0.42, 0.30] : [0.92, 0.94, 0.98]);
  }

  isFlying = true;
  if (roomCleanup) {
    roomCleanup();
    roomCleanup = null;
  }

  const domLayer = document.getElementById("twinDomLayer");
  const pinsLayer = document.getElementById("twinMobilePins");
  const islandLayer = document.getElementById("twinAiIslandLayer");
  const arSvg = document.getElementById("twinArSvg");
  if (domLayer) domLayer.classList.add("is-flying");
  if (pinsLayer) pinsLayer.classList.add("is-flying");
  if (islandLayer) islandLayer.classList.add("is-flying");
  if (arSvg) arSvg.innerHTML = "";

  // Collapse AI popover/island cleanly during flight & start 0ms hardware flight immediately!
  dockPopoverOpen = false;
  setAiIslandExpanded(false);
  activeZone = dest;
  renderTopBar();

  await stageEngine.flyToZone(dest);

  lastLandingAt = performance.now();
  isFlying = false;
  if (domLayer) domLayer.classList.remove("is-flying");
  if (pinsLayer) pinsLayer.classList.remove("is-flying");
  if (islandLayer) islandLayer.classList.remove("is-flying");
  renderZoneOverlay();
}

function renderTopBar() {
  const topSlot = document.getElementById("topChromeSlot");
  if (!topSlot) return;
  const zMeta = TWIN_ZONES[activeZone] || TWIN_ZONES[0];

  topSlot.innerHTML = `
    <div class="brand-cluster">
      <div class="brand-orb"></div>
      <div class="brand-title">УралПолимерПак · 3D Генплан</div>
      <span class="live-pulse-badge">
        <span class="pulse-dot"></span>
        ${esc(zMeta.title)}
      </span>
    </div>

    <div class="ornament-actions">
      ${renderThemeSegmentHtml()}

      <a class="glass-btn" href="./index.html" style="text-decoration:none" title="Переключить на Концепт 1 (Поток 1А + Г-Pro 3)">
        <span>← Концепт 1</span>
      </a>

      ${
        activeZone !== 0
          ? `<button class="glass-btn glass-btn-primary" id="btnFlyOutMasterplan">
               <span>↑ На генплан</span>
             </button>`
          : ""
      }

      <div class="role-menu-wrap" id="twinRoleWrap">
        <button class="glass-btn" id="btnTwinRole" aria-haspopup="listbox">
          <span>${esc(activeRole.label)}</span>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="role-popover-menu materialize" id="twinRoleMenu" style="display:none" role="listbox">
          <div class="role-popover-group">Вход по должности (автопролёт в нужный корпус)</div>
          ${TWIN_ROLES.map(
            (r) => `
            <button class="role-popover-item ${r.id === activeRole.id ? "is-current" : ""}" data-twin-role="${esc(r.id)}">
              <span>${esc(r.label)}</span>
              ${r.id === activeRole.id ? "<span>✓</span>" : ""}
            </button>`
          ).join("")}
        </div>
      </div>

      <button class="glass-btn" id="btnTwinSearch" title="Поиск (Ctrl+K)">⌘K</button>
      <button class="glass-btn" id="btnTwinTg">${glyph("telegram")}<span class="hide-xs-label">Telegram</span></button>
      <button class="glass-btn" id="btnTwinReset">Сброс</button>
    </div>
  `;

  bindThemeSegmentEvents(topSlot);
  const flyOutBtn = topSlot.querySelector("#btnFlyOutMasterplan");
  if (flyOutBtn) {
    flyOutBtn.onclick = (ev) => navigateToZone(0, { clientX: ev.clientX, clientY: ev.clientY });
  }

  const roleBtn = topSlot.querySelector("#btnTwinRole");
  const roleMenu = topSlot.querySelector("#twinRoleMenu");
  roleBtn.onclick = (e) => {
    e.stopPropagation();
    roleMenu.style.display = roleMenu.style.display === "none" ? "flex" : "none";
  };
  roleMenu.querySelectorAll("[data-twin-role]").forEach((b) => {
    b.onclick = (ev) => {
      const next = TWIN_ROLES.find((r) => r.id === b.getAttribute("data-twin-role")) || TWIN_ROLES[0];
      activeRole = next;
      roleMenu.style.display = "none";
      renderTopBar();
      if (next.homeZone !== activeZone) {
        navigateToZone(next.homeZone, { clientX: ev.clientX, clientY: ev.clientY });
      }
    };
  });

  topSlot.querySelector("#btnTwinSearch").onclick = openSearchLens;
  topSlot.querySelector("#btnTwinTg").onclick = openTelegramModal;
  topSlot.querySelector("#btnTwinReset").onclick = () => {
    resetDemoDay();
    resolvedRoomItems.clear();
    sibBarrierBlocked = false;
    qrManualWeightLocked = false;
    accCashRub = getData().today.periods.today.cash_rub || 7110000;
    showToast("Состояние цифрового завода сброшено");
    renderZoneOverlay();
  };
}

const DOCK_AI_CHIPS = [
  { short: "СибСнаб долг", q: "Сколько должна «СибСнаб-Урал» и с какого числа?" },
  { short: "Брак Линии №3", q: "Какая бригада даёт больше всего брака за год?" },
  { short: "Слив маржи", q: "Кто из менеджеров больше всех сливал маржу в июле?" },
  { short: "Перевес УПД", q: "Сколько подарили клиентам на перевесе в УПД?" },
];

function inferTargetZoneForQuery(q) {
  const s = String(q || "").toLowerCase();
  if (/брак|бригад|лини|экструз|громов|квт|цех/.test(s)) {
    return { zone: 3, label: "↘ Влететь в Цех к Линии №3" };
  }
  if (/сибснаб|долг|просроч|дебитор|перевес|вес|фур|шлагбаум|склад|qr/.test(s)) {
    return { zone: 4, label: "↘ Влететь на Весовую и Шлагбаум" };
  }
  if (/скидк|марж|менеджер|кузнецов|заявк|прайс|втулк|шпул/.test(s)) {
    return { zone: 1, label: "↘ Влететь в Офис Админа" };
  }
  if (/ндс|укд|банк|платеж|бух|выписк/.test(s)) {
    return { zone: 2, label: "↘ Влететь в Бухгалтерию" };
  }
  return { zone: 5, label: "↘ В Кабинет Гендиректора" };
}

async function execGlobalDirectorAiQuery(q, { showPopover = true } = {}) {
  const cleanQ = String(q || "").trim();
  if (!cleanQ) return;

  const res = await askQuestion(cleanQ);
  let headline = cleanAiText(res.headline || "Проверенный SQL-ответ по базе 342 761 запись");
  let body = cleanAiText(res.answer_markdown || res.answer || res.summary || "");
  if (!body && res.intent === "client_debt" && res.metrics) {
    const m = res.metrics;
    headline = `${m.client_name} · ИНН ${m.client_inn || "—"}`;
    body = `Общая задолженность: ${fmtMoney(m.debt_rub)} · Просрочено: ${fmtMoney(m.overdue_rub)} (${fmtInt(m.max_overdue_days)} дн.)\nНеоплаченных УПД: ${fmtInt(m.unpaid_upds_cnt)} шт. · Кредитный лимит: ${fmtMoney(m.credit_limit_rub)}`;
  }

  const jump = inferTargetZoneForQuery(cleanQ);
  lastDirectorAi = {
    q: cleanQ,
    headline,
    answer: body,
    jumpZone: jump.zone,
    jumpLabel: jump.label,
  };

  if (showPopover && activeZone !== 5) {
    dockPopoverOpen = true;
    renderDirectorAiPopover();
  } else if (activeZone === 5) {
    dockPopoverOpen = false;
    renderDirectorAiPopover();
    renderZoneOverlay();
  }
}

function renderDirectorAiPopover() {
  const mount = document.getElementById("directorAiPopoverMount");
  const chipsRow = document.getElementById("aiIslandChipsRow");
  if (!mount) return;

  if (chipsRow) {
    chipsRow.style.display = aiIslandExpanded && !dockPopoverOpen ? "flex" : "none";
  }

  if (!dockPopoverOpen || !lastDirectorAi) {
    mount.innerHTML = "";
    if (stageEngine) stageEngine.trackGlassTransition(300);
    return;
  }

  const jumpZone = lastDirectorAi.jumpZone ?? 5;
  const showFlyBtn = jumpZone !== activeZone;

  mount.innerHTML = `
    <div class="director-ai-popover materialize" role="region" aria-label="Ответ ИИ-помощника Гендиректора">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px">
          <span class="ai-mini-orb" style="width:17px;height:17px"></span>
          <span class="t-micro" style="color:var(--sys-green);font-weight:650">
            ИИ Гендиректора · SQL по базе 342 761 запись · 0% галлюцинаций
          </span>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="glass-btn" id="btnPopPushTg" style="min-height:26px;padding:3px 10px;font-size:0.73rem">
            ${glyph("telegram")}
            <span>В Telegram</span>
          </button>
          <button class="glass-btn" id="btnPopCloseAi" style="min-height:26px;padding:3px 10px;font-size:0.73rem">✕</button>
        </div>
      </div>

      <div class="director-ai-popover-well">
        <div class="t-micro">Запрос: «${esc(lastDirectorAi.q)}»</div>
        <div class="t-title-md" style="margin-top:4px;font-size:1.0rem">${esc(lastDirectorAi.headline)}</div>
        <div class="t-body" style="margin-top:6px;white-space:pre-line;font-size:0.85rem;font-weight:515">${esc(lastDirectorAi.answer)}</div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
          ${DOCK_AI_CHIPS.map(
            (c) => `<button class="ai-island-chip" data-pop-ai-q="${esc(c.q)}">${esc(c.short)}</button>`
          ).join("")}
        </div>
        ${
          showFlyBtn
            ? `<button class="ai-island-send-btn" id="btnPopFlyTarget" data-pop-fly="${jumpZone}">
                 <span>${esc(lastDirectorAi.jumpLabel || "↘ Влететь в корпус")}</span>
               </button>`
            : ""
        }
      </div>
    </div>
  `;

  if (stageEngine) stageEngine.trackGlassTransition(360);

  mount.querySelector("#btnPopCloseAi").onclick = () => {
    dockPopoverOpen = false;
    renderDirectorAiPopover();
  };
  mount.querySelector("#btnPopPushTg").onclick = openTelegramModal;
  mount.querySelectorAll("[data-pop-ai-q]").forEach((b) => {
    b.onclick = (ev) => {
      if (stageEngine) stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.34, 0.88, 0.72]);
      execGlobalDirectorAiQuery(b.getAttribute("data-pop-ai-q"), { showPopover: true });
    };
  });
  const flyBtn = mount.querySelector("#btnPopFlyTarget");
  if (flyBtn) {
    flyBtn.onclick = (ev) => {
      const tz = Number(flyBtn.getAttribute("data-pop-fly"));
      dockPopoverOpen = false;
      renderDirectorAiPopover();
      navigateToZone(tz, { clientX: ev.clientX, clientY: ev.clientY });
    };
  }
}

function setAiIslandExpanded(expanded) {
  aiIslandExpanded = Boolean(expanded);
  const cap = document.getElementById("aiIslandCapsule");
  const chipsRow = document.getElementById("aiIslandChipsRow");
  const inp = document.getElementById("islandAiInput");
  if (cap) {
    cap.classList.toggle("is-expanded", aiIslandExpanded);
  }
  if (chipsRow) {
    chipsRow.style.display = aiIslandExpanded && !dockPopoverOpen ? "flex" : "none";
  }
  if (stageEngine) {
    stageEngine.trackGlassTransition(460);
  }
  if (aiIslandExpanded && inp) {
    setTimeout(() => inp.focus(), 70);
  }
}

function mountAiIslandShell() {
  const layer = document.getElementById("twinAiIslandLayer");
  if (!layer) return;

  layer.innerHTML = `
    <div id="directorAiPopoverMount"></div>

    <div id="aiIslandChipsRow" class="ai-island-chips-row" style="display:none">
      ${DOCK_AI_CHIPS.map(
        (c) => `<button type="button" class="ai-island-chip" data-island-chip-q="${esc(c.q)}">${esc(c.short)}</button>`
      ).join("")}
    </div>

    <div id="aiIslandCapsule" class="ai-island-capsule" role="button" tabindex="0" aria-label="Спросить ИИ-помощника Гендиректора">
      <div class="ai-island-collapsed-content">
        <span class="ai-mini-orb" style="width:18px;height:18px"></span>
        <span class="ai-island-label">Спросить ИИ</span>
      </div>

      <form id="islandAiForm" class="ai-island-expanded-form">
        <span class="ai-mini-orb" style="width:19px;height:19px"></span>
        <input
          id="islandAiInput"
          type="text"
          class="ai-island-input"
          placeholder="Спросите ИИ Гендиректора по базе 342 761 запись..."
          autocomplete="off"
        />
        <button type="submit" class="ai-island-send-btn">Найти →</button>
        <button type="button" id="btnCollapseIsland" class="ai-island-close-btn" title="Свернуть">✕</button>
      </form>
    </div>
  `;

  const cap = layer.querySelector("#aiIslandCapsule");
  const form = layer.querySelector("#islandAiForm");
  const inp = layer.querySelector("#islandAiInput");
  const closeBtn = layer.querySelector("#btnCollapseIsland");

  cap.addEventListener("click", (e) => {
    if (!aiIslandExpanded) {
      e.stopPropagation();
      setAiIslandExpanded(true);
    }
  });

  cap.addEventListener("keydown", (e) => {
    if (!aiIslandExpanded && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setAiIslandExpanded(true);
    }
  });

  closeBtn.onclick = (e) => {
    e.stopPropagation();
    dockPopoverOpen = false;
    renderDirectorAiPopover();
    setAiIslandExpanded(false);
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    const val = inp.value.trim();
    if (!val) {
      execGlobalDirectorAiQuery(DOCK_AI_CHIPS[0].q, { showPopover: activeZone !== 5 });
      return;
    }
    execGlobalDirectorAiQuery(val, { showPopover: activeZone !== 5 });
    inp.value = "";
  };

  layer.querySelectorAll("[data-island-chip-q]").forEach((btn) => {
    btn.onclick = (ev) => {
      ev.stopPropagation();
      if (stageEngine) stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.34, 0.88, 0.72]);
      execGlobalDirectorAiQuery(btn.getAttribute("data-island-chip-q"), { showPopover: activeZone !== 5 });
    };
  });
}

/* ==================== AR TETHER SVG HELPER ==================== */

function drawArTethers(tethers = []) {
  const svg = document.getElementById("twinArSvg");
  if (!svg) return;
  const isDay = isDaylightTheme();
  svg.innerHTML = tethers
    .map((t) => {
      const ax = (t.ax * 10).toFixed(1);
      const ay = (t.ay * 5.625).toFixed(1);
      const bx = (t.bx * 10).toFixed(1);
      const by = (t.by * 5.625).toFixed(1);
      const col = t.amber
        ? isDay ? "#d9381e" : "#ff6b4a"
        : t.emerald
          ? isDay ? "#059669" : "#34d399"
          : isDay ? "#181b20" : "#e5e7eb";
      const coreCol = isDay ? "#ffffff" : "#090a0d";
      const midY = ((Number(ay) + Number(by)) * 0.5).toFixed(1);
      return `
        <path d="M ${ax} ${ay} C ${ax} ${midY}, ${bx} ${midY}, ${bx} ${by}"
              fill="none" stroke="${col}" stroke-opacity="${isDay ? "0.22" : "0.24"}" stroke-width="2.0" />
        <path d="M ${ax} ${ay} C ${ax} ${midY}, ${bx} ${midY}, ${bx} ${by}"
              class="ar-tether-line" fill="none" stroke="${col}" stroke-opacity="${isDay ? "0.68" : "0.75"}" stroke-width="1.35" />
        <circle cx="${ax}" cy="${ay}" r="10" class="ar-anchor-pulse" fill="none" stroke="${col}" stroke-width="1.5" />
        <circle cx="${ax}" cy="${ay}" r="4.2" fill="${col}" />
        <circle cx="${ax}" cy="${ay}" r="1.8" fill="${coreCol}" />
      `;
    })
    .join("");
}

/* ==================== ZONE 0: AERIAL TERRITORY MASTERPLAN (K0) ==================== */

function renderMasterplanZone(domLayer) {
  const store = getData();
  const ov = store.overview;
  const pToday = store.today.periods.today;
  const scReal = ov.roi.scenarios.realistic;
  const totalLosses = Object.values(ov.detected_losses_v2_rub || {}).reduce((s, v) => s + (Number(v) || 0), 0);

  const cards = [
    {
      zone: 1,
      num: "1",
      title: "Офис · Кабинет Админа",
      metric: "89% заявок авто · 0,4 сек",
      sub: "WhatsApp 24 · Почта 15 · 2 перехвата ТЗ",
      bx: 17.5,
      by: 44.5,
      ax: 15.0,
      ay: 54.5,
      alert: false,
    },
    {
      zone: 2,
      num: "2",
      title: "Кабинет Бухгалтерии",
      metric: `+${fmtMln(pToday.cash_rub)} в банке`,
      sub: `Сцепка 3-х лиц: ${fmtInt(ov.full_v2.accounting.auto_matched_cnt)} · НДС 22%`,
      bx: 36.2,
      by: 31.8,
      ax: 34.8,
      ay: 39.5,
      alert: false,
    },
    {
      zone: 3,
      num: "3",
      title: "Цех Экструзии · 6 линий",
      metric: "Линия №3: брак 10,3%",
      sub: "Бригада 3 (Громов) · норма 3,4% · 0,84 кВт·ч/кг",
      bx: 54.5,
      by: 48.0,
      ax: 49.0,
      ay: 57.5,
      alert: true,
    },
    {
      zone: 4,
      num: "4",
      title: "Весовая и QR-Склад",
      metric: "Перевес +195 кг · Стоп фуры",
      sub: "Спасено +6,68 млн ₽/г · Долг СибСнаб 1,24 млн",
      bx: 83.5,
      by: 60.5,
      ax: 70.8,
      ay: 73.2,
      alert: true,
    },
    {
      zone: 5,
      num: "5",
      title: "Кабинет Директора · ИИ",
      metric: `+${fmtMln(scReal.annual_run_rate_rub)} / год`,
      sub: "SQL-интеллект · 342 761 запись · 0% галлюцинаций",
      bx: 67.5,
      by: 24.5,
      ax: 49.2,
      ay: 24.5,
      alert: false,
    },
  ];

  drawArTethers(
    cards.map((c) => ({
      ax: c.ax,
      ay: c.ay,
      bx: c.bx,
      by: c.by,
      amber: c.alert,
    }))
  );

  const SHORT_PIN_LABELS = { 1: "Админ", 2: "Бух", 3: "Цех", 4: "Весы", 5: "ИИ" };
  setMobilePinsHtml(
    cards
      .map(
        (c) => `
      <button
        class="mob-pin-btn ${c.alert ? "is-alert" : ""}"
        style="left:${c.ax}%;top:${c.ay}%"
        data-mob-fly="${c.zone}"
        aria-label="${esc(c.title)}"
      >
        <span class="mob-pin-num">${c.num}</span>
        <span class="mob-pin-lbl">${esc(SHORT_PIN_LABELS[c.zone] || c.num)}</span>
      </button>`
      )
      .join("")
  );
  const pinsMount = document.getElementById("twinMobilePins");
  if (pinsMount) {
    pinsMount.querySelectorAll("[data-mob-fly]").forEach((btn) => {
      btn.onclick = (ev) =>
        navigateToZone(Number(btn.getAttribute("data-mob-fly")), {
          clientX: ev.clientX,
          clientY: ev.clientY,
        });
    });
  }

  domLayer.innerHTML = `
    <!-- TOP-LEFT EXECUTIVE FACTORY PULSE WET-CRYSTAL SLAB -->
    <div class="wet-slab materialize" style="left:2.4%;top:3.4%;width:29.5%">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5cqw">
        <span class="cqw-micro" style="color:var(--sys-cyan)">Цифровой двойник предприятия · Автопилот поверх 1С</span>
        <span class="beacon-fly-pill">5 корпусов онлайн</span>
      </div>
      <div class="cqw-title" style="margin-top:0.25cqw">ООО «УралПолимерПак»</div>
      <div class="twin-grid-3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.45cqw;margin-top:0.55cqw">
        <div class="wet-well">
          <div class="cqw-micro">Выручка без НДС</div>
          <div class="cqw-headline tabular" style="margin-top:0.12cqw">${fmtMln(ov.meta.revenue_no_vat_rub)}</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Утечки за год</div>
          <div class="cqw-headline tabular" style="margin-top:0.12cqw;color:var(--sys-amber)">${fmtMln(totalLosses)}</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Защита ИИ</div>
          <div class="cqw-headline tabular" style="margin-top:0.12cqw;color:var(--sys-green)">+${fmtMln(scReal.annual_run_rate_rub)}</div>
        </div>
      </div>
    </div>

    <!-- 5 VOLUMETRIC WET LIQUID GLASS BUILDING BEACONS -->
    ${cards
      .map(
        (c) => `
      <button
        class="twin-beacon ${c.alert ? "is-alert" : ""}"
        style="left:${c.bx}%;top:${c.by}%"
        data-fly-zone="${c.zone}"
      >
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.45cqw">
          <div style="display:flex;align-items:center;gap:0.42cqw;min-width:0">
            <span class="beacon-num">${c.num}</span>
            <span class="cqw-headline" style="font-size:0.86cqw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.title)}</span>
          </div>
          <span class="beacon-fly-pill">Влёт ↘</span>
        </div>
        <div class="cqw-title tabular" style="margin-top:0.30cqw;font-size:1.05cqw;color:${c.alert ? "var(--sys-amber)" : c.zone === 5 ? "var(--sys-green)" : "var(--label-primary)"}">
          ${esc(c.metric)}
        </div>
        <div class="cqw-micro" style="margin-top:0.16cqw;color:var(--label-secondary)">
          ${esc(c.sub)}
        </div>
      </button>`
      )
      .join("")}
  `;

  domLayer.querySelectorAll("[data-fly-zone]").forEach((btn) => {
    btn.onclick = (ev) => {
      navigateToZone(Number(btn.getAttribute("data-fly-zone")), {
        clientX: ev.clientX,
        clientY: ev.clientY,
      });
    };
  });
}

/* ==================== ZONE 1: ADMIN INTAKE OFFICE (K1) ==================== */

function renderAdminOfficeZone(domLayer) {
  const tethers = [
    { ax: 35.5, ay: 52.0, bx: 24.0, by: 36.0, amber: false },
    { ax: 81.0, ay: 81.0, bx: 78.0, by: 54.0, emerald: true },
  ];
  drawArTethers(tethers);
  renderMobileAnchorDots(tethers);

  const ADMIN_EXCEPTIONS = [
    {
      uid: "adm-core152",
      title: "Втулка 152→76 мм · Брак ТЗ",
      sub: "ТД УралЛогистик · 120 рул. стрейча 500×23",
      btn: "Уточнить в WhatsApp",
      raw: "ТД УралЛогистик: «Срочно 120 рулонов стрейча 500мм 23мкм на втулке 152мм в ночную смену!»",
      diag: "Автомат намотки ручного/паллетного стрейча работает на шпуле Ø 76 мм (152 мм — только промышленный джамбо). ИИ заблокировал передачу в цех до автоуточнения клиенту.",
      toast: "Клиенту отправлено автоуточнение по шпуле Ø 76 мм, брак партии предотвращён",
    },
    {
      uid: "adm-dump12",
      title: "Демпинг −12% к прайсу гранулы",
      sub: "Кузнецова И. · Черновик ЗК-26-04211 (−148 тыс. ₽)",
      btn: "Выровнять прайс",
      raw: "Менеджер Кузнецова И. выставила цену по старому майскому прайсу (−12% к текущей котировке первичной гранулы ПВД/ЛПЭНП).",
      diag: "ИИ перехватил счёт до отправки клиенту: автокоррекция по матрице гранулы сохраняет +148 000 ₽ чистой маржи.",
      toast: "Счёт выровнен по актуальной матрице гранулы и передан бухгалтеру",
    },
    {
      uid: "adm-corona",
      title: "Флексопечать 6 цв. без коронации",
      sub: "АО ПищеПром · 2 200 кг плёнки 600×50 мкм",
      btn: "Включить корону 42 дин",
      raw: "АО ПищеПром: «Флексопечать 6 цветов 600мм 50мкм, 2200 кг, без коронации чтобы дешевле».",
      diag: "Без коронации поверхности (≥ 40 дин/см) краска отслоится на фасовке (100% акт ТОРГ-2). ИИ включил обязательную коронацию в техкарту.",
      toast: "Техкарта исправлена (коронация 42 дин/см), заказ передан бухгалтеру",
    },
  ];

  const PRESETS = [
    "ООО АгроПак: стрейч 500мм 23мкм, 150 рулонов, втулка 76мм, безнал",
    "УралЛогистик: стрейч 500мм 23мкм 120 рул на втулке 152мм срочно!",
    "Сань привет, это МегаПак, повтори как в прошлый раз 80 рулонов потолще",
  ];

  function buildExceptionsList() {
    const active = ADMIN_EXCEPTIONS.filter((x) => !resolvedRoomItems.has(x.uid));
    if (active.length === 0) {
      return `
        <div class="wet-well" style="text-align:center;padding:1.1cqw">
          <div class="cqw-headline" style="color:var(--sys-green)">Все перехваты Админа обработаны ✓</div>
          <div class="cqw-micro" style="margin-top:0.25cqw">Чистые заявки уходят по стеклянному мосту бухгалтеру и в 1С за 0,4 сек</div>
        </div>
      `;
    }
    return active
      .map(
        (x) => `
      <div class="wet-well" style="display:flex;flex-direction:column;gap:0.35cqw">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4cqw">
          <span class="cqw-headline" style="font-size:0.84cqw;color:var(--sys-amber)">${esc(x.title)}</span>
          <button class="wet-action-btn subtle" style="padding:0.18cqw 0.55cqw;font-size:0.65cqw" data-adm-lens="${esc(x.uid)}">Рентген ›</button>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5cqw">
          <span class="cqw-micro" style="color:var(--label-secondary)">${esc(x.sub)}</span>
          <button class="wet-action-btn amber" data-adm-resolve="${esc(x.uid)}">${esc(x.btn)}</button>
        </div>
      </div>`
      )
      .join("");
  }

  domLayer.innerHTML = `
    <!-- LEFT VOLUMETRIC WET LIQUID GLASS SLAB: INTAKE STREAM & LIVE WHATSAPP PARSER -->
    <div class="wet-slab materialize" style="left:2.4%;top:5.0%;width:31.5%;display:flex;flex-direction:column;gap:0.62cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-cyan)">Корпус 1 · Рабочее место Администратора (Соколова Е.)</div>
          <div class="cqw-title" style="margin-top:0.15cqw">ИИ-Приём заявок → Бухгалтерия</div>
        </div>
        <span class="beacon-fly-pill">0,4 сек</span>
      </div>

      <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:0.5cqw;align-items:center">
        <div class="wet-well">
          <div class="cqw-micro">Автовыгрузка в 1С</div>
          <div style="margin-top:0.22cqw;font-size:1.32cqw;font-weight:680">
            ${renderOdometerHtml(`${adminAutoOrders} заказ`, { drum: false, id: "admAutoOdo" })}
          </div>
          <div class="cqw-micro" style="color:var(--sys-green);margin-top:0.12cqw">89% потока без людей</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Входящие каналы</div>
          <div class="cqw-sub" style="margin-top:0.18cqw;color:var(--label-primary)">WhatsApp · <b>24</b></div>
          <div class="cqw-sub" style="color:var(--label-primary)">Почта и ЭДО · <b>15</b></div>
        </div>
      </div>

      <div class="wet-well" style="padding:0.35cqw 0.55cqw">
        <div class="cqw-micro" style="margin-bottom:0.15cqw">Живой поток пакетов «Чаты → ИИ-фильтр ТЗ → Бухгалтер»</div>
        <canvas id="admMiniRiver" class="twin-mini-river"></canvas>
      </div>

      <div class="wet-well" style="display:flex;flex-direction:column;gap:0.42cqw">
        <div class="cqw-micro" style="color:var(--sys-cyan)">Живой тест ИИ-парсера сырого сообщения клиента</div>
        <div style="display:flex;gap:0.38cqw">
          <input id="admLiveMsg" class="glass-input" style="flex:1;padding:0.38cqw 0.6cqw;font-size:0.74cqw" value="${esc(PRESETS[0])}" />
          <button class="wet-action-btn" id="btnAdmParse">В поток →</button>
        </div>
        <div style="display:flex;gap:0.3cqw;flex-wrap:wrap">
          <button class="ext-line-chip" data-adm-preset="0">Чистая → в 1С</button>
          <button class="ext-line-chip is-problem" data-adm-preset="1">Брак втулки 152</button>
          <button class="ext-line-chip" data-adm-preset="2">«Как в прошлый раз»</button>
        </div>
        <div id="admParseResult" class="cqw-micro" style="color:var(--label-secondary)"></div>
      </div>
    </div>

    <!-- RIGHT VOLUMETRIC WET LIQUID GLASS SLAB: INTERCEPTED EXCEPTIONS -->
    <div class="wet-slab tone-amber materialize" style="right:2.4%;top:5.0%;width:32.0%;display:flex;flex-direction:column;gap:0.55cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-amber)">Фильтр аномалий ТЗ, шпуль и прайса гранулы</div>
          <div class="cqw-title" style="margin-top:0.15cqw">Всплыли человеку (только ошибки)</div>
        </div>
        <button class="wet-action-btn emerald" id="btnFlyToAcc" title="Пролететь по мосту в Бухгалтерию">
          <span>К Бухгалтеру ↘</span>
        </button>
      </div>

      <div id="admExcList" style="display:flex;flex-direction:column;gap:0.45cqw">
        ${buildExceptionsList()}
      </div>
    </div>
  `;

  // Mini animated droplet stream canvas inside the Wet Glass slab
  const riverCv = domLayer.querySelector("#admMiniRiver");
  let rafRiver = 0;
  let burst = 0;
  if (riverCv) {
    const ctx = riverCv.getContext("2d");
    const pts = Array.from({ length: 24 }, (_, i) => ({
      u: (i / 24) % 1,
      sp: 0.0045 + (i % 4) * 0.0012,
      lane: (i % 5) - 2,
    }));
    const draw = (now) => {
      const r = riverCv.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (r.width > 10) {
        riverCv.width = Math.round(r.width * dpr);
        riverCv.height = Math.round(r.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const w = r.width;
        const h = r.height;
        const t = now * 0.001;
        burst *= 0.94;
        const isDay = isDaylightTheme();
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = isDay ? "source-over" : "lighter";
        for (let l = -2; l <= 2; l++) {
          ctx.beginPath();
          for (let s = 0; s <= 28; s++) {
            const u = s / 28;
            const pinch = 1 - 0.72 * Math.exp(-Math.pow((u - 0.52) * 4.2, 2));
            const y = h * 0.5 + l * 5.5 * pinch + Math.sin(u * 10 - t * 3.2 + l) * 6 * pinch;
            if (s === 0) ctx.moveTo(u * w, y);
            else ctx.lineTo(u * w, y);
          }
          ctx.strokeStyle =
            l === 0
              ? isDay ? "rgba(17,19,24,0.34)" : "rgba(244,245,248,0.48)"
              : isDay ? "rgba(5,150,105,0.28)" : "rgba(52,211,153,0.30)";
          ctx.lineWidth = 1.4 + burst;
          ctx.stroke();
        }
        for (const p of pts) {
          p.u = (p.u + p.sp + burst * 0.008) % 1;
          const pinch = 1 - 0.72 * Math.exp(-Math.pow((p.u - 0.52) * 4.2, 2));
          const x = p.u * w;
          const y = h * 0.5 + p.lane * 5.5 * pinch + Math.sin(p.u * 10 - t * 3.2 + p.lane) * 6 * pinch;
          ctx.fillStyle =
            p.u > 0.55
              ? isDay ? "rgba(5,150,105,0.88)" : "rgba(52,211,153,0.90)"
              : isDay ? "rgba(17,19,24,0.72)" : "rgba(244,245,248,0.88)";
          ctx.beginPath();
          ctx.arc(x, y, 2.1 + burst * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      rafRiver = requestAnimationFrame(draw);
    };
    rafRiver = requestAnimationFrame(draw);
  }

  function bindAdmExceptions() {
    domLayer.querySelectorAll("[data-adm-lens]").forEach((b) => {
      b.onclick = () => {
        const item = ADMIN_EXCEPTIONS.find((x) => x.uid === b.getAttribute("data-adm-lens"));
        if (item) {
          openForensicModal({
            pill: "Корпус 1 · ИИ-Перехват Админа",
            title: item.title,
            raw: item.raw,
            diagnosis: item.diag,
          });
        }
      };
    });
    domLayer.querySelectorAll("[data-adm-resolve]").forEach((b) => {
      b.onclick = (ev) => {
        const uid = b.getAttribute("data-adm-resolve");
        const item = ADMIN_EXCEPTIONS.find((x) => x.uid === uid);
        resolvedRoomItems.add(uid);
        adminAutoOrders += 1;
        burst = 1.6;
        stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.3, 0.92, 0.62]);
        updateOdometer(domLayer.querySelector("#admAutoOdo"), `${adminAutoOrders} заказ`);
        domLayer.querySelector("#admExcList").innerHTML = buildExceptionsList();
        bindAdmExceptions();
        if (item) {
          showToast(item.toast, {
            onUndo: () => {
              resolvedRoomItems.delete(uid);
              adminAutoOrders -= 1;
              renderZoneOverlay();
            },
          });
        }
      };
    });
  }
  bindAdmExceptions();

  domLayer.querySelectorAll("[data-adm-preset]").forEach((b) => {
    b.onclick = () => {
      domLayer.querySelector("#admLiveMsg").value = PRESETS[Number(b.getAttribute("data-adm-preset"))] || PRESETS[0];
    };
  });

  domLayer.querySelector("#btnAdmParse").onclick = async (ev) => {
    const txt = domLayer.querySelector("#admLiveMsg").value.trim();
    if (!txt) return;
    burst = 2.0;
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.36, 0.88, 1.0]);
    const parsed = await parseIntake(txt);
    const outEl = domLayer.querySelector("#admParseResult");
    const hasWarn = (parsed.warnings && parsed.warnings.length > 0) || txt.includes("152") || txt.toLowerCase().includes("прошлый");
    if (!hasWarn) {
      adminAutoOrders += 1;
      addCreatedOrder({
        client_name: parsed.client_name || "ООО АгроПак-Урал",
        sku_code: parsed.sku_code || "STR-500-23",
        width_mm: parsed.width_mm || 500,
        micron: parsed.micron || 23,
        core_mm: parsed.core_mm || 76,
        qty_rolls: parsed.qty_rolls || 150,
        qty_kg: parsed.qty_kg || 2400,
        intake_text: txt,
      });
      updateOdometer(domLayer.querySelector("#admAutoOdo"), `${adminAutoOrders} заказ`);
      outEl.innerHTML = `<span style="color:var(--sys-green)">✓ Чистое ТЗ (${esc(parsed.sku_code || "STR-500-23")}, шпуля 76 мм) → карточка создана и передана бухгалтеру за 0,4 сек!</span>`;
      showToast("Чистая заявка автоматически проведена в 1С и передана Бухгалтеру");
    } else {
      const warnText =
        (parsed.warnings && parsed.warnings[0]) ||
        (txt.includes("152")
          ? "Перехват: шпуля 152 мм не подходит под резку стрейча (норма Ø 76 мм)!"
          : "Перехват: не указана точная толщина мкм — поднят прошлый заказ клиента для уточнения.");
      outEl.innerHTML = `<span style="color:var(--sys-amber)">⚠ ${esc(warnText)}</span>`;
      showToast(warnText);
    }
  };

  domLayer.querySelector("#btnFlyToAcc").onclick = (ev) =>
    navigateToZone(2, { clientX: ev.clientX, clientY: ev.clientY });

  roomCleanup = () => cancelAnimationFrame(rafRiver);
}

/* ==================== ZONE 2: ACCOUNTING OFFICE (K2) ==================== */

function renderAccountingZone(domLayer) {
  const store = getData();
  const acc = store.overview.full_v2.accounting;
  const dq = store.overview.data_quality.issues;
  const unmatched = (store.today.payments_today || [])
    .concat(store.entities.payments || [])
    .filter((p) => p.status === "unmatched" && !isPaymentConfirmed(p.pay_id))
    .slice(0, 2);

  const tethers = [
    { ax: 41.0, ay: 30.0, bx: 29.0, by: 34.0, emerald: true },
    { ax: 71.0, ay: 33.5, bx: 73.0, by: 42.0, amber: false },
  ];
  drawArTethers(tethers);
  renderMobileAnchorDots(tethers);

  const fillPct = Math.min(92, Math.round(68 + ((accCashRub - 7110000) / 1200000) * 18));

  domLayer.innerHTML = `
    <!-- LEFT VOLUMETRIC WET LIQUID GLASS SLAB: 3D LIQUID BANK CYLINDER & 3RD-PARTY MATCHER -->
    <div class="wet-slab tone-emerald materialize" style="left:2.4%;top:5.0%;width:32.2%;display:flex;flex-direction:column;gap:0.62cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-green)">Корпус 2 · Кабинет Бухгалтерии (Белова О. / Орлова Т.)</div>
          <div class="cqw-title" style="margin-top:0.15cqw">Банк, вид оплаты и сцепка 3-х лиц</div>
        </div>
        <span class="beacon-fly-pill">${fmtInt(acc.auto_matched_cnt)} авто</span>
      </div>

      <div class="wet-well" style="display:flex;align-items:center;gap:0.85cqw">
        <div class="wet-cylinder">
          <div class="wet-cylinder-liquid" id="accCylinderFill" style="--fill-pct:${fillPct}%"></div>
        </div>
        <div style="flex:1">
          <div class="cqw-micro">Поступления сегодня (Безнал / Отсрочка / Предоплата)</div>
          <div style="font-size:1.36cqw;font-weight:680;margin-top:0.18cqw;color:var(--label-primary)">
            ${renderOdometerHtml(`+${fmtMln(accCashRub)}`, { drum: false, id: "accCashOdo" })}
          </div>
          <div class="cqw-micro" style="margin-top:0.2cqw;color:var(--label-secondary)">
            Авторазноска выписок за 3-х лиц (точность 96%) → статус «В производство»
          </div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.42cqw">
        <div class="cqw-micro" style="color:var(--sys-cyan)">Платежи от связанных юрлиц / ИП на подтверждение (1 клик → 1С):</div>
        ${
          unmatched.length > 0
            ? unmatched
                .map(
                  (p) => `
              <div class="wet-well" style="display:flex;align-items:center;justify-content:space-between;gap:0.5cqw">
                <div style="min-width:0">
                  <div class="cqw-headline" style="font-size:0.82cqw">+${fmtMoney(p.amount_rub)} · ${esc(p.payer_name)}</div>
                  <div class="cqw-micro" style="color:var(--label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                    Сцепка с ${esc(p.matched_upd_code || "УПД-03498")} (безнал / рассрочка)
                  </div>
                </div>
                <button class="wet-action-btn emerald" data-confirm-pay="${p.pay_id}" data-pay-amt="${p.amount_rub}">
                  Провести
                </button>
              </div>`
                )
                .join("")
            : `<div class="wet-well" style="text-align:center"><span class="cqw-sub" style="color:var(--sys-green)">Все выписки банка разнесены и переданы в цех ✓</span></div>`
        }
      </div>
    </div>

    <!-- RIGHT VOLUMETRIC WET LIQUID GLASS SLAB: VAT 22% (425-FZ) & UKD / TORG-2 -->
    <div class="wet-slab materialize" style="right:2.4%;top:5.0%;width:31.5%;display:flex;flex-direction:column;gap:0.58cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-cyan)">Налоговый и весовой контроль первички</div>
          <div class="cqw-title" style="margin-top:0.15cqw">НДС 22% (425-ФЗ) и УКД</div>
        </div>
        <button class="wet-action-btn" id="btnAccToProd">
          <span>В цех экструзии ↘</span>
        </button>
      </div>

      <div class="wet-well">
        <div class="cqw-micro">Защищено от ошибок УПД, НДС и недовыставленного веса</div>
        <div style="font-size:1.34cqw;font-weight:680;margin-top:0.2cqw;color:var(--sys-green)">
          ${renderOdometerHtml(`+${fmtMln(accSavedRub)}`, { drum: false, id: "accSavedOdo" })}
        </div>
      </div>

      <div class="wet-well" style="display:flex;align-items:center;justify-content:space-between;gap:0.5cqw">
        <div>
          <div class="cqw-headline" style="font-size:0.83cqw">Старые карточки НДС 20% → 22%</div>
          <div class="cqw-micro">${fmtInt(dq.clients_legacy_20pct_tax_regime)} контрагентов со старой ставкой</div>
        </div>
        <button class="wet-action-btn ${resolvedRoomItems.has("acc-vat22") ? "subtle" : "amber"}" id="btnFixVat22">
          ${resolvedRoomItems.has("acc-vat22") ? "Ставка 22% ✓" : "Обновить 22%"}
        </button>
      </div>

      <div class="wet-well" style="display:flex;align-items:center;justify-content:space-between;gap:0.5cqw">
        <div>
          <div class="cqw-headline" style="font-size:0.83cqw">Акты ТОРГ-2 без УКД (${fmtInt(acc.missing_ukd_cnt)} шт.)</div>
          <div class="cqw-micro">Возврат вычета НДС +${fmtMoney(acc.missing_ukd_vat_rub)}</div>
        </div>
        <button class="wet-action-btn ${resolvedRoomItems.has("acc-ukd") ? "subtle" : "emerald"}" id="btnGenUkd">
          ${resolvedRoomItems.has("acc-ukd") ? "В Диадоке ✓" : "Пакет УКД"}
        </button>
      </div>
    </div>
  `;

  domLayer.querySelectorAll("[data-confirm-pay]").forEach((btn) => {
    btn.onclick = (ev) => {
      const pid = Number(btn.getAttribute("data-confirm-pay"));
      const amt = Number(btn.getAttribute("data-pay-amt") || 350000);
      confirmPayment(pid);
      accCashRub += amt;
      stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.25, 0.92, 0.72]);
      showToast(`Платёж +${fmtMoney(amt)} сцеплен с УПД — заявка передана зав. производством!`);
      renderZoneOverlay();
    };
  });

  domLayer.querySelector("#btnFixVat22").onclick = (ev) => {
    if (resolvedRoomItems.has("acc-vat22")) return;
    resolvedRoomItems.add("acc-vat22");
    accSavedRub += 340000;
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [1.0, 0.76, 0.25]);
    showToast("Все устаревшие карточки контрагентов переведены на ставку НДС 22% (425-ФЗ)");
    renderZoneOverlay();
  };

  domLayer.querySelector("#btnGenUkd").onclick = (ev) => {
    if (resolvedRoomItems.has("acc-ukd")) return;
    resolvedRoomItems.add("acc-ukd");
    accSavedRub += acc.missing_ukd_vat_rub || 480000;
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.3, 0.92, 0.62]);
    showToast("Пакет корректировочных УКД сформирован и отправлен в ЭДО Диадок");
    renderZoneOverlay();
  };

  domLayer.querySelector("#btnAccToProd").onclick = (ev) =>
    navigateToZone(3, { clientX: ev.clientX, clientY: ev.clientY });
}

/* ==================== ZONE 3: EXTRUSION PRODUCTION HALL (K3) ==================== */

function renderExtrusionHallZone(domLayer) {
  const store = getData();
  const exe = store.overview.full_v2.executive;
  const prodSum = store.today.production_24h.summary;
  const line = EXTRUSION_LINES.find((l) => l.num === selectedExtLine) || EXTRUSION_LINES[2];

  drawArTethers([
    {
      ax: line.anchor.x,
      ay: line.anchor.y,
      bx: 26.0,
      by: 34.0,
      amber: !line.ok,
      emerald: line.ok,
    },
  ]);

  setMobilePinsHtml(
    EXTRUSION_LINES.map(
      (l) => `
      <button
        class="mob-pin-btn is-compact ${!l.ok ? "is-alert" : ""} ${l.num === line.num ? "is-selected" : ""}"
        style="left:${l.anchor.x}%;top:${l.anchor.y}%"
        data-mob-line="${l.num}"
        aria-label="${esc(l.name)}"
      >
        <span class="mob-pin-num">${l.num}</span>
      </button>`
    ).join("")
  );
  const pinsMount = document.getElementById("twinMobilePins");
  if (pinsMount) {
    pinsMount.querySelectorAll("[data-mob-line]").forEach((b) => {
      b.onclick = (ev) => {
        selectedExtLine = Number(b.getAttribute("data-mob-line"));
        stageEngine.triggerShockwave(
          ev.clientX,
          ev.clientY,
          selectedExtLine === 3 ? [1.0, 0.72, 0.22] : [0.32, 0.9, 0.78]
        );
        renderZoneOverlay();
      };
    });
  }

  domLayer.innerHTML = `
    <!-- LEFT VOLUMETRIC WET LIQUID GLASS AR DIAGNOSTICS FOR SELECTED EXTRUSION TOWER -->
    <div class="wet-slab ${line.ok ? "tone-emerald" : "tone-amber"} materialize" style="left:2.4%;top:4.8%;width:33.0%;display:flex;flex-direction:column;gap:0.56cqw">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4cqw">
        <div>
          <div class="cqw-micro" style="color:${line.ok ? "var(--sys-green)" : "var(--sys-amber)"}">
            Корпус 3 · Зав. производством (Алексеев С.) · Тензовесы + QR у станка
          </div>
          <div class="cqw-title" style="margin-top:0.15cqw">${esc(line.name)}</div>
        </div>
        <span class="beacon-fly-pill">${esc(line.brigade.split(" ")[0])} ${esc(line.brigade.split(" ")[1] || "")}</span>
      </div>

      <!-- 6-TOWER INTERACTIVE SELECTOR -->
      <div style="display:flex;gap:0.32cqw;flex-wrap:wrap">
        ${EXTRUSION_LINES.map(
          (l) => `
          <button
            class="ext-line-chip ${!l.ok ? "is-problem" : ""} ${l.num === line.num ? "is-selected" : ""}"
            data-pick-line="${l.num}"
          >
            ${!l.ok ? "⚠ " : ""}Линия ${l.num}
          </button>`
        ).join("")}
      </div>

      <div class="twin-grid-3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.42cqw">
        <div class="wet-well">
          <div class="cqw-micro">Брак смены</div>
          <div class="cqw-headline tabular" style="margin-top:0.14cqw;color:${line.ok ? "var(--sys-green)" : "var(--sys-amber)"}">${esc(line.scrap)}</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Энергоёмкость</div>
          <div class="cqw-headline tabular" style="margin-top:0.14cqw">${esc(line.kwh)}</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Вытяжка вала</div>
          <div class="cqw-headline tabular" style="margin-top:0.14cqw">${esc(line.kgh)}</div>
        </div>
      </div>

      <div class="wet-well">
        <div class="cqw-micro">Диагностика ИИ по датчикам станка, весам оператора и энергосчётчику</div>
        <div class="cqw-sub" style="margin-top:0.2cqw;color:var(--label-primary)">${esc(line.status)}</div>
      </div>

      <div style="display:flex;gap:0.45cqw;flex-wrap:wrap">
        <button class="wet-action-btn ${resolvedRoomItems.has("ext-audit") ? "subtle" : "amber"}" id="btnExtAudit">
          ${resolvedRoomItems.has("ext-audit") ? "Ревизия назначена ✓" : "Назначить ревизию Линии №3"}
        </button>
        <button class="wet-action-btn ${resolvedRoomItems.has("ext-cal") ? "subtle" : ""}" id="btnExtCal">
          ${resolvedRoomItems.has("ext-cal") ? "Толщина мкм в норме ✓" : "Калибровка мкм"}
        </button>
      </div>
    </div>

    <!-- TOP-RIGHT COMPACT VOLUMETRIC WET LIQUID GLASS TELEMETRY & QR ROLL BRIDGE -->
    <div class="wet-slab materialize" style="right:2.4%;top:4.8%;width:28.8%;display:flex;flex-direction:column;gap:0.52cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-cyan)">Выпуск 6 башен → QR-маркировка → Склад</div>
          <div class="cqw-title" style="margin-top:0.12cqw">Суточный баланс цеха</div>
        </div>
        <button class="wet-action-btn emerald" id="btnProdToWh">
          <span>На QR-склад ↘</span>
        </button>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.45cqw">
        <div class="wet-well">
          <div class="cqw-micro">Выпуск за 24 часа</div>
          <div class="cqw-title tabular" style="margin-top:0.15cqw;color:var(--label-primary)">${fmtTons(prodSum.output_tons)}</div>
          <div class="cqw-micro">${fmtPct(prodSum.plan_pct)} к плану</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Резерв сырья (разнотолщинность)</div>
          <div class="cqw-title tabular" style="margin-top:0.15cqw;color:var(--sys-green)">+${fmtMln(exe.giveaway_est_rub)}</div>
          <div class="cqw-micro">−${fmtTons(exe.giveaway_kg / 1000)} перерасхода</div>
        </div>
      </div>

      <div class="wet-well">
        <div class="cqw-micro">Связь «Оператор станка → Весы → Печать QR на каждый рулон»</div>
        <div class="cqw-sub" style="margin-top:0.16cqw">
          Каждый снятый с вала рулон взвешивается на тензовесах станка и получает QR-паспорт (смена, состав гранулы, вес, время) перед перевозкой на склад.
        </div>
      </div>
    </div>
  `;

  domLayer.querySelectorAll("[data-pick-line]").forEach((b) => {
    b.onclick = (ev) => {
      selectedExtLine = Number(b.getAttribute("data-pick-line"));
      stageEngine.triggerShockwave(
        ev.clientX,
        ev.clientY,
        selectedExtLine === 3 ? [1.0, 0.72, 0.22] : [0.32, 0.9, 0.78]
      );
      renderZoneOverlay();
    };
  });

  domLayer.querySelector("#btnExtAudit").onclick = (ev) => {
    if (resolvedRoomItems.has("ext-audit")) return;
    resolvedRoomItems.add("ext-audit");
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [1.0, 0.75, 0.25]);
    showToast("Задание на ревизию ночной смены Бригады 3 (Громов) и бункера вторички отправлено нач. цеха");
    renderZoneOverlay();
  };

  domLayer.querySelector("#btnExtCal").onclick = (ev) => {
    if (resolvedRoomItems.has("ext-cal")) return;
    resolvedRoomItems.add("ext-cal");
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.36, 0.88, 1.0]);
    showToast("Автокалибровка кольца обдува и толщины рукава (мкм) передана на 6 линий");
    renderZoneOverlay();
  };

  domLayer.querySelector("#btnProdToWh").onclick = (ev) =>
    navigateToZone(4, { clientX: ev.clientX, clientY: ev.clientY });
}

/* ==================== ZONE 4: WEIGHBRIDGE, BARRIER & QR-WAREHOUSE (K4) ==================== */

function renderWeighbridgeZone(domLayer) {
  const store = getData();
  const acc = store.overview.full_v2.accounting;
  const exe = store.overview.full_v2.executive;
  const prodSum = store.today.production_24h.summary;

  const tethers = [
    { ax: 28.5, ay: 74.5, bx: 23.0, by: 48.0, amber: !sibBarrierBlocked, emerald: sibBarrierBlocked },
    { ax: 56.8, ay: 42.2, bx: 74.0, by: 38.0, emerald: true },
  ];
  drawArTethers(tethers);
  renderMobileAnchorDots(tethers);

  domLayer.innerHTML = `
    <!-- LEFT VOLUMETRIC WET LIQUID GLASS AR CONSOLE: TRUCK WEIGHBRIDGE & DEBTOR BARRIER -->
    <div class="wet-slab ${sibBarrierBlocked ? "tone-emerald" : "tone-amber"} materialize" style="left:2.4%;top:4.8%;width:31.8%;display:flex;flex-direction:column;gap:0.56cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-amber)">Платформенные тензовесы и лазерный шлагбаум</div>
          <div class="cqw-title" style="margin-top:0.14cqw">Контроль отгрузки фуры</div>
        </div>
        <span class="beacon-fly-pill">${sibBarrierBlocked ? "Шлагбаум ЗАКРЫТ" : "На весах"}</span>
      </div>

      <div class="wet-well">
        <div class="cqw-micro">Сверка «Факт на тензовесах ↔ Черновик УПД в 1С»</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:0.2cqw">
          <span class="cqw-title tabular" style="color:var(--label-primary)">Перевес +195 кг</span>
          <span class="cqw-headline tabular" style="color:var(--sys-green)">+${fmtMln(acc.weight_underbill_rub)}/год</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:0.38cqw;gap:0.4cqw">
          <span class="cqw-micro">Автоперехват бесплатного отгруза полимера</span>
          <button class="wet-action-btn ${resolvedRoomItems.has("wh-upd195") ? "subtle" : "emerald"}" id="btnBill195">
            ${resolvedRoomItems.has("wh-upd195") ? "УПД доначислен ✓" : "Доначислить УПД"}
          </button>
        </div>
      </div>

      <div class="wet-well" style="display:flex;flex-direction:column;gap:0.38cqw">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span class="cqw-headline" style="font-size:0.84cqw;color:${sibBarrierBlocked ? "var(--sys-green)" : "var(--sys-amber)"}">
            Фура у шлагбаума: ООО «СибСнаб-Урал»
          </span>
          <span class="cqw-micro tabular">34 дн. просрочки</span>
        </div>
        <div class="cqw-sub">
          Просроченный долг <b>1,24 млн ₽</b> сверх кредитного лимита. ИИ удерживает шлагбаум до визы директора или оплаты.
        </div>
        <button class="wet-action-btn ${sibBarrierBlocked ? "emerald" : "amber"}" id="btnToggleBarrier">
          ${sibBarrierBlocked ? "✓ Выезд заблокирован шлагбаумом (Отменить)" : "Заблокировать шлагбаум и отгрузку в 1С"}
        </button>
      </div>
    </div>

    <!-- RIGHT VOLUMETRIC WET LIQUID GLASS AR CONSOLE: QR-ROLL SCANNING & WAREHOUSE -->
    <div class="wet-slab tone-emerald materialize" style="right:2.4%;top:4.8%;width:31.8%;display:flex;flex-direction:column;gap:0.56cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-green)">Корпус 4 · Склад готовой продукции (Фролов Д.)</div>
          <div class="cqw-title" style="margin-top:0.14cqw">Сквозной QR-паспорт рулонов</div>
        </div>
        <span class="beacon-fly-pill">${fmtInt(prodSum.warehouse_ready_rolls)} рул.</span>
      </div>

      <!-- LIVE QR ROLL PASSPORT (matching Filipp's exact production workflow!) -->
      <div class="wet-well" style="display:flex;align-items:center;gap:0.65cqw">
        <div class="twin-qr-icon-box" style="width:2.5cqw;height:2.5cqw;border-radius:0.5cqw;background:var(--btn-glass-bg);box-shadow:inset 0 0 0 0.5px var(--btn-glass-border);display:flex;align-items:center;justify-content:center;color:var(--label-primary);flex-shrink:0">
          ${glyph("qrRoll")}
        </div>
        <div style="min-width:0">
          <div class="cqw-headline" style="font-size:0.82cqw">QR #UPP-26-88412 · Статус: «Рулон на складе ✓»</div>
          <div class="cqw-micro" style="color:var(--label-secondary)">
            Стрейч 500×23 мкм · ЛПЭНП Sabic · Линия №1 (Алексеев, 07:14) · Вес станка 28,4 кг = Пик склада ✓
          </div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.45cqw">
        <div class="wet-well">
          <div class="cqw-micro">В обход тензовесов</div>
          <div class="cqw-headline tabular" style="margin-top:0.14cqw;color:var(--sys-amber)">${fmtInt(exe.manual_weight_rolls)} рул.</div>
          <div class="cqw-micro">ручной ввод веса</div>
        </div>
        <div class="wet-well">
          <div class="cqw-micro">Без пика QR-сканера</div>
          <div class="cqw-headline tabular" style="margin-top:0.14cqw;color:var(--sys-amber)">${fmtInt(exe.warehouse_missing_qr_rolls)} рул.</div>
          <div class="cqw-micro">+${fmtInt(exe.warehouse_double_qr_rolls)} двойных пиков</div>
        </div>
      </div>

      <button class="wet-action-btn ${qrManualWeightLocked ? "subtle" : ""}" id="btnLockQrGate">
        ${qrManualWeightLocked ? "✓ Ручной вес без пика QR заблокирован" : "Запретить приёмку на склад без QR-пика и весов"}
      </button>
    </div>
  `;

  domLayer.querySelector("#btnBill195").onclick = (ev) => {
    if (resolvedRoomItems.has("wh-upd195")) return;
    resolvedRoomItems.add("wh-upd195");
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.3, 0.92, 0.62]);
    showToast("УПД автоматически пересчитан по фактическому весу тензоплатформы (+195 кг)");
    renderZoneOverlay();
  };

  domLayer.querySelector("#btnToggleBarrier").onclick = (ev) => {
    sibBarrierBlocked = !sibBarrierBlocked;
    const decs = getPendingDecisions();
    if (decs[0]) {
      if (sibBarrierBlocked) resolveDecision(decs[0].id, "approved");
      else undoDecision(decs[0].id);
    }
    stageEngine.triggerShockwave(
      ev.clientX,
      ev.clientY,
      sibBarrierBlocked ? [0.3, 0.92, 0.62] : [1.0, 0.72, 0.25]
    );
    showToast(
      sibBarrierBlocked
        ? "Шлагбаум весовой заблокирован: отгрузка ООО «СибСнаб-Урал» остановлена до оплаты просрочки"
        : "Блокировка шлагбаума снята"
    );
    renderZoneOverlay();
  };

  domLayer.querySelector("#btnLockQrGate").onclick = (ev) => {
    qrManualWeightLocked = !qrManualWeightLocked;
    stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.36, 0.88, 1.0]);
    showToast(
      qrManualWeightLocked
        ? "Шлюз QR активирован: перевод статуса «На складе» возможен только после пика QR и автовеса"
        : "Ручной режим ввода веса разблокирован"
    );
    renderZoneOverlay();
  };
}

/* ==================== ZONE 5: DIRECTOR'S MEZZANINE & AI COPILOT (K5) ==================== */

function renderDirectorOfficeZone(domLayer) {
  const store = getData();
  const ov = store.overview;
  const scReal = ov.roi.scenarios.realistic;
  const baseRevMln = ov.meta.revenue_no_vat_rub / 1e6;
  const scaledSaveRub = scReal.annual_run_rate_rub * (roiTurnoverMln / baseRevMln);

  const tethers = [
    { ax: 47.8, ay: 47.5, bx: 33.5, by: 38.0, amber: false },
    { ax: 60.2, ay: 34.0, bx: 70.0, by: 36.0, emerald: true },
  ];
  drawArTethers(tethers);
  renderMobileAnchorDots(tethers);

  const PROMPTS = [
    "Сколько должна «СибСнаб-Урал» и с какого числа?",
    "Кто из менеджеров больше всех сливал маржу в июле?",
    "Какая бригада даёт больше всего брака за год?",
    "Сколько подарили клиентам на перевесе в УПД?",
  ];

  domLayer.innerHTML = `
    <!-- LEFT VOLUMETRIC WET LIQUID GLASS SLAB: IRIDESCENT AI COPILOT & SQL ENGINE -->
    <div class="wet-slab materialize" style="left:2.4%;top:4.8%;width:33.5%;display:flex;flex-direction:column;gap:0.54cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-cyan)">Корпус 5 · Рабочий стол Гендиректора (Ершов А. П.)</div>
          <div class="cqw-title" style="margin-top:0.14cqw">ИИ-Ассистент · База 342 761 запись</div>
        </div>
        <span class="beacon-fly-pill">0% галлюцинаций</span>
      </div>

      <div class="wet-well" style="padding:0.25cqw 0.5cqw">
        <canvas id="dirWaveCanvas" class="twin-wave-canvas"></canvas>
      </div>

      <div class="wet-well" id="dirAiAnswerBox" style="max-height:10.5cqw;overflow-y:auto">
        ${
          lastDirectorAi
            ? `
            <div class="cqw-micro" style="color:var(--sys-cyan)">Вопрос: «${esc(lastDirectorAi.q)}»</div>
            <div class="cqw-headline" style="margin-top:0.18cqw">${esc(lastDirectorAi.headline)}</div>
            <div class="cqw-sub" style="margin-top:0.22cqw;white-space:pre-line;color:var(--label-primary)">${esc(lastDirectorAi.answer)}</div>
          `
            : `
            <div class="cqw-headline" style="color:var(--sys-amber)">Главные точки внимания директора сейчас:</div>
            <div class="cqw-sub" style="margin-top:0.22cqw;color:var(--label-primary)">
              1. <b>Цех · Линия №3 (Громов):</b> брак 10,3% (норма 3,4%) + ночной перерасход 0,84 кВт·ч/кг.<br/>
              2. <b>Весовая · СибСнаб-Урал:</b> просрочка 1,24 млн ₽ (34 дн.), перевес +195 кг.<br/>
              3. <b>Офис · Кузнецова И.:</b> 60% несанкционированных скидок ниже прайса гранулы.
            </div>
          `
        }
      </div>

      <form id="dirAiForm" style="display:flex;gap:0.38cqw">
        <input
          id="dirAiInput"
          class="glass-input"
          style="flex:1;padding:0.42cqw 0.65cqw;font-size:0.74cqw"
          placeholder="Спросите ИИ по базе завода (выручка, скидки, брак, весы, QR)..."
        />
        <button type="submit" class="wet-action-btn">Спросить →</button>
      </form>

      <div style="display:flex;gap:0.3cqw;flex-wrap:wrap">
        ${PROMPTS.map(
          (p) => `<button class="ext-line-chip" data-dir-q="${esc(p)}">${esc(p)}</button>`
        ).join("")}
      </div>
    </div>

    <!-- RIGHT VOLUMETRIC WET LIQUID GLASS SLAB: PROFIT RESERVE DRUM, ROI SCALER & RAPID FLIGHTS -->
    <div class="wet-slab tone-emerald materialize" style="right:2.4%;top:4.8%;width:30.2%;display:flex;flex-direction:column;gap:0.56cqw">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div>
          <div class="cqw-micro" style="color:var(--sys-green)">Экономический эффект внедрения ядра</div>
          <div class="cqw-title" style="margin-top:0.14cqw">Возврат чистой прибыли</div>
        </div>
        <button class="wet-action-btn" id="btnDirPushTg">
          ${glyph("telegram")}
          <span>В Telegram</span>
        </button>
      </div>

      <div class="wet-well" style="text-align:center;padding:0.75cqw">
        <div class="cqw-micro">Дополнительная чистая прибыль предприятия за год</div>
        <div style="font-size:1.56cqw;font-weight:700;margin-top:0.22cqw;color:var(--sys-green)">
          ${renderOdometerHtml(`+${fmtMln(scaledSaveRub)}`, { drum: false, id: "dirRoiOdo" })}
        </div>
        <div class="cqw-micro" style="margin-top:0.18cqw;color:var(--label-secondary)">
          Окупаемость внедрения: <b>1,8 мес.</b> · Выявлено потерь: 75,72 млн ₽
        </div>
      </div>

      <div class="wet-well">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="cqw-micro">Масштаб оборота завода:</span>
          <span class="cqw-headline tabular" id="dirTurnLbl" style="color:var(--label-primary)">${fmtInt(roiTurnoverMln)} млн ₽ / год</span>
        </div>
        <input
          type="range"
          id="dirRoiSlider"
          min="600"
          max="4500"
          step="50"
          value="${roiTurnoverMln}"
          style="width:100%;margin-top:0.35cqw;accent-color:var(--cta-bg);cursor:pointer"
        />
      </div>

      <div style="display:flex;flex-direction:column;gap:0.36cqw">
        <div class="cqw-micro">Мгновенный пролёт камеры из кабинета к узлам утечек:</div>
        <div style="display:flex;gap:0.4cqw;flex-wrap:wrap">
          <button class="wet-action-btn amber" data-dir-jump="3">↘ К Линии №3 (Брак 10,3%)</button>
          <button class="wet-action-btn amber" data-dir-jump="4">↘ К Весовой (СибСнаб)</button>
        </div>
      </div>
    </div>
  `;

  const waveCtrl = mountAiWaveform(domLayer.querySelector("#dirWaveCanvas"));

  async function execDirectorQuery(q) {
    waveCtrl.excite();
    await execGlobalDirectorAiQuery(q, { showPopover: false });
  }

  domLayer.querySelector("#dirAiForm").onsubmit = (e) => {
    e.preventDefault();
    execDirectorQuery(domLayer.querySelector("#dirAiInput").value);
  };

  domLayer.querySelectorAll("[data-dir-q]").forEach((b) => {
    b.onclick = (ev) => {
      stageEngine.triggerShockwave(ev.clientX, ev.clientY, [0.38, 0.88, 1.0]);
      execDirectorQuery(b.getAttribute("data-dir-q"));
    };
  });

  const slider = domLayer.querySelector("#dirRoiSlider");
  slider.oninput = () => {
    roiTurnoverMln = Number(slider.value);
    domLayer.querySelector("#dirTurnLbl").textContent = `${fmtInt(roiTurnoverMln)} млн ₽ / год`;
    const nextRub = scReal.annual_run_rate_rub * (roiTurnoverMln / baseRevMln);
    updateOdometer(domLayer.querySelector("#dirRoiOdo"), `+${fmtMln(nextRub)}`);
  };

  domLayer.querySelector("#btnDirPushTg").onclick = openTelegramModal;

  domLayer.querySelectorAll("[data-dir-jump]").forEach((b) => {
    b.onclick = (ev) =>
      navigateToZone(Number(b.getAttribute("data-dir-jump")), {
        clientX: ev.clientX,
        clientY: ev.clientY,
      });
  });

  roomCleanup = () => waveCtrl.destroy();
}

/* ==================== DISPATCH OVERLAY BY ACTIVE ZONE ==================== */

function renderZoneOverlay() {
  if (roomCleanup) {
    roomCleanup();
    roomCleanup = null;
  }
  const domLayer = document.getElementById("twinDomLayer");
  if (!domLayer) return;

  if (activeZone === 0) renderMasterplanZone(domLayer);
  else if (activeZone === 1) renderAdminOfficeZone(domLayer);
  else if (activeZone === 2) renderAccountingZone(domLayer);
  else if (activeZone === 3) renderExtrusionHallZone(domLayer);
  else if (activeZone === 4) renderWeighbridgeZone(domLayer);
  else if (activeZone === 5) renderDirectorOfficeZone(domLayer);

  if (activeZone === 0) {
    document.querySelectorAll("#twinDomLayer .twin-beacon").forEach((b) => {
      const bz = Number(b.getAttribute("data-fly-zone"));
      b.classList.toggle("is-aimed", bz === aimedZone);
      b.addEventListener("pointerenter", () => updateAimedBeaconHighlight(bz));
    });
  }

  if (stageEngine) {
    stageEngine.trackGlassTransition(380);
  }
}

/* ==================== GLOBAL KEYBOARD SHORTCUTS & BOOT ==================== */

document.addEventListener("click", (e) => {
  const menu = document.getElementById("twinRoleMenu");
  if (menu && !e.target.closest("#twinRoleWrap")) {
    menu.style.display = "none";
  }
  if (aiIslandExpanded && !dockPopoverOpen && !e.target.closest("#twinAiIslandLayer")) {
    setAiIslandExpanded(false);
  }
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openSearchLens();
  } else if (e.key === "Escape") {
    const mount = document.getElementById("modalMount");
    if (mount && mount.innerHTML) {
      mount.innerHTML = "";
    } else if (dockPopoverOpen) {
      dockPopoverOpen = false;
      renderDirectorAiPopover();
    } else if (aiIslandExpanded) {
      setAiIslandExpanded(false);
    } else if (activeZone !== 0 && !isFlying) {
      navigateToZone(0);
    }
  }
});

async function bootTwin() {
  applyTheme(getTheme(), { persist: false });
  await loadAllData();
  const store = getData();
  accCashRub = (store.today && store.today.periods && store.today.periods.today.cash_rub) || 7110000;

  ensureTwinShell();
  stageEngine.setZoneInstant(0);
  renderTopBar();
  renderZoneOverlay();

  onThemeChange((nextTh) => {
    if (stageEngine) stageEngine.setTheme(nextTh);
    renderTopBar();
    renderZoneOverlay();
  });
}

bootTwin();
