// FactoryCore v3 Screen: Ask the System (Section 5.8)
// Strictly builds structured visual cards from metrics via format.js (never displays raw text answers).

import {
  esc,
  fmtInt,
  fmtDec,
  fmtMoney,
  fmtPct,
  fmtTons,
  fmtWeight,
  fmtRelDate,
  fmtIsoDate,
  fmtDaysCount,
  humanAdmin,
  humanBrigade,
  NBSP,
} from "../format.js";
import {
  StatusChip,
  EntityLink,
  MiniBar,
  EmptyState,
} from "../components/ui.js";
import { icon } from "../components/icons.js";
import { getData, askQuestion } from "../data.js";

const PRESET_QUESTIONS = [
  "Сколько должна «СибСнаб-Урал» и с какого числа?",
  "Какая выручка за 2026 год?",
  "Сколько подарили на перевесе в УПД?",
  "Кто из менеджеров даёт наибольшие скидки?",
  "Сколько ошибок по НДС 22 % и перевыпуску УПД?",
  "Сколько платежей не разнесено по выпискам?",
  "Какая бригада даёт больше всего брака?",
  "Сколько рулонов на складе без скана QR и с ручным весом?",
];

function normalizeName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\b(ооо|ао|ип|тд|гк)\b/g, " ")
    .replace(/[«»"'`\-–—.,!?()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectClientInQuestion(question, data) {
  const normQ = normalizeName(question);
  if (normQ.length < 3) return null;

  const debtors = data?.today?.debtors?.items || [];
  const clients = data?.entities?.clients || [];

  // Check debtors first (prefer exact or strong substring match)
  const candidates = [...debtors, ...clients];
  let best = null;
  let bestLen = 0;

  for (const c of candidates) {
    const normC = normalizeName(c.name);
    if (normC.length < 4) continue;
    if (normQ.includes(normC) && normC.length > bestLen) {
      best = c;
      bestLen = normC.length;
    } else {
      const tokens = normC.split(" ").filter((t) => t.length >= 4);
      if (tokens.length > 0 && tokens.every((t) => normQ.includes(t)) && normC.length > bestLen) {
        best = c;
        bestLen = normC.length;
      }
    }
  }
  return best;
}

function buildClientDebtCard(client, data, metricsOverride = null) {
  const debtors = data?.today?.debtors?.items || [];
  const fullClient =
    (data?.entities?.clients || []).find((c) => c.client_id === client.client_id) || client;
  const debtor = debtors.find((d) => d.client_id === client.client_id) || null;

  const debtRub =
    metricsOverride?.debt_rub ?? debtor?.debt_rub ?? fullClient?.debt_rub ?? 0;
  const overdueRub =
    metricsOverride?.overdue_rub ?? debtor?.overdue_rub ?? fullClient?.overdue_rub ?? 0;
  const overdueDays =
    metricsOverride?.max_overdue_days ??
    debtor?.max_overdue_days ??
    fullClient?.max_overdue_days ??
    0;
  const creditLimit =
    metricsOverride?.credit_limit_rub ??
    debtor?.credit_limit_rub ??
    fullClient?.credit_limit_rub ??
    0;
  const sinceDate = overdueDays > 0 ? fmtRelDate(-overdueDays) : "просрочки нет";
  const lastPayText =
    debtor && debtor.last_payment_amount_rub
      ? `Последний платёж — ${fmtMoney(debtor.last_payment_amount_rub)} (${fmtRelDate(debtor.last_payment_day_offset)}).`
      : "";

  const clientUpds =
    Array.isArray(metricsOverride?.upds) && metricsOverride.upds.length > 0
      ? metricsOverride.upds.slice(0, 5)
      : (data?.entities?.upds || [])
          .filter((u) => u.client_id === client.client_id && (Number(u.amount_with_vat_rub) || 0) > (Number(u.paid_rub) || 0) + 10)
          .slice(0, 5);

  let detailHtml = "";
  if (clientUpds.length > 0) {
    const rows = clientUpds
      .map((u) => {
        const rem = Math.max(0, (Number(u.amount_with_vat_rub) || 0) - (Number(u.paid_rub) || 0));
        return `<tr>
          <td>${EntityLink("upd", u.upd_code, u.upd_code)}</td>
          <td>${esc(u.day_offset !== undefined ? fmtRelDate(u.day_offset, u.time || "") : fmtIsoDate(u.ship_date))}</td>
          <td class="align-right num">${esc(fmtMoney(u.amount_with_vat_rub))}</td>
          <td class="align-right num">${esc(fmtMoney(rem))}</td>
          <td>${StatusChip(u.status || "Не оплачен", "warning")}</td>
        </tr>`;
      })
      .join("");
    detailHtml = `<table class="data-table is-compact">
      <thead><tr><th>УПД</th><th>Дата</th><th class="align-right">Сумма</th><th class="align-right">Остаток</th><th>Статус</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  } else if (debtor) {
    detailHtml = `<div class="kv-list">
      <div class="kv-row"><span class="kv-key">Не просрочено</span><span class="kv-val">${esc(fmtMoney(debtor.current_rub))}</span></div>
      <div class="kv-row"><span class="kv-key">Просрочка 1–30 дней</span><span class="kv-val">${esc(fmtMoney(debtor.d1_30_rub))}</span></div>
      <div class="kv-row"><span class="kv-key">Просрочка 31–60 дней</span><span class="kv-val">${esc(fmtMoney(debtor.d31_60_rub))}</span></div>
      <div class="kv-row"><span class="kv-key">Просрочка свыше 60 дней</span><span class="kv-val">${esc(fmtMoney(debtor.d60_plus_rub))}</span></div>
    </div>`;
  }

  const limitNote =
    creditLimit > 0
      ? `Кредитный лимит — ${fmtMoney(creditLimit)}.`
      : "Условия работы — 100 % предоплата.";

  return {
    label: `Текущая задолженность · ${fullClient.name}`,
    headline: fmtMoney(debtRub),
    badge:
      overdueDays > 0
        ? StatusChip(`Просрочка ${fmtDaysCount(overdueDays)}`, overdueDays > 30 ? "critical" : "warning")
        : StatusChip("В графике", "ok"),
    explanation:
      overdueRub > 0
        ? `Просроченная часть составляет ${fmtMoney(overdueRub)} с ${sinceDate} (${fmtDaysCount(overdueDays)}). ${limitNote} ${lastPayText}`.trim()
        : `Просроченной задолженности нет. ${limitNote} ${lastPayText}`.trim(),
    detailHtml,
    actionLabel: "Открыть карточку клиента",
    actionHref: `#/clients/${encodeURIComponent(fullClient.client_id)}`,
  };
}

function renderMiniKv(pairs) {
  return `<div class="kv-list">
    ${pairs
      .map(
        ([k, v]) =>
          `<div class="kv-row"><span class="kv-key">${esc(k)}</span><span class="kv-val">${esc(v)}</span></div>`
      )
      .join("")}
  </div>`;
}

function buildAnswerCard(question, res, data) {
  const intent = String(res?.intent || "executive_summary");
  const m = res?.metrics || {};

  // 1. Direct client debt check (works identically in both static and live server modes)
  const mentionedClient = detectClientInQuestion(question, data);
  const lowQ = String(question || "").toLowerCase().replace(/ё/g, "е");
  const asksAboutDebt = /долж|долг|просроч|лимит|оплат|с какого числа/.test(lowQ);
  if (intent === "client_debt" || (mentionedClient && asksAboutDebt)) {
    const targetClient =
      mentionedClient ||
      (data?.entities?.clients || []).find((c) => c.client_id === m.client_id) ||
      (data?.today?.debtors?.items || [])[0];
    if (targetClient) {
      return buildClientDebtCard(targetClient, data, intent === "client_debt" ? m : null);
    }
  }

  // 2. Revenue
  if (intent === "revenue") {
    const diffTons = (Number(m.actual_tons) || 0) - (Number(m.invoiced_tons) || 0);
    return {
      label: "Выручка без НДС",
      headline: fmtMoney(m.rev_no_vat),
      badge: StatusChip(`${fmtInt(m.upd_cnt)} УПД`, "info"),
      explanation: `Выручка с НДС составила ${fmtMoney(m.rev_with_vat)} по ${fmtInt(m.upd_cnt)} отгрузкам. Фактический вес по весам превышает выставленный по документам на ${fmtTons(diffTons)}.`,
      detailHtml: renderMiniKv([
        ["Выручка без НДС", fmtMoney(m.rev_no_vat, { forceMillions: true, digits: 1 })],
        ["Выручка с НДС", fmtMoney(m.rev_with_vat, { forceMillions: true, digits: 1 })],
        ["Отгружено по УПД", fmtTons(m.invoiced_tons)],
        ["Фактический вес по весам", fmtTons(m.actual_tons)],
      ]),
      actionLabel: "Открыть отчёт директора",
      actionHref: "#/reports?role=director",
    };
  }

  // 3. Weight underbilling
  if (intent === "weight_underbilling") {
    return {
      label: "Недовыставленный перевес по УПД",
      headline: fmtMoney(m.unbilled_rub),
      badge: StatusChip(`${fmtInt(m.cnt)} отгрузок`, "warning"),
      explanation: `По весовым контрактам отгружено сверх выставленного в УПД ${fmtWeight(m.unbilled_kg)} (отклонение выше допуска 1,8 %). Эти объёмы не попали в счета клиентам.`,
      detailHtml: renderMiniKv([
        ["Отгрузок с перевесом > 1,8 %", `${fmtInt(m.cnt)} шт.`],
        ["Вес сверх счёта", fmtWeight(m.unbilled_kg)],
        ["Недовыставленная сумма", fmtMoney(m.unbilled_rub)],
      ]),
      actionLabel: "Открыть список УПД с перевесом",
      actionHref: "#/recon?tab=weight",
    };
  }

  // 4. Bad debt & overlimit shipments
  if (intent === "bad_debt") {
    return {
      label: "Безнадёжные списания по отгрузкам",
      headline: fmtMoney(m.bad_debt_rub),
      badge: StatusChip(`${fmtInt(m.risk_ships)} нарушений лимита`, "critical"),
      explanation: `Зафиксировано ${fmtInt(m.risk_ships)} отгрузок сверх кредитного лимита или без обязательной предоплаты. Из них ${fmtInt(m.written_off_cnt)} отгрузок перешли в списание.`,
      detailHtml: renderMiniKv([
        ["Отгрузок с нарушением лимита", `${fmtInt(m.risk_ships)} шт.`],
        ["Ушло в безнадёжное списание", `${fmtInt(m.written_off_cnt)} шт.`],
        ["Сумма безнадёжного долга", fmtMoney(m.bad_debt_rub)],
        ["Текущая просроченная дебиторка", fmtMoney(data?.today?.debtors?.buckets?.total_overdue_rub)],
      ]),
      actionLabel: "Открыть дебиторку",
      actionHref: "#/money?tab=debtors",
    };
  }

  // 5. VAT & reissued UPD errors
  if (intent === "vat_errors") {
    return {
      label: "Потери от ошибок НДС и перевыпуска УПД",
      headline: fmtMoney(m.freeze_cost_rub),
      badge: StatusChip(`${fmtInt(m.reissued_cnt)} УПД`, "warning"),
      explanation: `Выявлено ${fmtInt(m.reissued_cnt)} проблемных и перевыставленных УПД, в том числе ${fmtInt(m.legacy_20pct_cnt)} с устаревшей ставкой 20 % вместо 22 %. Средняя задержка оплаты составила ${fmtDaysCount(m.avg_delay_days)}.`,
      detailHtml: renderMiniKv([
        ["Проблемных / перевыставленных УПД", `${fmtInt(m.reissued_cnt)} шт.`],
        ["С устаревшей ставкой 20 %", `${fmtInt(m.legacy_20pct_cnt)} шт.`],
        ["Средняя задержка оплаты", fmtDaysCount(m.avg_delay_days)],
        ["Заморозка оборотки и перевыпуск", fmtMoney(m.freeze_cost_rub)],
      ]),
      actionLabel: "Открыть ошибки НДС",
      actionHref: "#/recon?tab=vat",
    };
  }

  // 6. Bank payments unmatched
  if (intent === "bank_payments") {
    return {
      label: "Неразнесённые банковские платежи",
      headline: `${fmtInt(m.unmatched_cnt)} платежей`,
      badge: StatusChip(fmtMoney(m.unmatched_rub), "warning"),
      explanation: `Из ${fmtInt(m.total_pays)} банковских поступлений не разнесено автоматически ${fmtInt(m.unmatched_cnt)} на общую сумму ${fmtMoney(m.unmatched_rub)}. Среднее время ручной сверки — ${fmtDec(m.avg_lag_days, 1)} раб. дн.`,
      detailHtml: renderMiniKv([
        ["Всего банковских платежей", `${fmtInt(m.total_pays)} шт.`],
        ["Ожидали ручной разноски", `${fmtInt(m.unmatched_cnt)} шт.`],
        ["Сумма неразнесённых платежей", fmtMoney(m.unmatched_rub)],
        ["Средний срок ручной разноски", `${fmtDec(m.avg_lag_days, 1)}${NBSP}дн.`],
      ]),
      actionLabel: "Открыть разноску платежей",
      actionHref: "#/recon",
    };
  }

  // 7. Admin / manager discounting
  if (intent === "admin_dumping") {
    const byAdmin = Array.isArray(m.by_admin) ? m.by_admin : [];
    const maxRub = byAdmin.length ? Math.max(...byAdmin.map((a) => Number(a.leak_rub) || 0)) : 1;
    const rowsHtml = byAdmin
      .map((a, idx) => {
        const share = maxRub > 0 ? ((Number(a.leak_rub) || 0) / maxRub) * 100 : 0;
        return `<tr>
          <td class="t-body-strong">${esc(humanAdmin(a.admin_id))}</td>
          <td class="align-right num">${esc(fmtInt(a.leak_orders))}</td>
          <td>${MiniBar({ pct: share, tone: idx === 0 ? "critical" : "accent" })}</td>
          <td class="align-right num">${esc(fmtMoney(a.leak_rub))}</td>
        </tr>`;
      })
      .join("");

    return {
      label: "Потери маржи из-за скидок выше 5,5 %",
      headline: fmtMoney(m.total_leak_rub),
      badge: StatusChip(`${fmtInt(m.total_leak_cnt)} заказов`, "critical"),
      explanation: `Наибольший объём скидок ниже актуального прайса приходится на менеджера ${humanAdmin(m.top_admin)}. В таблице приведено распределение по всем администраторам продаж.`,
      detailHtml: rowsHtml
        ? `<table class="data-table is-compact">
            <thead><tr><th>Менеджер</th><th class="align-right">Заказов</th><th>Доля потерь</th><th class="align-right">Потеря маржи</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>`
        : "",
      actionLabel: "Открыть заказы со скидкой",
      actionHref: "#/orders?stage=problem&issue=price_leak",
    };
  }

  // 8. Brigade scrap
  if (intent === "brigade_scrap") {
    const brigades = Array.isArray(m.brigades) ? m.brigades : [];
    const maxScrap = brigades.length ? Math.max(...brigades.map((b) => Number(b.avg_scrap_pct) || 0)) : 1;
    const rowsHtml = brigades
      .map((b) => {
        const val = Number(b.avg_scrap_pct) || 0;
        const isHigh = val > 5;
        return `<tr>
          <td class="t-body-strong">${esc(humanBrigade(b.brigade_id))}</td>
          <td class="align-right num">${esc(fmtInt(b.shifts_cnt))}</td>
          <td>${MiniBar({ pct: maxScrap > 0 ? (val / maxScrap) * 100 : 0, tone: isHigh ? "critical" : "ok" })}</td>
          <td class="align-right num">${esc(fmtPct(val))}</td>
          <td class="align-right num">${esc(fmtTons(b.scrap_tons))}</td>
        </tr>`;
      })
      .join("");

    return {
      label: `Наибольший брак · ${humanBrigade(m.worst_brigade)}`,
      headline: fmtPct(m.worst_scrap_pct),
      badge: StatusChip("Норма 3,4 %", "critical"),
      explanation: `Средний уровень брака у ${humanBrigade(m.worst_brigade)} в 3 раза выше нормы цеха (3,4 %). Остальные три бригады работают в пределах допуска.`,
      detailHtml: rowsHtml
        ? `<table class="data-table is-compact">
            <thead><tr><th>Бригада</th><th class="align-right">Смен</th><th>Относительно цеха</th><th class="align-right">Брак</th><th class="align-right">Отходы</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>`
        : "",
      actionLabel: "Открыть производство",
      actionHref: `#/production?focus=${encodeURIComponent(m.worst_brigade || "")}`,
    };
  }

  // 9. Night anomalies
  if (intent === "night_anomalies") {
    const dayV = Number(m.day_kgh) || 0;
    const nightV = Number(m.night_kgh) || 0;
    const maxV = Math.max(dayV, nightV, 1);
    return {
      label: "Снижение выработки в ночные смены",
      headline: fmtPct(-Math.abs(Number(m.night_drop_pct) || 0), { signed: true }),
      badge: StatusChip(`${fmtInt(m.offbook_suspects)} подозрительных смен`, "warning"),
      explanation: `Средняя выработка экструдеров днём составляет ${fmtDec(dayV, 1)} кг/ч против ${fmtDec(nightV, 1)} кг/ч ночью. В ${fmtInt(m.offbook_suspects)} ночных сменах зафиксирован перерасход электроэнергии и шпуль.`,
      detailHtml: `<table class="data-table is-compact">
        <thead><tr><th>Смена</th><th>Уровень выработки</th><th class="align-right">Выработка</th></tr></thead>
        <tbody>
          <tr><td class="t-body-strong">Дневные смены</td><td>${MiniBar({ pct: (dayV / maxV) * 100, tone: "ok" })}</td><td class="align-right num">${esc(fmtDec(dayV, 1))}${NBSP}кг/ч</td></tr>
          <tr><td class="t-body-strong">Ночные смены</td><td>${MiniBar({ pct: (nightV / maxV) * 100, tone: "warning" })}</td><td class="align-right num">${esc(fmtDec(nightV, 1))}${NBSP}кг/ч</td></tr>
        </tbody>
      </table>`,
      actionLabel: "Открыть производство",
      actionHref: "#/production",
    };
  }

  // 10. Warehouse rolls & QR
  if (intent === "warehouse_rolls") {
    const qrTotal = (Number(m.missing_qr) || 0) + (Number(m.double_qr) || 0);
    const items = [
      { label: "Ручной ввод веса в обход весов", val: Number(m.manual_weight) || 0, tone: "critical" },
      { label: "Двойные сканы этикеток QR", val: Number(m.double_qr) || 0, tone: "warning" },
      { label: "Пропуски скана приёмки QR", val: Number(m.missing_qr) || 0, tone: "warning" },
      { label: "Рулоны с пустым весом", val: Number(m.null_weight) || 0, tone: "info" },
    ];
    const maxV = Math.max(...items.map((x) => x.val), 1);
    const rows = items
      .map(
        (it) => `<tr>
          <td>${esc(it.label)}</td>
          <td>${MiniBar({ pct: (it.val / maxV) * 100, tone: it.tone })}</td>
          <td class="align-right num">${esc(fmtInt(it.val))}${NBSP}шт.</td>
        </tr>`
      )
      .join("");

    return {
      label: "Отклонения учёта рулонов на складе",
      headline: `${fmtInt(qrTotal)} сбоев QR`,
      badge: StatusChip(`${fmtInt(m.manual_weight)} ручных взвешиваний`, "critical"),
      explanation: `Из ${fmtInt(m.total_rolls)} выпущенных рулонов зафиксировано ${fmtInt(m.missing_qr)} пропусков приёмки, ${fmtInt(m.double_qr)} двойных сканов и ${fmtInt(m.manual_weight)} ручных вводов веса.`,
      detailHtml: `<table class="data-table is-compact">
        <thead><tr><th>Категория</th><th>Доля</th><th class="align-right">Рулонов</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`,
      actionLabel: "Открыть вкладку «Склад»",
      actionHref: "#/production?tab=warehouse",
    };
  }

  // 11. Claims & missing UKD
  if (intent === "claims_ukd") {
    return {
      label: "Переплата НДС из-за отсутствующих корректировок",
      headline: fmtMoney(m.vat_overpay_rub),
      badge: StatusChip(`${fmtInt(m.missing_ukd_cnt)} претензий без УКД`, "critical"),
      explanation: `Всего оформлено ${fmtInt(m.claims_cnt)} претензий на ${fmtMoney(m.claims_rub)}. По ${fmtInt(m.missing_ukd_cnt)} претензиям не проведены корректировочные УКД, из-за чего переплачен НДС 22 %.`,
      detailHtml: renderMiniKv([
        ["Всего претензий", `${fmtInt(m.claims_cnt)} шт.`],
        ["Сумма претензий", fmtMoney(m.claims_rub)],
        ["Без проведения УКД", `${fmtInt(m.missing_ukd_cnt)} шт.`],
        ["Переплата НДС", fmtMoney(m.vat_overpay_rub)],
      ]),
      actionLabel: "Открыть претензии без УКД",
      actionHref: "#/recon?tab=claims",
    };
  }

  // 12. Cash leakage
  if (intent === "cash_leakage") {
    return {
      label: "Недоприходы по наличным расчётам",
      headline: fmtMoney(m.leak_rub),
      badge: StatusChip(`${fmtInt(m.leak_cnt)} расхождений`, "critical"),
      explanation: `Среди ${fmtInt(m.cash_upds)} наличных отгрузок обнаружено ${fmtInt(m.leak_cnt)} расхождений между суммой УПД и поступлением в кассу на сумму ${fmtMoney(m.leak_rub)}.`,
      detailHtml: renderMiniKv([
        ["Проверено наличных отгрузок", `${fmtInt(m.cash_upds)} шт.`],
        ["Отгрузок с недоприходом", `${fmtInt(m.leak_cnt)} шт.`],
        ["Сумма расхождений", fmtMoney(m.leak_rub)],
      ]),
      actionLabel: "Открыть раздел «Деньги»",
      actionHref: "#/money",
    };
  }

  // 13. Data quality & duplicate clients
  if (intent === "data_quality_clients") {
    return {
      label: "Состояние справочника клиентов",
      headline: `${fmtInt(m.total_cards)} карточек`,
      badge: StatusChip(`${fmtInt(m.missing_inn)} без ИНН`, "warning"),
      explanation: `В базе клиентов обнаружено ${fmtInt(m.missing_inn)} карточек без указанного ИНН и ${fmtInt(m.legacy_20pct_cards)} карточек с устаревшим налоговым режимом 20 %.`,
      detailHtml: renderMiniKv([
        ["Всего карточек клиентов", `${fmtInt(m.total_cards)} шт.`],
        ["Карточек без ИНН", `${fmtInt(m.missing_inn)} шт.`],
        ["Со старым режимом 20 %", `${fmtInt(m.legacy_20pct_cards)} шт.`],
      ]),
      actionLabel: "Открыть возможных дублей",
      actionHref: "#/clients?filter=duplicates",
    };
  }

  // 14. Intake processing delays (matches intent ending in "_intake")
  if (intent.endsWith("_intake")) {
    const lostKey = Object.keys(m).find((k) => k.startsWith("lost_") && k.endsWith("_leads"));
    const lostLeads = lostKey ? Number(m[lostKey]) || 0 : 0;
    return {
      label: "Потерянные обращения из-за ответа дольше 4 ч",
      headline: `${fmtInt(lostLeads)} обращений`,
      badge: StatusChip(`Средний ответ ${fmtDec(m.avg_resp_min, 0)} мин`, "warning"),
      explanation: `Из ${fmtInt(m.total_msgs)} входящих обращений клиентов ${fmtInt(lostLeads)} не конвертированы в заказ при ответе дольше 4 часов, ещё по ${fmtInt(m.late_orders)} заказам задержан запуск.`,
      detailHtml: renderMiniKv([
        ["Входящих обращений", `${fmtInt(m.total_msgs)} шт.`],
        ["Среднее время ответа", `${fmtDec(m.avg_resp_min, 0)}${NBSP}мин`],
        ["Потеряно обращений (> 4 ч)", `${fmtInt(lostLeads)} шт.`],
        ["Задержан запуск заказов", `${fmtInt(m.late_orders)} шт.`],
      ]),
      actionLabel: "Открыть входящие заявки",
      actionHref: "#/intake",
    };
  }

  // 15. Default executive summary
  return {
    label: "Сводные показатели предприятия",
    headline: fmtMoney(m.rev_no_vat),
    badge: StatusChip(`${fmtInt(m.orders_cnt)} заказов`, "info"),
    explanation: `За выбранный период проведено ${fmtInt(m.orders_cnt)} заказов, выпущено ${fmtInt(m.rolls_cnt)} рулонов продукции. На контроле бухгалтерии остаётся ${fmtInt(m.unmatched_pays)} неразнесённых платежей.`,
    detailHtml: renderMiniKv([
      ["Выручка без НДС", fmtMoney(m.rev_no_vat)],
      ["Всего заказов", `${fmtInt(m.orders_cnt)} шт.`],
      ["Выпущено рулонов", `${fmtInt(m.rolls_cnt)} шт.`],
      ["Неразнесённых платежей", `${fmtInt(m.unmatched_pays)} шт.`],
    ]),
    actionLabel: "Открыть сводку «Сегодня»",
    actionHref: "#/today",
  };
}

export function render(container, ctx) {
  const data = ctx?.data || getData();

  const state = {
    query: ctx?.query?.q || "",
    loading: false,
    card: null,
  };

  function renderView() {
    const chipsHtml = PRESET_QUESTIONS.map(
      (q) =>
        `<button type="button" class="ask-chip" data-ask-preset="${esc(q)}">${esc(q)}</button>`
    ).join("");

    let resultHtml = "";
    if (state.loading) {
      resultHtml = `<div class="ask-answer-card">
        <div class="t-label text-secondary">Ищем ответ по данным предприятия…</div>
      </div>`;
    } else if (state.card) {
      const c = state.card;
      resultHtml = `<article class="ask-answer-card">
        <div class="row-between items-start row-wrap">
          <div class="stack-4">
            <div class="t-label text-secondary">${esc(c.label)}</div>
            <div class="t-display">${esc(c.headline)}</div>
          </div>
          ${c.badge || ""}
        </div>
        <p class="t-body text-secondary">${esc(c.explanation)}</p>
        ${c.detailHtml ? `<div class="card card-compact">${c.detailHtml}</div>` : ""}
        <div class="row-between row-wrap">
          <span class="t-caption text-tertiary">Рассчитано по актуальным данным предприятия</span>
          <a href="${esc(c.actionHref)}" class="btn btn-primary btn-sm">${esc(c.actionLabel)}${NBSP}→</a>
        </div>
      </article>`;
    } else {
      resultHtml = `<div class="card">
        ${EmptyState({
          icon: "ask",
          title: "Задайте вопрос в свободной форме",
          description: "Например, о задолженности конкретного клиента, выручке за месяц, скидках менеджеров или браке по бригадам.",
        })}
      </div>`;
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Спросить</h1>
          <div class="t-label text-secondary">Быстрые ответы по клиентам, деньгам, заказам и производству</div>
        </div>
      </div>

      <div class="ask-shell">
        <form class="ask-bar" id="askForm">
          <span class="text-tertiary">${icon("search", { size: 18 })}</span>
          <input
            type="text"
            id="askInput"
            class="ask-input"
            value="${esc(state.query)}"
            placeholder="Спросите, например: сколько должна «СибСнаб-Урал» и с какого числа"
            autocomplete="off"
          />
          <button type="submit" class="btn btn-primary">Найти</button>
        </form>

        <div class="ask-chips" aria-label="Готовые вопросы">
          ${chipsHtml}
        </div>

        <div id="askResultRegion">
          ${resultHtml}
        </div>
      </div>
    `;

    const form = container.querySelector("#askForm");
    const input = container.querySelector("#askInput");
    if (form && input) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        runQuery(input.value);
      });
    }
  }

  async function runQuery(rawQ) {
    const q = String(rawQ || "").trim();
    if (!q) return;
    state.query = q;
    state.loading = true;
    renderView();

    try {
      const res = await askQuestion(q);
      state.card = buildAnswerCard(q, res, data);
    } catch {
      state.card = buildAnswerCard(q, { intent: "executive_summary", metrics: {} }, data);
    } finally {
      state.loading = false;
      renderView();
    }
  }

  function handleClick(e) {
    const chip = e.target.closest("[data-ask-preset]");
    if (chip && container.contains(chip)) {
      const q = chip.getAttribute("data-ask-preset");
      if (q) runQuery(q);
    }
  }

  container.addEventListener("click", handleClick);
  renderView();
  if (state.query) {
    runQuery(state.query);
  }

  return () => {
    container.removeEventListener("click", handleClick);
  };
}
