// FactoryCore v3 App Shell, Role-Based Navigation & Hash Router (Sections 3, 4, 11)

import { esc, fmtInt, fmtTopbarDate } from "./format.js";
import {
  loadAllData,
  getData,
  getSession,
  clearSession,
  getPendingDecisions,
  resetDemoDay,
} from "./data.js";
import { icon } from "./components/icons.js";
import {
  Skeleton,
  EmptyState,
  closeSidePanel,
  closeSearchPalette,
  showConfirmDialog,
  showToast,
} from "./components/ui.js";
import { initGlobalSearch, openGlobalSearch, invalidateSearchIndex } from "./search.js";

const ROLE_MENUS = {
  director: [
    { key: "today", label: "Сегодня", href: "#/today", icon: "today" },
    { key: "decisions", label: "Решения", href: "#/decisions", icon: "decisions", showPendingBadge: true },
    { key: "money", label: "Деньги", href: "#/money", icon: "money" },
    { key: "orders", label: "Заказы", href: "#/orders", icon: "orders" },
    { key: "clients", label: "Клиенты", href: "#/clients", icon: "clients" },
    { key: "production", label: "Производство", href: "#/production", icon: "production" },
    { key: "reports", label: "Отчёты", href: "#/reports", icon: "reports" },
    { key: "ask", label: "Спросить", href: "#/ask", icon: "ask" },
    { divider: true },
    { key: "settings", label: "Настройки", href: "#/settings", icon: "settings" },
  ],
  admin: [
    { key: "intake", label: "Входящие заявки", href: "#/intake", icon: "inbox" },
    { key: "orders", label: "Заказы", href: "#/orders", icon: "orders" },
    { key: "clients", label: "Клиенты", href: "#/clients", icon: "clients" },
    { key: "ask", label: "Спросить", href: "#/ask", icon: "ask" },
    { divider: true },
    { key: "settings", label: "Настройки", href: "#/settings", icon: "settings" },
  ],
  accountant: [
    { key: "recon", label: "Разноска платежей", href: "#/recon", icon: "recon" },
    { key: "money", label: "Деньги", href: "#/money", icon: "money" },
    { key: "orders", label: "Заказы", href: "#/orders", icon: "orders" },
    { key: "clients", label: "Клиенты", href: "#/clients", icon: "clients" },
    { key: "reports", label: "Отчёты", href: "#/reports", icon: "reports" },
    { divider: true },
    { key: "settings", label: "Настройки", href: "#/settings", icon: "settings" },
  ],
  sales: [
    { key: "reports", label: "Отчёты", href: "#/reports?role=sales", icon: "reports" },
    { key: "orders", label: "Заказы", href: "#/orders", icon: "orders" },
    { key: "clients", label: "Клиенты", href: "#/clients", icon: "clients" },
    { key: "money", label: "Деньги", href: "#/money", icon: "money" },
    { key: "ask", label: "Спросить", href: "#/ask", icon: "ask" },
    { divider: true },
    { key: "settings", label: "Настройки", href: "#/settings", icon: "settings" },
  ],
  production: [
    { key: "reports", label: "Отчёты", href: "#/reports?role=production", icon: "reports" },
    { key: "production", label: "Производство", href: "#/production", icon: "production" },
    { key: "orders", label: "Заказы", href: "#/orders", icon: "orders" },
    { key: "ask", label: "Спросить", href: "#/ask", icon: "ask" },
    { divider: true },
    { key: "settings", label: "Настройки", href: "#/settings", icon: "settings" },
  ],
  warehouse: [
    { key: "reports", label: "Отчёты", href: "#/reports?role=warehouse", icon: "reports" },
    { key: "production", label: "Производство", href: "#/production", icon: "production" },
    { key: "orders", label: "Заказы", href: "#/orders", icon: "orders" },
    { divider: true },
    { key: "settings", label: "Настройки", href: "#/settings", icon: "settings" },
  ],
};

const SCREEN_PATHS = {
  login: "./screens/login.js?v=3",
  today: "./screens/today.js?v=3",
  decisions: "./screens/decisions.js?v=3",
  money: "./screens/money.js?v=3",
  orders: "./screens/orders.js?v=3",
  order_detail: "./screens/order_detail.js?v=3",
  clients: "./screens/clients.js?v=3",
  client_detail: "./screens/client_detail.js?v=3",
  upd: "./screens/doc_detail.js?v=3",
  payment: "./screens/doc_detail.js?v=3",
  production: "./screens/production.js?v=3",
  reports: "./screens/reports.js?v=3",
  ask: "./screens/ask.js?v=3",
  intake: "./screens/intake.js?v=3",
  recon: "./screens/recon.js?v=3",
  settings: "./screens/settings.js?v=3",
  demo: "./screens/demo.js?v=3",
};

const appRoot = document.getElementById("app");
const moduleCache = new Map();

let currentCleanup = null;
let shellMountedForRole = null;
let dropdownOpen = false;
let renderSeq = 0;

function parseHash(rawHash) {
  const cleaned = String(rawHash || "").replace(/^#/, "");
  const [pathPart, queryPart] = cleaned.split("?");
  const normalizedPath = (pathPart || "").replace(/^\/+|\/+$/g, "");
  const segments = normalizedPath ? normalizedPath.split("/").map((s) => decodeURIComponent(s)) : [];

  const query = {};
  if (queryPart) {
    const sp = new URLSearchParams(queryPart);
    for (const [k, v] of sp.entries()) {
      query[k] = v;
    }
  }

  if (segments.length === 0) {
    return { route: "root", params: {}, query, navKey: "" };
  }

  const [first, second] = segments;
  switch (first) {
    case "login":
      return { route: "login", params: {}, query, navKey: "" };
    case "demo":
      return { route: "demo", params: {}, query, navKey: "" };
    case "today":
      return { route: "today", params: {}, query, navKey: "today" };
    case "decisions":
      return { route: "decisions", params: {}, query, navKey: "decisions" };
    case "money":
      return { route: "money", params: {}, query, navKey: "money" };
    case "orders":
      if (second) {
        return { route: "order_detail", params: { code: second, id: second }, query, navKey: "orders" };
      }
      return { route: "orders", params: {}, query, navKey: "orders" };
    case "clients":
      if (second) {
        return { route: "client_detail", params: { id: second }, query, navKey: "clients" };
      }
      return { route: "clients", params: {}, query, navKey: "clients" };
    case "upd":
      return { route: "upd", params: { code: second || "", id: second || "" }, query, navKey: "money" };
    case "payments":
      return { route: "payment", params: { id: second || "" }, query, navKey: "money" };
    case "production":
      return { route: "production", params: {}, query, navKey: "production" };
    case "reports":
      return { route: "reports", params: {}, query, navKey: "reports" };
    case "ask":
      return { route: "ask", params: {}, query, navKey: "ask" };
    case "intake":
    case "inbox":
      return { route: "intake", params: {}, query, navKey: "intake" };
    case "recon":
      return { route: "recon", params: {}, query, navKey: "recon" };
    case "settings":
      return { route: "settings", params: {}, query, navKey: "settings" };
    default:
      return { route: "unknown", params: { raw: normalizedPath }, query, navKey: "" };
  }
}

export function navigate(targetHash) {
  const next = String(targetHash || "#/today").startsWith("#") ? String(targetHash) : `#/${targetHash}`;
  if (window.location.hash === next) {
    renderCurrentRoute();
  } else {
    window.location.hash = next;
  }
}

async function loadScreenModule(route) {
  const path = SCREEN_PATHS[route];
  if (!path) return null;
  if (!moduleCache.has(path)) {
    moduleCache.set(path, import(path));
  }
  return moduleCache.get(path);
}

function setDropdownOpen(open) {
  dropdownOpen = Boolean(open);
  const dd = document.getElementById("fcUserDropdown");
  const btn = document.getElementById("fcUserMenuBtn");
  if (dd) dd.classList.toggle("hidden", !dropdownOpen);
  if (btn) btn.setAttribute("aria-expanded", dropdownOpen ? "true" : "false");
}

function refreshShellCounts() {
  const pendingCount = getData().loaded ? getPendingDecisions().length : 0;

  const bellBadge = document.querySelector("[data-bell-count]");
  if (bellBadge) {
    bellBadge.textContent = fmtInt(pendingCount);
    bellBadge.classList.toggle("is-zero", pendingCount === 0);
  }

  const sidebarBadge = document.querySelector("[data-sidebar-decisions-badge]");
  if (sidebarBadge) {
    sidebarBadge.textContent = fmtInt(pendingCount);
    sidebarBadge.classList.toggle("hidden", pendingCount === 0);
  }
}

function updateActiveSidebar(navKey) {
  const links = document.querySelectorAll(".sidebar-item[data-nav-key]");
  for (const el of links) {
    const isMatch = el.getAttribute("data-nav-key") === navKey;
    el.classList.toggle("is-active", isMatch);
    if (isMatch) {
      el.setAttribute("aria-current", "page");
    } else {
      el.removeAttribute("aria-current");
    }
  }
}

function mountAppShell(session, navKey) {
  const menu = ROLE_MENUS[session.roleId] || ROLE_MENUS.director;
  const pendingCount = getData().loaded ? getPendingDecisions().length : 0;

  const navItemsHtml = menu
    .map((item) => {
      if (item.divider) {
        return '<div class="sidebar-divider" role="separator"></div>';
      }
      const badgeHtml = item.showPendingBadge
        ? `<span class="sidebar-badge${pendingCount === 0 ? " hidden" : ""}" data-sidebar-decisions-badge="1">${esc(fmtInt(pendingCount))}</span>`
        : "";
      return `<a href="${esc(item.href)}" class="sidebar-item" data-nav-key="${esc(item.key)}">
        <span class="sidebar-item-left">
          ${icon(item.icon, { size: 16 })}
          <span class="sidebar-item-label">${esc(item.label)}</span>
        </span>
        ${badgeHtml}
      </a>`;
    })
    .join("");

  appRoot.innerHTML = `<div class="app-shell">
    <header class="topbar">
      <div class="topbar-left">
        <a href="${esc(session.startRoute)}" class="topbar-brand" aria-label="На главную">
          <span class="topbar-logo" aria-hidden="true">FC</span>
          <span class="topbar-company">УралПолимерПак</span>
        </a>
      </div>

      <div class="topbar-center">
        <button type="button" class="topbar-search-trigger" id="fcTopbarSearchBtn" aria-label="Открыть глобальный поиск">
          <span class="topbar-search-placeholder">
            ${icon("search", { size: 16 })}
            <span>Поиск: клиент, ИНН, заказ, УПД, сумма…</span>
          </span>
          <span class="topbar-search-kbd">Ctrl K</span>
        </button>
      </div>

      <div class="topbar-right">
        <div class="topbar-date">${esc(fmtTopbarDate())}</div>
        <a href="#/decisions" class="topbar-bell" aria-label="Решения, ожидающие согласования">
          ${icon("bell", { size: 16 })}
          <span class="topbar-bell-count${pendingCount === 0 ? " is-zero" : ""}" data-bell-count="1">${esc(fmtInt(pendingCount))}</span>
        </a>
        <div class="topbar-user-wrap">
          <button type="button" class="topbar-user" id="fcUserMenuBtn" aria-haspopup="menu" aria-expanded="false">
            <span class="topbar-avatar" aria-hidden="true">${esc(session.initials)}</span>
            <span class="topbar-user-name">${esc(session.person)}</span>
            ${icon("chevron-down", { size: 14 })}
          </button>
          <div class="user-dropdown hidden" id="fcUserDropdown" role="menu">
            <div class="user-dropdown-head">
              <div class="t-body-strong">${esc(session.fullName)}</div>
              <div class="user-dropdown-role">${esc(session.title)}</div>
            </div>
            <a href="#/demo" class="user-dropdown-item" role="menuitem" data-close-dropdown="1">
              ${icon("presentation", { size: 16 })}
              <span>Режим презентации</span>
            </a>
            <button type="button" class="user-dropdown-item" role="menuitem" data-shell-action="reset-demo">
              ${icon("refresh", { size: 16 })}
              <span>Сбросить демо-день</span>
            </button>
            <div class="user-dropdown-sep" role="separator"></div>
            <button type="button" class="user-dropdown-item is-danger" role="menuitem" data-shell-action="logout">
              ${icon("log-out", { size: 16 })}
              <span>Выйти</span>
            </button>
          </div>
        </div>
      </div>
    </header>

    <div class="app-body">
      <aside class="sidebar" aria-label="Разделы системы">
        <nav class="sidebar-nav">${navItemsHtml}</nav>
      </aside>
      <main class="app-main">
        <div class="page-container" id="fcPageContainer"></div>
      </main>
    </div>
  </div>`;

  shellMountedForRole = session.roleId;
  setDropdownOpen(false);
  updateActiveSidebar(navKey);

  const searchBtn = document.getElementById("fcTopbarSearchBtn");
  if (searchBtn) {
    searchBtn.addEventListener("click", () => {
      setDropdownOpen(false);
      openGlobalSearch();
    });
  }

  const userBtn = document.getElementById("fcUserMenuBtn");
  if (userBtn) {
    userBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setDropdownOpen(!dropdownOpen);
    });
  }

  const dropdown = document.getElementById("fcUserDropdown");
  if (dropdown) {
    dropdown.addEventListener("click", async (e) => {
      const closeLink = e.target.closest("[data-close-dropdown]");
      if (closeLink) {
        setDropdownOpen(false);
        return;
      }
      const actionBtn = e.target.closest("[data-shell-action]");
      if (!actionBtn) return;
      const action = actionBtn.getAttribute("data-shell-action");
      setDropdownOpen(false);

      if (action === "logout") {
        clearSession();
        shellMountedForRole = null;
        navigate("#/login");
        return;
      }

      if (action === "reset-demo") {
        const confirmed = await showConfirmDialog({
          title: "Сбросить демо-день?",
          message: "Все принятые сегодня решения, подтверждения платежей, объединения клиентов и созданные заявки вернутся к исходному состоянию.",
          confirmLabel: "Сбросить",
          cancelLabel: "Отмена",
          tone: "danger",
        });
        if (!confirmed) return;
        resetDemoDay();
        invalidateSearchIndex();
        refreshShellCounts();
        showToast("Демо-день сброшен к исходному состоянию");
        renderCurrentRoute();
      }
    });
  }
}

function runCurrentCleanup() {
  if (typeof currentCleanup === "function") {
    try {
      currentCleanup();
    } catch (_) {
      // Ignore cleanup errors
    }
  }
  currentCleanup = null;
}

async function renderCurrentRoute() {
  const seq = (renderSeq += 1);
  setDropdownOpen(false);
  closeSidePanel();
  closeSearchPalette();
  runCurrentCleanup();

  const parsed = parseHash(window.location.hash);
  const session = getSession();

  // Root redirect
  if (parsed.route === "root") {
    navigate(session ? session.startRoute : "#/login");
    return;
  }

  // Login screen (standalone, no data block required)
  if (parsed.route === "login") {
    shellMountedForRole = null;
    const mod = await loadScreenModule("login");
    if (seq !== renderSeq) return;
    const fn = mod && (mod.render || mod.default);
    if (typeof fn === "function") {
      currentCleanup = fn(appRoot, {
        route: "login",
        params: {},
        query: parsed.query,
        session: null,
        data: getData(),
        navigate,
        openSearch: openGlobalSearch,
        refreshShell: refreshShellCounts,
      });
    }
    return;
  }

  // Presentation mode (standalone shell with its own header)
  if (parsed.route === "demo") {
    shellMountedForRole = null;
    appRoot.innerHTML = `<div class="demo-shell"><div class="page-container">${Skeleton("kpi", 4)}</div></div>`;
    try {
      const data = await loadAllData();
      if (seq !== renderSeq) return;
      const mod = await loadScreenModule("demo");
      if (seq !== renderSeq) return;
      const fn = mod && (mod.render || mod.default);
      if (typeof fn === "function") {
        currentCleanup = fn(appRoot, {
          route: "demo",
          params: {},
          query: parsed.query,
          session,
          data,
          navigate,
          openSearch: openGlobalSearch,
          refreshShell: refreshShellCounts,
        });
      }
    } catch (err) {
      if (seq !== renderSeq) return;
      appRoot.innerHTML = `<div class="page-container">${EmptyState({
        icon: "alert-triangle",
        title: "Не удалось загрузить режим презентации",
        description: err && err.message ? err.message : "Проверьте подключение к данным.",
        actionHtml: `<a href="${esc(session ? session.startRoute : "#/login")}" class="btn btn-primary">Вернуться</a>`,
      })}</div>`;
    }
    return;
  }

  // Protected routes require active session
  if (!session) {
    shellMountedForRole = null;
    navigate("#/login");
    return;
  }

  // Unknown route -> user's start screen
  if (parsed.route === "unknown") {
    navigate(session.startRoute);
    return;
  }

  // Mount or update app shell
  const navKey =
    parsed.navKey === "money" && session.roleId === "accountant" && (parsed.route === "upd" || parsed.route === "payment")
      ? "recon"
      : parsed.navKey;

  if (shellMountedForRole !== session.roleId || !document.getElementById("fcPageContainer")) {
    mountAppShell(session, navKey);
  } else {
    updateActiveSidebar(navKey);
    refreshShellCounts();
  }

  const pageContainer = document.getElementById("fcPageContainer");
  if (!pageContainer) return;

  if (!getData().loaded) {
    pageContainer.innerHTML = `<div class="stack-24">
      <div class="grid-12">
        <div class="col-4">${Skeleton("card", 1)}</div>
        <div class="col-4">${Skeleton("card", 1)}</div>
        <div class="col-4">${Skeleton("card", 1)}</div>
      </div>
      <div class="grid-12">
        <div class="col-3">${Skeleton("kpi", 1)}</div>
        <div class="col-3">${Skeleton("kpi", 1)}</div>
        <div class="col-3">${Skeleton("kpi", 1)}</div>
        <div class="col-3">${Skeleton("kpi", 1)}</div>
      </div>
    </div>`;
  }

  try {
    const data = await loadAllData();
    if (seq !== renderSeq) return;
    refreshShellCounts();

    const mod = await loadScreenModule(parsed.route);
    if (seq !== renderSeq) return;

    const ctx = {
      route: parsed.route,
      params: parsed.params,
      query: parsed.query,
      session,
      data,
      navigate,
      openSearch: openGlobalSearch,
      refreshShell: refreshShellCounts,
    };

    let renderFn = null;
    if (parsed.route === "upd" && mod && typeof mod.renderUpd === "function") {
      renderFn = mod.renderUpd;
    } else if (parsed.route === "payment" && mod && typeof mod.renderPayment === "function") {
      renderFn = mod.renderPayment;
    } else if (mod) {
      renderFn = mod.render || mod.default;
    }

    if (typeof renderFn === "function") {
      window.scrollTo({ top: 0, behavior: "instant" });
      currentCleanup = renderFn(pageContainer, ctx);
      refreshShellCounts();
    } else {
      pageContainer.innerHTML = EmptyState({
        icon: "alert-circle",
        title: "Раздел недоступен",
        description: "Попробуйте обновить страницу или вернуться на главный экран.",
        actionHtml: `<a href="${esc(session.startRoute)}" class="btn btn-primary">На главную</a>`,
      });
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    pageContainer.innerHTML = EmptyState({
      icon: "alert-triangle",
      title: "Ошибка загрузки раздела",
      description: err && err.message ? err.message : "Не удалось загрузить данные раздела.",
      actionHtml: `<button type="button" class="btn btn-primary" data-retry-route="1">Повторить</button>`,
    });
    const retryBtn = pageContainer.querySelector("[data-retry-route]");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => renderCurrentRoute());
    }
  }
}

function bootstrap() {
  document.addEventListener("click", (e) => {
    if (!dropdownOpen) return;
    const wrap = e.target.closest(".topbar-user-wrap");
    if (!wrap) setDropdownOpen(false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && dropdownOpen) {
      setDropdownOpen(false);
    }
  });

  initGlobalSearch({
    navigate,
    isEnabled: () => {
      const parsed = parseHash(window.location.hash);
      return Boolean(getSession()) && parsed.route !== "login";
    },
  });

  window.addEventListener("hashchange", () => {
    renderCurrentRoute();
  });

  renderCurrentRoute();
}

bootstrap();
