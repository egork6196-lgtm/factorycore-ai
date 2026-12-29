// FactoryCore v4 — Spatial Anti-CRM Root Controller
// Строго 2 узла в зависимости от роли регистрации:
// - Админ / Бухгалтер -> Узел 1: Живой Оптический ИИ-Конвейер (node_pipeline.js)
// - Гендиректор / РОП / Главбух / Начпроизводства / Начсклада -> Узел 2: ИИ-Ассистент руководителя (node_copilot.js)
// Мгновенное переключение световой среды: Spatial Daylight <-> Space Black Titanium

import {
  loadAllData,
  getData,
  resetDemoDay,
  getTgConfig,
  saveTgConfig,
  sendTgDigest,
} from "./data.js";
import { fmtMoney, fmtInt, esc } from "./format.js";
import { renderNodePipeline } from "./node_pipeline.js?v=6";
import { renderNodeCopilot } from "./node_copilot.js?v=6";

const SPATIAL_ROLES = [
  // УЗЕЛ 1: ИИ-Конвейер заявок и оплат
  {
    id: "admin",
    node: "pipeline",
    title: "Администратор приёма заявок",
    person: "Соколова Е.",
    firstMiddle: "Елена",
    initials: "ЕС",
    hint: "WhatsApp / Почта → ИИ-проверка ТЗ и прайса → Бухгалтер",
  },
  {
    id: "accountant",
    node: "pipeline",
    title: "Бухгалтер первички и банка",
    person: "Белова О.",
    firstMiddle: "Ольга",
    initials: "ОБ",
    hint: "Автосцепка выписок 3-х лиц · НДС 22% · Сверка весов → 1С",
  },
  // УЗЕЛ 2: Персональный ИИ-Ассистент руководителя
  {
    id: "director",
    node: "copilot",
    title: "Генеральный директор",
    person: "Ершов А. П.",
    firstMiddle: "Андрей Павлович",
    initials: "АЕ",
    hint: "Линза пульса прибыли · Река денег с клапанами ИИ · Решения",
  },
  {
    id: "sales",
    node: "copilot",
    title: "Руководитель отдела продаж",
    person: "Морозова А.",
    firstMiddle: "Анна",
    initials: "АМ",
    hint: "Защита маржи от демпинга · Горящие чаты · Склейка дублей",
  },
  {
    id: "chief_accountant",
    node: "copilot",
    title: "Главный бухгалтер",
    person: "Орлова Т.",
    firstMiddle: "Татьяна",
    initials: "ТО",
    hint: "Возврат НДС по УКД · Контроль 22% (425-ФЗ) · Весовой баланс",
  },
  {
    id: "production",
    node: "copilot",
    title: "Начальник производства",
    person: "Алексеев С.",
    firstMiddle: "Сергей",
    initials: "СА",
    hint: "Брак Бригады 3 (10,3%) · Ночной энергобаланс кВт·ч · 6 линий",
  },
  {
    id: "warehouse",
    node: "copilot",
    title: "Начальник склада",
    person: "Фролов Д.",
    firstMiddle: "Дмитрий",
    initials: "ДФ",
    hint: "Перехват ручного веса · Шлюз QR-маркировки · Влажность тары",
  },
];

const LS_V4_SESSION = "fc_spatial_session_v4";
const LS_V4_THEME = "fc_spatial_theme_v4";

let activeCleanup = null;
let currentTheme = localStorage.getItem(LS_V4_THEME) || "daylight";
let currentSession = readSession();

function readSession() {
  try {
    const raw = localStorage.getItem(LS_V4_SESSION);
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
  try {
    localStorage.setItem(LS_V4_SESSION, JSON.stringify({ roleId: role.id }));
  } catch (_) {}
  return role;
}

function logoutSession() {
  currentSession = null;
  try {
    localStorage.removeItem(LS_V4_SESSION);
  } catch (_) {}
}

function applyTheme(theme) {
  currentTheme = theme === "titanium" ? "titanium" : "daylight";
  document.documentElement.setAttribute("data-theme", currentTheme);
  try {
    localStorage.setItem(LS_V4_THEME, currentTheme);
  } catch (_) {}
}

/* ==================== CURSOR SPECULAR SPOTLIGHT PHYSICS ==================== */
document.addEventListener("pointermove", (e) => {
  const card = e.target.closest(".glass-card, .glass-pill-dock");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(0)}px`);
  card.style.setProperty("--my", `${(e.clientY - r.top).toFixed(0)}px`);
});

/* ==================== FLOATING GLASS TOAST WITH 5s UNDO ==================== */
function showToast(message, { onUndo } = {}) {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = "glass-pill-dock glass-toast materialize";
  el.innerHTML = `
    <span>${esc(message)}</span>
    ${onUndo ? `<button class="glass-btn glass-btn-primary" style="padding:4px 11px;font-size:0.76rem">Отменить</button>` : ""}
  `;
  stack.appendChild(el);

  let undone = false;
  if (onUndo) {
    const btn = el.querySelector("button");
    btn.onclick = () => {
      if (undone) return;
      undone = true;
      onUndo();
      el.remove();
    };
  }
  setTimeout(() => {
    if (el.parentNode) {
      el.classList.add("is-flying-out");
      setTimeout(() => el.remove(), 290);
    }
  }, 5000);
}

/* ==================== OPTICAL ⌘K INSTANT LOOKUP LENS ==================== */
const EN_TO_RU_MAP = {
  q: "й", w: "ц", e: "у", r: "к", t: "е", y: "н", u: "г", i: "ш", o: "щ", p: "з", "[": "х", "]": "ъ",
  a: "ф", s: "ы", d: "в", f: "а", g: "п", h: "р", j: "о", k: "л", l: "д", ";": "ж", "'": "э",
  z: "я", x: "ч", c: "с", v: "м", b: "и", n: "т", m: "ь", ",": "б", ".": "ю",
};

function normalizeQuery(q) {
  const raw = String(q || "").toLowerCase().trim();
  const swapped = raw
    .split("")
    .map((c) => EN_TO_RU_MAP[c] || c)
    .join("");
  const clean = (s) => s.replace(/ё/g, "е").replace(/[«»"'\-\s]+/g, "");
  return { raw, cleanRaw: clean(raw), cleanSwap: clean(swapped) };
}

function openSearchLens() {
  const mount = document.getElementById("modalMount");
  const store = getData();
  const clients = (store.entities && store.entities.clients) || [];
  const payments = (store.today && store.today.payments_today) || [];

  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="glass-window modal-lens materialize" role="dialog" aria-label="Быстрый оптический поиск">
        <div style="display:flex;align-items:center;gap:10px">
          <input
            type="text"
            id="lensSearchInput"
            class="glass-input"
            style="flex:1;font-size:1rem;padding:12px 16px"
            placeholder="Мгновенно пробить клиента, ИНН или сумму (понимает раскладку cb,cyf, → СибСнаб)..."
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
            <div style="font-weight:620">${esc(c.name)}</div>
            <div class="t-micro">ИНН ${esc(c.inn || "—")} · ${esc(c.segment)} · Оборот ${fmtMoney(c.annual_revenue_rub || 0)}</div>
          </div>
          <div style="text-align:right">
            <span class="exc-pill ${c.overdue_rub > 0 ? "tone-critical" : "tone-ok"}">
              ${c.overdue_rub > 0 ? `Просрочка ${fmtMoney(c.overdue_rub)}` : "Без просрочки"}
            </span>
          </div>
        </div>`
      )
      .join("");

    const payHtml = payHits
      .map(
        (p) => `
        <div class="search-hit-item">
          <div>
            <div style="font-weight:620">Платёж +${fmtMoney(p.amount_rub)} · ${esc(p.payer_name)}</div>
            <div class="t-micro">${esc(p.matched_upd_code || "Автосверка")} · ${esc(p.match_reason_ru || "Банк сегодня")}</div>
          </div>
          <span class="exc-pill tone-ok">Найдено по сумме</span>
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

/* ==================== CONTEXT INSPECTION LENS FOR DECISION ==================== */
function openEntityLens(decision) {
  const mount = document.getElementById("modalMount");
  const d = decision.details || {};
  mount.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="glass-window modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <span class="exc-pill tone-critical">${esc(decision.title)}</span>
            <h2 class="t-title-xl" style="margin-top:8px">${esc(decision.client_name || decision.entity_name)}</h2>
          </div>
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>
        <div class="t-body" style="color:var(--ink-2)">${esc(d.explanation || decision.reason_short)}</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">
          <div class="glass-card" style="padding:14px">
            <div class="t-micro">Текущий долг</div>
            <div class="t-title-md" style="margin-top:4px">${fmtMoney(d.client_debt_rub || decision.amount_rub)}</div>
          </div>
          <div class="glass-card" style="padding:14px">
            <div class="t-micro">Просрочено</div>
            <div class="t-title-md" style="margin-top:4px;color:var(--sys-red)">${fmtMoney(d.client_overdue_rub || 0)} (${fmtInt(d.overdue_days || 0)} дн.)</div>
          </div>
          <div class="glass-card" style="padding:14px">
            <div class="t-micro">Кредитный лимит</div>
            <div class="t-title-md" style="margin-top:4px">${fmtMoney(d.credit_limit_rub || 0)}</div>
          </div>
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
      <div class="glass-window modal-lens materialize" role="dialog">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <div class="node-tag tag-ai">Связка с телефоном руководителя</div>
            <h2 class="t-title-xl" style="margin-top:6px">Telegram-мост ИИ-Ассистента</h2>
          </div>
          <button class="glass-btn" id="btnCloseModal">Закрыть</button>
        </div>

        <div class="xray-diff" style="padding:14px 16px">
          <div class="t-micro">Живой предпросмотр утренней пуш-сводки (${esc(currentSession ? currentSession.title : "Директор")})</div>
          <div class="t-body" style="margin-top:4px;white-space:pre-line">ООО «УралПолимерПак» · ИИ-Автопилот
• Поступило сегодня: ${fmtMoney(p.cash_rub)} (${fmtInt(p.cash_count)} плат.)
• Конвейер заявок: 89% проведено без людей (0,4 сек)
• Защищённый резерв прибыли: +${fmtMoney(store.overview.roi.scenarios.realistic.annual_run_rate_rub)} / год</div>
        </div>

        <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:10px">
          <input type="password" id="tgTokenIn" class="glass-input" placeholder="Токен от @BotFather (123456:AAF...)" value="${esc(cfg.bot_token || "")}" />
          <input type="text" id="tgChatIn" class="glass-input" placeholder="Ваш Chat ID" value="${esc(cfg.chat_id || "")}" />
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="t-caption" id="tgModalStatus">Подключите токен, чтобы прислать реальное сообщение себе в Telegram</span>
          <div style="display:flex;gap:8px">
            <button class="glass-btn" id="btnSaveTgCfg">Сохранить</button>
            <button class="glass-btn glass-btn-primary" id="btnPushTgNow">Отправить в Telegram →</button>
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
    statusEl.textContent = "Настройки Telegram сохранены!";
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

/* ==================== RENDER SPATIAL LOGIN PORTAL ==================== */
function renderPortal(appEl, { openSankeyPitch = false } = {}) {
  const flowRoles = SPATIAL_ROLES.filter((r) => r.node === "pipeline");
  const aiRoles = SPATIAL_ROLES.filter((r) => r.node === "copilot");

  appEl.innerHTML = `
    <div class="portal-wrap">
      <section class="glass-window portal-window materialize">
        <div class="portal-head">
          <div style="display:flex;align-items:center;gap:14px">
            <div class="brand-orb" style="width:42px;height:42px"></div>
            <div>
              <div class="t-micro">Анти-CRM автопилот поверх 1С · ООО «УралПолимерПак»</div>
              <h1 class="t-title-xl">Вход в пространственную систему FactoryCore AI</h1>
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:8px">
            <button class="glass-btn" id="btnPortalTheme">
              ${currentTheme === "daylight" ? "Тёмный титан" : "Дневной свет"}
            </button>
            <button class="glass-btn glass-btn-emerald" id="btnPortalPitch">
              Река денег · +39,5 млн ₽
            </button>
          </div>
        </div>

        <div class="portal-nodes-grid">
          <!-- NODE 1 -->
          <div class="glass-card portal-node-box">
            <span class="node-tag tag-flow">Узел 1 · Автоматизация операционки</span>
            <div>
              <div class="t-title-md">Живой ИИ-Конвейер заявок и оплат</div>
              <div class="t-caption" style="margin-top:4px">
                ИИ сам принимает заявки из чатов, сверяет ТЗ, прайс, НДС 22% и банк — людям всплывают только перехваченные ошибки.
              </div>
            </div>
            <div class="role-launch-list">
              ${flowRoles
                .map(
                  (r) => `
                <button class="role-launch-btn" data-enter-role="${esc(r.id)}">
                  <div style="display:flex;align-items:center;gap:12px">
                    <div class="role-avatar-chip">${esc(r.initials)}</div>
                    <div>
                      <div style="font-weight:620;font-size:0.92rem">${esc(r.title)} · ${esc(r.person)}</div>
                      <div class="t-micro">${esc(r.hint)}</div>
                    </div>
                  </div>
                  <span style="font-size:1.1rem;opacity:0.6">→</span>
                </button>`
                )
                .join("")}
            </div>
          </div>

          <!-- NODE 2 -->
          <div class="glass-card portal-node-box">
            <span class="node-tag tag-ai">Узел 2 · ИИ-помощник руководства</span>
            <div>
              <div class="t-title-md">Пространственный ИИ-Ассистент по должности</div>
              <div class="t-caption" style="margin-top:4px">
                Никаких таблиц и 3000 разделов: интерактивные приборы цифр вашего отдела, живой диалог с базой завода и пуши в Telegram.
              </div>
            </div>
            <div class="role-launch-list">
              ${aiRoles
                .map(
                  (r) => `
                <button class="role-launch-btn" data-enter-role="${esc(r.id)}">
                  <div style="display:flex;align-items:center;gap:12px">
                    <div class="role-avatar-chip">${esc(r.initials)}</div>
                    <div>
                      <div style="font-weight:620;font-size:0.92rem">${esc(r.title)} · ${esc(r.person)}</div>
                      <div class="t-micro">${esc(r.hint)}</div>
                    </div>
                  </div>
                  <span style="font-size:1.1rem;opacity:0.6">→</span>
                </button>`
                )
                .join("")}
            </div>
          </div>
        </div>

        <form class="portal-quick-auth" id="portalQuickForm">
          <div class="t-caption">Корпоративный вход по почте (в демо любой логин открывает купол Гендиректора):</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="email" class="glass-input" placeholder="a.ershov@uralpolimerpak.ru" value="a.ershov@uralpolimerpak.ru" />
            <input type="password" class="glass-input" placeholder="Пароль" value="••••••••" style="width:130px" />
            <button type="submit" class="glass-btn glass-btn-primary">Войти</button>
          </div>
        </form>
      </section>
    </div>
  `;

  appEl.querySelector("#btnPortalTheme").onclick = () => {
    applyTheme(currentTheme === "daylight" ? "titanium" : "daylight");
    renderApp();
  };

  appEl.querySelector("#btnPortalPitch").onclick = () => {
    saveSession("director");
    renderApp({ initialViewMode: "sankey" });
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

/* ==================== RENDER ACTIVE SPATIAL NODE (1 OR 2) ==================== */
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

  appEl.innerHTML = `
    <!-- Floating visionOS Top Ornament Capsule (Zero Sidebar!) -->
    <header class="glass-pill-dock top-ornament materialize">
      <div class="brand-cluster">
        <div class="brand-orb"></div>
        <div>
          <div class="brand-title">УралПолимерПак · Spatial AI</div>
        </div>
        <span class="live-pulse-badge">
          <span class="pulse-dot"></span>
          ${isPipeline ? "Узел 1 · Автопилот 89%" : "Узел 2 · ИИ-Ассистент"}
        </span>
      </div>

      <div class="ornament-actions">
        <select id="liveRoleSelect" class="role-select-pill" aria-label="Сменить роль">
          <optgroup label="Узел 1 — Автопилот заявок и оплат">
            ${SPATIAL_ROLES.filter((r) => r.node === "pipeline")
              .map(
                (r) =>
                  `<option value="${esc(r.id)}" ${r.id === currentSession.id ? "selected" : ""}>${esc(r.title.split(" ")[0])} · ${esc(r.person)}</option>`
              )
              .join("")}
          </optgroup>
          <optgroup label="Узел 2 — ИИ-Ассистент руководителя">
            ${SPATIAL_ROLES.filter((r) => r.node === "copilot")
              .map(
                (r) =>
                  `<option value="${esc(r.id)}" ${r.id === currentSession.id ? "selected" : ""}>${esc(r.title)} · ${esc(r.person)}</option>`
              )
              .join("")}
          </optgroup>
        </select>

        <button class="glass-btn" id="btnOpenSearch" title="Мгновенно пробить клиента, ИНН или платёж (Ctrl+K)">
          ⌘K Поиск
        </button>

        <button class="glass-btn" id="btnOpenTg">
          Telegram
        </button>

        <button class="glass-btn" id="btnSwitchTheme" title="Переключить световую среду Liquid Glass">
          ${currentTheme === "daylight" ? "Титан" : "Свет"}
        </button>

        <button class="glass-btn" id="btnResetDemo" title="Сбросить демо-состояние">
          Сброс
        </button>

        <button class="glass-btn" id="btnLogout" title="Вернуться на экран выбора узла">
          Выйти
        </button>
      </div>
    </header>

    <main id="nodeWorkspaceMount" class="spatial-workspace"></main>
  `;

  appEl.querySelector("#liveRoleSelect").onchange = (e) => {
    saveSession(e.target.value);
    renderApp();
  };

  appEl.querySelector("#btnOpenSearch").onclick = openSearchLens;
  appEl.querySelector("#btnOpenTg").onclick = openTelegramModal;
  appEl.querySelector("#btnSwitchTheme").onclick = () => {
    applyTheme(currentTheme === "daylight" ? "titanium" : "daylight");
    renderApp();
  };
  appEl.querySelector("#btnResetDemo").onclick = () => {
    resetDemoDay();
    showToast("Демо-состояние потока и решений сброшено");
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
    openEntityLens,
    initialViewMode: extraOpts.initialViewMode,
  };

  activeCleanup = isPipeline
    ? renderNodePipeline(mountEl, ctx)
    : renderNodeCopilot(mountEl, ctx);
}

/* ==================== GLOBAL KEYBOARD SHORTCUTS (⌘K / Esc) ==================== */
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
  applyTheme(currentTheme);
  const appEl = document.getElementById("app");
  appEl.innerHTML = `
    <div class="portal-wrap">
      <div class="glass-pill-dock" style="padding:14px 24px;font-weight:560">
        Запуск оптического ядра FactoryCore Spatial AI...
      </div>
    </div>
  `;
  await loadAllData();
  renderApp();
}

boot();
