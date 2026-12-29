// FactoryCore Spatial AI v6 — Root Ray-Traced WebGL2 Spatial Controller
// Единая 16:9 WebGL2 + DOM сцена с бесшовными GPU-переходами между:
// - 2-узловым входом (plate_portal.jpg)
// - Узлом 1: Поток 1А (plate_flow1a.jpg)
// - Узлом 2: Концепт Г-Pro 3 (plate_gpro3.jpg)
// - Узлом 2: Чистый экран ИИ-Ассистента (plate_ai_solo.jpg)

import {
  loadAllData,
  getData,
  resetDemoDay,
  getTgConfig,
  saveTgConfig,
  sendTgDigest,
} from "./data.js";
import { fmtMoney, fmtInt, esc } from "./format.js";
import { glyph } from "./icons.js?v=12";
import { mountAmbientSpatialBackdrop } from "./visuals.js?v=17";
import { mountRaytracedWebGLStage } from "./webgl_stage.js?v=17";
import { mountStageFxOverlay } from "./stage_fx.js?v=17";
import { renderNodePipeline } from "./node_pipeline.js?v=17";
import { renderNodeCopilot } from "./node_copilot.js?v=17";
import { mountOpticalLiquidGlass } from "./optical_lens.js?v=17";
import {
  getTheme,
  applyTheme,
  onThemeChange,
  renderThemeSegmentHtml,
  bindThemeSegmentEvents,
} from "./theme.js?v=17";

const PLATE_BANKS = {
  daylight: {
    portal: "./assets/daylight/plate_portal.jpg?v=16",
    flow1a: "./assets/daylight/plate_flow1a.jpg?v=16",
    gpro3: "./assets/daylight/plate_gpro3.jpg?v=16",
    ai_solo: "./assets/daylight/plate_ai_solo.jpg?v=16",
  },
  obsidian: {
    portal: "./assets/obsidian/plate_portal.jpg?v=16",
    flow1a: "./assets/obsidian/plate_flow1a.jpg?v=16",
    gpro3: "./assets/obsidian/plate_gpro3.jpg?v=16",
    ai_solo: "./assets/obsidian/plate_ai_solo.jpg?v=16",
  },
};

const SPATIAL_ROLES = [
  {
    id: "admin",
    node: "pipeline",
    title: "Администратор приёма заявок",
    shortTitle: "Админ",
    person: "Соколова Е.",
    glyph: "rollCore",
    hint: "WhatsApp / Почта → ИИ-фильтр ТЗ, шпули и прайса",
  },
  {
    id: "accountant",
    node: "pipeline",
    title: "Бухгалтер первички и банка",
    shortTitle: "Бухгалтер",
    person: "Белова О.",
    glyph: "bankVat",
    hint: "Автосцепка 3-х лиц · НДС 22% · Тензовесы → 1С",
  },
  {
    id: "director",
    node: "copilot",
    title: "Генеральный директор",
    shortTitle: "Гендиректор",
    person: "Ершов А. П.",
    glyph: "granuleMargin",
    hint: "Маржа · Стакан банка · Весы и Стоп-лист · Радар цеха",
  },
  {
    id: "sales",
    node: "copilot",
    title: "Руководитель отдела продаж",
    shortTitle: "РОП",
    person: "Морозова А.",
    glyph: "granuleMargin",
    hint: "Защита прайса гранулы · Горящие чаты · Дубли ИНН",
  },
  {
    id: "chief_accountant",
    node: "copilot",
    title: "Главный бухгалтер",
    shortTitle: "Главбух",
    person: "Орлова Т.",
    glyph: "bankVat",
    hint: "Вычеты НДС по УКД · Ставка 22% · Весовой баланс",
  },
  {
    id: "production",
    node: "copilot",
    title: "Начальник производства",
    shortTitle: "Нач. цеха",
    person: "Алексеев С.",
    glyph: "extruder",
    hint: "6 линий экструзии · Брак Бригады 3 (10,3%) · кВт·ч/кг",
  },
  {
    id: "warehouse",
    node: "copilot",
    title: "Начальник склада",
    shortTitle: "Нач. склада",
    person: "Фролов Д.",
    glyph: "qrRoll",
    hint: "Блок ручного веса · Шлюз QR-рулонов · Влажность шпуль",
  },
];

const LS_SESSION = "fc_spatial_session_v4";

let currentSession = readSession();
let copilotScreenMode = "blocks";
let activeCleanup = null;
let webglStage = null;
let stageFx = null;

function readSession() {
  try {
    const raw = localStorage.getItem(LS_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return SPATIAL_ROLES.find((r) => r.id === parsed.roleId) || null;
  } catch (_) {
    return null;
  }
}

function saveSession(roleId) {
  const role = SPATIAL_ROLES.find((r) => r.id === roleId) || SPATIAL_ROLES[2];
  currentSession = role;
  copilotScreenMode = "blocks";
  try {
    localStorage.setItem(LS_SESSION, JSON.stringify({ roleId: role.id }));
  } catch (_) {}
  return role;
}

function logoutSession() {
  currentSession = null;
  try {
    localStorage.removeItem(LS_SESSION);
  } catch (_) {}
}

/* ==================== TOAST & MODALS ==================== */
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
  }, 5000);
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
          <div class="t-micro">Исходные данные (1С / WhatsApp / Весы)</div>
          <div class="t-body" style="margin-top:4px;color:var(--label-secondary)">${esc(raw)}</div>
        </div>
        <div class="ai-metric-pill" style="border-left:2px solid var(--sys-cyan)">
          <div class="t-micro">Заключение ИИ-ядра</div>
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
            placeholder="Пробить клиента, ИНН или сумму платежа (понимает раскладку cb,cyf, → СибСнаб)..."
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

    const html =
      payHits
        .map(
          (p) => `
        <div class="search-hit-item">
          <div>
            <div style="font-weight:600">Платёж +${fmtMoney(p.amount_rub)} · ${esc(p.payer_name)}</div>
            <div class="t-micro">${esc(p.matched_upd_code || "Автосверка")} · ${esc(p.match_reason_ru || "Банк сегодня")}</div>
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
            <div class="t-micro">ИНН ${esc(c.inn || "—")} · Оборот ${fmtMoney(c.annual_revenue_rub || 0)}</div>
          </div>
          <span class="exc-pill ${c.overdue_rub > 0 ? "tone-critical" : "tone-ok"}">
            ${c.overdue_rub > 0 ? `Долг ${fmtMoney(c.overdue_rub)}` : "В лимите"}
          </span>
        </div>`
        )
        .join("");

    hitsEl.innerHTML = html || `<div class="t-caption" style="padding:14px;text-align:center">Совпадений не найдено</div>`;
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

function openTelegramModal() {
  const mount = document.getElementById("modalMount");
  const cfg = getTgConfig();
  const store = getData();
  const p = store.today.periods.today;
  const roleKey =
    currentSession && currentSession.id === "chief_accountant"
      ? "accountant"
      : (currentSession && currentSession.id) || "director";

  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <div class="t-micro">Прямая отправка на телефон руководителя</div>
            <h2 class="t-title-md">Telegram-мост ИИ-Ассистента</h2>
          </div>
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>

        <div class="ai-metric-pill">
          <div class="t-micro">Предпросмотр сводки (${esc(currentSession ? currentSession.title : "Гендиректор")})</div>
          <div class="t-body" style="margin-top:5px;white-space:pre-line;color:var(--label-secondary)">ООО «УралПолимерПак» · ИИ-Автопилот
• Касса сегодня: +${fmtMoney(p.cash_rub)} (${fmtInt(p.cash_count)} плат.)
• Поток заявок в 1С: 89% без людей (0,4 сек)
• Защищённый резерв прибыли: +${fmtMoney(store.overview.roi.scenarios.realistic.annual_run_rate_rub)} / год</div>
        </div>

        <div class="tg-input-grid">
          <input type="password" id="tgTokenIn" class="glass-input" placeholder="Токен @BotFather (123456:AAF...)" value="${esc(cfg.bot_token || "")}" />
          <input type="text" id="tgChatIn" class="glass-input" placeholder="Ваш Chat ID" value="${esc(cfg.chat_id || "")}" />
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="t-caption" id="tgModalStatus">Подключите токен для отправки реального пуша</span>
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
    statusEl.textContent = "Настройки сохранены";
    showToast("Telegram-мост сохранён");
  };

  mount.querySelector("#btnPushTgNow").onclick = async () => {
    const token = mount.querySelector("#tgTokenIn").value;
    const chat = mount.querySelector("#tgChatIn").value;
    await saveTgConfig({ bot_token: token, chat_id: chat });
    statusEl.textContent = "Отправка через Telegram Bot API...";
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

/* ==================== PERSISTENT SHELL & RAY-TRACED STAGE MOUNT ==================== */
function ensureShellMounted() {
  const appEl = document.getElementById("app");
  if (appEl.querySelector("#rtStageFrame")) return;

  appEl.innerHTML = `
    <header id="topChromeSlot" class="top-chrome-bar"></header>

    <main class="rt-stage-slot">
      <div id="rtStageFrame" class="rt-stage-frame">
        <div id="rtVisualViewport" class="rt-visual-viewport">
          <canvas id="rtWebglCanvas" class="rt-webgl-canvas"></canvas>
          <canvas id="rtFxCanvas" class="rt-fx-canvas" aria-hidden="true"></canvas>
        </div>
        <div id="rtDomLayer" class="rt-dom-layer"></div>
      </div>
    </main>

    <div id="bottomDockSlot" style="width:100%;display:flex;justify-content:center"></div>
  `;

  webglStage = mountRaytracedWebGLStage(appEl.querySelector("#rtWebglCanvas"), PLATE_BANKS, getTheme());
  stageFx = mountStageFxOverlay(appEl.querySelector("#rtFxCanvas"));

  const updateMobSlabSpecular = (e) => {
    document.querySelectorAll(".c1-mob-slab").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        el.style.setProperty("--mx", `${Math.round(e.clientX - r.left)}px`);
        el.style.setProperty("--my", `${Math.round(e.clientY - r.top)}px`);
      }
    });
  };
  window.addEventListener("pointermove", updateMobSlabSpecular, { passive: true });
  window.addEventListener("pointerdown", updateMobSlabSpecular, { passive: true });
}

/* ==================== 2-NODE LOGIN PORTAL ON RAY-TRACED 3D CRYSTAL PLATE ==================== */
function renderPortalOnPlate(topSlot, domLayer, bottomDockSlot, stageFrameEl) {
  webglStage.setScene("portal", 0);
  stageFx.setMode(0);
  stageFrameEl.classList.add("no-bottom-dock", "is-portal-view");
  bottomDockSlot.innerHTML = "";

  const flowRoles = SPATIAL_ROLES.filter((r) => r.node === "pipeline");
  const aiRoles = SPATIAL_ROLES.filter((r) => r.node === "copilot");

  topSlot.innerHTML = `
    <div class="brand-cluster">
      <div class="brand-orb"></div>
      <div class="brand-title">FactoryCore Spatial AI · ООО «УралПолимерПак»</div>
      <span class="live-pulse-badge">
        <span class="pulse-dot"></span>
        Анти-CRM автопилот поверх 1С, банка и весов
      </span>
    </div>
    <div class="ornament-actions">
      ${renderThemeSegmentHtml()}
      <a class="glass-btn" href="./twin.html" style="text-decoration:none">
        <span>Концепт 2: 3D-Завод ↗</span>
      </a>
      <button class="glass-btn glass-btn-primary" id="btnPortalSoloAi">
        ${glyph("aiSpark")}
        <span>Чистый экран ИИ · +39,55 млн ₽</span>
      </button>
    </div>
  `;

  domLayer.innerHTML = `
    <!-- LEFT RAY-TRACED 3D CRYSTAL SLAB: NODE 1 -->
    <div class="rt-pin c1-mob-slab materialize" style="left:12.6%;top:25.4%;width:31.4%;height:37.4%;display:flex;flex-direction:column;justify-content:space-between">
      <div>
        <div class="cqw-micro" style="color:var(--sys-cyan)">Узел 1 · Автоматизация операционки</div>
        <div class="cqw-title" style="margin-top:0.25cqw">Живой Поток «Клиент → Админ → Бухгалтер → 1С»</div>
        <div class="cqw-sub" style="margin-top:0.35cqw">
          ИИ сам принимает заявки из чатов, сверяет ТЗ, шпулю, прайс, НДС 22% и банк — человеку всплывают только перехваченные ошибки.
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.55cqw">
        ${flowRoles
          .map(
            (r) => `
          <button class="rt-role-row" data-enter-role="${esc(r.id)}">
            <div style="display:flex;align-items:center;gap:0.55cqw">
              <span class="rt-glyph" style="color:var(--sys-cyan)">${glyph(r.glyph)}</span>
              <div>
                <div class="cqw-headline" style="font-size:0.86cqw">${esc(r.title)} · ${esc(r.person)}</div>
                <div class="cqw-micro">${esc(r.hint)}</div>
              </div>
            </div>
            <span class="cqw-sub">→</span>
          </button>`
          )
          .join("")}
      </div>
    </div>

    <!-- RIGHT RAY-TRACED 3D CRYSTAL SLAB: NODE 2 -->
    <div class="rt-pin c1-mob-slab tone-amber materialize" style="left:56.0%;top:25.4%;width:31.4%;height:37.4%;display:flex;flex-direction:column;justify-content:space-between">
      <div>
        <div class="cqw-micro" style="color:var(--sys-amber)">Узел 2 · Персональный пульт по должности</div>
        <div class="cqw-title" style="margin-top:0.25cqw">ИИ-Ассистент руководителя</div>
        <div class="cqw-sub" style="margin-top:0.35cqw">
          Объёмные хрустальные приборы вашего отдела, прямой SQL-диалог с базой из 342 761 записей и отправка в Telegram.
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.36cqw">
        ${aiRoles
          .map(
            (r) => `
          <button class="rt-role-row" style="padding:0.34cqw 0.65cqw" data-enter-role="${esc(r.id)}">
            <div style="display:flex;align-items:center;gap:0.5cqw">
              <span class="rt-glyph" style="color:var(--sys-amber)">${glyph(r.glyph)}</span>
              <div>
                <div class="cqw-headline" style="font-size:0.81cqw">${esc(r.title)} · ${esc(r.person)}</div>
              </div>
            </div>
            <span class="cqw-sub">→</span>
          </button>`
          )
          .join("")}
      </div>
    </div>

    <!-- BOTTOM RAY-TRACED 3D CRYSTAL AUTH BAR (x: 30.8%..69.2%, y: 78.6%..86.0%) -->
    <form id="portalAuthForm" class="rt-pin rt-trough-form c1-mob-slab c1-mob-trough" style="left:31.0%;top:78.8%;width:38.0%;height:7.0%">
      <input
        type="email"
        class="rt-trough-input"
        value="a.ershov@uralpolimerpak.ru"
        aria-label="Корпоративная почта"
      />
      <button type="submit" class="rt-lens-tag rt-cta-tag" style="padding:0.42cqw 1.0cqw;font-size:0.76cqw">
        Войти →
      </button>
    </form>
  `;

  bindThemeSegmentEvents(topSlot);

  topSlot.querySelector("#btnPortalSoloAi").onclick = () => {
    saveSession("director");
    copilotScreenMode = "ai_solo";
    renderApp({ initialViewMode: "ai_solo" });
  };

  domLayer.querySelectorAll("[data-enter-role]").forEach((btn) => {
    btn.onclick = (ev) => {
      webglStage.triggerShockwave(ev.clientX, ev.clientY, [0.38, 0.86, 1.0]);
      saveSession(btn.getAttribute("data-enter-role"));
      renderApp();
    };
  });

  domLayer.querySelector("#portalAuthForm").onsubmit = (e) => {
    e.preventDefault();
    saveSession("director");
    renderApp();
  };
}

/* ==================== RENDER ACTIVE SPATIAL WORKSPACE ==================== */
function renderApp(extraOpts = {}) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  ensureShellMounted();
  if (window.innerWidth <= 920) {
    const slot = document.querySelector(".rt-stage-slot");
    if (slot) slot.scrollTop = 0;
  }

  const topSlot = document.getElementById("topChromeSlot");
  const stageFrameEl = document.getElementById("rtStageFrame");
  const domLayer = document.getElementById("rtDomLayer");
  const bottomDockSlot = document.getElementById("bottomDockSlot");

  if (!currentSession) {
    renderPortalOnPlate(topSlot, domLayer, bottomDockSlot, stageFrameEl);
    return;
  }

  const isPipeline = currentSession.node === "pipeline";
  if (extraOpts.initialViewMode) {
    copilotScreenMode = extraOpts.initialViewMode;
  }
  stageFrameEl.classList.remove("no-bottom-dock", "is-portal-view");

  topSlot.innerHTML = `
    <div class="brand-cluster">
      <div class="brand-orb"></div>
      <div class="brand-title">УралПолимерПак · Spatial AI</div>
      <span class="live-pulse-badge">
        <span class="pulse-dot"></span>
        ${isPipeline ? "Узел 1 · Живой поток 1С" : `Узел 2 · ${esc(currentSession.title)}`}
      </span>
    </div>

    <div class="ornament-actions">
      ${renderThemeSegmentHtml()}
      <a class="glass-btn" href="./twin.html" style="text-decoration:none">
        <span>Концепт 2: 3D-Завод ↗</span>
      </a>
      <div class="role-menu-wrap" id="roleMenuWrap">
        <button class="glass-btn" id="btnRoleDropdown" aria-haspopup="listbox" aria-expanded="false">
          <span>${esc(currentSession.shortTitle)} · ${esc(currentSession.person)}</span>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="role-popover-menu materialize" id="rolePopoverMenu" style="display:none" role="listbox">
          <div class="role-popover-group">Узел 1 — Живой поток Админ + Бухгалтер</div>
          ${SPATIAL_ROLES.filter((r) => r.node === "pipeline")
            .map(
              (r) => `
            <button class="role-popover-item ${r.id === currentSession.id ? "is-current" : ""}" data-pick-role="${esc(r.id)}">
              <span>${esc(r.shortTitle)} · ${esc(r.person)}</span>
              ${r.id === currentSession.id ? "<span>✓</span>" : ""}
            </button>`
            )
            .join("")}
          <div class="role-popover-group" style="margin-top:4px">Узел 2 — ИИ-Ассистент руководителя</div>
          ${SPATIAL_ROLES.filter((r) => r.node === "copilot")
            .map(
              (r) => `
            <button class="role-popover-item ${r.id === currentSession.id ? "is-current" : ""}" data-pick-role="${esc(r.id)}">
              <span>${esc(r.title)} · ${esc(r.person)}</span>
              ${r.id === currentSession.id ? "<span>✓</span>" : ""}
            </button>`
            )
            .join("")}
        </div>
      </div>

      ${
        !isPipeline
          ? `<button class="glass-btn" id="btnHeaderAiToggle">
              ${glyph("aiSpark")}
              <span id="headerAiToggleLabel">${copilotScreenMode === "ai_solo" ? "4 блока" : "ИИ-Экран"}</span>
            </button>`
          : ""
      }

      <button class="glass-btn" id="btnOpenSearch" title="Мгновенный поиск (Ctrl+K)">⌘K</button>
      <button class="glass-btn" id="btnOpenTg">
        ${glyph("telegram")}
        <span class="hide-xs-label">Telegram</span>
      </button>
      <button class="glass-btn" id="btnResetDemo">Сброс</button>
      <button class="glass-btn" id="btnLogout">Выйти</button>
    </div>
  `;

  bindThemeSegmentEvents(topSlot);
  const btnRoleDrop = topSlot.querySelector("#btnRoleDropdown");
  const rolePop = topSlot.querySelector("#rolePopoverMenu");
  btnRoleDrop.onclick = (e) => {
    e.stopPropagation();
    const open = rolePop.style.display !== "none";
    rolePop.style.display = open ? "none" : "flex";
    btnRoleDrop.setAttribute("aria-expanded", String(!open));
  };

  rolePop.querySelectorAll("[data-pick-role]").forEach((item) => {
    item.onclick = () => {
      saveSession(item.getAttribute("data-pick-role"));
      renderApp();
    };
  });

  const closeRoleMenu = (e) => {
    if (rolePop && !e.target.closest("#roleMenuWrap")) {
      rolePop.style.display = "none";
    }
  };
  document.addEventListener("click", closeRoleMenu);

  const btnHeaderAi = topSlot.querySelector("#btnHeaderAiToggle");
  if (btnHeaderAi) {
    btnHeaderAi.onclick = () => {
      copilotScreenMode = copilotScreenMode === "ai_solo" ? "blocks" : "ai_solo";
      renderApp({ initialViewMode: copilotScreenMode });
    };
  }

  topSlot.querySelector("#btnOpenSearch").onclick = openSearchLens;
  topSlot.querySelector("#btnOpenTg").onclick = openTelegramModal;
  topSlot.querySelector("#btnResetDemo").onclick = () => {
    resetDemoDay();
    showToast("Демо-день и перехваты сброшены");
    renderApp();
  };
  topSlot.querySelector("#btnLogout").onclick = () => {
    logoutSession();
    renderApp();
  };

  const ctx = {
    session: currentSession,
    showToast,
    openTelegramModal,
    openForensicModal,
    webglStage,
    stageFx,
    initialViewMode: copilotScreenMode,
    onScreenModeChange(nextMode) {
      copilotScreenMode = nextMode;
      const lbl = topSlot.querySelector("#headerAiToggleLabel");
      if (lbl) lbl.textContent = nextMode === "ai_solo" ? "4 блока" : "ИИ-Экран";
    },
  };

  const nodeCleanup = isPipeline
    ? renderNodePipeline(domLayer, bottomDockSlot, ctx)
    : renderNodeCopilot(domLayer, bottomDockSlot, stageFrameEl, ctx);

  activeCleanup = () => {
    document.removeEventListener("click", closeRoleMenu);
    if (nodeCleanup) nodeCleanup();
  };
}

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (currentSession) openSearchLens();
  } else if (e.key === "Escape") {
    const mount = document.getElementById("modalMount");
    if (mount && mount.innerHTML) mount.innerHTML = "";
  }
});

async function boot() {
  applyTheme(getTheme(), { persist: false });
  mountOpticalLiquidGlass();
  mountAmbientSpatialBackdrop(document.getElementById("ambientStageCanvas"));
  await loadAllData();
  renderApp();
  onThemeChange((nextTh) => {
    if (webglStage) webglStage.setTheme(nextTh);
    renderApp();
  });
}

boot();
