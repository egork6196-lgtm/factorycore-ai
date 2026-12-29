// FactoryCore Spatial AI v5 — Root Spatial Controller
// Строго 2 узла в зависимости от роли логина:
// - Узел 1 (Администратор / Бухгалтер): Поток 1А — живой чуть хаотичный поток жидкости, собирающийся на 3 хрустальных блоках
// - Узел 2 (Гендиректор / РОП / Главбух / Начпроизводства / Начсклада): Концепт Г-Pro 3 + чистый экран ИИ-Ассистента
// Оба узла работают поверх пассивно-анимированного + реагирующего на мышь тёмно-графитового фона с деликатной пром-символикой.

import {
  loadAllData,
  getData,
  resetDemoDay,
  getTgConfig,
  saveTgConfig,
  sendTgDigest,
} from "./data.js";
import { fmtMoney, fmtInt, esc } from "./format.js";
import { glyph } from "./icons.js?v=10";
import { mountAmbientSpatialBackdrop } from "./visuals.js?v=10";
import { renderNodePipeline } from "./node_pipeline.js?v=10";
import { renderNodeCopilot } from "./node_copilot.js?v=10";

const SPATIAL_ROLES = [
  {
    id: "admin",
    node: "pipeline",
    title: "Администратор приёма заявок",
    shortTitle: "Админ",
    person: "Соколова Е.",
    firstMiddle: "Елена",
    initials: "ЕС",
    glyph: "rollCore",
    hint: "WhatsApp / Почта → ИИ-фильтр ТЗ, шпули и прайса → Бухгалтер",
  },
  {
    id: "accountant",
    node: "pipeline",
    title: "Бухгалтер первички и банка",
    shortTitle: "Бухгалтер",
    person: "Белова О.",
    firstMiddle: "Ольга",
    initials: "ОБ",
    glyph: "bankVat",
    hint: "Автосцепка 3-х лиц · НДС 22% (425-ФЗ) · Тензовесы → 1С",
  },
  {
    id: "director",
    node: "copilot",
    title: "Генеральный директор",
    shortTitle: "Гендиректор",
    person: "Ершов А. П.",
    firstMiddle: "Андрей Павлович",
    initials: "АЕ",
    glyph: "granuleMargin",
    hint: "Маржа и демпинг · Стакан банка · Весы и Стоп-лист · Радар цеха",
  },
  {
    id: "sales",
    node: "copilot",
    title: "Руководитель отдела продаж",
    shortTitle: "РОП",
    person: "Морозова А.",
    firstMiddle: "Анна",
    initials: "АМ",
    glyph: "granuleMargin",
    hint: "Защита прайса гранулы · Горящие чаты >45 мин · Дубли ИНН",
  },
  {
    id: "chief_accountant",
    node: "copilot",
    title: "Главный бухгалтер",
    shortTitle: "Главбух",
    person: "Орлова Т.",
    firstMiddle: "Татьяна",
    initials: "ТО",
    glyph: "bankVat",
    hint: "Вычеты НДС по УКД · Контроль 22% · Весовой баланс УПД",
  },
  {
    id: "production",
    node: "copilot",
    title: "Начальник производства",
    shortTitle: "Нач. цеха",
    person: "Алексеев С.",
    firstMiddle: "Сергей",
    initials: "СА",
    glyph: "extruder",
    hint: "6 линий экструзии · Брак Бригады 3 (10,3%) · Ночной кВт·ч/кг",
  },
  {
    id: "warehouse",
    node: "copilot",
    title: "Начальник склада",
    shortTitle: "Нач. склада",
    person: "Фролов Д.",
    firstMiddle: "Дмитрий",
    initials: "ДФ",
    glyph: "qrRoll",
    hint: "Блокировка ручного веса · Шлюз QR-рулонов · Влажность шпуль",
  },
];

const LS_V5_SESSION = "fc_spatial_session_v4";

let activeCleanup = null;
let currentSession = readSession();
let copilotScreenMode = "blocks";

function readSession() {
  try {
    const raw = localStorage.getItem(LS_V5_SESSION);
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
    localStorage.setItem(LS_V5_SESSION, JSON.stringify({ roleId: role.id }));
  } catch (_) {}
  return role;
}

function logoutSession() {
  currentSession = null;
  try {
    localStorage.removeItem(LS_V5_SESSION);
  } catch (_) {}
}

/* ==================== CURSOR SPECULAR CATCHLIGHT ON EVERY 3D CRYSTAL SLAB ==================== */
document.addEventListener(
  "pointermove",
  (e) => {
    const slab = e.target.closest(".crystal-slab");
    if (!slab) return;
    const r = slab.getBoundingClientRect();
    slab.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(0)}px`);
    slab.style.setProperty("--my", `${(e.clientY - r.top).toFixed(0)}px`);
  },
  { passive: true }
);

/* ==================== FLOATING GLASS TOAST WITH 5s UNDO ==================== */
function showToast(message, { onUndo } = {}) {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = "glass-toast materialize";
  el.innerHTML = `
    <span>${esc(message)}</span>
    ${onUndo ? `<button class="glass-btn glass-btn-primary" style="padding:4px 11px;min-height:26px;font-size:0.75rem">Отменить</button>` : ""}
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
      setTimeout(() => el.remove(), 260);
    }
  }, 5000);
}

/* ==================== OPTICAL FORENSIC / X-RAY LENS MODAL ==================== */
function openForensicModal({ pill, title, raw, diagnosis }) {
  const mount = document.getElementById("modalMount");
  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <span class="exc-pill tone-warning">${esc(pill)}</span>
            <h2 class="t-title-md" style="margin-top:8px">${esc(title)}</h2>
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

/* ==================== OPTICAL ⌘K INSTANT LOOKUP LENS ==================== */
const EN_TO_RU_MAP = {
  q: "й", w: "ц", e: "у", r: "к", t: "е", y: "н", u: "г", i: "ш", o: "щ", p: "з", "[": "х", "]": "ъ",
  a: "ф", s: "ы", d: "в", f: "а", g: "п", h: "р", j: "о", k: "л", l: "д", ";": "ж", "'": "э",
  z: "я", x: "ч", c: "с", v: "м", b: "и", n: "т", m: "ь", ",": "б", ".": "ю",
};

function normalizeQuery(q) {
  const raw = String(q || "").toLowerCase().trim();
  const swapped = raw.split("").map((c) => EN_TO_RU_MAP[c] || c).join("");
  const clean = (s) => s.replace(/ё/g, "е").replace(/[«»"'\-\s]+/g, "");
  return { cleanRaw: clean(raw), cleanSwap: clean(swapped) };
}

function openSearchLens() {
  const mount = document.getElementById("modalMount");
  const store = getData();
  const clients = (store.entities && store.entities.clients) || [];
  const payments = (store.today && store.today.payments_today) || [];

  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal-lens materialize" role="dialog" aria-label="Быстрый поиск">
        <div style="display:flex;align-items:center;gap:10px">
          <input
            type="text"
            id="lensSearchInput"
            class="glass-input"
            style="flex:1;padding:11px 16px"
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
    const { cleanRaw, cleanSwap } = normalizeQuery(q);
    const digits = String(q || "").replace(/\s+/g, "");

    let matchedClients = clients;
    if (cleanRaw) {
      matchedClients = clients
        .filter((c) => {
          const hay = `${c.name} ${c.inn || ""}`.toLowerCase().replace(/ё/g, "е").replace(/[«»"'\-\s]+/g, "");
          return hay.includes(cleanRaw) || hay.includes(cleanSwap);
        })
        .sort((a, b) => (b.overdue_rub || 0) - (a.overdue_rub || 0));
    } else {
      matchedClients = [...clients].sort((a, b) => (b.overdue_rub || 0) - (a.overdue_rub || 0));
    }

    const payHits =
      digits.length >= 3
        ? payments.filter((p) => String(Math.round(p.amount_rub)).includes(digits)).slice(0, 3)
        : [];

    const clientHtml = matchedClients
      .slice(0, 6)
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

    const payHtml = payHits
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
      .join("");

    hitsEl.innerHTML =
      payHtml + clientHtml ||
      `<div class="t-caption" style="padding:14px;text-align:center">Совпадений не найдено</div>`;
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

/* ==================== LIVE TELEGRAM BRIDGE MODAL ==================== */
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
          <div class="slab-title-wrap">
            <span class="glyph-chip tone-cyan">${glyph("telegram")}</span>
            <div>
              <div class="t-micro">Прямая связка с телефоном руководителя</div>
              <h2 class="t-title-md">Telegram-мост ИИ-Ассистента</h2>
            </div>
          </div>
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>

        <div class="ai-metric-pill">
          <div class="t-micro">Предпросмотр сводки (${esc(currentSession ? currentSession.title : "Гендиректор")})</div>
          <div class="t-body" style="margin-top:6px;white-space:pre-line;color:var(--label-secondary)">ООО «УралПолимерПак» · ИИ-Автопилот
• Касса сегодня: +${fmtMoney(p.cash_rub)} (${fmtInt(p.cash_count)} плат.)
• Поток заявок в 1С: 89% без людей (0,4 сек)
• Защищённый резерв прибыли: +${fmtMoney(store.overview.roi.scenarios.realistic.annual_run_rate_rub)} / год</div>
        </div>

        <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:10px">
          <input type="password" id="tgTokenIn" class="glass-input" placeholder="Токен @BotFather (123456:AAF...)" value="${esc(cfg.bot_token || "")}" />
          <input type="text" id="tgChatIn" class="glass-input" placeholder="Ваш Chat ID" value="${esc(cfg.chat_id || "")}" />
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="t-caption" id="tgModalStatus">Подключите токен для отправки реального пуша в Telegram</span>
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
    statusEl.textContent = "Настройки Telegram сохранены";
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

/* ==================== RENDER SPATIAL LOGIN PORTAL (STRICT 2-NODE SPLIT) ==================== */
function renderPortal(appEl) {
  const flowRoles = SPATIAL_ROLES.filter((r) => r.node === "pipeline");
  const aiRoles = SPATIAL_ROLES.filter((r) => r.node === "copilot");

  appEl.innerHTML = `
    <div class="portal-wrap crystal-tabletop">
      <section class="crystal-slab portal-window materialize">
        <div class="portal-head">
          <div style="display:flex;align-items:center;gap:14px">
            <div class="brand-orb" style="width:38px;height:38px"></div>
            <div>
              <div class="t-micro">ИИ-автопилот поверх 1С, банка и весов · ООО «УралПолимерПак»</div>
              <h1 class="t-title-xl" style="margin-top:2px">FactoryCore Spatial AI</h1>
            </div>
          </div>

          <button class="glass-btn crystal-key-sapphire" id="btnQuickSoloAi" style="padding:8px 16px">
            ${glyph("aiSpark")}
            <span>Чистый экран ИИ-Ассистента · +39,55 млн ₽</span>
          </button>
        </div>

        <div class="portal-nodes-grid">
          <!-- NODE 1 -->
          <div class="portal-node-box">
            <div class="slab-title-wrap">
              <span class="glyph-chip tone-cyan">${glyph("rollCore")}</span>
              <div>
                <div class="t-micro">Узел 1 · Операционный поток без таблиц</div>
                <h2 class="t-headline">Автопилот «Клиент → Админ → Бухгалтер → 1С»</h2>
              </div>
            </div>
            <p class="t-caption">
              Живой поток сам разбирает заявки из чатов, шпулю, прайс гранулы, НДС 22% и выписки банка — человеку выплывают только перехваченные сбои.
            </p>
            <div class="role-launch-list">
              ${flowRoles
                .map(
                  (r) => `
                <button class="role-launch-btn" data-enter-role="${esc(r.id)}">
                  <div style="display:flex;align-items:center;gap:11px">
                    <div class="role-avatar-chip">${glyph(r.glyph)}</div>
                    <div>
                      <div class="t-body" style="font-weight:580">${esc(r.title)} · ${esc(r.person)}</div>
                      <div class="t-micro">${esc(r.hint)}</div>
                    </div>
                  </div>
                  <span style="opacity:0.65">→</span>
                </button>`
                )
                .join("")}
            </div>
          </div>

          <!-- NODE 2 -->
          <div class="portal-node-box">
            <div class="slab-title-wrap">
              <span class="glyph-chip tone-amber">${glyph("extruder")}</span>
              <div>
                <div class="t-micro">Узел 2 · Персональный пульт и ИИ по должности</div>
                <h2 class="t-headline">ИИ-Ассистент руководителя</h2>
              </div>
            </div>
            <p class="t-caption">
              Объёмные хрустальные приборы ключевых узлов вашего отдела, прямой диалог с базой из 342 761 записей и мгновенная отправка в Telegram.
            </p>
            <div class="role-launch-list">
              ${aiRoles
                .map(
                  (r) => `
                <button class="role-launch-btn" data-enter-role="${esc(r.id)}">
                  <div style="display:flex;align-items:center;gap:11px">
                    <div class="role-avatar-chip">${glyph(r.glyph)}</div>
                    <div>
                      <div class="t-body" style="font-weight:580">${esc(r.title)} · ${esc(r.person)}</div>
                      <div class="t-micro">${esc(r.hint)}</div>
                    </div>
                  </div>
                  <span style="opacity:0.65">→</span>
                </button>`
                )
                .join("")}
            </div>
          </div>
        </div>

        <form class="portal-quick-auth" id="portalQuickForm">
          <span class="t-caption">Вход по корпоративной учётной записи (определяет узел автоматически):</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="email" class="glass-input" value="a.ershov@uralpolimerpak.ru" aria-label="Корпоративная почта" />
            <input type="password" class="glass-input" value="••••••••" style="width:120px" aria-label="Пароль" />
            <button type="submit" class="glass-btn glass-btn-primary">Войти</button>
          </div>
        </form>
      </section>
    </div>
  `;

  appEl.querySelector("#btnQuickSoloAi").onclick = () => {
    saveSession("director");
    copilotScreenMode = "ai_solo";
    renderApp({ initialViewMode: "ai_solo" });
  };

  appEl.querySelectorAll("[data-enter-role]").forEach((btn) => {
    btn.onclick = () => {
      saveSession(btn.getAttribute("data-enter-role"));
      renderApp();
    };
  });

  appEl.querySelector("#portalQuickForm").onsubmit = (e) => {
    e.preventDefault();
    saveSession("director");
    renderApp();
  };
}

/* ==================== RENDER ACTIVE SPATIAL WORKSPACE (NODE 1 OR NODE 2) ==================== */
function renderApp(extraOpts = {}) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const appEl = document.getElementById("app");
  if (!currentSession) {
    renderPortal(appEl);
    return;
  }

  const isPipeline = currentSession.node === "pipeline";
  if (extraOpts.initialViewMode) {
    copilotScreenMode = extraOpts.initialViewMode;
  }

  appEl.innerHTML = `
    <!-- DOCKED TOP OPTICAL HEADER (ЧЁТКО ВВЕРХУ) -->
    <header class="top-chrome-bar materialize">
      <div class="brand-cluster">
        <div class="brand-orb"></div>
        <div class="brand-title">УралПолимерПак · Spatial AI</div>
        <span class="live-pulse-badge">
          <span class="pulse-dot"></span>
          ${isPipeline ? "Узел 1 · Живой поток 1С" : `Узел 2 · ${esc(currentSession.title)}`}
        </span>
      </div>

      <div class="ornament-actions">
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
            ? `<button class="glass-btn" id="btnHeaderAiToggle" title="Переключить между 4 блоками пульта и чистым экраном ИИ-Ассистента">
                ${glyph("aiSpark")}
                <span id="headerAiToggleLabel">${copilotScreenMode === "ai_solo" ? "4 блока" : "ИИ-Экран"}</span>
              </button>`
            : ""
        }

        <button class="glass-btn" id="btnOpenSearch" title="Мгновенный поиск по базе (Ctrl+K)">
          ⌘K
        </button>

        <button class="glass-btn" id="btnOpenTg" title="Отправить сводку в Telegram">
          ${glyph("telegram")}
          <span>Telegram</span>
        </button>

        <button class="glass-btn" id="btnResetDemo" title="Сбросить демо-день">
          Сброс
        </button>

        <button class="glass-btn" id="btnLogout" title="Сменить узел входа">
          Выйти
        </button>
      </div>
    </header>

    <main id="nodeWorkspaceMount" class="spatial-workspace"></main>
  `;

  const btnRoleDrop = appEl.querySelector("#btnRoleDropdown");
  const rolePop = appEl.querySelector("#rolePopoverMenu");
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

  const btnHeaderAi = appEl.querySelector("#btnHeaderAiToggle");
  if (btnHeaderAi) {
    btnHeaderAi.onclick = () => {
      copilotScreenMode = copilotScreenMode === "ai_solo" ? "blocks" : "ai_solo";
      renderApp({ initialViewMode: copilotScreenMode });
    };
  }

  appEl.querySelector("#btnOpenSearch").onclick = openSearchLens;
  appEl.querySelector("#btnOpenTg").onclick = openTelegramModal;
  appEl.querySelector("#btnResetDemo").onclick = () => {
    resetDemoDay();
    showToast("Демо-день и перехваты сброшены");
    renderApp();
  };
  appEl.querySelector("#btnLogout").onclick = () => {
    logoutSession();
    renderApp();
  };

  const mountEl = appEl.querySelector("#nodeWorkspaceMount");
  const ctx = {
    session: currentSession,
    showToast,
    openTelegramModal,
    openForensicModal,
    initialViewMode: copilotScreenMode,
    onScreenModeChange(nextMode) {
      copilotScreenMode = nextMode;
      const lbl = appEl.querySelector("#headerAiToggleLabel");
      if (lbl) lbl.textContent = nextMode === "ai_solo" ? "4 блока" : "ИИ-Экран";
    },
  };

  const innerCleanup = isPipeline
    ? renderNodePipeline(mountEl, ctx)
    : renderNodeCopilot(mountEl, ctx);

  activeCleanup = () => {
    document.removeEventListener("click", closeRoleMenu);
    if (innerCleanup) innerCleanup();
  };
}

/* ==================== GLOBAL KEYBOARD SHORTCUTS ==================== */
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (currentSession) openSearchLens();
  } else if (e.key === "Escape") {
    const mount = document.getElementById("modalMount");
    if (mount && mount.innerHTML) mount.innerHTML = "";
  }
});

/* ==================== BOOTSTRAP ==================== */
async function boot() {
  mountAmbientSpatialBackdrop(document.getElementById("ambientStageCanvas"));
  const appEl = document.getElementById("app");
  appEl.innerHTML = `
    <div class="portal-wrap">
      <div class="top-chrome-bar" style="padding:13px 24px">
        Загрузка оптического ядра FactoryCore Spatial AI...
      </div>
    </div>
  `;
  await loadAllData();
  renderApp();
}

boot();
