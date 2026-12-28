// FactoryCore v3 Screen: Accountant Reconciliation & Payment Matching (Section 5.9)
// Exports BOTH render(container, ctx) and renderReconTab(container, ctx, initialTab = "payments").

import {
  esc,
  fmtInt,
  fmtMoney,
  fmtPct,
  fmtWeight,
  fmtRelDate,
  fmtIsoDate,
  fmtDaysCount,
} from "../format.js";
import {
  StatusChip,
  EntityLink,
  Tabs,
  createDataTable,
  showToast,
  showConfirmDialog,
} from "../components/ui.js";
import { icon } from "../components/icons.js";
import {
  getData,
  isPaymentConfirmed,
  confirmPayment,
  confirmPaymentsBulk,
} from "../data.js";

function collectUnmatchedPayments(today, entities) {
  const byId = new Map();
  for (const p of today?.payments_today || []) {
    if (p.status === "unmatched") {
      byId.set(p.pay_id, p);
    }
  }
  for (const p of entities?.payments || []) {
    if (p.status === "unmatched" && !byId.has(p.pay_id)) {
      byId.set(p.pay_id, p);
    }
  }
  const list = Array.from(byId.values()).map((p) => ({
    ...p,
    confidence_pct: Number(p.confidence_pct) || 88,
    match_reason_ru:
      p.match_reason_ru || "Совпадение по реквизитам клиента и сумме открытого УПД",
  }));
  list.sort((a, b) => {
    if (b.confidence_pct !== a.confidence_pct) {
      return b.confidence_pct - a.confidence_pct;
    }
    return (Number(b.amount_rub) || 0) - (Number(a.amount_rub) || 0);
  });
  return list;
}

function buildConfidenceChip(pct) {
  const val = Number(pct) || 0;
  if (val >= 95) {
    return StatusChip(fmtPct(val, { digits: 0 }), "ok");
  }
  if (val >= 70) {
    return StatusChip(fmtPct(val, { digits: 0 }), "warning");
  }
  return StatusChip(`${fmtPct(val, { digits: 0 })} · вручную`, "critical", {
    title: "Низкая уверенность — нужна ручная проверка бухгалтера",
  });
}

function formatPaymentDate(p) {
  if (p.day_offset !== undefined && p.day_offset !== null) {
    return fmtRelDate(p.day_offset, p.time || "");
  }
  return fmtIsoDate(p.pay_date);
}

export function renderReconTab(container, ctx, initialTab = "payments") {
  if (!container) return;
  if (typeof container._reconCleanup === "function") {
    container._reconCleanup();
  }

  const data = ctx?.data || getData();
  const today = data?.today || {};
  const entities = data?.entities || {};
  const overview = data?.overview || {};
  const acc = overview?.full_v2?.accounting || {};

  const validTabs = ["payments", "weight", "vat", "claims"];
  const state = {
    tab: validTabs.includes(initialTab) ? initialTab : "payments",
  };

  const vatFreezeMap = new Map();
  for (const item of acc.sample_vat_errors || []) {
    vatFreezeMap.set(item.upd_id, Number(item.freeze_cost_rub) || 0);
  }

  const weightUpds = (entities.upds || [])
    .filter((u) => (u.issue_types || []).includes("weight_underbill"))
    .sort((a, b) => (Number(b.unbilled_rub) || 0) - (Number(a.unbilled_rub) || 0));

  const vatUpds = (entities.upds || [])
    .filter((u) => (u.issue_types || []).includes("vat_error"))
    .map((u) => {
      const delay = Number(u.doc_delay_days) || 0;
      const fallbackFreeze =
        (Number(u.amount_with_vat_rub) || 0) * (Math.max(delay, 15) / 365) * 0.2 + 2400;
      return {
        ...u,
        freeze_cost_rub: vatFreezeMap.has(u.upd_id)
          ? vatFreezeMap.get(u.upd_id)
          : fallbackFreeze,
      };
    })
    .sort((a, b) => b.freeze_cost_rub - a.freeze_cost_rub);

  const openClaims = (entities.claims || [])
    .filter((c) => !c.ukd_issued)
    .sort((a, b) => (Number(b.vat_overpaid_rub) || 0) - (Number(a.vat_overpaid_rub) || 0));

  let activeTable = null;

  function destroyTable() {
    if (activeTable) {
      activeTable.destroy();
      activeTable = null;
    }
  }

  function renderView() {
    destroyTable();

    const unmatchedAll = collectUnmatchedPayments(today, entities);
    const pendingPayments = unmatchedAll.filter((p) => !isPaymentConfirmed(p.pay_id));
    const highConfPending = pendingPayments.filter((p) => p.confidence_pct >= 95);
    const pendingSum = pendingPayments.reduce((s, p) => s + (Number(p.amount_rub) || 0), 0);

    const tabsHtml = Tabs({
      items: [
        { id: "payments", label: "Разноска платежей", count: pendingPayments.length },
        { id: "weight", label: "Весовые расхождения в УПД", count: weightUpds.length },
        { id: "vat", label: "Ошибки НДС", count: vatUpds.length },
        { id: "claims", label: "Претензии без корректировок", count: openClaims.length },
      ],
      activeId: state.tab,
      attrName: "data-recon-tab",
    });

    let topBarHtml = "";
    if (state.tab === "payments") {
      topBarHtml = `<div class="recon-batch-bar">
        <div class="stack-4">
          <div class="t-body-strong">
            ${
              pendingPayments.length > 0
                ? `Ожидают подтверждения: ${esc(fmtInt(pendingPayments.length))} платежей на ${esc(fmtMoney(pendingSum))}`
                : "Все платежи в текущей очереди разнесены"
            }
          </div>
          <div class="t-caption text-tertiary">
            Платежи отсортированы по уверенности сопоставления с открытыми УПД
          </div>
        </div>
        <button
          type="button"
          class="btn btn-secondary"
          data-recon-bulk="1"
          ${highConfPending.length === 0 ? "disabled" : ""}
        >
          ${icon("check", { size: 15 })}
          <span>Подтвердить все с уверенностью ≥ 95 % (${esc(fmtInt(highConfPending.length))} шт.)</span>
        </button>
      </div>`;
    }

    container.innerHTML = `
      ${tabsHtml}
      ${topBarHtml}
      <div class="card">
        <div id="reconTableHost"></div>
      </div>
    `;

    const host = container.querySelector("#reconTableHost");

    if (state.tab === "payments") {
      activeTable = createDataTable(host, {
        rows: unmatchedAll,
        pageSize: 25,
        compact: true,
        tallRows: true,
        emptyIcon: "recon",
        emptyText: "Неразнесённых платежей нет",
        emptyDescription: "Все банковские поступления сопоставлены с отгрузками.",
        defaultSort: { key: "confidence_pct", dir: "desc" },
        columns: [
          {
            key: "payer_name",
            label: "Плательщик",
            render: (p) => {
              const payerLink = p.client_id
                ? EntityLink("client", p.client_id, p.payer_name, { className: "cell-ellipsis-sm" })
                : EntityLink("payment", p.pay_id, p.payer_name, { className: "cell-ellipsis-sm" });
              const subParts = [formatPaymentDate(p)];
              if (p.is_third_party && p.client_name) {
                subParts.push(`за ${p.client_name}`);
              } else {
                subParts.push(`№${fmtInt(p.pay_id)}`);
              }
              return `<div class="cell-stack">
                <span>${payerLink}</span>
                <span class="cell-sub cell-ellipsis-sm" title="${esc(subParts.join(" · "))}">${esc(subParts.join(" · "))}</span>
              </div>`;
            },
          },
          {
            key: "amount_rub",
            label: "Сумма",
            align: "right",
            sortValue: (p) => Number(p.amount_rub) || 0,
            render: (p) => `<span class="t-body-strong">${esc(fmtMoney(p.amount_rub))}</span>`,
          },
          {
            key: "matched_upd_code",
            label: "УПД",
            render: (p) =>
              p.matched_upd_code
                ? `<div class="cell-stack">
                    <span>${EntityLink("upd", p.matched_upd_code, p.matched_upd_code)}</span>
                    <span class="cell-sub">${EntityLink("payment", p.pay_id, "Платёж")}</span>
                  </div>`
                : "—",
          },
          {
            key: "confidence_pct",
            label: "Уверенность",
            sortValue: (p) => Number(p.confidence_pct) || 0,
            render: (p) => buildConfidenceChip(p.confidence_pct),
          },
          {
            key: "match_reason_ru",
            label: "Причина",
            sortable: false,
            render: (p) =>
              `<span class="t-label text-secondary cell-ellipsis" title="${esc(p.match_reason_ru)}">${esc(p.match_reason_ru)}</span>`,
          },
          {
            key: "action",
            label: "Действие",
            align: "right",
            sortable: false,
            render: (p) =>
              isPaymentConfirmed(p.pay_id)
                ? StatusChip("Разнесён", "ok")
                : `<button type="button" class="btn btn-sm btn-primary" data-recon-confirm="${esc(p.pay_id)}">Подтвердить</button>`,
          },
        ],
      });
    } else if (state.tab === "weight") {
      const sumUnbilled = weightUpds.reduce((s, u) => s + (Number(u.unbilled_rub) || 0), 0);
      const sumDiffKg = weightUpds.reduce((s, u) => s + (Number(u.weight_diff_kg) || 0), 0);
      activeTable = createDataTable(host, {
        rows: weightUpds,
        pageSize: 25,
        compact: true,
        tallRows: true,
        emptyIcon: "check",
        emptyText: "Весовых расхождений в УПД нет",
        summaryText: `Показано ${fmtInt(weightUpds.length)} УПД · перевес ${fmtWeight(sumDiffKg)} на ${fmtMoney(sumUnbilled)} (за год: ${fmtInt(acc.weight_underbill_cnt)} на ${fmtMoney(acc.weight_underbill_rub)})`,
        rowHref: (u) => `#/upd/${encodeURIComponent(u.upd_code)}`,
        defaultSort: { key: "unbilled_rub", dir: "desc" },
        columns: [
          {
            key: "upd_code",
            label: "УПД и дата",
            render: (u) => `<div class="cell-stack">
              <span>${EntityLink("upd", u.upd_code, u.upd_code)}</span>
              <span class="cell-sub">${esc(u.day_offset !== undefined ? fmtRelDate(u.day_offset, u.time || "") : fmtIsoDate(u.ship_date))}</span>
            </div>`,
          },
          {
            key: "client_name",
            label: "Клиент",
            render: (u) => EntityLink("client", u.client_id, u.client_name, { className: "cell-ellipsis" }),
          },
          {
            key: "invoiced_kg",
            label: "По УПД",
            align: "right",
            sortValue: (u) => Number(u.invoiced_kg) || 0,
            render: (u) => esc(fmtWeight(u.invoiced_kg)),
          },
          {
            key: "actual_weighed_kg",
            label: "По весам",
            align: "right",
            sortValue: (u) => Number(u.actual_weighed_kg) || 0,
            render: (u) => esc(fmtWeight(u.actual_weighed_kg)),
          },
          {
            key: "weight_diff_kg",
            label: "Перевес",
            align: "right",
            sortValue: (u) => Number(u.weight_diff_kg) || 0,
            render: (u) => `<div class="cell-stack">
              <span>+${esc(fmtWeight(u.weight_diff_kg))}</span>
              <span class="cell-sub">${esc(fmtPct(u.weight_diff_pct, { signed: true }))}</span>
            </div>`,
          },
          {
            key: "unbilled_rub",
            label: "Недовыставлено",
            align: "right",
            sortValue: (u) => Number(u.unbilled_rub) || 0,
            render: (u) => `<span class="t-body-strong">${esc(fmtMoney(u.unbilled_rub))}</span>`,
          },
        ],
      });
    } else if (state.tab === "vat") {
      const sumFreeze = vatUpds.reduce((s, u) => s + (Number(u.freeze_cost_rub) || 0), 0);
      activeTable = createDataTable(host, {
        rows: vatUpds,
        pageSize: 25,
        compact: true,
        tallRows: true,
        emptyIcon: "check",
        emptyText: "Ошибок НДС не найдено",
        summaryText: `Показано ${fmtInt(vatUpds.length)} УПД · заморозка оборотки ${fmtMoney(sumFreeze)} (за год: ${fmtInt(acc.vat_doc_errors_cnt)} документов)`,
        rowHref: (u) => `#/upd/${encodeURIComponent(u.upd_code)}`,
        defaultSort: { key: "freeze_cost_rub", dir: "desc" },
        columns: [
          {
            key: "upd_code",
            label: "УПД и дата",
            render: (u) => `<div class="cell-stack">
              <span>${EntityLink("upd", u.upd_code, u.upd_code)}</span>
              <span class="cell-sub">${esc(fmtIsoDate(u.ship_date))}</span>
            </div>`,
          },
          {
            key: "client_name",
            label: "Клиент",
            render: (u) => EntityLink("client", u.client_id, u.client_name, { className: "cell-ellipsis" }),
          },
          {
            key: "doc_channel",
            label: "Канал",
            render: (u) => esc(u.doc_channel || "—"),
          },
          {
            key: "vat_rate",
            label: "Ставка НДС",
            sortValue: (u) => Number(u.vat_rate) || 0,
            render: (u) => {
              const rate = Math.round((Number(u.vat_rate) || 0) * 100);
              const expected = Math.round((Number(u.expected_vat_rate) || 0) * 100);
              const mismatch = rate !== expected;
              return StatusChip(
                mismatch
                  ? `${fmtPct(rate, { digits: 0 })} вместо ${fmtPct(expected, { digits: 0 })}`
                  : `${fmtPct(rate, { digits: 0 })} · перевыпуск`,
                mismatch ? "critical" : "warning"
              );
            },
          },
          {
            key: "doc_delay_days",
            label: "Задержка",
            align: "right",
            sortValue: (u) => Number(u.doc_delay_days) || 0,
            render: (u) => esc(u.doc_delay_days ? fmtDaysCount(u.doc_delay_days) : "—"),
          },
          {
            key: "freeze_cost_rub",
            label: "Заморозка",
            align: "right",
            sortValue: (u) => Number(u.freeze_cost_rub) || 0,
            render: (u) => `<span class="t-body-strong">${esc(fmtMoney(u.freeze_cost_rub))}</span>`,
          },
        ],
      });
    } else {
      const sumClaims = openClaims.reduce((s, c) => s + (Number(c.claim_amount_rub) || 0), 0);
      const sumVatOver = openClaims.reduce((s, c) => s + (Number(c.vat_overpaid_rub) || 0), 0);
      activeTable = createDataTable(host, {
        rows: openClaims,
        pageSize: 25,
        compact: true,
        tallRows: true,
        emptyIcon: "check",
        emptyText: "Все претензии закрыты корректировочными УКД",
        summaryText: `Показано ${fmtInt(openClaims.length)} претензий на ${fmtMoney(sumClaims)} · переплата НДС ${fmtMoney(sumVatOver)}`,
        rowHref: (c) => `#/upd/${encodeURIComponent(c.upd_code)}`,
        defaultSort: { key: "vat_overpaid_rub", dir: "desc" },
        columns: [
          {
            key: "upd_code",
            label: "УПД и дата",
            render: (c) => `<div class="cell-stack">
              <span>${EntityLink("upd", c.upd_code, c.upd_code)}</span>
              <span class="cell-sub">${esc(fmtIsoDate(c.claim_date))}</span>
            </div>`,
          },
          {
            key: "client_name",
            label: "Клиент",
            render: (c) => EntityLink("client", c.client_id, c.client_name, { className: "cell-ellipsis-sm" }),
          },
          {
            key: "claim_type",
            label: "Причина",
            render: (c) =>
              `<span class="t-label text-secondary cell-ellipsis" title="${esc(c.claim_type)}">${esc(c.claim_type)}</span>`,
          },
          {
            key: "claimed_kg",
            label: "Объём",
            align: "right",
            sortValue: (c) => Number(c.claimed_kg) || 0,
            render: (c) => esc(fmtWeight(c.claimed_kg)),
          },
          {
            key: "claim_amount_rub",
            label: "Сумма",
            align: "right",
            sortValue: (c) => Number(c.claim_amount_rub) || 0,
            render: (c) => esc(fmtMoney(c.claim_amount_rub)),
          },
          {
            key: "vat_overpaid_rub",
            label: "Переплата НДС",
            align: "right",
            sortValue: (c) => Number(c.vat_overpaid_rub) || 0,
            render: (c) => `<span class="t-body-strong">${esc(fmtMoney(c.vat_overpaid_rub))}</span>`,
          },
        ],
      });
    }
  }

  async function handleClick(e) {
    const tabBtn = e.target.closest("[data-recon-tab]");
    if (tabBtn && container.contains(tabBtn)) {
      const next = tabBtn.getAttribute("data-recon-tab");
      if (next && next !== state.tab) {
        state.tab = next;
        renderView();
      }
      return;
    }

    const singleBtn = e.target.closest("[data-recon-confirm]");
    if (singleBtn && container.contains(singleBtn)) {
      const payId = Number(singleBtn.getAttribute("data-recon-confirm"));
      singleBtn.disabled = true;
      await confirmPayment(payId);
      showToast(`Платёж №${fmtInt(payId)} подтверждён и разнесён`);
      if (typeof ctx?.refreshShell === "function") ctx.refreshShell();
      renderView();
      return;
    }

    const bulkBtn = e.target.closest("[data-recon-bulk]");
    if (bulkBtn && container.contains(bulkBtn)) {
      const unmatchedAll = collectUnmatchedPayments(today, entities);
      const targets = unmatchedAll.filter(
        (p) => !isPaymentConfirmed(p.pay_id) && p.confidence_pct >= 95
      );
      if (targets.length === 0) return;

      const totalRub = targets.reduce((s, p) => s + (Number(p.amount_rub) || 0), 0);
      const ok = await showConfirmDialog({
        title: "Подтвердить массовую разноску?",
        message: `Будут подтверждены ${fmtInt(targets.length)} платежей с уверенностью сопоставления от 95 % на общую сумму ${fmtMoney(totalRub)}.`,
        confirmLabel: `Подтвердить (${fmtInt(targets.length)})`,
        cancelLabel: "Отмена",
      });
      if (!ok) return;

      await confirmPaymentsBulk(targets.map((p) => p.pay_id));
      showToast(`Разнесено ${fmtInt(targets.length)} платежей на ${fmtMoney(totalRub)}`);
      if (typeof ctx?.refreshShell === "function") ctx.refreshShell();
      renderView();
    }
  }

  const cleanup = () => {
    destroyTable();
    container.removeEventListener("click", handleClick);
  };
  container.addEventListener("click", handleClick);
  container._reconCleanup = cleanup;

  renderView();
  return cleanup;
}

export function render(container, ctx) {
  const initialTab = ctx?.query?.tab || "payments";
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-left">
        <h1 class="t-h1">Разноска платежей</h1>
        <div class="t-label text-secondary">Сверка банковских выписок, весовых расхождений в УПД, ставок НДС и претензий</div>
      </div>
    </div>
    <div id="reconRootHost"></div>
  `;

  const host = container.querySelector("#reconRootHost");
  return renderReconTab(host, ctx, initialTab);
}
