// FactoryCore v3 — Full Orders Catalog Screen (Section 5.4)

import { getData, getCreatedOrders } from "../data.js";
import {
  esc,
  fmtMoney,
  fmtWeight,
  fmtTons,
  fmtInt,
  fmtIsoDate,
  fmtDueDelta,
  humanAdmin,
  humanSku,
  humanStage,
  stageTone,
  pluralRu,
} from "../format.js";
import { icon } from "../components/icons.js";
import {
  FilterChips,
  StatusChip,
  EntityLink,
  entityHref,
  createDataTable,
} from "../components/ui.js";

const STAGE_CHIPS = [
  { id: "all", label: "Все" },
  { id: "new", label: "Новые" },
  { id: "awaiting_payment", label: "Ждут оплаты" },
  { id: "in_production", label: "В производстве" },
  { id: "warehouse", label: "На складе" },
  { id: "shipped", label: "Отгружены" },
  { id: "problem", label: "Проблемные" },
];

const ISSUE_OPTIONS = [
  { id: "all", label: "Все замечания" },
  { id: "price_leak", label: "Скидки ниже прайса" },
  { id: "bad_spec", label: "Ошибки спецификации" },
  { id: "dup_order", label: "Дубли заявок" },
  { id: "debt_block", label: "Долги и блокировки" },
];

function collectAllOrders(today, entities) {
  const byCode = new Map();
  const created = getCreatedOrders() || [];
  const pipeline = Array.isArray(today?.orders_pipeline) ? today.orders_pipeline : [];
  const historical = Array.isArray(entities?.orders) ? entities.orders : [];

  for (const list of [created, pipeline, historical]) {
    for (const o of list) {
      if (!o) continue;
      const code = String(o.order_code || o.order_id || "");
      if (!code || byCode.has(code)) continue;
      byCode.set(code, o);
    }
  }

  return Array.from(byCode.values());
}

function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .trim();
}

function getOrderIssues(o) {
  const raw = Array.isArray(o.issues) ? o.issues : [];
  return raw.map((item) => {
    if (typeof item === "string") {
      return { level: "warning", type: "other", text: item };
    }
    return {
      level: item.level || "warning",
      type: item.type || "other",
      text: item.text || "",
    };
  });
}

function hasIssues(o) {
  return Boolean(o.has_issues) || getOrderIssues(o).length > 0;
}

function matchesIssueType(o, issueFilter) {
  if (!issueFilter || issueFilter === "all") return true;
  const issues = getOrderIssues(o);
  if (issues.length === 0) return false;
  if (issueFilter === "debt_block") {
    return issues.some((i) => ["overlimit", "overdue", "prepay_unpaid"].includes(i.type));
  }
  return issues.some((i) => i.type === issueFilter);
}

function matchesPeriod(o, period) {
  if (!period || period === "all") return true;
  if (o.created_day_offset !== null && o.created_day_offset !== undefined) {
    const off = Number(o.created_day_offset);
    if (period === "today") return off === 0 || o.stage === "shipped_today";
    if (period === "week") return off >= -6;
    if (period === "month") return off >= -29;
    return true;
  }
  if (period === "today") return o.stage === "shipped_today";
  if (period === "year") return true;
  const iso = o.order_date || o.ship_date;
  if (!iso) return period === "year";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return true;
  // Historical DB year ends Dec 2026: map week/month relative to end of Dec 2026
  const monthNum = Number(m[2]);
  const dayNum = Number(m[3]);
  if (period === "week") return monthNum === 12 && dayNum >= 24;
  if (period === "month") return monthNum === 12;
  return true;
}

function matchesStage(o, stage) {
  if (!stage || stage === "all") return true;
  if (stage === "shipped_today") return o.stage === "shipped_today";
  if (stage === "shipped") return o.stage === "shipped" || o.stage === "shipped_today";
  if (stage === "problem") return hasIssues(o);
  return o.stage === stage;
}

function dueSortValue(o) {
  if (o.due_day_offset !== null && o.due_day_offset !== undefined) {
    return 100000 + Number(o.due_day_offset);
  }
  const iso = o.ship_date || o.promised_ship_date || o.order_date;
  if (iso) {
    const ts = Date.parse(iso);
    if (Number.isFinite(ts)) return ts / 86400000;
  }
  return 0;
}

export function render(container, ctx) {
  const { today, entities } = getData();
  const allOrders = collectAllOrders(today, entities);

  const initStageParam = ctx.query?.stage || "all";
  const initIssueParam = ctx.query?.issue || "all";

  let stageFilter = [
    "all",
    "new",
    "awaiting_payment",
    "in_production",
    "warehouse",
    "shipped",
    "shipped_today",
    "problem",
  ].includes(initStageParam)
    ? initStageParam
    : "all";

  let issueFilter = ISSUE_OPTIONS.some((opt) => opt.id === initIssueParam)
    ? initIssueParam
    : initIssueParam === "overlimit" || initIssueParam === "overdue" || initIssueParam === "prepay_unpaid"
      ? "debt_block"
      : "all";

  let onlyIssues = stageFilter === "problem" || issueFilter !== "all";
  if (issueFilter !== "all" && stageFilter === "all") {
    stageFilter = "problem";
  }

  let periodFilter = ctx.query?.period || "all";
  let managerFilter = ctx.query?.manager || "all";
  let searchQuery = ctx.query?.q || "";
  let dataTable = null;

  const uniqueAdmins = Array.from(
    new Set(allOrders.map((o) => o.admin_id).filter(Boolean))
  ).sort();

  function baseFilteredOrders() {
    const q = normalizeText(searchQuery);
    return allOrders.filter((o) => {
      if (!matchesPeriod(o, periodFilter)) return false;
      if (managerFilter !== "all" && o.admin_id !== managerFilter) return false;
      if (q) {
        const hay = normalizeText(
          `${o.client_name || ""} ${o.client_inn || ""} ${o.order_code || ""} ${humanSku(o.sku_code)}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function finalFilteredOrders(baseRows) {
    return baseRows.filter((o) => {
      if (!matchesStage(o, stageFilter)) return false;
      if (onlyIssues && !hasIssues(o)) return false;
      if ((stageFilter === "problem" || onlyIssues) && !matchesIssueType(o, issueFilter)) {
        return false;
      }
      return true;
    });
  }

  function buildSummaryText(rows) {
    const totalKg = rows.reduce((acc, o) => acc + Number(o.qty_kg || o.planned_kg || 0), 0);
    const totalRub = rows.reduce((acc, o) => acc + Number(o.amount_rub || 0), 0);
    return `Показано ${fmtInt(rows.length)} ${pluralRu(rows.length, "заказ", "заказа", "заказов")} · ${fmtTons(totalKg / 1000)} · ${fmtMoney(totalRub)}`;
  }

  function renderStageChipsHtml(baseRows) {
    const activeChipId = stageFilter === "shipped_today" ? "shipped" : stageFilter;
    const items = STAGE_CHIPS.map((chip) => ({
      id: chip.id,
      label: chip.label,
      count: baseRows.filter((o) => matchesStage(o, chip.id)).length,
    }));
    return FilterChips({ items, activeId: activeChipId, attrName: "data-stage-chip" });
  }

  function renderShell() {
    const baseRows = baseFilteredOrders();
    const showIssueSelect = stageFilter === "problem" || onlyIssues;
    const shippedTodayBanner =
      stageFilter === "shipped_today"
        ? `<div class="info-banner tone-info mb-16">
            <span>Показаны заказы, отгруженные сегодня.</span>
            <button type="button" class="btn btn-sm btn-secondary" data-clear-shipped-today="1">Показать все отгруженные</button>
          </div>`
        : "";

    container.innerHTML = `<div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Заказы</h1>
          <div class="t-label">Полный реестр заказов по этапам выполнения</div>
        </div>
      </div>
      <div class="mb-16" data-stage-chips-wrap="1">
        ${renderStageChipsHtml(baseRows)}
      </div>
      ${shippedTodayBanner}
      <div class="toolbar-bar">
        <div class="toolbar-filters">
          <select class="select select-sm" data-filter-period="1" aria-label="Период">
            <option value="all"${periodFilter === "all" ? " selected" : ""}>Все периоды</option>
            <option value="today"${periodFilter === "today" ? " selected" : ""}>Сегодня</option>
            <option value="week"${periodFilter === "week" ? " selected" : ""}>Неделя</option>
            <option value="month"${periodFilter === "month" ? " selected" : ""}>Месяц</option>
            <option value="year"${periodFilter === "year" ? " selected" : ""}>Год</option>
          </select>
          <select class="select select-sm" data-filter-manager="1" aria-label="Менеджер">
            <option value="all"${managerFilter === "all" ? " selected" : ""}>Все менеджеры</option>
            ${uniqueAdmins
              .map(
                (id) =>
                  `<option value="${esc(id)}"${managerFilter === id ? " selected" : ""}>${esc(humanAdmin(id))}</option>`
              )
              .join("")}
          </select>
          <input type="search" class="input input-sm" data-filter-search="1" value="${esc(searchQuery)}" placeholder="Клиент, ИНН или № заказа…" />
          <label class="checkbox-label">
            <input type="checkbox" data-filter-issues="1"${onlyIssues ? " checked" : ""} />
            <span>Только с замечаниями</span>
          </label>
          <select class="select select-sm${showIssueSelect ? "" : " hidden"}" data-filter-issue-type="1" aria-label="Тип замечания">
            ${ISSUE_OPTIONS.map(
              (opt) =>
                `<option value="${esc(opt.id)}"${issueFilter === opt.id ? " selected" : ""}>${esc(opt.label)}</option>`
            ).join("")}
          </select>
        </div>
      </div>
      <div class="card" data-orders-table="1"></div>`;

    const tableHost = container.querySelector("[data-orders-table]");
    const initialRows = finalFilteredOrders(baseRows);

    dataTable = createDataTable(tableHost, {
      rows: initialRows,
      summaryText: buildSummaryText(initialRows),
      pageSize: 25,
      stickyHeader: true,
      tallRows: true,
      compact: true,
      defaultSort: { key: "due", dir: "desc" },
      emptyIcon: "orders",
      emptyText: "Заказы по выбранным фильтрам не найдены",
      emptyDescription: "Попробуйте снять часть фильтров или изменить период.",
      rowHref: (o) => entityHref("order", o.order_code),
      columns: [
        {
          key: "client_name",
          label: "Клиент",
          sortValue: (o) => o.client_name || "",
          render: (o) => {
            const clientHtml = o.client_id
              ? EntityLink("client", o.client_id, o.client_name || "—", {
                  className: "cell-ellipsis-sm",
                })
              : `<span class="cell-main cell-ellipsis-sm">${esc(o.client_name || "—")}</span>`;
            return `<div class="cell-stack">
              ${clientHtml}
              <span class="cell-sub cell-ellipsis-sm">${esc(o.order_code || "")}</span>
            </div>`;
          },
        },
        {
          key: "sku_code",
          label: "Продукт",
          sortValue: (o) => humanSku(o.sku_code),
          render: (o) => {
            const name = humanSku(o.sku_code);
            const size =
              o.width_mm && o.micron
                ? `${fmtInt(o.width_mm)} мм · ${fmtInt(o.micron)} мкм`
                : o.spec_short || "";
            return `<div class="cell-stack">
              <span class="cell-main cell-ellipsis-sm" title="${esc(name)}">${esc(name)}</span>
              ${size ? `<span class="cell-sub cell-ellipsis-sm" title="${esc(size)}">${esc(size)}</span>` : ""}
            </div>`;
          },
        },
        {
          key: "qty_kg",
          label: "Объём",
          align: "right",
          sortValue: (o) => Number(o.qty_kg || o.planned_kg || 0),
          render: (o) => esc(fmtWeight(o.qty_kg || o.planned_kg || 0)),
        },
        {
          key: "amount_rub",
          label: "Сумма",
          align: "right",
          sortValue: (o) => Number(o.amount_rub || 0),
          render: (o) => `<span class="t-body-strong">${esc(fmtMoney(o.amount_rub))}</span>`,
        },
        {
          key: "admin_id",
          label: "Менеджер",
          sortValue: (o) => humanAdmin(o.admin_id),
          render: (o) => `<span class="nowrap">${esc(humanAdmin(o.admin_id))}</span>`,
        },
        {
          key: "stage",
          label: "Этап",
          sortValue: (o) => humanStage(o.stage),
          render: (o) => StatusChip(humanStage(o.stage), stageTone(o.stage)),
        },
        {
          key: "due",
          label: "Срок",
          align: "right",
          sortValue: (o) => dueSortValue(o),
          render: (o) => {
            if (o.due_day_offset !== null && o.due_day_offset !== undefined) {
              const txt = fmtDueDelta(o.due_day_offset);
              const isLate =
                Number(o.due_day_offset) < 0 &&
                o.stage !== "shipped" &&
                o.stage !== "shipped_today";
              return `<span class="nowrap${isLate ? " text-warning" : ""}" title="${esc(txt)}">${esc(txt)}</span>`;
            }
            const iso = o.ship_date || o.promised_ship_date || o.order_date;
            return `<span class="nowrap">${esc(fmtIsoDate(iso))}</span>`;
          },
        },
        {
          key: "issues",
          label: "Замечания",
          align: "right",
          sortValue: (o) => getOrderIssues(o).length,
          render: (o) => {
            const list = getOrderIssues(o);
            if (list.length === 0) return `<span class="text-tertiary">—</span>`;
            const tooltip = list.map((i) => i.text).filter(Boolean).join("; ");
            const hasCritical = list.some((i) => i.level === "critical");
            const tone = hasCritical ? "critical" : "warning";
            return `<span class="status-chip chip-${tone}" title="${esc(tooltip)}">${icon("alert-triangle", { size: 13 })} ${esc(fmtInt(list.length))}</span>`;
          },
        },
      ],
    });
  }

  function updateFilteredView() {
    const baseRows = baseFilteredOrders();
    const chipsWrap = container.querySelector("[data-stage-chips-wrap]");
    if (chipsWrap) {
      chipsWrap.innerHTML = renderStageChipsHtml(baseRows);
    }
    const issueSelect = container.querySelector("[data-filter-issue-type]");
    if (issueSelect) {
      const show = stageFilter === "problem" || onlyIssues;
      issueSelect.classList.toggle("hidden", !show);
      issueSelect.value = issueFilter;
    }
    const issuesCb = container.querySelector("[data-filter-issues]");
    if (issuesCb) {
      issuesCb.checked = onlyIssues;
    }
    const rows = finalFilteredOrders(baseRows);
    dataTable?.update(rows, buildSummaryText(rows));
  }

  function handleClick(e) {
    const clearBtn = e.target.closest("[data-clear-shipped-today]");
    if (clearBtn && container.contains(clearBtn)) {
      stageFilter = "shipped";
      clearBtn.closest(".info-banner")?.remove();
      updateFilteredView();
      return;
    }

    const chip = e.target.closest("[data-stage-chip]");
    if (chip && container.contains(chip)) {
      const next = chip.getAttribute("data-stage-chip");
      if (next) {
        stageFilter = next;
        if (next === "problem") {
          onlyIssues = true;
        } else {
          onlyIssues = false;
          issueFilter = "all";
        }
        container.querySelector(".info-banner")?.remove();
        updateFilteredView();
      }
    }
  }

  function handleChange(e) {
    if (e.target.matches("[data-filter-period]")) {
      periodFilter = e.target.value;
      updateFilteredView();
    } else if (e.target.matches("[data-filter-manager]")) {
      managerFilter = e.target.value;
      updateFilteredView();
    } else if (e.target.matches("[data-filter-issues]")) {
      onlyIssues = e.target.checked;
      if (!onlyIssues && stageFilter === "problem") {
        stageFilter = "all";
        issueFilter = "all";
      }
      updateFilteredView();
    } else if (e.target.matches("[data-filter-issue-type]")) {
      issueFilter = e.target.value;
      updateFilteredView();
    }
  }

  function handleInput(e) {
    if (e.target.matches("[data-filter-search]")) {
      searchQuery = e.target.value;
      updateFilteredView();
    }
  }

  container.addEventListener("click", handleClick);
  container.addEventListener("change", handleChange);
  container.addEventListener("input", handleInput);
  renderShell();

  return () => {
    dataTable?.destroy();
    container.removeEventListener("click", handleClick);
    container.removeEventListener("change", handleChange);
    container.removeEventListener("input", handleInput);
  };
}
