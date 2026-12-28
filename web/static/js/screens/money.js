// FactoryCore v3 — Money Screen: Payments, Debtors, Reconciliation (Section 5.3)

import { getData, isPaymentConfirmed } from "../data.js";
import {
  esc,
  fmtMoney,
  fmtInt,
  fmtPct,
  fmtDelta,
  fmtRelDate,
  fmtIsoDate,
  fmtDaysCount,
  humanPerson,
  pluralRu,
} from "../format.js";
import {
  KpiCard,
  Tabs,
  StackedBar,
  MiniBar,
  StatusChip,
  EntityLink,
  entityHref,
  createDataTable,
} from "../components/ui.js";
import { renderReconTab } from "./recon.js";

function mergePayments(today, entities) {
  const byId = new Map();
  const todayList = Array.isArray(today?.payments_today) ? today.payments_today : [];
  const entList = Array.isArray(entities?.payments) ? entities.payments : [];

  for (const p of todayList) {
    byId.set(String(p.pay_id), { ...p, _isToday: true });
  }
  for (const p of entList) {
    const key = String(p.pay_id);
    if (!byId.has(key)) {
      byId.set(key, { ...p, _isToday: p.day_offset === 0 });
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const aOff = a.day_offset !== null && a.day_offset !== undefined ? a.day_offset : -9999;
    const bOff = b.day_offset !== null && b.day_offset !== undefined ? b.day_offset : -9999;
    if (aOff !== bOff) return bOff - aOff;
    if (a.time && b.time && a.time !== b.time) return b.time.localeCompare(a.time);
    const aDate = a.pay_date || "";
    const bDate = b.pay_date || "";
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return Number(b.pay_id || 0) - Number(a.pay_id || 0);
  });
}

function getUnmatchedCount(payments) {
  return payments.filter((p) => p.status !== "matched" && !isPaymentConfirmed(p.pay_id)).length;
}

function paymentSortTimestamp(p) {
  if (p.day_offset !== null && p.day_offset !== undefined) {
    const hm = String(p.time || "00:00").split(":");
    const mins = (Number(hm[0]) || 0) * 60 + (Number(hm[1]) || 0);
    return 100000000 + p.day_offset * 1440 + mins;
  }
  if (p.pay_date) {
    const ts = Date.parse(p.pay_date);
    if (Number.isFinite(ts)) return ts / 60000;
  }
  return Number(p.pay_id || 0);
}

function normalizeQuery(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .trim();
}

export function render(container, ctx) {
  const { today, entities } = getData();
  let activeTab = ["payments", "debtors", "recon"].includes(ctx.query?.tab)
    ? ctx.query.tab
    : "payments";

  let paymentSearch = "";
  let paymentStatusFilter = "all";
  let debtorSearch = "";
  let debtorFilter = "all";
  let activeTable = null;
  let reconCleanup = null;

  const allPayments = mergePayments(today, entities);
  const debtorsData = today?.debtors || { buckets: {}, items: [] };
  const debtorItems = Array.isArray(debtorsData.items) ? debtorsData.items : [];

  function cleanupSubViews() {
    if (activeTable && typeof activeTable.destroy === "function") {
      activeTable.destroy();
      activeTable = null;
    }
    if (typeof reconCleanup === "function") {
      reconCleanup();
      reconCleanup = null;
    }
  }

  function renderPaymentsTab(panelEl) {
    const periods = today?.periods || {};
    const pToday = periods.today || {};
    const pWeek = periods.week || {};
    const pMonth = periods.month || {};

    const dToday = fmtDelta(pToday.cash_delta_pct, pToday.compare_label || "к среднему", {
      higherIsGood: true,
    });
    const dWeek = fmtDelta(pWeek.cash_delta_pct, pWeek.compare_label || "к прошлой неделе", {
      higherIsGood: true,
    });
    const dMonth = fmtDelta(pMonth.cash_delta_pct, pMonth.compare_label || "к прошлому месяцу", {
      higherIsGood: true,
    });

    const cashSeries = (today?.cash_daily || []).slice(-14).map((d) => Number(d.amount_rub || 0));

    panelEl.innerHTML = `<div class="grid-12 mb-24">
        <div class="col-4">
          ${KpiCard({
            label: "Поступило сегодня",
            value: fmtMoney(pToday.cash_rub),
            subText: `${fmtInt(pToday.cash_count || 0)} ${pluralRu(pToday.cash_count || 0, "платёж", "платежа", "платежей")}`,
            deltaText: dToday.text,
            deltaTone: dToday.tone,
            sparklineData: cashSeries,
            sparklineTone: "accent",
          })}
        </div>
        <div class="col-4">
          ${KpiCard({
            label: "За неделю",
            value: fmtMoney(pWeek.cash_rub),
            subText: `${fmtInt(pWeek.cash_count || 0)} ${pluralRu(pWeek.cash_count || 0, "платёж", "платежа", "платежей")}`,
            deltaText: dWeek.text,
            deltaTone: dWeek.tone,
          })}
        </div>
        <div class="col-4">
          ${KpiCard({
            label: "За месяц",
            value: fmtMoney(pMonth.cash_rub),
            subText: `${fmtInt(pMonth.cash_count || 0)} ${pluralRu(pMonth.cash_count || 0, "платёж", "платежа", "платежей")}`,
            deltaText: dMonth.text,
            deltaTone: dMonth.tone,
          })}
        </div>
      </div>
      <div class="toolbar-bar">
        <div class="toolbar-filters">
          <input type="search" class="input input-sm" data-pay-search="1" value="${esc(paymentSearch)}" placeholder="Плательщик, ИНН, УПД или сумма…" />
          <select class="select select-sm" data-pay-status="1" aria-label="Статус разноски">
            <option value="all"${paymentStatusFilter === "all" ? " selected" : ""}>Все платежи</option>
            <option value="matched"${paymentStatusFilter === "matched" ? " selected" : ""}>Разнесённые</option>
            <option value="unmatched"${paymentStatusFilter === "unmatched" ? " selected" : ""}>Не разнесённые</option>
          </select>
        </div>
      </div>
      <div class="card" data-money-table="1"></div>`;

    const tableHost = panelEl.querySelector("[data-money-table]");

    function getFilteredPayments() {
      const q = normalizeQuery(paymentSearch);
      const qDigits = q.replace(/\s+/g, "");
      return allPayments.filter((p) => {
        const matched = p.status === "matched" || isPaymentConfirmed(p.pay_id);
        if (paymentStatusFilter === "matched" && !matched) return false;
        if (paymentStatusFilter === "unmatched" && matched) return false;
        if (!q) return true;
        const hay = normalizeQuery(
          `${p.payer_name || ""} ${p.client_name || ""} ${p.payer_inn || ""} ${p.matched_upd_code || ""} ${p.purpose || p.purpose_text || ""} ${p.pay_id || ""}`
        );
        if (hay.includes(q)) return true;
        if (qDigits && /^\d+$/.test(qDigits)) {
          const amtInt = String(Math.round(Number(p.amount_rub || 0)));
          if (amtInt.includes(qDigits)) return true;
        }
        return false;
      });
    }

    function buildSummary(rows) {
      const sum = rows.reduce((acc, r) => acc + Number(r.amount_rub || 0), 0);
      return `Показано ${fmtInt(rows.length)} ${pluralRu(rows.length, "платёж", "платежа", "платежей")} · ${fmtMoney(sum)}`;
    }

    const initialRows = getFilteredPayments();

    activeTable = createDataTable(tableHost, {
      rows: initialRows,
      summaryText: buildSummary(initialRows),
      pageSize: 25,
      stickyHeader: true,
      tallRows: true,
      compact: true,
      defaultSort: { key: "date", dir: "desc" },
      emptyIcon: "money",
      emptyText: "Платежи по заданным условиям не найдены",
      rowHref: (p) => entityHref("payment", p.pay_id),
      columns: [
        {
          key: "date",
          label: "Дата",
          sortValue: (p) => paymentSortTimestamp(p),
          render: (p) => {
            const label =
              p.day_offset !== null && p.day_offset !== undefined
                ? fmtRelDate(p.day_offset, p.time || "")
                : fmtIsoDate(p.pay_date);
            return `<span class="nowrap">${esc(label)}</span>`;
          },
        },
        {
          key: "payer_name",
          label: "Плательщик",
          sortValue: (p) => p.payer_name || p.client_name || "",
          render: (p) => {
            const title = p.payer_name || p.client_name || "Неизвестный плательщик";
            const mainHtml = p.client_id
              ? EntityLink("client", p.client_id, title, { className: "cell-ellipsis-sm" })
              : `<span class="cell-main cell-ellipsis-sm" title="${esc(title)}">${esc(title)}</span>`;
            const subText = p.is_third_party && p.client_name
              ? `за ${p.client_name}`
              : p.payer_inn
                ? `ИНН ${p.payer_inn}`
                : "";
            return `<div class="cell-stack">
              ${mainHtml}
              ${subText ? `<span class="cell-sub cell-ellipsis-sm" title="${esc(subText)}">${esc(subText)}</span>` : ""}
            </div>`;
          },
        },
        {
          key: "amount_rub",
          label: "Сумма",
          align: "right",
          sortValue: (p) => Number(p.amount_rub || 0),
          render: (p) => `<span class="t-body-strong">${esc(fmtMoney(p.amount_rub))}</span>`,
        },
        {
          key: "purpose",
          label: "Назначение платежа",
          sortable: false,
          render: (p) => {
            const text = p.purpose || p.purpose_text || "—";
            return `<span class="cell-ellipsis" title="${esc(text)}">${esc(text)}</span>`;
          },
        },
        {
          key: "matched_upd_code",
          label: "За что",
          sortValue: (p) => p.matched_upd_code || "",
          render: (p) =>
            p.matched_upd_code
              ? EntityLink("upd", p.matched_upd_code, p.matched_upd_code)
              : `<span class="text-tertiary">—</span>`,
        },
        {
          key: "status",
          label: "Статус",
          sortValue: (p) => (p.status === "matched" || isPaymentConfirmed(p.pay_id) ? 1 : 0),
          render: (p) => {
            const matched = p.status === "matched" || isPaymentConfirmed(p.pay_id);
            return matched
              ? StatusChip("Разнесён", "ok")
              : StatusChip("Не разнесён", "warning");
          },
        },
      ],
    });

    const searchInput = panelEl.querySelector("[data-pay-search]");
    const statusSelect = panelEl.querySelector("[data-pay-status]");

    function refreshPaymentsTable() {
      const rows = getFilteredPayments();
      activeTable?.update(rows, buildSummary(rows));
    }

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        paymentSearch = searchInput.value;
        refreshPaymentsTable();
      });
    }
    if (statusSelect) {
      statusSelect.addEventListener("change", () => {
        paymentStatusFilter = statusSelect.value;
        refreshPaymentsTable();
      });
    }
  }

  function renderDebtorsTab(panelEl) {
    const b = debtorsData.buckets || {};
    const totalDebt = Number(b.total_debt_rub || 0);
    const totalOverdue = Number(b.total_overdue_rub || 0);
    const overdueDelta = fmtDelta(b.overdue_delta_week_rub || 0, "за неделю", {
      higherIsGood: false,
      isMoney: true,
    });

    const segments = [
      {
        label: "Не просрочено",
        value: Number(b.current_rub || 0),
        valueText: fmtMoney(b.current_rub || 0),
        tone: "current",
      },
      {
        label: "1–30 дн.",
        value: Number(b.d1_30_rub || 0),
        valueText: fmtMoney(b.d1_30_rub || 0),
        tone: "d30",
      },
      {
        label: "31–60 дн.",
        value: Number(b.d31_60_rub || 0),
        valueText: fmtMoney(b.d31_60_rub || 0),
        tone: "d60",
      },
      {
        label: "60+ дн.",
        value: Number(b.d60_plus_rub || 0),
        valueText: fmtMoney(b.d60_plus_rub || 0),
        tone: "d60plus",
      },
    ];

    panelEl.innerHTML = `<section class="card card-padded mb-24">
        <div class="row-between row-wrap mb-16">
          <div class="stack-4">
            <h2 class="t-h2">Возраст дебиторской задолженности</h2>
            <div class="t-label">Всего долг ${esc(fmtMoney(totalDebt))} · просрочено ${esc(fmtMoney(totalOverdue))}</div>
          </div>
          <div class="kpi-delta tone-${esc(overdueDelta.tone)}">${esc(overdueDelta.text)}</div>
        </div>
        ${StackedBar(segments)}
      </section>
      <div class="toolbar-bar">
        <div class="toolbar-filters">
          <input type="search" class="input input-sm" data-debtor-search="1" value="${esc(debtorSearch)}" placeholder="Клиент, ИНН или менеджер…" />
          <select class="select select-sm" data-debtor-filter="1" aria-label="Фильтр должников">
            <option value="all"${debtorFilter === "all" ? " selected" : ""}>Все с долгом</option>
            <option value="overdue"${debtorFilter === "overdue" ? " selected" : ""}>С просрочкой</option>
            <option value="overlimit"${debtorFilter === "overlimit" ? " selected" : ""}>Выше лимита</option>
          </select>
        </div>
      </div>
      <div class="card" data-debtors-table="1"></div>`;

    const tableHost = panelEl.querySelector("[data-debtors-table]");

    function getFilteredDebtors() {
      const q = normalizeQuery(debtorSearch);
      return debtorItems.filter((d) => {
        if (debtorFilter === "overdue" && !(Number(d.overdue_rub || 0) > 0)) return false;
        if (debtorFilter === "overlimit" && !(Number(d.limit_usage_pct || 0) > 100)) return false;
        if (!q) return true;
        const mgr = d.manager_name || humanPerson(d.manager_id);
        const hay = normalizeQuery(`${d.name || ""} ${d.inn || ""} ${mgr} ${d.segment || ""}`);
        return hay.includes(q);
      });
    }

    function buildSummary(rows) {
      const debtSum = rows.reduce((acc, r) => acc + Number(r.debt_rub || 0), 0);
      const overSum = rows.reduce((acc, r) => acc + Number(r.overdue_rub || 0), 0);
      return `Показано ${fmtInt(rows.length)} ${pluralRu(rows.length, "контрагент", "контрагента", "контрагентов")} · долг ${fmtMoney(debtSum)} · просрочено ${fmtMoney(overSum)}`;
    }

    const initialRows = getFilteredDebtors();

    activeTable = createDataTable(tableHost, {
      rows: initialRows,
      summaryText: buildSummary(initialRows),
      pageSize: 25,
      stickyHeader: true,
      tallRows: true,
      compact: true,
      defaultSort: { key: "overdue_rub", dir: "desc" },
      emptyIcon: "clients",
      emptyText: "Должники по выбранному фильтру не найдены",
      rowHref: (d) => entityHref("client", d.client_id),
      columns: [
        {
          key: "name",
          label: "Клиент",
          sortValue: (d) => d.name || "",
          render: (d) => {
            const mgr = d.manager_name || humanPerson(d.manager_id);
            return `<div class="cell-stack">
              ${EntityLink("client", d.client_id, d.name, { className: "cell-ellipsis-sm" })}
              <span class="cell-sub">${esc(`ИНН ${d.inn || "—"} · ${mgr}`)}</span>
            </div>`;
          },
        },
        {
          key: "debt_rub",
          label: "Долг",
          align: "right",
          sortValue: (d) => Number(d.debt_rub || 0),
          render: (d) => `<span class="t-body-strong">${esc(fmtMoney(d.debt_rub))}</span>`,
        },
        {
          key: "overdue_rub",
          label: "Просрочено",
          align: "right",
          sortValue: (d) => Number(d.overdue_rub || 0),
          render: (d) =>
            Number(d.overdue_rub || 0) > 0
              ? esc(fmtMoney(d.overdue_rub))
              : `<span class="text-tertiary">—</span>`,
        },
        {
          key: "max_overdue_days",
          label: "Макс. дней",
          align: "right",
          sortValue: (d) => Number(d.max_overdue_days || 0),
          render: (d) => {
            const days = Number(d.max_overdue_days || 0);
            if (days <= 0) return `<span class="text-tertiary">—</span>`;
            const tone = days > 30 ? "critical" : "warning";
            return StatusChip(fmtDaysCount(days), tone);
          },
        },
        {
          key: "credit_limit_rub",
          label: "Лимит",
          align: "right",
          sortValue: (d) => Number(d.credit_limit_rub || 0),
          render: (d) =>
            Number(d.credit_limit_rub || 0) > 0
              ? esc(fmtMoney(d.credit_limit_rub))
              : `<span class="text-secondary">Предоплата</span>`,
        },
        {
          key: "limit_usage_pct",
          label: "Использование",
          sortValue: (d) => Number(d.limit_usage_pct || 0),
          render: (d) => {
            if (!(Number(d.credit_limit_rub || 0) > 0)) {
              return `<span class="t-caption">Без лимита</span>`;
            }
            const pct = Number(d.limit_usage_pct || 0);
            const hasCriticalChip = Number(d.max_overdue_days || 0) > 30;
            const barTone =
              pct > 100
                ? hasCriticalChip
                  ? "warning"
                  : "critical"
                : pct >= 80
                  ? "warning"
                  : "ok";
            return MiniBar({
              pct: Math.min(100, pct),
              tone: barTone,
              label: fmtPct(pct, { digits: 0 }),
            });
          },
        },
        {
          key: "last_payment_day_offset",
          label: "Последняя оплата",
          align: "right",
          sortValue: (d) =>
            d.last_payment_day_offset !== null && d.last_payment_day_offset !== undefined
              ? Number(d.last_payment_day_offset)
              : -9999,
          render: (d) => {
            const hasDate =
              d.last_payment_day_offset !== null && d.last_payment_day_offset !== undefined;
            const dateStr = hasDate ? fmtRelDate(d.last_payment_day_offset) : "—";
            const amtStr = d.last_payment_amount_rub ? fmtMoney(d.last_payment_amount_rub) : "";
            return `<div class="cell-stack text-right">
              <span>${esc(dateStr)}</span>
              ${amtStr ? `<span class="cell-sub">${esc(amtStr)}</span>` : ""}
            </div>`;
          },
        },
      ],
    });

    const searchInput = panelEl.querySelector("[data-debtor-search]");
    const filterSelect = panelEl.querySelector("[data-debtor-filter]");

    function refreshDebtorsTable() {
      const rows = getFilteredDebtors();
      activeTable?.update(rows, buildSummary(rows));
    }

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        debtorSearch = searchInput.value;
        refreshDebtorsTable();
      });
    }
    if (filterSelect) {
      filterSelect.addEventListener("change", () => {
        debtorFilter = filterSelect.value;
        refreshDebtorsTable();
      });
    }
  }

  function renderView() {
    cleanupSubViews();
    const unmatchedCount = getUnmatchedCount(allPayments);

    container.innerHTML = `<div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Деньги</h1>
          <div class="t-label">Поступления, дебиторская задолженность и разноска платежей</div>
        </div>
      </div>
      ${Tabs({
        activeId: activeTab,
        attrName: "data-money-tab",
        items: [
          { id: "payments", label: "Поступления", count: allPayments.length },
          { id: "debtors", label: "Дебиторка", count: debtorItems.length },
          { id: "recon", label: "Разноска платежей", count: unmatchedCount },
        ],
      })}
      <div data-money-panel="1"></div>`;

    const panelEl = container.querySelector("[data-money-panel]");
    if (activeTab === "payments") {
      renderPaymentsTab(panelEl);
    } else if (activeTab === "debtors") {
      renderDebtorsTab(panelEl);
    } else {
      const maybeCleanup = renderReconTab(panelEl, ctx, "payments");
      if (typeof maybeCleanup === "function") {
        reconCleanup = maybeCleanup;
      }
    }
  }

  function handleClick(e) {
    const tabBtn = e.target.closest("[data-money-tab]");
    if (tabBtn && container.contains(tabBtn)) {
      const next = tabBtn.getAttribute("data-money-tab");
      if (next && next !== activeTab) {
        activeTab = next;
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", `#/money?tab=${encodeURIComponent(activeTab)}`);
        }
        renderView();
      }
    }
  }

  container.addEventListener("click", handleClick);
  renderView();

  return () => {
    cleanupSubViews();
    container.removeEventListener("click", handleClick);
  };
}
