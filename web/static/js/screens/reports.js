// FactoryCore v3 Screen: Role Reports (Section 5.7)

import {
  esc,
  fmtInt,
  fmtDec,
  fmtMoney,
  fmtMoneyCompact,
  fmtPct,
  fmtTons,
  fmtDelta,
  fmtTopbarDate,
  fmtRelDate,
  fmtIsoDate,
  fmtDaysCount,
  humanAdmin,
  humanBrigade,
  humanSku,
  NBSP,
} from "../format.js";
import {
  KpiCard,
  SectionHeader,
  StatusChip,
  EntityLink,
  createDataTable,
  showToast,
} from "../components/ui.js";
import { icon } from "../components/icons.js";
import { getData, getTgConfig, sendTgDigest, isPaymentConfirmed } from "../data.js";

const REPORT_ROLES = [
  { id: "director", title: "Директор", owner: "Ершов А. П.", docTitle: "Управленческий отчёт генерального директора" },
  { id: "accountant", title: "Главбух", owner: "Белова О.", docTitle: "Сводный отчёт главного бухгалтера" },
  { id: "sales", title: "Руководитель отдела продаж", owner: "Морозова А.", docTitle: "Отчёт по продажам и дисциплине цен" },
  { id: "production", title: "Производство", owner: "Алексеев С.", docTitle: "Отчёт начальника производства" },
  { id: "warehouse", title: "Склад", owner: "Фролов Д.", docTitle: "Отчёт начальника склада" },
];

const ROLE_SESSION_MAP = {
  director: "director",
  accountant: "accountant",
  sales: "sales",
  rop: "sales",
  admin: "sales",
  production: "production",
  warehouse: "warehouse",
};

function findMetricBySuffix(obj, prefix, suffix) {
  if (!obj || typeof obj !== "object") return 0;
  const key = Object.keys(obj).find((k) => k.startsWith(prefix) && k.endsWith(suffix));
  return key ? Number(obj[key]) || 0 : 0;
}

function buildRoleReport(roleId, period, data) {
  const today = data?.today || {};
  const entities = data?.entities || {};
  const overview = data?.overview || {};
  const monthly = overview?.monthly_series || [];
  const lastMonth = monthly[monthly.length - 1] || {};
  const adm = overview?.full_v2?.admin || {};
  const acc = overview?.full_v2?.accounting || {};
  const exe = overview?.full_v2?.executive || {};
  const pData = today?.periods?.[period] || today?.periods?.month || {};
  const prod = pData.production || today?.production_24h?.summary || {};
  const isYear = period === "year";

  const unpaidPayments = [];
  const seenPay = new Set();
  for (const p of [...(today.payments_today || []), ...(entities.payments || [])]) {
    if (p.status === "unmatched" && !seenPay.has(p.pay_id)) {
      seenPay.add(p.pay_id);
      if (!isPaymentConfirmed(p.pay_id)) unpaidPayments.push(p);
    }
  }

  if (roleId === "director") {
    const revDelta = fmtDelta(pData.shipments_delta_pct, pData.compare_label, { polarity: "higherIsGood" });
    const cashDelta = fmtDelta(pData.cash_delta_pct, pData.compare_label, { polarity: "higherIsGood" });
    const debtDelta = fmtDelta(pData.overdue_delta_rub, pData.overdue_delta_label, {
      polarity: "lowerIsGood",
      isMoney: true,
    });
    const scrapDelta = fmtDelta((Number(prod.scrap_pct) || 0) - 3.4, "к норме 3,4 %", {
      polarity: "lowerIsGood",
      digits: 1,
    });

    const topDebtors = (today?.debtors?.items || []).slice(0, 8);
    const topDebtor = topDebtors[0];
    const openDecisions = (today?.decisions || []).length;

    return {
      kpis: [
        {
          label: "Отгрузки без НДС",
          value: fmtMoney(pData.shipments_rub),
          deltaText: revDelta.text,
          deltaTone: revDelta.tone,
        },
        {
          label: "Поступило денег",
          value: fmtMoney(pData.cash_rub),
          deltaText: cashDelta.text,
          deltaTone: cashDelta.tone,
        },
        {
          label: "Просроченная дебиторка",
          value: fmtMoney(pData.overdue_debt_rub),
          deltaText: debtDelta.text,
          deltaTone: debtDelta.tone,
        },
        {
          label: "Брак по цеху",
          value: fmtPct(prod.scrap_pct),
          deltaText: scrapDelta.text,
          deltaTone: scrapDelta.tone,
        },
      ],
      chart: {
        title: "Выручка по месяцам, млн ₽",
        type: "bar",
        labels: monthly.map((m) => m.month_label),
        values: monthly.map((m) => (Number(m.revenue_no_vat_rub) || 0) / 1e6),
        highlightLast: true,
        refLine:
          monthly.length > 0
            ? monthly.reduce((s, m) => s + (Number(m.revenue_no_vat_rub) || 0) / 1e6, 0) / monthly.length
            : null,
        refLabel: "Средний месяц",
        unit: "mln",
      },
      tableTitle: "Крупнейшие просроченные должники",
      tableConfig: {
        rows: topDebtors,
        rowHref: (r) => `#/clients/${encodeURIComponent(r.client_id)}`,
        columns: [
          {
            key: "name",
            label: "Клиент",
            render: (r) => `<div class="cell-stack">
              <span>${EntityLink("client", r.client_id, r.name)}</span>
              <span class="cell-sub">${esc(r.segment || "")} · ${esc(humanAdmin(r.manager_id))}</span>
            </div>`,
          },
          {
            key: "debt_rub",
            label: "Общий долг",
            align: "right",
            sortValue: (r) => Number(r.debt_rub) || 0,
            render: (r) => esc(fmtMoney(r.debt_rub)),
          },
          {
            key: "overdue_rub",
            label: "Просрочено",
            align: "right",
            sortValue: (r) => Number(r.overdue_rub) || 0,
            render: (r) => `<span class="t-body-strong">${esc(fmtMoney(r.overdue_rub))}</span>`,
          },
          {
            key: "max_overdue_days",
            label: "Макс. просрочка",
            align: "right",
            sortValue: (r) => Number(r.max_overdue_days) || 0,
            render: (r) => esc(fmtDaysCount(r.max_overdue_days)),
          },
          {
            key: "limit_usage_pct",
            label: "Статус",
            render: (r) =>
              StatusChip(
                r.limit_usage_pct > 100 ? "Сверх лимита" : "Просрочка",
                r.max_overdue_days > 30 ? "critical" : "warning"
              ),
          },
        ],
      },
      actions: [
        {
          text: `Разобрать очередь согласований руководителя (${fmtInt(openDecisions)} решений на сегодня)`,
          href: "#/decisions",
          label: "Открыть решения",
        },
        topDebtor
          ? {
              text: `Проверить лимит и график погашения по ${topDebtor.name} (просрочка ${fmtMoney(topDebtor.overdue_rub)})`,
              href: `#/clients/${encodeURIComponent(topDebtor.client_id)}`,
              label: "Карточка клиента",
            }
          : null,
        {
          text: "Проверить причины повышенного брака и ночных простоев по бригадам цеха",
          href: "#/production",
          label: "Открыть цех",
        },
      ].filter(Boolean),
    };
  }

  if (roleId === "accountant") {
    const weightLossRub = isYear
      ? Number(acc.weight_underbill_rub) || 0
      : Number(lastMonth.weight_loss_rub) || 0;
    const vatFreezeRub = isYear
      ? Number(overview?.detected_losses_v2_rub?.upd_vat_errors) || 0
      : Number(lastMonth.vat_freeze_rub) || 0;
    const missingUkdCnt = Number(acc.missing_ukd_cnt) || 0;
    const missingUkdVat = Number(acc.missing_ukd_vat_rub) || 0;
    const pendingSum = unpaidPayments.reduce((s, p) => s + (Number(p.amount_rub) || 0), 0);

    const issueUpds = (entities.upds || [])
      .filter((u) => (u.issue_types || []).includes("weight_underbill") || (u.issue_types || []).includes("vat_error"))
      .slice(0, 12);

    return {
      kpis: [
        {
          label: "Перевес без счёта в УПД",
          value: fmtMoney(weightLossRub),
          deltaText: isYear ? `${fmtInt(acc.weight_underbill_cnt)} отгрузок за год` : "За последний месяц",
          deltaTone: "critical",
        },
        {
          label: "Ошибки НДС и перевыпуск",
          value: fmtMoney(vatFreezeRub),
          deltaText: `${fmtInt(acc.vat_doc_errors_cnt)} проблемных УПД за год`,
          deltaTone: "warning",
        },
        {
          label: "Ожидают разноски",
          value: `${fmtInt(unpaidPayments.length)} шт.`,
          deltaText: `На сумму ${fmtMoney(pendingSum)}`,
          deltaTone: unpaidPayments.length > 0 ? "warning" : "ok",
        },
        {
          label: "Претензии без УКД",
          value: fmtMoney(missingUkdVat),
          deltaText: `${fmtInt(missingUkdCnt)} претензий с переплатой НДС`,
          deltaTone: "critical",
        },
      ],
      chart: {
        title: "Расхождения по УПД и НДС по месяцам, тыс. ₽",
        type: "bar",
        labels: monthly.map((m) => m.month_label),
        values: monthly.map(
          (m) => ((Number(m.weight_loss_rub) || 0) + (Number(m.vat_freeze_rub) || 0)) / 1e3
        ),
        highlightLast: true,
        refLine:
          monthly.length > 0
            ? monthly.reduce(
                (s, m) => s + ((Number(m.weight_loss_rub) || 0) + (Number(m.vat_freeze_rub) || 0)) / 1e3,
                0
              ) / monthly.length
            : null,
        refLabel: "Средний месяц",
        unit: "k",
      },
      tableTitle: "Отгрузки с весовыми и налоговыми расхождениями",
      tableConfig: {
        rows: issueUpds,
        rowHref: (u) => `#/upd/${encodeURIComponent(u.upd_code)}`,
        columns: [
          {
            key: "upd_code",
            label: "Документ УПД",
            render: (u) => `<div class="cell-stack">
              <span>${EntityLink("upd", u.upd_code, u.upd_code)}</span>
              <span class="cell-sub">${esc(u.day_offset !== undefined ? fmtRelDate(u.day_offset, u.time || "") : fmtIsoDate(u.ship_date))}</span>
            </div>`,
          },
          {
            key: "client_name",
            label: "Клиент",
            render: (u) => EntityLink("client", u.client_id, u.client_name),
          },
          {
            key: "type",
            label: "Отклонение",
            render: (u) => {
              const isWeight = (u.issue_types || []).includes("weight_underbill");
              return StatusChip(isWeight ? "Перевес в УПД" : "Ошибка НДС", isWeight ? "warning" : "critical");
            },
          },
          {
            key: "unbilled_rub",
            label: "Сумма риска",
            align: "right",
            sortValue: (u) => Number(u.unbilled_rub) || Number(u.amount_with_vat_rub) || 0,
            render: (u) =>
              esc(u.unbilled_rub > 0 ? fmtMoney(u.unbilled_rub) : fmtMoney(u.amount_with_vat_rub)),
          },
          {
            key: "doc_channel",
            label: "Канал",
            render: (u) => esc(u.doc_channel || "—"),
          },
        ],
      },
      actions: [
        {
          text: `Подтвердить разноску ${fmtInt(unpaidPayments.length)} неразнесённых банковских платежей`,
          href: "#/recon",
          label: "Перейти к разноске",
        },
        {
          text: "Довыставить весовые расхождения по весовым контрактам с перевесом выше 1,8 %",
          href: "#/recon?tab=weight",
          label: "Весовые расхождения",
        },
        {
          text: `Оформить корректировочные УКД по ${fmtInt(missingUkdCnt)} открытым претензиям`,
          href: "#/recon?tab=claims",
          label: "Претензии без УКД",
        },
      ],
    };
  }

  if (roleId === "sales") {
    const priceLeakRub = isYear
      ? Number(overview?.detected_losses_v2_rub?.price_leakage) || 0
      : Number(lastMonth.price_leak_rub) || 0;
    const lostLeadsCnt = findMetricBySuffix(adm, "s", "_lost_leads_cnt");
    const lateOrdersCnt = findMetricBySuffix(adm, "s", "_late_orders_cnt");
    const leaderboard = Object.entries(adm.admin_leaderboard || {}).map(([id, row]) => ({
      admin_id: id,
      name: humanAdmin(id),
      orders_cnt: Number(row.orders_cnt) || 0,
      revenue_no_vat_rub: Number(row.revenue_no_vat_rub) || 0,
      price_leak_cnt: Number(row.price_leak_cnt) || 0,
      price_leak_rub: Number(row.price_leak_rub) || 0,
      bad_spec_cnt: Number(row.bad_spec_cnt) || 0,
    }));
    leaderboard.sort((a, b) => b.price_leak_rub - a.price_leak_rub);

    const sampleLeaks = (adm.sample_price_leaks || []).slice(0, 10);
    const shipDelta = fmtDelta(pData.shipments_delta_pct, pData.compare_label, { polarity: "higherIsGood" });

    return {
      kpis: [
        {
          label: "Отгрузки за период",
          value: fmtMoney(pData.shipments_rub),
          deltaText: shipDelta.text,
          deltaTone: shipDelta.tone,
        },
        {
          label: "Скидки ниже прайса",
          value: fmtMoney(priceLeakRub),
          deltaText: `${fmtInt(adm.price_leak_cnt)} заказов выше порога 5,5 %`,
          deltaTone: "critical",
        },
        {
          label: "Ошибки ТЗ и дубли",
          value: `${fmtInt((Number(adm.bad_spec_cnt) || 0) + (Number(adm.dup_order_cnt) || 0))} зак.`,
          deltaText: `${fmtInt(adm.bad_spec_cnt)} ошибок ТЗ · ${fmtInt(adm.dup_order_cnt)} дублей`,
          deltaTone: "warning",
        },
        {
          label: "Ответ клиенту дольше 4 ч",
          value: `${fmtInt(lostLeadsCnt)} лидов`,
          deltaText: `Задержан запуск ${fmtInt(lateOrdersCnt)} заказов`,
          deltaTone: "warning",
        },
      ],
      chart: {
        title: "Потери маржи от скидок выше 5,5 % по менеджерам, млн ₽",
        type: "bar",
        labels: leaderboard.map((r) => r.name),
        values: leaderboard.map((r) => r.price_leak_rub / 1e6),
        highlightMaxCritical: true,
        unit: "mln",
      },
      tableTitle: "Заказы с максимальной скидкой ниже прайса",
      tableConfig: {
        rows: sampleLeaks,
        rowHref: (r) => `#/orders/${encodeURIComponent(r.order_code)}`,
        columns: [
          {
            key: "order_code",
            label: "Заказ и дата",
            render: (r) => `<div class="cell-stack">
              <span>${EntityLink("order", r.order_code, r.order_code)}</span>
              <span class="cell-sub">${esc(fmtIsoDate(r.order_date))}</span>
            </div>`,
          },
          {
            key: "sku_code",
            label: "Продукция",
            render: (r) => esc(humanSku(r.sku_code)),
          },
          {
            key: "admin_id",
            label: "Менеджер",
            render: (r) => esc(humanAdmin(r.admin_id)),
          },
          {
            key: "disc_pct",
            label: "Скидка",
            align: "right",
            sortValue: (r) => Number(r.disc_pct) || 0,
            render: (r) => StatusChip(fmtPct(r.disc_pct), r.disc_pct >= 10 ? "critical" : "warning"),
          },
          {
            key: "leak_rub",
            label: "Потеря маржи",
            align: "right",
            sortValue: (r) => Number(r.leak_rub) || 0,
            render: (r) => `<span class="t-body-strong">${esc(fmtMoneyCompact(r.leak_rub))}</span>`,
          },
        ],
      },
      actions: [
        {
          text: `Провести разбор ценовой дисциплины с ${leaderboard[0]?.name || "лидером по скидкам"} (${fmtInt(leaderboard[0]?.price_leak_cnt || 0)} заказов ниже прайса)`,
          href: "#/orders?stage=problem&issue=price_leak",
          label: "Проблемные заказы",
        },
        {
          text: `Разобрать ${fmtInt(today?.periods?.today?.intake_unanswered_45m || 3)} входящие заявки без ответа дольше 45 минут`,
          href: "#/intake",
          label: "Входящие заявки",
        },
        {
          text: `Объединить ${fmtInt(adm.dup_clients_found)} дублей карточек клиентов в справочнике`,
          href: "#/clients?filter=duplicates",
          label: "Дубли клиентов",
        },
      ],
    };
  }

  if (roleId === "production") {
    const scrapDelta = fmtDelta((Number(prod.scrap_pct) || 0) - 3.4, "к норме 3,4 %", {
      polarity: "lowerIsGood",
      digits: 1,
    });
    const planDelta = fmtDelta((Number(prod.plan_pct) || 0) - 100, "к плану", {
      polarity: "higherIsGood",
      digits: 1,
    });
    const brigadeRows = Object.entries(exe.brigade_summary || {}).map(([id, b]) => ({
      brigade_id: id,
      name: humanBrigade(id),
      good_tons: Number(b.good_tons) || 0,
      avg_scrap_pct: Number(b.avg_scrap_pct) || 0,
      regrind_shrinkage_pct: Number(b.regrind_shrinkage_pct) || 0,
      est_excess_scrap_rub: Number(b.est_excess_scrap_rub) || 0,
      is_anomaly: Boolean(b.is_anomaly),
    }));
    brigadeRows.sort((a, b) => b.avg_scrap_pct - a.avg_scrap_pct);
    const overWeightRub = findMetricBySuffix(exe, "give", "_est_rub");

    return {
      kpis: [
        {
          label: "Выпуск годной продукции",
          value: fmtTons(prod.output_tons),
          deltaText: `План ${fmtTons(prod.plan_tons)}`,
          deltaTone: prod.plan_pct >= 95 ? "ok" : "warning",
        },
        {
          label: "Выполнение плана",
          value: fmtPct(prod.plan_pct),
          deltaText: planDelta.text,
          deltaTone: planDelta.tone,
        },
        {
          label: "Брак по цеху",
          value: fmtPct(prod.scrap_pct),
          deltaText: scrapDelta.text,
          deltaTone: scrapDelta.tone,
        },
        {
          label: "Ночной спад выработки",
          value: fmtPct(-(Number(exe.night_productivity_drop_pct) || 0), { signed: true }),
          deltaText: `${fmtInt(exe.offbook_suspect_count)} подозрительных ночных смен`,
          deltaTone: "critical",
        },
      ],
      chart: {
        title: "Средний брак по бригадам против нормы 3,4 %, %",
        type: "bar",
        labels: brigadeRows.map((b) => b.name),
        values: brigadeRows.map((b) => b.avg_scrap_pct),
        highlightMaxCritical: true,
        refLine: 3.4,
        refLabel: "Норма брака 3,4 %",
        unit: "pct",
      },
      tableTitle: "Сводка по производственным бригадам",
      tableConfig: {
        rows: brigadeRows,
        rowHref: (b) => `#/production?focus=${encodeURIComponent(b.brigade_id)}`,
        columns: [
          {
            key: "name",
            label: "Бригада",
            render: (b) => EntityLink("production", b.brigade_id, b.name),
          },
          {
            key: "good_tons",
            label: "Выпуск (год)",
            align: "right",
            sortValue: (b) => b.good_tons,
            render: (b) => esc(fmtTons(b.good_tons)),
          },
          {
            key: "avg_scrap_pct",
            label: "Брак",
            align: "right",
            sortValue: (b) => b.avg_scrap_pct,
            render: (b) => esc(fmtPct(b.avg_scrap_pct)),
          },
          {
            key: "regrind_shrinkage_pct",
            label: "Усушка дроблёнки",
            align: "right",
            sortValue: (b) => b.regrind_shrinkage_pct,
            render: (b) => esc(fmtPct(b.regrind_shrinkage_pct)),
          },
          {
            key: "status",
            label: "Статус",
            render: (b) =>
              StatusChip(b.is_anomaly ? "Требует проверки" : "В норме", b.is_anomaly ? "critical" : "ok"),
          },
        ],
      },
      actions: [
        {
          text: `Назначить технологическую проверку для ${brigadeRows[0]?.name || "бригады с отклонением"} (брак ${fmtPct(brigadeRows[0]?.avg_scrap_pct || 0)})`,
          href: `#/production?focus=${encodeURIComponent(brigadeRows[0]?.brigade_id || "")}`,
          label: "Открыть показатели",
        },
        {
          text: `Проверить перевес при намотке рулонов — потери сверх допуска ${fmtMoney(overWeightRub)} в год`,
          href: "#/production",
          label: "Загрузка линий",
        },
        {
          text: "Согласовать разбор аномальной ночной смены в очереди решений",
          href: "#/decisions",
          label: "Открыть решения",
        },
      ],
    };
  }

  // Warehouse
  const sum24 = today?.production_24h?.summary || {};
  const missingQr = isYear ? Number(exe.warehouse_missing_qr_rolls) || 0 : Math.round((Number(sum24.missing_qr_today) || 0) * 24);
  const doubleQr = isYear ? Number(exe.warehouse_double_qr_rolls) || 0 : Math.round((Number(sum24.double_qr_today) || 0) * 24);
  const manualWeight = isYear ? Number(exe.manual_weight_rolls) || 0 : Math.round((Number(sum24.manual_weight_today) || 0) * 24);
  const heavyCores = isYear ? Number(exe.heavy_wet_cores_rolls) || 0 : Math.round((Number(sum24.heavy_cores_today) || 0) * 24);
  const whIssues = today?.production_24h?.warehouse_issues || [];

  return {
    kpis: [
      {
        label: "Готово к отгрузке",
        value: fmtTons(sum24.warehouse_ready_tons),
        deltaText: `${fmtInt(sum24.warehouse_ready_rolls)} рулонов на складе`,
        deltaTone: "ok",
      },
      {
        label: "Рулоны без скана QR",
        value: `${fmtInt(missingQr)} шт.`,
        deltaText: isYear ? "За год" : "За месяц",
        deltaTone: "warning",
      },
      {
        label: "Двойные сканы QR",
        value: `${fmtInt(doubleQr)} шт.`,
        deltaText: "Риск задвоения остатков",
        deltaTone: "warning",
      },
      {
        label: "Ручной ввод веса",
        value: `${fmtInt(manualWeight)} шт.`,
        deltaText: "В обход поточных весов",
        deltaTone: "critical",
      },
    ],
    chart: {
      title: `Нарушения складского учёта (${isYear ? "год" : "месяц"}), шт.`,
      type: "bar",
      labels: ["Ручной ввод веса", "Тяжёлые втулки", "Двойные сканы QR", "Без скана приёмки"],
      values: [manualWeight, heavyCores, doubleQr, missingQr],
      highlightMaxCritical: true,
      unit: "int",
    },
    tableTitle: "Последние нарушения приёмки и взвешивания",
    tableConfig: {
      rows: whIssues,
      rowHref: (r) => `#/orders/${encodeURIComponent(r.order_code)}`,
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
          render: (r) => esc(r.roll_code),
        },
        {
          key: "issue_label",
          label: "Отклонение",
          render: (r) =>
            StatusChip(
              r.issue_label,
              r.issue_type === "manual_weight" ? "critical" : "warning"
            ),
        },
        {
          key: "warehouse_clerk",
          label: "Кладовщик",
          render: (r) => esc(r.warehouse_clerk),
        },
        {
          key: "time",
          label: "Время",
          align: "right",
          render: (r) => `<span class="t-caption">${esc(fmtRelDate(r.day_offset ?? 0, r.time || ""))}</span>`,
        },
      ],
    },
    actions: [
      {
        text: "Проверить все рулоны с ручным вводом веса и запретить обход поточных весов",
        href: "#/production?tab=warehouse",
        label: "Открыть вкладку «Склад»",
      },
      {
        text: "Сверить отгрузки со статусом «На складе, готовы» перед подачей машин",
        href: "#/orders?stage=warehouse",
        label: "Заказы на складе",
      },
      {
        text: "Передать в бухгалтерию весовые расхождения для корректировки УПД",
        href: "#/recon?tab=weight",
        label: "Весовые расхождения",
      },
    ],
  };
}

function mountReportChart(canvas, spec) {
  if (!canvas || typeof window.Chart === "undefined" || !spec) return null;

  const vals = spec.values || [];
  const maxVal = vals.length ? Math.max(...vals) : 0;

  const colors = vals.map((v, idx) => {
    if (spec.highlightMaxCritical && v === maxVal && maxVal > 0) return "#DC2626";
    if (spec.highlightLast && idx === vals.length - 1) return "#2563EB";
    return "#CBD5E1";
  });

  const datasets = [
    {
      type: "bar",
      label: spec.title,
      data: vals,
      backgroundColor: colors,
      borderRadius: 4,
      maxBarThickness: 44,
    },
  ];

  if (typeof spec.refLine === "number" && Number.isFinite(spec.refLine)) {
    datasets.push({
      type: "line",
      label: spec.refLabel || "Норма",
      data: vals.map(() => spec.refLine),
      borderColor: "#64748B",
      borderWidth: 1.5,
      borderDash: [5, 4],
      pointRadius: 0,
      fill: false,
    });
  }

  function formatAxisOrTip(val) {
    if (spec.unit === "mln") return fmtDec(val, 1);
    if (spec.unit === "k") return fmtInt(val);
    if (spec.unit === "pct") return fmtPct(val);
    return fmtInt(val);
  }

  function formatTooltipValue(val) {
    if (spec.unit === "mln") return fmtMoney(val * 1e6);
    if (spec.unit === "k") return fmtMoneyCompact(val * 1e3);
    if (spec.unit === "pct") return fmtPct(val);
    return `${fmtInt(val)} шт.`;
  }

  return new window.Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: spec.labels || [],
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: Boolean(spec.refLine),
          position: "top",
          align: "end",
          labels: {
            boxWidth: 12,
            color: "#475569",
            font: { family: "Inter, sans-serif", size: 12, weight: "500" },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${formatTooltipValue(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: "#475569",
            font: { family: "Inter, sans-serif", size: 12 },
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: "#E5E7EB" },
          border: { display: false },
          ticks: {
            color: "#64748B",
            font: { family: "Inter, sans-serif", size: 12 },
            callback: (val) => formatAxisOrTip(Number(val)),
          },
        },
      },
    },
  });
}

export function render(container, ctx) {
  const data = ctx?.data || getData();
  const queryRole = ctx?.query?.role;
  const rawRole = ctx?.session?.roleId || ctx?.session?.id || ctx?.session?.role;
  const sessionRole = ROLE_SESSION_MAP[rawRole] || "director";
  const initialRole = REPORT_ROLES.some((r) => r.id === queryRole) ? queryRole : sessionRole;

  const state = {
    role: initialRole,
    period: ctx?.query?.period === "year" ? "year" : "month",
  };

  let activeChart = null;
  let activeTable = null;

  function cleanup() {
    if (activeChart) {
      activeChart.destroy();
      activeChart = null;
    }
    if (activeTable) {
      activeTable.destroy();
      activeTable = null;
    }
  }

  function renderView() {
    cleanup();

    const roleMeta = REPORT_ROLES.find((r) => r.id === state.role) || REPORT_ROLES[0];
    const report = buildRoleReport(state.role, state.period, data);
    const periodText = state.period === "year" ? "Весь 2026 год" : "Текущий месяц";

    const navHtml = REPORT_ROLES.map(
      (r) => `<button type="button" class="report-nav-btn${r.id === state.role ? " is-active" : ""}" data-report-role="${esc(r.id)}">
        <span class="report-nav-title">${esc(r.title)}</span>
        <span class="t-caption text-tertiary">${esc(r.owner)}</span>
      </button>`
    ).join("");

    const kpisHtml = `<div class="grid-12-compact">
      ${report.kpis
        .map(
          (k) => `<div class="col-6">${KpiCard({
            label: k.label,
            value: k.value,
            deltaText: k.deltaText,
            deltaTone: k.deltaTone,
            compact: true,
          })}</div>`
        )
        .join("")}
    </div>`;

    const actionsHtml = report.actions
      .map(
        (a) => `<div class="report-action-item">
          <span class="t-body">${esc(a.text)}</span>
          <a href="${esc(a.href)}" class="btn btn-sm btn-secondary no-print">${esc(a.label)}${NBSP}→</a>
        </div>`
      )
      .join("");

    container.innerHTML = `
      <div class="page-header no-print">
        <div class="page-header-left">
          <h1 class="t-h1">Отчёты</h1>
          <div class="t-label text-secondary">Готовые управленческие документы по ролям с действиями на сегодня</div>
        </div>
      </div>

      <div class="grid-12 items-start">
        <aside class="col-3 reports-nav no-print" aria-label="Отчёты по ролям">
          ${navHtml}
        </aside>

        <div class="col-9">
          <article class="report-doc">
            <div class="row-between items-start row-wrap">
              <div class="stack-4">
                <h2 class="t-h1">${esc(roleMeta.docTitle)}</h2>
                <div class="t-label text-secondary">ООО «УралПолимерПак» · ${esc(periodText)} · ${esc(fmtTopbarDate())}</div>
              </div>
              <div class="row-8 row-wrap no-print">
                <div class="segmented-control" role="group" aria-label="Период отчёта">
                  <button type="button" class="segmented-btn${state.period === "month" ? " is-active" : ""}" data-report-period="month">Месяц</button>
                  <button type="button" class="segmented-btn${state.period === "year" ? " is-active" : ""}" data-report-period="year">Год</button>
                </div>
                <button type="button" class="btn btn-sm btn-secondary" data-report-print="1">
                  ${icon("printer", { size: 15 })}
                  <span>Печать / PDF</span>
                </button>
                <button type="button" class="btn btn-sm btn-primary" data-report-tg="1">
                  ${icon("send", { size: 15 })}
                  <span>Отправить в Telegram</span>
                </button>
              </div>
            </div>

            ${kpisHtml}

            <div class="card card-padded">
              ${SectionHeader({ title: report.chart.title, compact: true })}
              <div class="chart-canvas-box">
                <canvas id="reportRoleChart" aria-label="${esc(report.chart.title)}"></canvas>
              </div>
            </div>

            <div class="stack-12">
              ${SectionHeader({ title: report.tableTitle, compact: true })}
              <div class="card">
                <div id="reportDeviationsTable"></div>
              </div>
            </div>

            <div class="stack-12">
              ${SectionHeader({ title: "Что сделать", compact: true })}
              <div class="report-action-list">
                ${actionsHtml}
              </div>
            </div>
          </article>
        </div>
      </div>
    `;

    const canvas = container.querySelector("#reportRoleChart");
    activeChart = mountReportChart(canvas, report.chart);

    const tableHost = container.querySelector("#reportDeviationsTable");
    activeTable = createDataTable(tableHost, {
      ...report.tableConfig,
      pageSize: 12,
      stickyHeader: false,
      compact: true,
    });
  }

  async function handleClick(e) {
    const roleBtn = e.target.closest("[data-report-role]");
    if (roleBtn && container.contains(roleBtn)) {
      const nextRole = roleBtn.getAttribute("data-report-role");
      if (nextRole && nextRole !== state.role) {
        state.role = nextRole;
        renderView();
      }
      return;
    }

    const periodBtn = e.target.closest("[data-report-period]");
    if (periodBtn && container.contains(periodBtn)) {
      const nextPeriod = periodBtn.getAttribute("data-report-period");
      if (nextPeriod && nextPeriod !== state.period) {
        state.period = nextPeriod;
        renderView();
      }
      return;
    }

    if (e.target.closest("[data-report-print]")) {
      window.print();
      return;
    }

    const tgBtn = e.target.closest("[data-report-tg]");
    if (tgBtn && container.contains(tgBtn)) {
      tgBtn.disabled = true;
      try {
        const cfg = await Promise.resolve(getTgConfig());
        const res = await sendTgDigest(state.role, cfg);
        const roleMeta = REPORT_ROLES.find((r) => r.id === state.role);
        showToast(
          res?.ok
            ? `Отчёт «${roleMeta?.title || ""}» отправлен в Telegram`
            : res?.message || `Сводка «${roleMeta?.title || ""}» подготовлена (настройте Telegram в Настройках)`
        );
      } catch {
        showToast("Не удалось отправить сводку — проверьте настройки Telegram");
      } finally {
        tgBtn.disabled = false;
      }
    }
  }

  container.addEventListener("click", handleClick);
  renderView();

  return () => {
    cleanup();
    container.removeEventListener("click", handleClick);
  };
}
