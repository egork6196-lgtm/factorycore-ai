// FactoryCore v3 Director Start Screen «Сегодня» (Section 5.1)
// Designed strictly for the 5-second test at 1440x900: Rows 0, 1, and 2 fit above the fold.

import {
  esc,
  fmtInt,
  fmtDec,
  fmtMoney,
  fmtMoneyCompact,
  fmtMoneyExact,
  fmtPct,
  fmtTons,
  fmtHours,
  fmtDelta,
  fmtTodayHeader,
  fmtRelDate,
  fmtIsoDate,
  fmtShortChartDate,
  fmtDaysCount,
  humanBrigade,
  humanPerson,
  NBSP,
} from "../format.js";
import {
  getPendingDecisions,
  getAllDecisionsWithState,
  resolveDecision,
  undoDecision,
  getCreatedOrders,
} from "../data.js";
import { icon } from "../components/icons.js";
import {
  SectionHeader,
  DecisionCard,
  KpiCard,
  StatusChip,
  EntityLink,
  MiniBar,
  BulletBar,
  EmptyState,
  openSidePanel,
  closeSidePanel,
  showToast,
} from "../components/ui.js";

const PERIODS = [
  { key: "today", label: "Сегодня", pulseTitle: "Пульс дня", prodTitle: "Производство за сутки" },
  { key: "week", label: "Неделя", pulseTitle: "Пульс недели", prodTitle: "Производство за неделю" },
  { key: "month", label: "Месяц", pulseTitle: "Пульс месяца", prodTitle: "Производство за месяц" },
  { key: "year", label: "Год", pulseTitle: "Пульс года", prodTitle: "Производство за год" },
];

const URGENCY_RANK = { urgent: 0, today: 1, later: 2 };

const PIPELINE_STAGES = [
  { key: "new", label: "Новые", tone: "info" },
  { key: "awaiting_payment", label: "Ждут оплаты", tone: "warning" },
  { key: "in_production", label: "В производстве", tone: "accent" },
  { key: "warehouse", label: "На складе, готовы", tone: "ok" },
  { key: "shipped_today", label: "Отгружены сегодня", tone: "ok" },
];

function buildOverdueSparkline(overdueRub, deltaRub) {
  const end = Number(overdueRub || 0);
  const start = Math.max(0, end - Number(deltaRub || 0));
  const points = [];
  for (let i = 0; i < 14; i += 1) {
    const t = i / 13;
    const wave = Math.sin(i * 1.1) * Math.abs(deltaRub || end * 0.01) * 0.08;
    points.push(Math.round(start + (end - start) * t + wave));
  }
  points[13] = Math.round(end);
  return points;
}

function normalizeDecisionForCard(d) {
  const linkId =
    d.entity_kind === "order" || d.entity_kind === "upd"
      ? d.entity_code || d.entity_id
      : d.entity_id;
  const duplicateSub =
    (d.amount_text && d.metric_sub && d.amount_text === d.metric_sub) ||
    (d.context_line && d.metric_sub && d.context_line.includes(d.metric_sub));
  const entityLabel = String(d.entity_name || d.client_name || d.entity_code || "");
  const showInitiatorOnCard =
    Boolean(d.initiator_name) &&
    d.entity_kind === "order" &&
    entityLabel.length <= 16 &&
    !entityLabel.includes("·");
  return {
    ...d,
    entity_id: linkId,
    initiator_name: showInitiatorOnCard ? String(d.initiator_name).replace(/ /g, NBSP) : "",
    metric_sub: duplicateSub ? "" : d.metric_sub,
  };
}

function renderDecisionPanelContent(d) {
  const details = d.details || {};
  const sevLabel =
    d.severity === "critical" ? "Критично" : d.severity === "warning" ? "Внимание" : "Информация";
  const linkId =
    d.entity_kind === "order" || d.entity_kind === "upd"
      ? d.entity_code || d.entity_id
      : d.entity_id;

  let metricsHtml = "";
  if (d.type === "anomalous_shift") {
    metricsHtml = `<div class="sidepanel-metrics">
      <div class="sidepanel-metric-box">
        <span class="t-caption">Брак за смену</span>
        <span class="t-h2 text-critical num">${esc(fmtPct(details.scrap_pct))}</span>
        <span class="t-caption">норма ${esc(fmtPct(details.scrap_norm_pct || 3.4))}</span>
      </div>
      <div class="sidepanel-metric-box">
        <span class="t-caption">Расход энергии</span>
        <span class="t-h2 num">${esc(fmtDec(details.kwh_per_kg, 2))}${NBSP}кВт·ч/кг</span>
        <span class="t-caption">норма до ${esc(fmtDec(details.kwh_norm || 0.72, 2))}</span>
      </div>
      <div class="sidepanel-metric-box">
        <span class="t-caption">Усушка дроблёнки</span>
        <span class="t-h2 num">${esc(fmtPct(details.regrind_shrinkage_pct))}</span>
        <span class="t-caption">прямые потери ${esc(fmtMoneyCompact(d.amount_rub))}</span>
      </div>
    </div>`;
  } else {
    const overdueDaysText =
      details.overdue_days > 0 ? `просрочка ${fmtDaysCount(details.overdue_days)}` : "без просрочки";
    const limitText =
      details.credit_limit_rub > 0 ? fmtMoney(details.credit_limit_rub) : "Только предоплата";
    metricsHtml = `<div class="sidepanel-metrics">
      <div class="sidepanel-metric-box">
        <span class="t-caption">Текущий долг</span>
        <span class="t-h2 num">${esc(fmtMoney(details.client_debt_rub || 0))}</span>
        <span class="t-caption">${esc(overdueDaysText)}</span>
      </div>
      <div class="sidepanel-metric-box">
        <span class="t-caption">Просрочено</span>
        <span class="t-h2 num${details.client_overdue_rub > 0 ? " text-critical" : ""}">${esc(fmtMoney(details.client_overdue_rub || 0))}</span>
        <span class="t-caption">по открытым УПД</span>
      </div>
      <div class="sidepanel-metric-box">
        <span class="t-caption">Кредитный лимит</span>
        <span class="t-h2 num">${esc(limitText)}</span>
        <span class="t-caption">лимит клиента</span>
      </div>
    </div>`;
  }

  const shiftedHtml =
    Array.isArray(details.shifted_orders) && details.shifted_orders.length > 0
      ? `<div class="sidepanel-section">
          <div class="t-label">Заказы, сдвигаемые на 1 рабочий день</div>
          <div class="row-8 row-wrap">
            ${details.shifted_orders.map((code) => EntityLink("order", code, code)).join("")}
          </div>
        </div>`
      : "";

  const payments = Array.isArray(details.last_payments) ? details.last_payments : [];
  const paymentsHtml =
    payments.length > 0
      ? `<div class="sidepanel-section">
          <div class="t-h2">Последние оплаты клиента</div>
          <div class="kv-list">
            ${payments
              .map((p) => {
                const dateStr =
                  p.day_offset !== null && p.day_offset !== undefined
                    ? fmtRelDate(p.day_offset)
                    : fmtIsoDate(p.date_iso);
                const updPart = p.upd_code ? ` · ${EntityLink("upd", p.upd_code, p.upd_code)}` : "";
                return `<div class="kv-row">
                  <span class="kv-key">${EntityLink("payment", p.pay_id, `Платёж #${p.pay_id}`)} · ${esc(dateStr)}${updPart}</span>
                  <span class="kv-val">${esc(fmtMoneyExact(p.amount_rub))}</span>
                </div>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

  return `<div class="sidepanel-section">
      <div class="row-8 row-wrap">
        ${StatusChip(sevLabel, d.severity || "warning", { dot: true })}
        ${d.deadline_text ? StatusChip(d.deadline_text, "info") : ""}
        ${d.resolution ? StatusChip(d.resolution === "approved" ? "Согласовано" : "Отклонено", d.resolution === "approved" ? "ok" : "info") : ""}
      </div>
      <div class="kv-list">
        <div class="kv-row">
          <span class="kv-key">Объект</span>
          <span class="kv-val">${EntityLink(d.entity_kind || "order", linkId, d.entity_code || d.entity_name)}</span>
        </div>
        ${
          d.client_id
            ? `<div class="kv-row">
                <span class="kv-key">Клиент</span>
                <span class="kv-val">${EntityLink("client", d.client_id, d.client_name)}</span>
              </div>`
            : ""
        }
        <div class="kv-row">
          <span class="kv-key">Инициатор</span>
          <span class="kv-val">${esc(d.initiator_name || humanPerson(d.initiator_id))}</span>
        </div>
        <div class="kv-row">
          <span class="kv-key">Причина</span>
          <span class="kv-val">${esc(d.reason_short || d.context_line)}</span>
        </div>
      </div>
    </div>

    ${metricsHtml}

    <div class="sidepanel-section">
      <div class="t-h2">Контекст ситуации</div>
      <p class="t-body text-secondary">${esc(details.explanation || d.reason_short || "")}</p>
    </div>

    ${shiftedHtml}
    ${paymentsHtml}`;
}

export function render(container, ctx) {
  const { today, overview } = ctx.data;
  let activePeriod = "today";
  let eventsExpanded = false;
  let cashChart = null;

  function destroyChart() {
    if (cashChart) {
      cashChart.destroy();
      cashChart = null;
    }
  }

  function openDecisionSidePanel(decisionId) {
    const decision = getAllDecisionsWithState().find((x) => x.id === decisionId);
    if (!decision) return;

    const footerHtml = decision.resolution
      ? `<button type="button" class="btn btn-secondary" data-panel-undo="${esc(decision.id)}">Вернуть в очередь</button>`
      : `<button type="button" class="btn btn-secondary" data-panel-decision="reject" data-panel-id="${esc(decision.id)}">${esc(decision.reject_label || "Отказать")}</button>
         <button type="button" class="btn btn-primary" data-panel-decision="approve" data-panel-id="${esc(decision.id)}">${esc(decision.approve_label || "Разрешить")}</button>`;

    openSidePanel({
      title: decision.title,
      subtitle: `${decision.entity_name || decision.client_name || ""} · ${decision.deadline_text || ""}`,
      bodyHtml: renderDecisionPanelContent(decision),
      footerHtml,
      onMount(panel) {
        panel.addEventListener("click", (e) => {
          const actBtn = e.target.closest("[data-panel-decision]");
          if (actBtn) {
            const action = actBtn.getAttribute("data-panel-decision");
            const id = actBtn.getAttribute("data-panel-id");
            closeSidePanel();
            handleDecisionAction(id, action);
            return;
          }
          const undoBtn = e.target.closest("[data-panel-undo]");
          if (undoBtn) {
            const id = undoBtn.getAttribute("data-panel-undo");
            undoDecision(id);
            ctx.refreshShell();
            closeSidePanel();
            renderDecisionsRow();
            showToast("Решение возвращено в очередь");
          }
        });
      },
    });
  }

  function handleDecisionAction(id, rawAction) {
    const decision = getAllDecisionsWithState().find((x) => x.id === id);
    if (!decision) return;
    const action =
      rawAction === "reject" || rawAction === "rejected" ? "rejected" : "approved";
    resolveDecision(id, action);
    ctx.refreshShell();
    renderDecisionsRow();

    const msg =
      action === "approved"
        ? decision.approve_toast || "Решение согласовано"
        : decision.reject_toast || "Решение отклонено";

    showToast(msg, {
      undoLabel: "Отменить",
      durationMs: 5000,
      onUndo() {
        undoDecision(id);
        ctx.refreshShell();
        renderDecisionsRow();
      },
    });
  }

  function renderDecisionsRow() {
    const slot = container.querySelector("#todayDecisionsRow");
    if (!slot) return;
    const pending = getPendingDecisions().sort(
      (a, b) => (URGENCY_RANK[a.urgency] ?? 9) - (URGENCY_RANK[b.urgency] ?? 9)
    );
    const top3 = pending.slice(0, 3);

    const bodyHtml =
      top3.length > 0
        ? `<div class="grid-12">
            ${top3.map((d) => `<div class="col-4">${DecisionCard(normalizeDecisionForCard(d))}</div>`).join("")}
          </div>`
        : `<div class="card">
            ${EmptyState({
              icon: "shield-check",
              title: "Все решения разобраны",
              description: "Открытых запросов на согласование сейчас нет. Вы можете посмотреть историю в разделе «Решения».",
              actionHtml: '<a href="#/decisions" class="btn btn-sm btn-secondary">Открыть все решения</a>',
            })}
          </div>`;

    slot.innerHTML = `${SectionHeader({
      title: "Требует вашего решения",
      count: pending.length,
      actionLabel: "Все решения",
      actionHref: "#/decisions",
      compact: true,
    })}${bodyHtml}`;
  }

  function renderPulseRow() {
    const slot = container.querySelector("#todayPulseRow");
    if (!slot) return;
    const periodCfg = PERIODS.find((p) => p.key === activePeriod) || PERIODS[0];
    const p = today.periods[activePeriod] || today.periods.today;

    const cashSpark = (today.cash_daily || [])
      .filter((d) => d.is_workday)
      .slice(-14)
      .map((d) => d.amount_rub);
    const shipSpark = (today.shipments_daily || [])
      .filter((d) => d.is_workday)
      .slice(-14)
      .map((d) => d.tons);
    const ordSpark = (today.orders_daily || [])
      .filter((d) => d.is_workday)
      .slice(-14)
      .map((d) => d.count);
    const debtSpark = buildOverdueSparkline(p.overdue_debt_rub, p.overdue_delta_rub);

    const cashDelta = fmtDelta(p.cash_delta_pct, p.compare_label, { higherIsGood: true });
    const shipDelta = fmtDelta(p.shipments_delta_pct, p.compare_label, { higherIsGood: true });
    const ordDelta =
      activePeriod === "today" && Number(p.intake_unanswered_45m || 0) > 0
        ? { text: `${fmtInt(p.intake_unanswered_45m)} без ответа > 45 мин`, tone: "warning" }
        : fmtDelta(p.orders_delta_pct, p.compare_label, { higherIsGood: true });
    const debtDelta = fmtDelta(p.overdue_delta_rub, p.overdue_delta_label, {
      higherIsGood: false,
      isMoney: true,
    });

    slot.innerHTML = `${SectionHeader({
      title: periodCfg.pulseTitle,
      compact: true,
    })}
    <div class="grid-12">
      <div class="col-3">
        ${KpiCard({
          label: "Поступило денег",
          value: fmtMoney(p.cash_rub),
          deltaText: cashDelta.text,
          deltaTone: cashDelta.tone,
          sparklineData: cashSpark,
          sparklineTone: cashDelta.tone,
        })}
      </div>
      <div class="col-3">
        ${KpiCard({
          label: "Отгружено",
          value: fmtTons(p.shipments_tons),
          subText: `· ${fmtMoney(p.shipments_rub)}`,
          deltaText: shipDelta.text,
          deltaTone: shipDelta.tone,
          sparklineData: shipSpark,
          sparklineTone: shipDelta.tone,
        })}
      </div>
      <div class="col-3">
        ${KpiCard({
          label: "Новые заявки",
          value: fmtInt(p.orders_count),
          subText: `· ${fmtMoney(p.orders_rub)}`,
          deltaText: ordDelta.text,
          deltaTone: ordDelta.tone,
          sparklineData: ordSpark,
          sparklineTone: ordDelta.tone === "warning" ? "warning" : ordDelta.tone,
        })}
      </div>
      <div class="col-3">
        ${KpiCard({
          label: "Просроченная дебиторка",
          value: fmtMoney(p.overdue_debt_rub),
          deltaText: debtDelta.text,
          deltaTone: debtDelta.tone,
          sparklineData: debtSpark,
          sparklineTone: debtDelta.tone,
        })}
      </div>
    </div>`;
  }

  function renderCashChart() {
    destroyChart();
    const titleEl = container.querySelector("#todayCashChartHead");
    const canvas = container.querySelector("#todayCashCanvas");
    if (!canvas || typeof window.Chart === "undefined") return;

    let labels = [];
    let valuesMln = [];
    let rawRubs = [];
    let refLineMln = 0;
    let chartTitle = "Деньги за 30 дней, млн ₽";
    let refLabel = "Средний рабочий день";

    if (activePeriod === "year" && overview && Array.isArray(overview.monthly_series)) {
      const ms = overview.monthly_series;
      chartTitle = "Поступления по месяцам, млн ₽";
      refLabel = "Среднее за месяц";
      labels = ms.map((x) => x.month_label);
      rawRubs = ms.map((x) => Number(x.revenue_no_vat_rub || 0));
      valuesMln = rawRubs.map((v) => Math.round((v / 1e6) * 100) / 100);
      const avgRub = rawRubs.reduce((a, b) => a + b, 0) / Math.max(rawRubs.length, 1);
      refLineMln = Math.round((avgRub / 1e6) * 100) / 100;
    } else {
      const sliceLen = activePeriod === "week" ? 7 : 30;
      chartTitle = activePeriod === "week" ? "Деньги за 7 дней, млн ₽" : "Деньги за 30 дней, млн ₽";
      const series = (today.cash_daily || []).slice(-sliceLen);
      labels = series.map((d) => (d.day_offset === 0 ? "Сегодня" : fmtShortChartDate(d.day_offset)));
      rawRubs = series.map((d) => Number(d.amount_rub || 0));
      valuesMln = rawRubs.map((v) => Math.round((v / 1e6) * 100) / 100);
      refLineMln = Math.round((Number(today.meta.avg_workday_cash_rub || 6884033) / 1e6) * 100) / 100;
    }

    if (titleEl) {
      titleEl.innerHTML = SectionHeader({
        title: chartTitle,
        actionLabel: "Все поступления",
        actionHref: "#/money?tab=payments",
        compact: true,
      });
    }

    const lastIdx = valuesMln.length - 1;
    const bgColors = valuesMln.map((_, idx) => (idx === lastIdx ? "#2563EB" : "#CBD5E1"));
    const hoverColors = valuesMln.map((_, idx) => (idx === lastIdx ? "#1D4ED8" : "#64748B"));

    cashChart = new window.Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            label: "Поступления",
            data: valuesMln,
            backgroundColor: bgColors,
            hoverBackgroundColor: hoverColors,
            borderRadius: 4,
            maxBarThickness: 22,
            order: 2,
          },
          {
            type: "line",
            label: refLabel,
            data: labels.map(() => refLineMln),
            borderColor: "#64748B",
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            pointHoverRadius: 0,
            fill: false,
            order: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            display: true,
            position: "top",
            align: "end",
            labels: {
              color: "#475569",
              boxWidth: 12,
              boxHeight: 12,
              font: { family: "Inter", size: 12, weight: "500" },
            },
          },
          tooltip: {
            backgroundColor: "#0F172A",
            titleColor: "#FFFFFF",
            bodyColor: "#FFFFFF",
            padding: 10,
            cornerRadius: 6,
            callbacks: {
              label(item) {
                if (item.datasetIndex === 0) {
                  const rub = rawRubs[item.dataIndex] || 0;
                  return `Поступления: ${fmtMoney(rub)}`;
                }
                return `${refLabel}: ${fmtMoney(refLineMln * 1e6)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: "#64748B",
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: 10,
              font: { family: "Inter", size: 12 },
            },
          },
          y: {
            beginAtZero: true,
            grid: { color: "#E5E7EB" },
            border: { display: false },
            ticks: {
              color: "#64748B",
              font: { family: "Inter", size: 12 },
              callback(v) {
                return fmtDec(v, 0);
              },
            },
          },
        },
      },
    });
  }

  function renderPipelineBlock() {
    const slot = container.querySelector("#todayPipelineBlock");
    if (!slot) return;

    const created = getCreatedOrders();
    const seen = new Set();
    const allPipeline = [];
    for (const o of [...created, ...(today.orders_pipeline || [])]) {
      if (seen.has(o.order_code)) continue;
      seen.add(o.order_code);
      allPipeline.push(o);
    }

    const counts = {};
    const sums = {};
    for (const st of PIPELINE_STAGES) {
      counts[st.key] = 0;
      sums[st.key] = 0;
    }
    for (const o of allPipeline) {
      if (counts[o.stage] !== undefined) {
        counts[o.stage] += 1;
        sums[o.stage] += Number(o.amount_rub || 0);
      }
    }

    const maxCnt = Math.max(1, ...PIPELINE_STAGES.map((st) => counts[st.key]));

    const rowsHtml = PIPELINE_STAGES.map((st) => {
      const cnt = counts[st.key];
      const sum = sums[st.key];
      const pct = Math.round((cnt / maxCnt) * 100);
      return `<a href="#/orders?stage=${esc(st.key)}" class="pipeline-row">
        <div class="pipeline-row-top">
          <span class="pipeline-row-name">${esc(st.label)}</span>
          <span class="pipeline-row-meta">
            <span class="pipeline-row-sum">${esc(fmtMoney(sum))}</span>
            <span class="pipeline-row-count">${esc(fmtInt(cnt))}</span>
            <span class="text-tertiary">${icon("chevron-right", { size: 14 })}</span>
          </span>
        </div>
        ${MiniBar({ pct, tone: st.tone, fullWidth: true })}
      </a>`;
    }).join("");

    slot.innerHTML = `${SectionHeader({
      title: "Заказы по этапам сейчас",
      actionLabel: "Все заказы",
      actionHref: "#/orders",
      compact: true,
    })}
    <div class="pipeline-list">${rowsHtml}</div>`;
  }

  function renderDebtorsBlock() {
    const slot = container.querySelector("#todayDebtorsBlock");
    if (!slot) return;

    const top5 = ((today.debtors && today.debtors.items) || []).slice(0, 5);
    const rowsHtml = top5
      .map((d) => {
        const overTone = d.max_overdue_days >= 60 ? "critical" : "warning";
        return `<tr class="is-clickable" tabindex="0" data-nav-href="#/clients/${esc(String(d.client_id))}">
          <td>
            <div class="cell-stack">
              ${EntityLink("client", d.client_id, d.name, { className: "cell-ellipsis-sm" })}
              <span class="cell-sub cell-ellipsis-sm">${esc(d.segment || "")}</span>
            </div>
          </td>
          <td class="align-right num">${esc(fmtMoney(d.debt_rub))}</td>
          <td class="align-right">${StatusChip(fmtDaysCount(d.max_overdue_days), overTone)}</td>
          <td class="align-right text-secondary nowrap">${esc(fmtRelDate(d.last_payment_day_offset))}</td>
        </tr>`;
      })
      .join("");

    slot.innerHTML = `${SectionHeader({
      title: "Крупнейшие должники",
      actionLabel: "Все",
      actionHref: "#/money?tab=debtors",
      compact: true,
    })}
    <div class="table-wrap">
      <table class="data-table is-compact">
        <thead>
          <tr>
            <th>Клиент</th>
            <th class="align-right">Долг</th>
            <th class="align-right">Просрочка</th>
            <th class="align-right">Оплата</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
  }

  function renderProductionBlock() {
    const slot = container.querySelector("#todayProductionBlock");
    if (!slot) return;

    const periodCfg = PERIODS.find((p) => p.key === activePeriod) || PERIODS[0];
    const pProd = (today.periods[activePeriod] && today.periods[activePeriod].production) || today.production_24h.summary;
    const basePlan = Number(today.production_24h.summary.plan_tons || 20.3);
    const scale = activePeriod === "today" ? 1 : Number(pProd.plan_tons || basePlan) / Math.max(basePlan, 1);

    const lines = (today.production_24h && today.production_24h.lines) || [];
    const linesHtml = lines
      .map((line) => {
        const planScaled = line.plan_tons * scale;
        const factScaled = line.output_tons * scale;
        const scrapTone =
          line.scrap_pct > line.scrap_norm_pct * 1.5
            ? "critical"
            : line.scrap_pct > line.scrap_norm_pct
              ? "warning"
              : "ok";
        const barTone = line.status === "critical" ? "critical" : line.plan_pct >= 98 ? "ok" : "info";
        const shortName = String(line.name || "").replace(/\s*\([^)]*\)\s*$/, "");
        const brigadeName = line.active_brigade_name || humanBrigade(line.active_brigade_id);
        return `<tr class="is-clickable" tabindex="0" data-nav-href="#/production?focus=${esc(line.machine_code)}">
          <td>
            <div class="cell-stack">
              <span class="cell-main cell-ellipsis-sm" title="${esc(line.name)}">${esc(shortName)}</span>
              <span class="cell-sub cell-ellipsis-sm" title="${esc(brigadeName)}">${esc(brigadeName)}</span>
            </div>
          </td>
          <td>
            <div class="cell-stack">
              ${BulletBar({
                plan: planScaled,
                fact: factScaled,
                tone: barTone,
              })}
              <span class="cell-sub num text-left">${esc(fmtTons(factScaled))} / ${esc(fmtTons(planScaled))}</span>
            </div>
          </td>
          <td class="align-right">${StatusChip(fmtPct(line.scrap_pct), scrapTone)}</td>
        </tr>`;
      })
      .join("");

    const anomalyBrigade = ((today.production_24h && today.production_24h.brigades) || []).find(
      (b) => b.status === "critical" || b.brigade_id === "BR-3"
    );

    const brigadeAlertHtml = anomalyBrigade
      ? `<a href="#/production?focus=${esc(anomalyBrigade.brigade_id)}" class="info-banner tone-critical mt-12">
          <span class="t-label text-critical flex-1">
            ${esc(anomalyBrigade.display_name || humanBrigade(anomalyBrigade.brigade_id))}: брак ${esc(fmtPct(anomalyBrigade.scrap_pct))} при норме ${esc(fmtPct(anomalyBrigade.scrap_norm_pct || 3.4))}
          </span>
          ${StatusChip(anomalyBrigade.status_label || "Требует проверки", "critical")}
        </a>`
      : "";

    slot.innerHTML = `${SectionHeader({
      title: periodCfg.prodTitle,
      actionLabel: "Подробнее",
      actionHref: "#/production",
      compact: true,
    })}
    <div class="row-between row-wrap mb-12">
      <span class="t-label">Выпуск: <strong class="text-primary num">${esc(fmtTons(pProd.output_tons))}</strong> из ${esc(fmtTons(pProd.plan_tons))} (${esc(fmtPct(pProd.plan_pct))})</span>
      <span class="t-label">Брак: <strong class="text-primary num">${esc(fmtPct(pProd.scrap_pct))}</strong> · норма ${esc(fmtPct(pProd.scrap_norm_pct || 3.4))} · простои ${esc(fmtHours(pProd.downtime_hours))}</span>
    </div>
    <div class="table-wrap">
      <table class="data-table is-compact">
        <thead>
          <tr>
            <th>Линия</th>
            <th>План / факт</th>
            <th class="align-right">Брак</th>
          </tr>
        </thead>
        <tbody>${linesHtml}</tbody>
      </table>
    </div>
    ${brigadeAlertHtml}`;
  }

  function renderEventsRow() {
    const slot = container.querySelector("#todayEventsBlock");
    if (!slot) return;

    const allEvents = today.events || [];
    const shown = eventsExpanded ? allEvents : allEvents.slice(0, 8);

    const rowsHtml = shown
      .map((ev) => {
        const targetKind = ev.entity_kind || "order";
        const targetId =
          targetKind === "order" || targetKind === "upd"
            ? ev.entity_code || ev.entity_id
            : ev.entity_id;
        const linkLabel =
          targetKind === "payment"
            ? `Платёж #${ev.entity_id}`
            : targetKind === "production"
              ? humanBrigade(ev.entity_id)
              : ev.entity_code || "Открыть";
        const amountHtml =
          typeof ev.amount_rub === "number" && ev.amount_rub > 0
            ? `<span class="event-amount">${esc(fmtMoneyExact(ev.amount_rub))}</span>`
            : "";

        return `<div class="event-row">
          <div class="event-row-left">
            <span class="event-time">${esc(fmtRelDate(ev.day_offset, ev.time || ""))}</span>
            <span class="event-text" title="${esc(ev.text)}">${esc(ev.text)}</span>
          </div>
          <div class="row-12">
            ${amountHtml}
            ${EntityLink(targetKind, targetId, linkLabel)}
          </div>
        </div>`;
      })
      .join("");

    slot.innerHTML = `${SectionHeader({
      title: "Лента событий",
      count: allEvents.length,
      actionLabel: eventsExpanded ? "Свернуть" : "Вся лента",
      actionAttr: 'data-toggle-events="1"',
      compact: true,
    })}
    <div class="events-list">${rowsHtml}</div>`;
  }

  function renderPeriodControls() {
    const btns = container.querySelectorAll("[data-today-period]");
    for (const b of btns) {
      const isAct = b.getAttribute("data-today-period") === activePeriod;
      b.classList.toggle("is-active", isAct);
      b.setAttribute("aria-pressed", isAct ? "true" : "false");
    }
  }

  const firstMiddle = (ctx.session && ctx.session.firstMiddle) || "Андрей Павлович";
  const periodButtonsHtml = PERIODS.map(
    (p) => `<button type="button" class="segmented-btn${p.key === activePeriod ? " is-active" : ""}" aria-pressed="${p.key === activePeriod ? "true" : "false"}" data-today-period="${esc(p.key)}">${esc(p.label)}</button>`
  ).join("");

  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-left">
        <h1 class="t-h1">Доброе утро, ${esc(firstMiddle)}</h1>
        <div class="t-label">${esc(fmtTodayHeader((today.meta && today.meta.as_of_time) || "09:14"))}</div>
      </div>
      <div class="page-header-right">
        <div class="segmented-control" role="group" aria-label="Период отображения">
          ${periodButtonsHtml}
        </div>
      </div>
    </div>

    <section id="todayDecisionsRow" aria-label="Требует вашего решения"></section>

    <section class="mt-24" id="todayPulseRow" aria-label="Пульс дня"></section>

    <section class="page-section grid-12">
      <div class="col-8 card card-padded">
        <div id="todayCashChartHead"></div>
        <div class="chart-canvas-box">
          <canvas id="todayCashCanvas"></canvas>
        </div>
      </div>
      <div class="col-4 card card-padded" id="todayPipelineBlock"></div>
    </section>

    <section class="page-section grid-12">
      <div class="col-6 card card-padded" id="todayDebtorsBlock"></div>
      <div class="col-6 card card-padded" id="todayProductionBlock"></div>
    </section>

    <section class="page-section card card-padded" id="todayEventsBlock"></section>
  `;

  renderDecisionsRow();
  renderPulseRow();
  renderCashChart();
  renderPipelineBlock();
  renderDebtorsBlock();
  renderProductionBlock();
  renderEventsRow();

  function onClick(e) {
    // Period switch
    const periodBtn = e.target.closest("[data-today-period]");
    if (periodBtn) {
      const next = periodBtn.getAttribute("data-today-period");
      if (next && next !== activePeriod) {
        activePeriod = next;
        renderPeriodControls();
        renderPulseRow();
        renderCashChart();
        renderProductionBlock();
      }
      return;
    }

    // Decision approve / reject
    const actionBtn = e.target.closest("[data-decision-action]");
    if (actionBtn) {
      e.preventDefault();
      const id = actionBtn.getAttribute("data-decision-id");
      const action = actionBtn.getAttribute("data-decision-action");
      handleDecisionAction(id, action);
      return;
    }

    // Decision detail side panel
    const openBtn = e.target.closest("[data-decision-open]");
    if (openBtn) {
      e.preventDefault();
      openDecisionSidePanel(openBtn.getAttribute("data-decision-open"));
      return;
    }

    // Toggle full events list
    const toggleEvBtn = e.target.closest("[data-toggle-events]");
    if (toggleEvBtn) {
      e.preventDefault();
      eventsExpanded = !eventsExpanded;
      renderEventsRow();
      return;
    }

    // Clickable compact table rows (debtors / production lines)
    if (e.target.closest("a, button")) return;
    const tr = e.target.closest("tr[data-nav-href]");
    if (tr) {
      ctx.navigate(tr.getAttribute("data-nav-href"));
    }
  }

  function onKeydown(e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("a, button")) return;
    const tr = e.target.closest("tr[data-nav-href]");
    if (tr) {
      e.preventDefault();
      ctx.navigate(tr.getAttribute("data-nav-href"));
    }
  }

  container.addEventListener("click", onClick);
  container.addEventListener("keydown", onKeydown);

  return function cleanup() {
    destroyChart();
    container.removeEventListener("click", onClick);
    container.removeEventListener("keydown", onKeydown);
  };
}
