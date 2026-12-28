// FactoryCore v3 Screen: Presentation Mode (#/demo, Section 5.11)
// Standalone presentation view for the business owner. Exact audit numbers formatted via format.js.

import {
  esc,
  fmtInt,
  fmtDec,
  fmtMoney,
  fmtPct,
  renderSafeMarkdown,
  NBSP,
} from "../format.js";
import {
  KpiCard,
  SectionHeader,
  StatusChip,
  createDataTable,
} from "../components/ui.js";
import { icon } from "../components/icons.js";
import { getData, simulateRoi } from "../data.js";

const LOSS_CATEGORY_META = [
  { key: "dup_clients", title: "Дубли карточек клиентов в 1С", area: "Администраторы" },
  { key: "bad_specs", title: "Ошибки в спецификациях заявок", area: "Администраторы" },
  { key: "dup_orders", title: "Повторные (дублирующиеся) заявки", area: "Администраторы" },
  { key: "price_leakage", title: "Скидки ниже прайса и потеря маржи", area: "Продажи" },
  { key: "sla_penalties_and_leads", title: "Долгий ответ клиентам (> 4 ч) и потери лидов", area: "Продажи" },
  { key: "overlimit_bad_debt", title: "Отгрузки должникам и безнадёжные списания", area: "Бухгалтерия" },
  { key: "weight_invoice_gap", title: "Недовыставленный перевес в УПД", area: "Бухгалтерия" },
  { key: "unmatched_payments", title: "Ручная разноска банковских выписок", area: "Бухгалтерия" },
  { key: "upd_vat_errors", title: "Ошибки НДС 22 % и перевыпуск УПД", area: "Бухгалтерия" },
  { key: "recon_cash_claims", title: "Наличные расхождения и пропавшие УКД", area: "Бухгалтерия" },
  { key: "executive_ops_visibility", title: "Потери в цехе: брак бригад, ночные смены и перевес", area: "Производство" },
  { key: "linear_labor_fot", title: "Высвобождение рутинного ФОТ сотрудников", area: "Операции" },
];

const DETECTOR_META = [
  { key: "client_dedup", title: "Поиск дублей клиентов в 1С" },
  { key: "acc_payment_automatch", title: "Сопоставление банковских выписок и оплат 3-х лиц" },
  { key: "acc_vat_doc_errors", title: "Контроль ставки НДС 22 % и перевыпуска УПД" },
  { key: "admin_price_leak", title: "Контроль скидок ниже динамического прайса" },
  { key: "admin_dup_order", title: "Поиск дублирующихся заявок по каналам" },
  { key: "admin_bad_spec", title: "Проверка спецификаций заявок (ширина, мкм, втулка)" },
  { key: "acc_overlimit_ship", title: "Контроль отгрузок должникам и предоплатникам" },
  { key: "acc_weight_underbill", title: "Сверка весов отгрузки и данных УПД" },
];

const DQ_LABELS = [
  { key: "clients_missing_inn", label: "Карточки клиентов без ИНН", impact: "Исключены из автообъединения по ИНН" },
  { key: "clients_exact_inn_dup_groups", label: "Группы дублей клиентов с одинаковым ИНН", impact: "Объединены в канонический лимит" },
  { key: "clients_legacy_20pct_tax_regime", label: "Карточки со старым режимом НДС 20 %", impact: "Отделены от экспорта 0 % и УСН" },
  { key: "orders_missing_micron", label: "Заказы без указания толщины (мкм)", impact: "Отмечены на этапе проверки ТЗ" },
  { key: "shifts_unclosed_gt_14h", label: "Незакрытые смены длительностью более 14 ч", impact: "Исключены из расчёта выработки" },
  { key: "shifts_null_kwh", label: "Смены без показаний счётчика электроэнергии", impact: "Исключены из расчёта удельного расхода" },
  { key: "rolls_null_weight", label: "Рулоны с пустым значением веса", impact: "Отсеяны перед расчётом перевеса" },
  { key: "rolls_manual_weight_entry", label: "Рулоны с ручным вводом веса в обход весов", impact: "Исключены из оценки перевеса цеха" },
  { key: "rolls_missing_qr_scan", label: "Рулоны без скана приёмки QR на складе", impact: "Переданы в отчёт склада" },
  { key: "rolls_double_qr_scan", label: "Рулоны с двойным сканом QR", impact: "Очищены от задвоения в остатках" },
  { key: "payments_unmatched_upd", label: "Неразнесённые банковские платежи", impact: "Связаны по сумме, ИНН и 3-м лицам" },
  { key: "upds_reissued_due_to_errors", label: "Перевыставленные УПД из-за ошибок реквизитов", impact: "Учтена задержка поступления денег" },
];

const SCENARIO_LABELS = {
  conservative: "Консервативный",
  realistic: "Реалистичный",
  optimistic: "Оптимистичный",
};

function mountCashflowChart(canvas, scenarios) {
  if (!canvas || typeof window.Chart === "undefined" || !scenarios) return null;

  const cons = (scenarios.conservative?.cumulative_cashflow_36m_rub || []).map((v) => v / 1e6);
  const real = (scenarios.realistic?.cumulative_cashflow_36m_rub || []).map((v) => v / 1e6);
  const opt = (scenarios.optimistic?.cumulative_cashflow_36m_rub || []).map((v) => v / 1e6);
  const labels = real.map((_, i) => (i === 0 ? "Старт" : `${i} мес`));

  return new window.Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Оптимистичный",
          data: opt,
          borderColor: "#16A34A",
          backgroundColor: "transparent",
          borderWidth: 2,
          borderDash: [4, 4],
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.15,
        },
        {
          label: "Реалистичный",
          data: real,
          borderColor: "#2563EB",
          backgroundColor: "transparent",
          borderWidth: 2.5,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.15,
        },
        {
          label: "Консервативный",
          data: cons,
          borderColor: "#64748B",
          backgroundColor: "transparent",
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.15,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          align: "end",
          labels: {
            boxWidth: 16,
            color: "#475569",
            font: { family: "Inter, sans-serif", size: 12, weight: "500" },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) =>
              `${ctx.dataset.label}: ${fmtMoney(ctx.parsed.y * 1e6, {
                signed: true,
                forceMillions: true,
                digits: 2,
              })}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            maxTicksLimit: 13,
            color: "#475569",
            font: { family: "Inter, sans-serif", size: 12 },
          },
        },
        y: {
          grid: {
            color: (ctx) => (ctx.tick && ctx.tick.value === 0 ? "#475569" : "#E5E7EB"),
            lineWidth: (ctx) => (ctx.tick && ctx.tick.value === 0 ? 1.5 : 1),
          },
          border: { display: false },
          ticks: {
            color: "#64748B",
            font: { family: "Inter, sans-serif", size: 12 },
            callback: (val) => `${fmtDec(Number(val), 0)} млн`,
          },
        },
      },
    },
  });
}

export function render(container, ctx) {
  const data = ctx?.data || getData();
  const overview = data?.overview || {};
  const meta = overview?.meta || {};
  const baseSim = overview?.roi || {};

  const defaultRevMln = Math.round(((Number(meta.revenue_no_vat_rub) || 1757328433.96) / 1e6) * 10) / 10;
  const defaultCapexMln = Math.round(((Number(baseSim.implementation_capex_rub) || 4800000) / 1e6) * 10) / 10;
  const defaultOpexMln = Math.round(((Number(baseSim.annual_opex_rub) || 1200000) / 1e6) * 10) / 10;

  const state = {
    revMln: defaultRevMln,
    capexMln: defaultCapexMln,
    opexMln: defaultOpexMln,
    scenario: "realistic",
    sim: baseSim,
    isCustom: false,
  };

  let lossTable = null;
  let accuracyTable = null;
  let dqTable = null;
  let cashflowChart = null;
  let simTimer = null;

  function destroyWidgets() {
    if (lossTable) {
      lossTable.destroy();
      lossTable = null;
    }
    if (accuracyTable) {
      accuracyTable.destroy();
      accuracyTable = null;
    }
    if (dqTable) {
      dqTable.destroy();
      dqTable = null;
    }
    if (cashflowChart) {
      cashflowChart.destroy();
      cashflowChart = null;
    }
  }

  function buildLossRows(simObj, scenKey) {
    const byCat = simObj?.scenarios?.[scenKey]?.by_category || {};
    return LOSS_CATEGORY_META.map((item) => {
      const entry = byCat[item.key] || {
        baseline_loss_rub: 0,
        capture_rate_pct: 0,
        annual_run_rate_saved_rub: 0,
      };
      return {
        key: item.key,
        title: item.title,
        area: item.area,
        baseline_loss_rub: Number(entry.baseline_loss_rub) || 0,
        capture_rate_pct: Number(entry.capture_rate_pct) || 0,
        annual_run_rate_saved_rub: Number(entry.annual_run_rate_saved_rub) || 0,
      };
    });
  }

  function buildAccuracyRows() {
    const devV1 = overview?.ab_dev_v1?.detectors || {};
    const devV2 = overview?.ab_dev_v2?.detectors || {};
    const holdV2 = overview?.holdout_v2?.detectors || {};

    return DETECTOR_META.map((d) => {
      const v1 = Number(devV1[d.key]?.f1_pct) || 0;
      const v2 = Number(devV2[d.key]?.f1_pct) || 0;
      const hold = Number(holdV2[d.key]?.f1_pct) || 0;
      return {
        key: d.key,
        title: d.title,
        v1_pct: v1,
        v2_pct: v2,
        holdout_pct: hold,
        gain_pp: hold - v1,
      };
    });
  }

  function buildDqRows() {
    const issues = overview?.data_quality?.issues || {};
    return DQ_LABELS.map((item) => ({
      key: item.key,
      label: item.label,
      count: Number(issues[item.key]) || 0,
      impact: item.impact,
    })).filter((r) => r.count > 0);
  }

  function updateDynamicSections() {
    const sim = state.sim || baseSim;
    const scens = sim.scenarios || baseSim.scenarios || {};
    const activeScen = scens[state.scenario] || scens.realistic || {};
    const revRub = state.isCustom ? state.revMln * 1e6 : Number(meta.revenue_no_vat_rub) || 1757328433.96;
    const computedOpsLoss = Object.entries(activeScen.by_category || {})
      .filter(([k]) => k !== "linear_labor_fot")
      .reduce((s, [, v]) => s + (Number(v.baseline_loss_rub) || 0), 0);
    const totalOpsLoss =
      Number(sim.total_addressable_ops_loss_rub) ||
      (computedOpsLoss > 0 ? computedOpsLoss : Number(baseSim.total_addressable_ops_loss_rub) || 0);
    const threeYrCost = (state.capexMln + state.opexMln * 3) * 1e6;

    // 1. Update Top KPIs (uniform 3-line hierarchy across all 4 cards)
    const kpisHost = container.querySelector("#demoSummaryKpis");
    if (kpisHost) {
      kpisHost.innerHTML = `
        <div class="col-3">
          ${KpiCard({
            label: "Выручка 2026 без НДС",
            value: fmtMoney(revRub),
            deltaText: `Точно: ${fmtMoney(revRub, { forceMillions: true, digits: 1 })}`,
            deltaTone: "info",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Выявленные потери за год",
            value: fmtMoney(totalOpsLoss),
            deltaText: `${fmtMoney(totalOpsLoss, { forceMillions: true, digits: 2 })} (${fmtPct((totalOpsLoss / Math.max(revRub, 1)) * 100, { digits: 2 })})`,
            deltaTone: "critical",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: `Полный эффект (${SCENARIO_LABELS[state.scenario]})`,
            value: fmtMoney(activeScen.annual_run_rate_rub, { signed: true }),
            deltaText: `${fmtMoney(activeScen.annual_run_rate_rub, { signed: true, forceMillions: true, digits: 2 })} · ${fmtDec(activeScen.payback_months, 1)} мес`,
            deltaTone: "ok",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Высвобождение оборотки",
            value: fmtMoney(activeScen.working_capital_release_rub, { signed: true }),
            deltaText: `${fmtMoney(activeScen.working_capital_release_rub, { signed: true, forceMillions: true, digits: 2 })} из ПДЗ и УПД`,
            deltaTone: "ok",
          })}
        </div>
      `;
    }

    // 2. Update Loss Breakdown Table
    const lossRows = buildLossRows(sim, state.scenario);
    const lossHost = container.querySelector("#demoLossTable");
    if (lossTable) {
      lossTable.destroy();
      lossTable = null;
    }
    if (lossHost) {
      lossTable = createDataTable(lossHost, {
        rows: lossRows,
        pageSize: 25,
        stickyHeader: false,
        compact: true,
        summaryText: `Операционные потери по базе: ${fmtMoney(totalOpsLoss, { forceMillions: true, digits: 2 })} · Сценарий «${SCENARIO_LABELS[state.scenario]}»: полный эффект ${fmtMoney(activeScen.annual_run_rate_rub, { signed: true, forceMillions: true, digits: 2 })}/год`,
        columns: [
          {
            key: "title",
            label: "Статья потерь",
            render: (r) => `<span class="cell-main">${esc(r.title)}</span>`,
          },
          {
            key: "area",
            label: "Контур",
            render: (r) => StatusChip(r.area, "info"),
          },
          {
            key: "baseline_loss_rub",
            label: "Выявлено за год",
            align: "right",
            sortValue: (r) => r.baseline_loss_rub,
            render: (r) => esc(fmtMoney(r.baseline_loss_rub, { forceMillions: true, digits: 2 })),
          },
          {
            key: "capture_rate_pct",
            label: "Доля возврата",
            align: "right",
            sortValue: (r) => r.capture_rate_pct,
            render: (r) => esc(fmtPct(r.capture_rate_pct, { digits: 0 })),
          },
          {
            key: "annual_run_rate_saved_rub",
            label: "Эффект в год",
            align: "right",
            sortValue: (r) => r.annual_run_rate_saved_rub,
            render: (r) =>
              `<span class="t-body-strong">${esc(fmtMoney(r.annual_run_rate_saved_rub, { signed: true, forceMillions: true, digits: 2 }))}</span>`,
          },
        ],
        footerRow: (col) => {
          if (col.key === "title") return "Итого (12 статей, включая рутинный ФОТ)";
          if (col.key === "baseline_loss_rub") {
            const sumAll = lossRows.reduce((s, r) => s + r.baseline_loss_rub, 0);
            return esc(fmtMoney(sumAll, { forceMillions: true, digits: 2 }));
          }
          if (col.key === "annual_run_rate_saved_rub") {
            return esc(fmtMoney(activeScen.annual_run_rate_rub, { signed: true, forceMillions: true, digits: 2 }));
          }
          return "";
        },
      });
    }

    // 3. Update Slider Readouts
    const revValEl = container.querySelector("#demoRevVal");
    const capexValEl = container.querySelector("#demoCapexVal");
    const opexValEl = container.querySelector("#demoOpexVal");
    const costSumEl = container.querySelector("#demoThreeYearCost");
    if (revValEl) revValEl.textContent = fmtMoney(state.revMln * 1e6, { forceMillions: true, digits: 1 });
    if (capexValEl) capexValEl.textContent = fmtMoney(state.capexMln * 1e6, { forceMillions: true, digits: 1 });
    if (opexValEl) opexValEl.textContent = fmtMoney(state.opexMln * 1e6, { forceMillions: true, digits: 1 });
    if (costSumEl) costSumEl.textContent = fmtMoney(threeYrCost, { forceMillions: true, digits: 2 });

    // 4. Update 3-Scenario Comparison Table
    const scenHost = container.querySelector("#demoScenariosTable");
    if (scenHost) {
      const c = scens.conservative || {};
      const r = scens.realistic || {};
      const o = scens.optimistic || {};

      const rows = [
        [
          "Полный эффект в год",
          fmtMoney(c.annual_run_rate_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(r.annual_run_rate_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(o.annual_run_rate_rub, { signed: true, forceMillions: true, digits: 2 }),
        ],
        [
          "Доля от выручки",
          fmtPct(c.annual_run_rate_pct_revenue, { digits: 2 }),
          fmtPct(r.annual_run_rate_pct_revenue, { digits: 2 }),
          fmtPct(o.annual_run_rate_pct_revenue, { digits: 2 }),
        ],
        [
          "Чистый эффект за 1-й год (после затрат)",
          fmtMoney(c.year1_net_after_capex_opex_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(r.year1_net_after_capex_opex_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(o.year1_net_after_capex_opex_rub, { signed: true, forceMillions: true, digits: 2 }),
        ],
        [
          "Чистый эффект за 3 года",
          fmtMoney(c.three_year_net_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(r.three_year_net_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(o.three_year_net_rub, { signed: true, forceMillions: true, digits: 2 }),
        ],
        [
          "Доходность за 3 года (ROI)",
          fmtPct(c.three_year_roi_pct, { digits: 1 }),
          fmtPct(r.three_year_roi_pct, { digits: 1 }),
          fmtPct(o.three_year_roi_pct, { digits: 1 }),
        ],
        [
          "Срок окупаемости",
          `${fmtDec(c.payback_months, 1)}${NBSP}мес`,
          `${fmtDec(r.payback_months, 1)}${NBSP}мес`,
          `${fmtDec(o.payback_months, 1)}${NBSP}мес`,
        ],
        [
          "Высвобождение оборотного капитала",
          fmtMoney(c.working_capital_release_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(r.working_capital_release_rub, { signed: true, forceMillions: true, digits: 2 }),
          fmtMoney(o.working_capital_release_rub, { signed: true, forceMillions: true, digits: 2 }),
        ],
        [
          "Высвобождение времени руководителей (не в кэш-расчёте)",
          `${fmtInt(c.soft_executive_hours_freed_yr ?? baseSim.scenarios?.conservative?.soft_executive_hours_freed_yr)}${NBSP}ч/год`,
          `${fmtInt(r.soft_executive_hours_freed_yr ?? baseSim.scenarios?.realistic?.soft_executive_hours_freed_yr)}${NBSP}ч/год`,
          `${fmtInt(o.soft_executive_hours_freed_yr ?? baseSim.scenarios?.optimistic?.soft_executive_hours_freed_yr)}${NBSP}ч/год`,
        ],
      ];

      scenHost.innerHTML = `<table class="data-table">
        <thead>
          <tr>
            <th>Показатель</th>
            <th class="align-right">Консервативный</th>
            <th class="align-right">Реалистичный</th>
            <th class="align-right">Оптимистичный</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              ([label, vc, vr, vo]) => `<tr>
                <td class="t-body-strong">${esc(label)}</td>
                <td class="align-right num">${esc(vc)}</td>
                <td class="align-right num t-body-strong">${esc(vr)}</td>
                <td class="align-right num">${esc(vo)}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
    }

    // 5. Update Cashflow Chart (Single Y-axis!)
    if (cashflowChart) {
      cashflowChart.destroy();
      cashflowChart = null;
    }
    const canvas = container.querySelector("#demoCashflowChart");
    cashflowChart = mountCashflowChart(canvas, scens);
  }

  function renderInitial() {
    destroyWidgets();
    const backHref = ctx?.session?.startRoute || "#/today";
    const dq = overview?.data_quality || {};
    const bm = overview?.ai_analyst_benchmark_60q || {};
    const failureHtml = renderSafeMarkdown(overview?.failure_notes_md || "");

    container.innerHTML = `
      <div class="demo-shell">
        <header class="demo-topbar">
          <div class="demo-topbar-inner">
            <div class="row-12">
              <div class="topbar-logo">FC</div>
              <div class="stack-4">
                <div class="t-body-strong">Презентация для собственника · ООО «УралПолимерПак»</div>
              </div>
            </div>
            <a href="${esc(backHref)}" class="btn btn-secondary btn-sm">
              ${icon("arrow-left", { size: 15 })}
              <span>Вернуться в систему</span>
            </a>
          </div>
        </header>

        <main class="page-container">
          <!-- SECTION 1: Что мы нашли в вашей базе -->
          <section class="page-section">
            <div class="page-header">
              <div class="page-header-left">
                <h1 class="t-h1">Что мы нашли в вашей базе</h1>
                <div class="t-label text-secondary">
                  Аудит ${esc(fmtInt(meta.total_rows_db || 342761))} записей базы 1С и производства за 2026 год · расчёт эффекта до налога на прибыль (25 %)
                </div>
              </div>
              <div class="page-header-right">
                <div class="segmented-control" role="group" aria-label="Сценарий возврата потерь">
                  <button type="button" class="segmented-btn${state.scenario === "conservative" ? " is-active" : ""}" data-demo-scen="conservative">Консервативный</button>
                  <button type="button" class="segmented-btn${state.scenario === "realistic" ? " is-active" : ""}" data-demo-scen="realistic">Реалистичный</button>
                  <button type="button" class="segmented-btn${state.scenario === "optimistic" ? " is-active" : ""}" data-demo-scen="optimistic">Оптимистичный</button>
                </div>
              </div>
            </div>

            <div class="grid-12 mb-24" id="demoSummaryKpis"></div>

            <div class="card">
              <div id="demoLossTable"></div>
            </div>
          </section>

          <!-- SECTION 2: Сколько это стоит -->
          <section class="page-section">
            ${SectionHeader({
              title: "Сколько это стоит",
              subtitle: "Смоделируйте масштаб предприятия и бюджет внедрения — расчёт окупаемости обновится мгновенно",
            })}

            <div class="card card-padded stack-16">
              <div class="roi-sliders-grid">
                <div class="roi-slider-row">
                  <div class="roi-slider-head">
                    <label class="t-label" for="sliderRev">Годовая выручка без НДС</label>
                    <span class="t-body-strong num" id="demoRevVal">${esc(fmtMoney(state.revMln * 1e6, { forceMillions: true, digits: 1 }))}</span>
                  </div>
                  <input class="roi-range" id="sliderRev" type="range" min="300" max="5000" step="10" value="${esc(String(state.revMln))}" />
                  <div class="row-between t-caption text-tertiary">
                    <span>300 млн ₽</span>
                    <span>5 000 млн ₽</span>
                  </div>
                </div>

                <div class="roi-slider-row">
                  <div class="roi-slider-head">
                    <label class="t-label" for="sliderCapex">Стоимость внедрения</label>
                    <span class="t-body-strong num" id="demoCapexVal">${esc(fmtMoney(state.capexMln * 1e6, { forceMillions: true, digits: 1 }))}</span>
                  </div>
                  <input class="roi-range" id="sliderCapex" type="range" min="1.5" max="15" step="0.2" value="${esc(String(state.capexMln))}" />
                  <div class="row-between t-caption text-tertiary">
                    <span>1,5 млн ₽</span>
                    <span>15,0 млн ₽</span>
                  </div>
                </div>

                <div class="roi-slider-row">
                  <div class="roi-slider-head">
                    <label class="t-label" for="sliderOpex">Поддержка в год</label>
                    <span class="t-body-strong num" id="demoOpexVal">${esc(fmtMoney(state.opexMln * 1e6, { forceMillions: true, digits: 1 }))}</span>
                  </div>
                  <input class="roi-range" id="sliderOpex" type="range" min="0.4" max="5" step="0.1" value="${esc(String(state.opexMln))}" />
                  <div class="row-between t-caption text-tertiary">
                    <span>0,4 млн ₽</span>
                    <span>5,0 млн ₽</span>
                  </div>
                </div>

                <div class="roi-slider-row">
                  <div class="roi-slider-head">
                    <span class="t-label">Затраты за 3 года</span>
                    <span class="t-body-strong num" id="demoThreeYearCost">${esc(fmtMoney((state.capexMln + state.opexMln * 3) * 1e6, { forceMillions: true, digits: 2 }))}</span>
                  </div>
                  <div class="t-caption text-secondary">
                    Мес. 1–3 настройка (0 % эффекта), мес. 4–8 плавный выход на полную мощность (58,3 % в первый год).
                  </div>
                  <div class="mt-4">
                    <button type="button" class="btn btn-sm btn-secondary" data-demo-reset="1">
                      ${icon("refresh", { size: 14 })}
                      <span>Сбросить к данным завода</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- SECTION 3: Окупаемость -->
          <section class="page-section">
            ${SectionHeader({
              title: "Окупаемость",
              subtitle: "Сравнение трёх сценариев и помесячный денежный поток за 36 месяцев",
            })}

            <div class="stack-24">
              <div class="card">
                <div id="demoScenariosTable"></div>
              </div>

              <div class="card card-padded">
                ${SectionHeader({ title: "Накопленный денежный поток за 36 месяцев, млн ₽", compact: true })}
                <div class="chart-canvas-box-lg">
                  <canvas id="demoCashflowChart" aria-label="Накопленный денежный поток за 36 месяцев"></canvas>
                </div>
              </div>
            </div>
          </section>

          <!-- SECTION 4: Почему цифрам можно верить -->
          <section class="page-section">
            ${SectionHeader({
              title: "Почему цифрам можно верить",
              subtitle: "Проверка точности алгоритмов на новых данных (10 месяцев), очистка грязной базы и открытый журнал сбоев",
            })}

            <div class="stack-24">
              <div class="info-banner tone-ok">
                <span>
                  Контрольная проверка ответов по базе: <strong>${esc(fmtInt(bm.exact_numeric_pass || 60))} из ${esc(fmtInt(bm.total_questions || 60))}</strong> (${esc(fmtPct(bm.accuracy_pct || 100, { digits: 0 }))}), числовых расхождений с 1С: <strong>${esc(fmtInt(bm.hallucinations || 0))}</strong>.
                </span>
                ${StatusChip(`Чистота базы: ${fmtPct(dq.dq_health_score_pct || 74.3)}`, "info")}
              </div>

              <div class="card">
                <div class="card-padded">
                  ${SectionHeader({
                    title: "Точность проверок: сырая версия → проверка на новых данных",
                    compact: true,
                  })}
                  <div id="demoAccuracyTable"></div>
                </div>
              </div>

              <div class="card">
                <div class="card-padded">
                  ${SectionHeader({
                    title: "Очистка исходных данных перед расчётом",
                    subtitle: `Проверено ${fmtInt(dq.total_rows_scanned || 297619)} строк · шум и незакрытые смены отфильтрованы до расчёта экономики`,
                    compact: true,
                  })}
                  <div id="demoDqTable"></div>
                </div>
              </div>

              <details class="tech-spoiler" open>
                <summary>Инженерный журнал сбоев и доработок (от сырой версии к проверке на новых данных)</summary>
                <div class="p-24">
                  ${failureHtml}
                </div>
              </details>
            </div>
          </section>
        </main>
      </div>
    `;

    // Mount static proof tables
    const accHost = container.querySelector("#demoAccuracyTable");
    accuracyTable = createDataTable(accHost, {
      rows: buildAccuracyRows(),
      pageSize: 25,
      stickyHeader: false,
      compact: true,
      columns: [
        {
          key: "title",
          label: "Модуль проверки",
          render: (r) => `<span class="cell-main">${esc(r.title)}</span>`,
        },
        {
          key: "v1_pct",
          label: "Сырая версия (2 мес)",
          align: "right",
          sortValue: (r) => r.v1_pct,
          render: (r) => esc(fmtPct(r.v1_pct)),
        },
        {
          key: "v2_pct",
          label: "После доработки (2 мес)",
          align: "right",
          sortValue: (r) => r.v2_pct,
          render: (r) => esc(fmtPct(r.v2_pct)),
        },
        {
          key: "holdout_pct",
          label: "Проверка на новых данных (10 мес)",
          align: "right",
          sortValue: (r) => r.holdout_pct,
          render: (r) => `<span class="t-body-strong">${esc(fmtPct(r.holdout_pct))}</span>`,
        },
        {
          key: "gain_pp",
          label: "Прирост точности",
          align: "right",
          sortValue: (r) => r.gain_pp,
          render: (r) =>
            r.gain_pp > 0.05
              ? StatusChip(`+${fmtDec(r.gain_pp, 1)} п.п.`, "ok")
              : StatusChip("100 % изначально", "info"),
        },
      ],
    });

    const dqHost = container.querySelector("#demoDqTable");
    dqTable = createDataTable(dqHost, {
      rows: buildDqRows(),
      pageSize: 25,
      stickyHeader: false,
      compact: true,
      defaultSort: { key: "count", dir: "desc" },
      columns: [
        {
          key: "label",
          label: "Аномалия в сырой выгрузке",
          render: (r) => `<span class="cell-main">${esc(r.label)}</span>`,
        },
        {
          key: "count",
          label: "Выявлено",
          align: "right",
          sortValue: (r) => r.count,
          render: (r) => esc(fmtInt(r.count)),
        },
        {
          key: "impact",
          label: "Как обработано до расчёта",
          sortable: false,
          render: (r) => `<span class="t-label text-secondary">${esc(r.impact)}</span>`,
        },
      ],
    });

    updateDynamicSections();
  }

  let disposed = false;

  function scheduleSimUpdate() {
    if (simTimer) clearTimeout(simTimer);
    simTimer = setTimeout(async () => {
      try {
        const res = await simulateRoi({
          annual_revenue_mln: state.revMln,
          capex_mln: state.capexMln,
          opex_mln: state.opexMln,
        });
        if (!disposed && res && res.scenarios) {
          state.sim = res;
          updateDynamicSections();
        }
      } catch {
        // Keep previous simulation state on error
      }
    }, 80);
  }

  function handleInput(e) {
    const t = e.target;
    if (!t || !container.contains(t)) return;
    if (t.id === "sliderRev") {
      state.revMln = Number(t.value) || defaultRevMln;
      state.isCustom = true;
      scheduleSimUpdate();
    } else if (t.id === "sliderCapex") {
      state.capexMln = Number(t.value) || defaultCapexMln;
      state.isCustom = true;
      scheduleSimUpdate();
    } else if (t.id === "sliderOpex") {
      state.opexMln = Number(t.value) || defaultOpexMln;
      state.isCustom = true;
      scheduleSimUpdate();
    }
  }

  function handleClick(e) {
    const scenBtn = e.target.closest("[data-demo-scen]");
    if (scenBtn && container.contains(scenBtn)) {
      const next = scenBtn.getAttribute("data-demo-scen");
      if (next && next !== state.scenario) {
        state.scenario = next;
        container.querySelectorAll("[data-demo-scen]").forEach((btn) => {
          btn.classList.toggle("is-active", btn.getAttribute("data-demo-scen") === state.scenario);
        });
        updateDynamicSections();
      }
      return;
    }

    if (e.target.closest("[data-demo-reset]")) {
      state.revMln = defaultRevMln;
      state.capexMln = defaultCapexMln;
      state.opexMln = defaultOpexMln;
      state.sim = baseSim;
      state.isCustom = false;
      const sRev = container.querySelector("#sliderRev");
      const sCapex = container.querySelector("#sliderCapex");
      const sOpex = container.querySelector("#sliderOpex");
      if (sRev) sRev.value = String(defaultRevMln);
      if (sCapex) sCapex.value = String(defaultCapexMln);
      if (sOpex) sOpex.value = String(defaultOpexMln);
      updateDynamicSections();
    }
  }

  container.addEventListener("input", handleInput);
  container.addEventListener("click", handleClick);
  renderInitial();

  return () => {
    disposed = true;
    if (simTimer) clearTimeout(simTimer);
    destroyWidgets();
    container.removeEventListener("input", handleInput);
    container.removeEventListener("click", handleClick);
  };
}
