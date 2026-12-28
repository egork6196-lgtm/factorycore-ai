// FactoryCore v3 — Clients Directory Screen (Section 5.5)

import { getData, getClientById, isClientMerged } from "../data.js";
import {
  esc,
  fmtMoney,
  fmtInt,
  fmtIsoDate,
  fmtDaysCount,
  humanAdmin,
  pluralRu,
} from "../format.js";
import {
  FilterChips,
  StatusChip,
  EntityLink,
  entityHref,
  createDataTable,
} from "../components/ui.js";

function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'`\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function render(container, ctx) {
  const { entities } = getData();
  const rawClients = Array.isArray(entities?.clients) ? entities.clients : [];
  const allClients = rawClients.map((c) => getClientById(c.client_id) || c);

  let modeFilter = ["all", "overdue", "duplicates"].includes(ctx.query?.filter)
    ? ctx.query.filter
    : "all";
  let segmentFilter = ctx.query?.segment || "all";
  let managerFilter = ctx.query?.manager || "all";
  let searchQuery = ctx.query?.q || "";
  let dataTable = null;

  const segments = Array.from(
    new Set(allClients.map((c) => c.segment).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "ru"));

  const managers = Array.from(
    new Set(allClients.map((c) => c.primary_admin_id).filter(Boolean))
  ).sort();

  function baseFiltered() {
    const q = normalizeText(searchQuery);
    return allClients.filter((c) => {
      if (segmentFilter !== "all" && c.segment !== segmentFilter) return false;
      if (managerFilter !== "all" && c.primary_admin_id !== managerFilter) return false;
      if (q) {
        const aliases = Array.isArray(c.aliases) ? c.aliases.join(" ") : "";
        const hay = normalizeText(
          `${c.name || ""} ${c.inn || ""} ${c.segment || ""} ${humanAdmin(c.primary_admin_id)} ${aliases} ${c.duplicate_of_name || ""}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function applyMode(rows, mode) {
    if (mode === "overdue") {
      return rows.filter((c) => Number(c.overdue_rub || 0) > 0);
    }
    if (mode === "duplicates") {
      return rows.filter((c) => Boolean(c.duplicate_of_id) && !isClientMerged(c.client_id));
    }
    return rows;
  }

  function buildSummary(rows) {
    const revSum = rows.reduce((acc, c) => acc + Number(c.annual_revenue_rub || 0), 0);
    const debtSum = rows.reduce((acc, c) => acc + Number(c.debt_rub || 0), 0);
    return `Показано ${fmtInt(rows.length)} ${pluralRu(rows.length, "клиент", "клиента", "клиентов")} · оборот ${fmtMoney(revSum)} · долг ${fmtMoney(debtSum)}`;
  }

  function renderChipsHtml(baseRows) {
    return FilterChips({
      activeId: modeFilter,
      attrName: "data-client-chip",
      items: [
        { id: "all", label: "Все", count: baseRows.length },
        { id: "overdue", label: "С просрочкой", count: applyMode(baseRows, "overdue").length },
        { id: "duplicates", label: "Возможные дубли", count: applyMode(baseRows, "duplicates").length },
      ],
    });
  }

  function renderShell() {
    const baseRows = baseFiltered();
    const shownRows = applyMode(baseRows, modeFilter);

    container.innerHTML = `<div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Клиенты</h1>
          <div class="t-label">Справочник контрагентов, годовой оборот, долги и контроль дублей</div>
        </div>
      </div>
      <div class="mb-16" data-client-chips-wrap="1">
        ${renderChipsHtml(baseRows)}
      </div>
      <div class="toolbar-bar">
        <div class="toolbar-filters">
          <input type="search" class="input input-sm" data-client-search="1" value="${esc(searchQuery)}" placeholder="Название, ИНН или менеджер…" />
          <select class="select select-sm" data-client-segment="1" aria-label="Сегмент">
            <option value="all"${segmentFilter === "all" ? " selected" : ""}>Все сегменты</option>
            ${segments
              .map(
                (seg) =>
                  `<option value="${esc(seg)}"${segmentFilter === seg ? " selected" : ""}>${esc(seg)}</option>`
              )
              .join("")}
          </select>
          <select class="select select-sm" data-client-manager="1" aria-label="Менеджер">
            <option value="all"${managerFilter === "all" ? " selected" : ""}>Все менеджеры</option>
            ${managers
              .map(
                (id) =>
                  `<option value="${esc(id)}"${managerFilter === id ? " selected" : ""}>${esc(humanAdmin(id))}</option>`
              )
              .join("")}
          </select>
        </div>
      </div>
      <div class="card" data-clients-table="1"></div>`;

    const tableHost = container.querySelector("[data-clients-table]");
    dataTable = createDataTable(tableHost, {
      rows: shownRows,
      summaryText: buildSummary(shownRows),
      pageSize: 25,
      stickyHeader: true,
      tallRows: true,
      compact: true,
      defaultSort: { key: "annual_revenue_rub", dir: "desc" },
      emptyIcon: "clients",
      emptyText: "Клиенты по выбранным условиям не найдены",
      emptyDescription: "Попробуйте изменить запрос или сбросить фильтры.",
      rowHref: (c) => entityHref("client", c.client_id),
      columns: [
        {
          key: "name",
          label: "Клиент",
          sortValue: (c) => c.name || "",
          render: (c) => {
            const isDup = Boolean(c.duplicate_of_id) && !isClientMerged(c.client_id);
            const sub = isDup
              ? `ИНН ${c.inn || "—"} · возможный дубль`
              : `ИНН ${c.inn || "—"}`;
            return `<div class="cell-stack">
              ${EntityLink("client", c.client_id, c.name, { className: "cell-ellipsis" })}
              <span class="cell-sub">${esc(sub)}</span>
            </div>`;
          },
        },
        {
          key: "segment",
          label: "Сегмент",
          sortValue: (c) => c.segment || "",
          render: (c) => `<span class="nowrap">${esc(c.segment || "—")}</span>`,
        },
        {
          key: "primary_admin_id",
          label: "Менеджер",
          sortValue: (c) => humanAdmin(c.primary_admin_id),
          render: (c) => `<span class="nowrap">${esc(humanAdmin(c.primary_admin_id))}</span>`,
        },
        {
          key: "annual_revenue_rub",
          label: "Оборот за год",
          align: "right",
          sortValue: (c) => Number(c.annual_revenue_rub || 0),
          render: (c) => `<span class="t-body-strong">${esc(fmtMoney(c.annual_revenue_rub || 0))}</span>`,
        },
        {
          key: "debt_rub",
          label: "Долг",
          align: "right",
          sortValue: (c) => Number(c.debt_rub || 0),
          render: (c) =>
            Number(c.debt_rub || 0) > 0
              ? esc(fmtMoney(c.debt_rub))
              : `<span class="text-tertiary">—</span>`,
        },
        {
          key: "overdue_rub",
          label: "Просрочка",
          align: "right",
          sortValue: (c) => Number(c.overdue_rub || 0),
          render: (c) => {
            const over = Number(c.overdue_rub || 0);
            if (over <= 0) return `<span class="text-tertiary">—</span>`;
            const days = Number(c.max_overdue_days || 0);
            const tone = days > 30 ? "critical" : "warning";
            const title = days > 0 ? `Макс. просрочка ${fmtDaysCount(days)}` : "";
            return StatusChip(fmtMoney(over), tone, { title });
          },
        },
        {
          key: "last_order_date",
          label: "Последний заказ",
          align: "right",
          sortValue: (c) => c.last_order_date || "",
          render: (c) =>
            `<span class="nowrap">${esc(c.last_order_date ? fmtIsoDate(c.last_order_date) : "—")}</span>`,
        },
      ],
    });
  }

  function refreshView() {
    const baseRows = baseFiltered();
    const chipsWrap = container.querySelector("[data-client-chips-wrap]");
    if (chipsWrap) {
      chipsWrap.innerHTML = renderChipsHtml(baseRows);
    }
    const rows = applyMode(baseRows, modeFilter);
    dataTable?.update(rows, buildSummary(rows));
  }

  function handleClick(e) {
    const chip = e.target.closest("[data-client-chip]");
    if (chip && container.contains(chip)) {
      const next = chip.getAttribute("data-client-chip");
      if (next && next !== modeFilter) {
        modeFilter = next;
        refreshView();
      }
    }
  }

  function handleChange(e) {
    if (e.target.matches("[data-client-segment]")) {
      segmentFilter = e.target.value;
      refreshView();
    } else if (e.target.matches("[data-client-manager]")) {
      managerFilter = e.target.value;
      refreshView();
    }
  }

  function handleInput(e) {
    if (e.target.matches("[data-client-search]")) {
      searchQuery = e.target.value;
      refreshView();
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
