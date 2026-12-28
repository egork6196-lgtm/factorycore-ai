// FactoryCore v3 Screen: Production & Warehouse (Section 5.6)

import {
  esc,
  fmtInt,
  fmtDec,
  fmtPct,
  fmtTons,
  fmtHours,
  fmtDelta,
  fmtRelDate,
  humanBrigade,
  humanSku,
  NBSP,
} from "../format.js";
import {
  KpiCard,
  SectionHeader,
  StatusChip,
  EntityLink,
  BulletBar,
  Tabs,
  FilterChips,
  createDataTable,
} from "../components/ui.js";
import { getData } from "../data.js";

const PERIODS = [
  { id: "today", label: "Сутки" },
  { id: "week", label: "Неделя" },
  { id: "month", label: "Месяц" },
  { id: "year", label: "Год" },
];

const WH_FILTERS = [
  { id: "all", label: "Все" },
  { id: "missing_qr", label: "Нет скана QR" },
  { id: "double_qr", label: "Двойной скан" },
  { id: "manual_weight", label: "Ручной ввод веса" },
  { id: "heavy_core", label: "Тяжёлая втулка" },
];

function getPeriodProduction(today, periodKey) {
  const periodObj = today?.periods?.[periodKey] || today?.periods?.today || {};
  const prod = periodObj.production || today?.production_24h?.summary || {};
  return {
    output_tons: Number(prod.output_tons) || 0,
    plan_tons: Number(prod.plan_tons) || 0,
    plan_pct: Number(prod.plan_pct) || 0,
    scrap_pct: Number(prod.scrap_pct) || 0,
    scrap_norm_pct: Number(prod.scrap_norm_pct) || 3.4,
    downtime_hours: Number(prod.downtime_hours) || 0,
    compare_label: periodObj.compare_label || "",
  };
}

function buildLineRows(today, periodKey) {
  const baseLines = today?.production_24h?.lines || [];
  const baseSum = today?.production_24h?.summary || {};
  const target = getPeriodProduction(today, periodKey);

  if (periodKey === "today" || !baseSum.output_tons) {
    return baseLines.map((line) => ({ ...line }));
  }

  const outScale = target.output_tons / Math.max(Number(baseSum.output_tons) || 1, 0.1);
  const planScale = target.plan_tons / Math.max(Number(baseSum.plan_tons) || 1, 0.1);
  const downScale = target.downtime_hours / Math.max(Number(baseSum.downtime_hours) || 1, 0.1);

  return baseLines.map((line) => {
    const outT = (Number(line.output_tons) || 0) * outScale;
    const planT = (Number(line.plan_tons) || 0) * planScale;
    const pct = planT > 0 ? (outT / planT) * 100 : 0;
    const downH = (Number(line.downtime_hours) || 0) * downScale;
    return {
      ...line,
      output_tons: outT,
      plan_tons: planT,
      plan_pct: pct,
      downtime_hours: downH,
    };
  });
}

function buildBrigadeRows(today, overview, periodKey) {
  const baseBrigades = today?.production_24h?.brigades || [];
  const baseSum = today?.production_24h?.summary || {};
  const target = getPeriodProduction(today, periodKey);

  if (periodKey === "year" && overview?.full_v2?.executive?.brigade_summary) {
    const summaryMap = overview.full_v2.executive.brigade_summary;
    return Object.entries(summaryMap).map(([brigadeId, item]) => {
      const scrapPct = Number(item.avg_scrap_pct) || 0;
      const shrinkagePct = Number(item.regrind_shrinkage_pct) || 0;
      const isAnom = Boolean(item.is_anomaly);
      return {
        brigade_id: brigadeId,
        display_name: humanBrigade(brigadeId),
        output_tons: Number(item.good_tons) || 0,
        scrap_pct: scrapPct,
        scrap_norm_pct: 3.4,
        regrind_shrinkage_pct: shrinkagePct,
        status: isAnom ? "critical" : "ok",
        status_label: isAnom ? "Требует проверки" : "В норме",
        anomaly_note: isAnom
          ? `Брак ${fmtPct(scrapPct)} при норме 3,4 % и усушка дроблёнки ${fmtPct(shrinkagePct)} — за год в 3 раза выше нормы цеха`
          : "В пределах технологической нормы",
      };
    });
  }

  const outScale =
    periodKey === "today"
      ? 1
      : target.output_tons / Math.max(Number(baseSum.output_tons) || 1, 0.1);

  return baseBrigades.map((b) => {
    const isAnom = b.status === "critical" || (Number(b.scrap_pct) || 0) > 6;
    return {
      ...b,
      display_name: b.display_name || humanBrigade(b.brigade_id),
      output_tons: (Number(b.output_tons) || 0) * outScale,
      status: isAnom ? "critical" : b.status || "ok",
      status_label: isAnom ? "Требует проверки" : b.status_label || "В норме",
      anomaly_note:
        b.anomaly_note ||
        (isAnom
          ? `Брак ${fmtPct(b.scrap_pct)} при норме 3,4 % и усушка дроблёнки ${fmtPct(b.regrind_shrinkage_pct)}`
          : "В пределах технологической нормы"),
    };
  });
}

function getWarehouseStats(today, overview, periodKey) {
  const sum24 = today?.production_24h?.summary || {};
  const exe = overview?.full_v2?.executive || {};

  if (periodKey === "year") {
    return {
      ready_tons: Number(sum24.warehouse_ready_tons) || 0,
      ready_rolls: Number(sum24.warehouse_ready_rolls) || 0,
      missing_qr: Number(exe.warehouse_missing_qr_rolls) || 0,
      double_qr: Number(exe.warehouse_double_qr_rolls) || 0,
      manual_weight: Number(exe.manual_weight_rolls) || 0,
      period_note: "За год",
    };
  }

  const mult = periodKey === "month" ? 24 : periodKey === "week" ? 6 : 1;
  return {
    ready_tons: Number(sum24.warehouse_ready_tons) || 0,
    ready_rolls: Number(sum24.warehouse_ready_rolls) || 0,
    missing_qr: Math.round((Number(sum24.missing_qr_today) || 0) * mult),
    double_qr: Math.round((Number(sum24.double_qr_today) || 0) * mult),
    manual_weight: Math.round((Number(sum24.manual_weight_today) || 0) * mult),
    period_note: periodKey === "today" ? "За сутки" : periodKey === "week" ? "За неделю" : "За месяц",
  };
}

export function render(container, ctx) {
  const data = ctx?.data || getData();
  const today = data?.today || {};
  const overview = data?.overview || {};
  const focusCode = ctx?.query?.focus || "";

  const state = {
    period: PERIODS.some((p) => p.id === ctx?.query?.period) ? ctx.query.period : "today",
    tab: ctx?.query?.tab === "warehouse" ? "warehouse" : "shop",
    whFilter: "all",
  };

  let linesTable = null;
  let brigadesTable = null;
  let warehouseTable = null;

  function destroyTables() {
    if (linesTable) {
      linesTable.destroy();
      linesTable = null;
    }
    if (brigadesTable) {
      brigadesTable.destroy();
      brigadesTable = null;
    }
    if (warehouseTable) {
      warehouseTable.destroy();
      warehouseTable = null;
    }
  }

  function renderView() {
    destroyTables();

    const prod = getPeriodProduction(today, state.period);
    const lines = buildLineRows(today, state.period);
    const brigades = buildBrigadeRows(today, overview, state.period);
    const allWhIssues = today?.production_24h?.warehouse_issues || [];
    const whStats = getWarehouseStats(today, overview, state.period);
    const exe = overview?.full_v2?.executive || {};

    const periodBtns = PERIODS.map(
      (p) =>
        `<button type="button" class="segmented-btn${state.period === p.id ? " is-active" : ""}" data-prod-period="${esc(p.id)}">${esc(p.label)}</button>`
    ).join("");

    const tabsHtml = Tabs({
      items: [
        { id: "shop", label: "Цех", count: lines.length },
        { id: "warehouse", label: "Склад", count: allWhIssues.length },
      ],
      activeId: state.tab,
      attrName: "data-prod-tab",
    });

    const focusBanner = focusCode
      ? `<div class="info-banner tone-warning mb-16">
          <span>Выделен объект проверки: <strong>${esc(humanBrigade(focusCode))}</strong> — показатели смены и брака приведены в таблицах ниже.</span>
          <a href="#/production" class="section-action">Сбросить выделение</a>
        </div>`
      : "";

    let bodyHtml = "";

    if (state.tab === "shop") {
      const planDelta = fmtDelta(prod.plan_pct - 100, "к плану", {
        polarity: "higherIsGood",
        digits: 1,
      });
      const scrapDiff = prod.scrap_pct - prod.scrap_norm_pct;
      const scrapDelta = fmtDelta(scrapDiff, "к норме", {
        polarity: "lowerIsGood",
        digits: 1,
      });

      const kpisHtml = `<div class="grid-12 mb-24">
        <div class="col-3">
          ${KpiCard({
            label: "Выпуск",
            value: fmtTons(prod.output_tons),
            subText: `план ${fmtTons(prod.plan_tons)}`,
            deltaText: prod.plan_pct >= 95 ? "В графике выпуска" : "Отставание от плана",
            deltaTone: prod.plan_pct >= 95 ? "ok" : "warning",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Выполнение плана",
            value: fmtPct(prod.plan_pct),
            deltaText: planDelta.text,
            deltaTone: planDelta.tone,
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Брак против нормы 3,4 %",
            value: fmtPct(prod.scrap_pct),
            deltaText: scrapDelta.text,
            deltaTone: scrapDelta.tone,
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Простои",
            value: fmtHours(prod.downtime_hours),
            deltaText: state.period === "today" ? "Включая ночную переналадку" : "Суммарно по всем линиям",
            deltaTone: prod.downtime_hours > 5 ? "warning" : "info",
          })}
        </div>
      </div>`;

      const nightBannerHtml =
        exe.day_avg_kgh && exe.night_avg_kgh
          ? `<div class="info-banner tone-warning mt-24">
              <span>Ночные смены работают ниже дневных на ${esc(fmtPct(exe.night_productivity_drop_pct))} (${esc(fmtDec(exe.night_avg_kgh, 1))} против ${esc(fmtDec(exe.day_avg_kgh, 1))} кг/ч). Выявлено ${esc(fmtInt(exe.offbook_suspect_count))} подозрительных ночных смен с перерасходом электроэнергии.</span>
              <a href="#/reports?role=production" class="section-action">Отчёт начальника производства${NBSP}→</a>
            </div>`
          : "";

      bodyHtml = `
        ${kpisHtml}
        <section class="page-section">
          ${SectionHeader({
            title: "Загрузка производственных линий",
            count: lines.length,
          })}
          <div class="card">
            <div id="prodLinesTable"></div>
          </div>
        </section>
        <section class="page-section">
          ${SectionHeader({
            title: "Показатели по бригадам",
            count: brigades.length,
          })}
          <div class="card">
            <div id="prodBrigadesTable"></div>
          </div>
          ${nightBannerHtml}
        </section>
      `;
    } else {
      const kpisHtml = `<div class="grid-12 mb-24">
        <div class="col-3">
          ${KpiCard({
            label: "Готово к отгрузке",
            value: fmtTons(whStats.ready_tons),
            subText: `${fmtInt(whStats.ready_rolls)} рул.`,
            deltaText: "На складе готовой продукции",
            deltaTone: "ok",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Рулоны без скана приёмки",
            value: `${fmtInt(whStats.missing_qr)} шт.`,
            deltaText: `${whStats.period_note} · пропуск QR`,
            deltaTone: whStats.missing_qr > 0 ? "warning" : "ok",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Двойные сканы QR",
            value: `${fmtInt(whStats.double_qr)} шт.`,
            deltaText: `${whStats.period_note} · риск дубля остатков`,
            deltaTone: whStats.double_qr > 0 ? "warning" : "ok",
          })}
        </div>
        <div class="col-3">
          ${KpiCard({
            label: "Ручной ввод веса",
            value: `${fmtInt(whStats.manual_weight)} шт.`,
            deltaText: `${whStats.period_note} · в обход поточных весов`,
            deltaTone: whStats.manual_weight > 0 ? "critical" : "ok",
          })}
        </div>
      </div>`;

      const filterCounts = {
        all: allWhIssues.length,
        missing_qr: allWhIssues.filter((i) => i.issue_type === "missing_qr").length,
        double_qr: allWhIssues.filter((i) => i.issue_type === "double_qr").length,
        manual_weight: allWhIssues.filter((i) => i.issue_type === "manual_weight").length,
        heavy_core: allWhIssues.filter((i) => i.issue_type === "heavy_core").length,
      };

      const chipsHtml = FilterChips({
        items: WH_FILTERS.map((f) => ({
          id: f.id,
          label: f.label,
          count: filterCounts[f.id] || 0,
        })),
        activeId: state.whFilter,
        attrName: "data-wh-filter",
      });

      bodyHtml = `
        ${kpisHtml}
        <section class="page-section">
          ${SectionHeader({
            title: "Замечания по учёту рулонов на складе",
            count: allWhIssues.length,
            actionLabel: "Отчёт склада",
            actionHref: "#/reports?role=warehouse",
          })}
          <div class="toolbar-bar">
            ${chipsHtml}
          </div>
          <div class="card">
            <div id="prodWarehouseTable"></div>
          </div>
        </section>
      `;
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Производство</h1>
          <div class="t-label text-secondary">Выпуск по линиям, контроль брака по бригадам и учёт склада</div>
        </div>
        <div class="page-header-right">
          <div class="segmented-control" role="group" aria-label="Период показателей">
            ${periodBtns}
          </div>
        </div>
      </div>
      ${tabsHtml}
      ${focusBanner}
      ${bodyHtml}
    `;

    if (state.tab === "shop") {
      const linesHost = container.querySelector("#prodLinesTable");
      const totalFact = lines.reduce((acc, r) => acc + (Number(r.output_tons) || 0), 0);
      const totalPlan = lines.reduce((acc, r) => acc + (Number(r.plan_tons) || 0), 0);
      const totalDown = lines.reduce((acc, r) => acc + (Number(r.downtime_hours) || 0), 0);

      linesTable = createDataTable(linesHost, {
        rows: lines,
        pageSize: 25,
        tallRows: true,
        defaultSort: { key: "scrap_pct", dir: "desc" },
        columns: [
          {
            key: "name",
            label: "Линия и продукция",
            render: (r) => `<div class="cell-stack">
              <span class="cell-main">${esc(r.name)}</span>
              <span class="cell-sub">${esc(humanSku(r.sku_code))} · ${esc(humanBrigade(r.active_brigade_id))}</span>
            </div>`,
          },
          {
            key: "plan_pct",
            label: "Выполнение плана",
            sortValue: (r) => Number(r.plan_pct) || 0,
            render: (r) =>
              BulletBar({
                plan: r.plan_tons,
                fact: r.output_tons,
                tone: r.plan_pct >= 95 ? "ok" : r.plan_pct >= 88 ? "warning" : "critical",
                label: fmtPct(r.plan_pct),
              }),
          },
          {
            key: "output_tons",
            label: "Факт / план",
            align: "right",
            sortValue: (r) => Number(r.output_tons) || 0,
            render: (r) =>
              `<span class="t-body-strong">${esc(fmtTons(r.output_tons))}</span> <span class="t-caption">/ ${esc(fmtTons(r.plan_tons))}</span>`,
          },
          {
            key: "scrap_pct",
            label: "Брак",
            align: "right",
            sortValue: (r) => Number(r.scrap_pct) || 0,
            render: (r) => `<div class="cell-stack">
              <span>${esc(fmtPct(r.scrap_pct))}</span>
              <span class="cell-sub">норма ${esc(fmtPct(r.scrap_norm_pct || 3.4))}</span>
            </div>`,
          },
          {
            key: "downtime_hours",
            label: "Простои",
            align: "right",
            sortValue: (r) => Number(r.downtime_hours) || 0,
            render: (r) => `<div class="cell-stack">
              <span>${esc(fmtHours(r.downtime_hours))}</span>
              <span class="cell-sub cell-ellipsis-sm" title="${esc(r.downtime_reason || "")}">${esc(r.downtime_reason || "—")}</span>
            </div>`,
          },
          {
            key: "status_label",
            label: "Статус",
            render: (r) => StatusChip(r.status_label || "В норме", r.status || "ok"),
          },
        ],
        footerRow: (col) => {
          if (col.key === "name") return `Итого по ${fmtInt(lines.length)} линиям`;
          if (col.key === "plan_pct") return esc(fmtPct(prod.plan_pct));
          if (col.key === "output_tons") return `${esc(fmtTons(totalFact))} / ${esc(fmtTons(totalPlan))}`;
          if (col.key === "scrap_pct") return esc(fmtPct(prod.scrap_pct));
          if (col.key === "downtime_hours") return esc(fmtHours(totalDown));
          return "";
        },
      });

      const brigadesHost = container.querySelector("#prodBrigadesTable");
      brigadesTable = createDataTable(brigadesHost, {
        rows: brigades,
        pageSize: 25,
        tallRows: true,
        defaultSort: { key: "scrap_pct", dir: "desc" },
        columns: [
          {
            key: "display_name",
            label: "Бригада",
            render: (b) => `<span class="cell-main">${esc(b.display_name || humanBrigade(b.brigade_id))}</span>`,
          },
          {
            key: "output_tons",
            label: "Выпуск",
            align: "right",
            sortValue: (b) => Number(b.output_tons) || 0,
            render: (b) => esc(fmtTons(b.output_tons)),
          },
          {
            key: "scrap_pct",
            label: "Брак (норма 3,4 %)",
            align: "right",
            sortValue: (b) => Number(b.scrap_pct) || 0,
            render: (b) => esc(fmtPct(b.scrap_pct)),
          },
          {
            key: "regrind_shrinkage_pct",
            label: "Усушка дроблёнки",
            align: "right",
            sortValue: (b) => Number(b.regrind_shrinkage_pct) || 0,
            render: (b) => esc(fmtPct(b.regrind_shrinkage_pct)),
          },
          {
            key: "status_label",
            label: "Статус",
            render: (b) => StatusChip(b.status_label || "В норме", b.status || "ok"),
          },
          {
            key: "anomaly_note",
            label: "Пояснение",
            sortable: false,
            render: (b) =>
              `<span class="t-label text-secondary">${esc(b.anomaly_note || "В пределах технологической нормы")}</span>`,
          },
        ],
      });
    } else {
      const filteredWh =
        state.whFilter === "all"
          ? allWhIssues
          : allWhIssues.filter((i) => i.issue_type === state.whFilter);

      const whHost = container.querySelector("#prodWarehouseTable");
      warehouseTable = createDataTable(whHost, {
        rows: filteredWh,
        pageSize: 25,
        tallRows: true,
        emptyIcon: "warehouse",
        emptyText: "Замечаний по выбранному фильтру нет",
        rowHref: (row) => `#/orders/${encodeURIComponent(row.order_code)}`,
        summaryText: `Показано ${fmtInt(filteredWh.length)} событий учёта рулонов`,
        columns: [
          {
            key: "order_code",
            label: "Заказ и продукция",
            render: (r) => `<div class="cell-stack">
              <span>${EntityLink("order", r.order_code, r.order_code)}</span>
              <span class="cell-sub">${esc(humanSku(r.sku_code))}</span>
            </div>`,
          },
          {
            key: "roll_code",
            label: "Рулон",
            render: (r) => `<span class="t-body">${esc(r.roll_code)}</span>`,
          },
          {
            key: "issue_label",
            label: "Тип отклонения",
            render: (r) => {
              const tone =
                r.issue_type === "manual_weight"
                  ? "critical"
                  : r.issue_type === "heavy_core"
                    ? "info"
                    : "warning";
              return StatusChip(r.issue_label, tone);
            },
          },
          {
            key: "delta_kg",
            label: "Разница веса",
            align: "right",
            sortValue: (r) => Number(r.delta_kg) || 0,
            render: (r) =>
              r.delta_kg
                ? esc(`${fmtDec(r.delta_kg, 1, { signed: true })}${NBSP}кг`)
                : "—",
          },
          {
            key: "warehouse_clerk",
            label: "Кладовщик",
            render: (r) => esc(r.warehouse_clerk || "—"),
          },
          {
            key: "time",
            label: "Время",
            align: "right",
            render: (r) => `<span class="t-caption">${esc(fmtRelDate(r.day_offset ?? 0, r.time || ""))}</span>`,
          },
        ],
      });
    }
  }

  function handleClick(e) {
    const periodBtn = e.target.closest("[data-prod-period]");
    if (periodBtn && container.contains(periodBtn)) {
      const nextPeriod = periodBtn.getAttribute("data-prod-period");
      if (nextPeriod && nextPeriod !== state.period) {
        state.period = nextPeriod;
        renderView();
      }
      return;
    }

    const tabBtn = e.target.closest("[data-prod-tab]");
    if (tabBtn && container.contains(tabBtn)) {
      const nextTab = tabBtn.getAttribute("data-prod-tab");
      if (nextTab && nextTab !== state.tab) {
        state.tab = nextTab;
        renderView();
      }
      return;
    }

    const filterBtn = e.target.closest("[data-wh-filter]");
    if (filterBtn && container.contains(filterBtn)) {
      const nextFilter = filterBtn.getAttribute("data-wh-filter");
      if (nextFilter && nextFilter !== state.whFilter) {
        state.whFilter = nextFilter;
        renderView();
      }
    }
  }

  container.addEventListener("click", handleClick);
  renderView();

  return () => {
    destroyTables();
    container.removeEventListener("click", handleClick);
  };
}
