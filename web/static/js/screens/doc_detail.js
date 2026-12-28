// FactoryCore v3 — UPD & Payment Document Detail Screens (Section 3.3)

import {
  getUpdBundle,
  getPaymentBundle,
  isPaymentConfirmed,
  confirmPayment,
  addRecentEntity,
} from "../data.js";
import {
  esc,
  fmtMoney,
  fmtWeight,
  fmtDec,
  fmtPct,
  fmtRelDate,
  fmtIsoDate,
  fmtDueDelta,
  fmtDaysCount,
  humanAdmin,
  humanAccountant,
} from "../format.js";
import { icon } from "../components/icons.js";
import {
  StatusChip,
  EntityLink,
  SectionHeader,
  EmptyState,
  TechSpoiler,
  entityHref,
  createDataTable,
  showToast,
} from "../components/ui.js";

function cleanClerkName(raw) {
  if (!raw) return "—";
  return String(raw).replace(/^WH-\d+\s*/i, "").trim() || String(raw);
}

function normalizeVatPct(rate) {
  if (rate === null || rate === undefined || rate === "") return null;
  const n = Number(rate);
  if (!Number.isFinite(n)) return null;
  return n <= 1 ? n * 100 : n;
}

function confidenceBadge(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return StatusChip("Не оценена", "info");
  if (n >= 95) return StatusChip(`${fmtPct(n, { digits: 0 })} · высокое совпадение`, "ok");
  if (n >= 70) return StatusChip(`${fmtPct(n, { digits: 0 })} · требует проверки`, "warning");
  return StatusChip(`${fmtPct(n, { digits: 0 })} · нужна ручная проверка`, "critical");
}

/* ==================== 1. UPD DETAIL (#/upd/:code) ==================== */

export function renderUpd(container, ctx) {
  const rawCode = ctx.params?.code || ctx.params?.id || "";
  const code = decodeURIComponent(String(rawCode));
  const bundle = getUpdBundle(code);

  if (!bundle || !bundle.upd) {
    container.innerHTML = `<div class="breadcrumb-row">
        <a href="#/money" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Деньги</span></a>
      </div>
      <div class="card">
        ${EmptyState({
          icon: "reports",
          title: "Документ УПД не найден",
          description: `УПД «${code}» отсутствует в текущей выборке.`,
          actionHtml: `<a href="#/money" class="btn btn-sm btn-primary">Перейти в раздел «Деньги»</a>`,
        })}
      </div>`;
    return;
  }

  const upd = bundle.upd;
  const client = bundle.client;
  const order = bundle.order;
  const payments = Array.isArray(bundle.payments) ? bundle.payments : [];
  const claims = Array.isArray(bundle.claims) ? bundle.claims : [];

  const clientId = upd.client_id ?? client?.client_id ?? null;
  const clientName = upd.client_name || client?.name || "Контрагент";
  const orderCode = upd.order_code || order?.order_code || "";
  const amountWithVat = Number(upd.amount_with_vat_rub ?? 0);
  const amountNoVat = Number(upd.amount_no_vat_rub ?? 0);
  const paidRub = Number(upd.paid_rub ?? 0);
  const remainingRub = Math.max(0, amountWithVat - paidRub);

  const updStatus =
    upd.status ||
    (upd.written_off_bad_debt
      ? "Списан"
      : remainingRub <= 1
        ? "Оплачен"
        : "Не оплачен");
  const statusTone =
    updStatus === "Оплачен"
      ? "ok"
      : updStatus === "Списан" || updStatus === "Безнадёжный долг"
        ? "critical"
        : "warning";

  addRecentEntity({
    kind: "upd",
    id: String(upd.upd_code),
    label: upd.upd_code,
    sub: `${clientName} · ${fmtMoney(amountWithVat)}`,
    href: entityHref("upd", upd.upd_code),
  });

  const shipDateStr =
    upd.day_offset !== null && upd.day_offset !== undefined
      ? fmtRelDate(upd.day_offset, upd.time || "")
      : fmtIsoDate(upd.ship_date);

  const dueDateStr =
    upd.payment_due_offset !== null && upd.payment_due_offset !== undefined
      ? fmtDueDelta(upd.payment_due_offset)
      : fmtIsoDate(upd.payment_due_date);

  const plannedKg = Number(upd.planned_kg ?? 0);
  const actualKg = Number(upd.actual_weighed_kg ?? 0);
  const invoicedKg = Number(upd.invoiced_kg ?? 0);
  const diffKg =
    upd.weight_diff_kg !== undefined && upd.weight_diff_kg !== null
      ? Number(upd.weight_diff_kg)
      : actualKg - invoicedKg;
  const diffPct =
    upd.weight_diff_pct !== undefined && upd.weight_diff_pct !== null
      ? Number(upd.weight_diff_pct)
      : invoicedKg > 0
        ? (diffKg / invoicedKg) * 100
        : 0;
  const unbilledRub =
    upd.unbilled_rub !== undefined && upd.unbilled_rub !== null
      ? Number(upd.unbilled_rub)
      : diffKg > 0
        ? diffKg * Number(upd.unit_price_rub_kg || 0)
        : 0;

  const vatPct = normalizeVatPct(upd.vat_rate);
  const expectedVatPct = normalizeVatPct(
    upd.expected_vat_rate !== undefined && upd.expected_vat_rate !== null
      ? upd.expected_vat_rate
      : upd.vat_rate
  );
  const hasVatMismatch =
    vatPct !== null && expectedVatPct !== null && Math.abs(vatPct - expectedVatPct) > 0.1;

  const issuesList = Array.isArray(upd.issues) ? upd.issues : [];
  const issuesBlockHtml =
    issuesList.length > 0
      ? `<div class="issue-list mb-24">
          ${issuesList
            .map((txt) => {
              const textStr = typeof txt === "string" ? txt : txt.text || "";
              return `<div class="issue-item level-warning">
                <div>${StatusChip("Выявлено расхождение", "warning")}</div>
                <div class="t-body">${esc(textStr)}</div>
              </div>`;
            })
            .join("")}
        </div>`
      : "";

  const debtAtShip =
    upd.client_debt_at_ship_rub !== undefined && upd.client_debt_at_ship_rub !== null
      ? Number(upd.client_debt_at_ship_rub)
      : client?.debt_rub ?? null;
  const overdueAtShip =
    upd.client_overdue_days_at_ship !== undefined && upd.client_overdue_days_at_ship !== null
      ? Number(upd.client_overdue_days_at_ship)
      : client?.max_overdue_days ?? 0;

  container.innerHTML = `<div class="breadcrumb-row">
      <a href="#/money" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Деньги</span></a>
      <span>/</span>
      <span>${esc(upd.upd_code)}</span>
    </div>

    <header class="detail-header-card">
      <div class="detail-header-main">
        <div class="row-12 row-wrap">
          <h1 class="t-h1">${esc(upd.upd_code)}</h1>
          ${StatusChip(updStatus, statusTone, { dot: true })}
        </div>
        <div class="detail-meta-row">
          <span>Клиент: ${EntityLink("client", clientId, clientName)}</span>
          ${orderCode ? `<span>Заказ: ${EntityLink("order", orderCode, orderCode)}</span>` : ""}
          <span>Дата отгрузки: ${esc(shipDateStr)}</span>
        </div>
      </div>
      <div class="detail-header-kpis">
        <div class="detail-kpi">
          <span class="t-caption">Сумма с НДС</span>
          <span class="t-amount-lg">${esc(fmtMoney(amountWithVat))}</span>
          <span class="t-caption">без НДС ${esc(fmtMoney(amountNoVat))}</span>
        </div>
        <div class="detail-kpi">
          <span class="t-caption">Оплачено</span>
          <span class="t-amount-lg">${esc(fmtMoney(paidRub))}</span>
          ${remainingRub > 1 ? `<span class="t-caption">остаток ${esc(fmtMoney(remainingRub))}</span>` : ""}
        </div>
      </div>
    </header>

    ${issuesBlockHtml}

    <div class="grid-12 mb-24">
      <section class="card card-padded col-6">
        ${SectionHeader({ title: "Сверка документа и весов", compact: true })}
        <div class="kv-list">
          <div class="kv-row">
            <span class="kv-key">Плановый вес</span>
            <span class="kv-val">${esc(fmtWeight(plannedKg))}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Факт на весах</span>
            <span class="kv-val">${esc(fmtWeight(actualKg))}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Выставлено в УПД</span>
            <span class="kv-val">${esc(fmtWeight(invoicedKg))}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Расхождение (весы − УПД)</span>
            <span class="kv-val${Math.abs(diffKg) > 0.5 ? " text-warning" : ""}">${esc(
              Math.abs(diffKg) > 0.1
                ? `${fmtWeight(diffKg)} (${fmtPct(diffPct)})`
                : "Без расхождений"
            )}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Недовыставлено на сумму</span>
            <span class="kv-val">${esc(fmtMoney(unbilledRub))}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Цена в документе, ₽/кг</span>
            <span class="kv-val">${esc(fmtDec(upd.unit_price_rub_kg, 2))}</span>
          </div>
        </div>
      </section>

      <section class="card card-padded col-6">
        ${SectionHeader({ title: "Реквизиты и расчёты", compact: true })}
        <div class="kv-list">
          <div class="kv-row">
            <span class="kv-key">Ставка НДС (в УПД / по закону)</span>
            <span class="kv-val">${esc(
              `${vatPct !== null ? fmtPct(vatPct, { digits: 0 }) : "—"} / ${expectedVatPct !== null ? fmtPct(expectedVatPct, { digits: 0 }) : "—"}`
            )}${hasVatMismatch ? ` ${StatusChip("Ошибка НДС", "critical")}` : ""}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Бухгалтер</span>
            <span class="kv-val">${esc(upd.accountant_name || humanAccountant(upd.accountant_id))}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Кладовщик</span>
            <span class="kv-val">${esc(cleanClerkName(upd.warehouse_clerk))}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Канал документооборота</span>
            <span class="kv-val">${esc(upd.doc_channel || "—")}${
              upd.doc_reissued
                ? esc(` · перевыставлен (${fmtDaysCount(upd.doc_delay_days || 0)})`)
                : ""
            }</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Срок оплаты</span>
            <span class="kv-val">${esc(dueDateStr)}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Факт оплаты</span>
            <span class="kv-val">${esc(upd.paid_date ? fmtIsoDate(upd.paid_date) : "Не оплачен")}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Долг клиента при отгрузке</span>
            <span class="kv-val">${esc(
              debtAtShip !== null
                ? `${fmtMoney(debtAtShip)}${overdueAtShip > 0 ? ` (просрочка ${fmtDaysCount(overdueAtShip)})` : ""}`
                : "—"
            )}</span>
          </div>
        </div>
      </section>
    </div>

    <div class="grid-12 mb-24">
      <section class="card card-padded col-6">
        ${SectionHeader({ title: "Связанные платежи", count: payments.length, compact: true })}
        <div data-upd-payments="1"></div>
      </section>

      <section class="card card-padded col-6">
        ${SectionHeader({ title: "Претензии по документу", count: claims.length, compact: true })}
        <div data-upd-claims="1"></div>
      </section>
    </div>

    ${TechSpoiler({ title: "Технические данные", data: upd })}`;

  const payTable = createDataTable(container.querySelector("[data-upd-payments]"), {
    rows: payments,
    pageSize: 25,
    stickyHeader: false,
    compact: true,
    emptyIcon: "money",
    emptyText: "Платежей по этому УПД пока нет",
    rowHref: (p) => entityHref("payment", p.pay_id),
    columns: [
      {
        key: "pay_id",
        label: "Платёж",
        sortValue: (p) => Number(p.pay_id || 0),
        render: (p) => EntityLink("payment", p.pay_id, `Платёж #${p.pay_id}`),
      },
      {
        key: "date",
        label: "Дата",
        sortValue: (p) =>
          p.day_offset !== null && p.day_offset !== undefined
            ? 100000 + Number(p.day_offset)
            : Date.parse(p.pay_date || "") || 0,
        render: (p) => {
          const dt =
            p.day_offset !== null && p.day_offset !== undefined
              ? fmtRelDate(p.day_offset, p.time || "")
              : fmtIsoDate(p.pay_date);
          return `<span class="nowrap">${esc(dt)}</span>`;
        },
      },
      {
        key: "amount_rub",
        label: "Сумма",
        align: "right",
        sortValue: (p) => Number(p.amount_rub || 0),
        render: (p) => `<span class="t-body-strong">${esc(fmtMoney(p.amount_rub || 0))}</span>`,
      },
      {
        key: "status",
        label: "Статус",
        align: "right",
        sortValue: (p) => (p.status === "matched" || isPaymentConfirmed(p.pay_id) ? 1 : 0),
        render: (p) => {
          const ok = p.status === "matched" || isPaymentConfirmed(p.pay_id);
          return ok ? StatusChip("Разнесён", "ok") : StatusChip("Не разнесён", "warning");
        },
      },
    ],
  });

  const claimTable = createDataTable(container.querySelector("[data-upd-claims]"), {
    rows: claims,
    pageSize: 25,
    stickyHeader: false,
    compact: true,
    emptyIcon: "shield-check",
    emptyText: "Претензий по отгрузке нет",
    columns: [
      {
        key: "claim_type",
        label: "Причина",
        sortValue: (cl) => cl.claim_type || "",
        render: (cl) => `<span class="cell-ellipsis-sm" title="${esc(cl.claim_type || "")}">${esc(cl.claim_type || "Претензия")}</span>`,
      },
      {
        key: "claim_date",
        label: "Дата",
        sortValue: (cl) => cl.claim_date || "",
        render: (cl) => `<span class="nowrap">${esc(fmtIsoDate(cl.claim_date))}</span>`,
      },
      {
        key: "claimed_kg",
        label: "Вес",
        align: "right",
        sortValue: (cl) => Number(cl.claimed_kg || 0),
        render: (cl) => esc(fmtWeight(cl.claimed_kg || 0)),
      },
      {
        key: "claim_amount_rub",
        label: "Сумма",
        align: "right",
        sortValue: (cl) => Number(cl.claim_amount_rub || 0),
        render: (cl) => `<span class="t-body-strong">${esc(fmtMoney(cl.claim_amount_rub || 0))}</span>`,
      },
      {
        key: "ukd_issued",
        label: "УКД",
        align: "right",
        sortValue: (cl) => (cl.ukd_issued ? 1 : 0),
        render: (cl) =>
          cl.ukd_issued ? StatusChip("Выставлен", "ok") : StatusChip("Нет УКД", "warning"),
      },
    ],
  });

  return () => {
    payTable?.destroy();
    claimTable?.destroy();
  };
}

/* ==================== 2. PAYMENT DETAIL (#/payments/:id) ==================== */

export function renderPayment(container, ctx) {
  const rawId = ctx.params?.id || ctx.params?.code || "";
  const payId = decodeURIComponent(String(rawId));
  const bundle = getPaymentBundle(payId);

  if (!bundle || !bundle.payment) {
    container.innerHTML = `<div class="breadcrumb-row">
        <a href="#/money" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Деньги</span></a>
      </div>
      <div class="card">
        ${EmptyState({
          icon: "money",
          title: "Платёж не найден",
          description: `Платёж #${payId} отсутствует в текущей выборке.`,
          actionHtml: `<a href="#/money" class="btn btn-sm btn-primary">Вернуться к платежам</a>`,
        })}
      </div>`;
    return;
  }

  const payment = bundle.payment;
  const client = bundle.client;
  const upd = bundle.upd;

  const payerName = payment.payer_name || client?.name || "Плательщик";
  const clientId = payment.client_id ?? client?.client_id ?? null;
  const updCode = payment.matched_upd_code || upd?.upd_code || "";
  const purposeText = payment.purpose || payment.purpose_text || "Назначение платежа не указано";

  addRecentEntity({
    kind: "payment",
    id: String(payment.pay_id),
    label: `Платёж #${payment.pay_id}`,
    sub: `${payerName} · ${fmtMoney(payment.amount_rub || 0)}`,
    href: entityHref("payment", payment.pay_id),
  });

  function renderView() {
    const isMatched = payment.status === "matched" || isPaymentConfirmed(payment.pay_id);
    const dateStr =
      payment.day_offset !== null && payment.day_offset !== undefined
        ? fmtRelDate(payment.day_offset, payment.time || "")
        : fmtIsoDate(payment.pay_date);

    const payerHtml = clientId
      ? EntityLink("client", clientId, payerName)
      : `<span>${esc(payerName)}</span>`;

    const clientCardHtml = client
      ? `<section class="card card-padded">
          ${SectionHeader({ title: "Контрагент", compact: true })}
          <div class="mb-12">${EntityLink("client", client.client_id, client.name, { className: "t-body-strong" })}</div>
          <div class="kv-list">
            <div class="kv-row">
              <span class="kv-key">ИНН</span>
              <span class="kv-val">${esc(client.inn || "—")}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Сегмент</span>
              <span class="kv-val">${esc(client.segment || "—")}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Менеджер</span>
              <span class="kv-val">${esc(humanAdmin(client.primary_admin_id))}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Текущий долг</span>
              <span class="kv-val">${esc(fmtMoney(client.debt_rub || 0))}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Просрочено</span>
              <span class="kv-val${Number(client.overdue_rub || 0) > 0 ? " text-critical" : ""}">${esc(fmtMoney(client.overdue_rub || 0))}</span>
            </div>
          </div>
        </section>`
      : `<section class="card card-padded">
          ${SectionHeader({ title: "Контрагент", compact: true })}
          ${EmptyState({
            icon: "clients",
            title: "Контрагент не привязан",
            description: "Плательщик не определён в справочнике клиентов.",
          })}
        </section>`;

    const updCardHtml = upd
      ? `<section class="card card-padded">
          ${SectionHeader({ title: "Сопоставленный УПД", compact: true })}
          <div class="mb-12">${EntityLink("upd", upd.upd_code, upd.upd_code, { className: "t-body-strong" })}</div>
          <div class="kv-list">
            ${
              upd.order_code
                ? `<div class="kv-row">
                    <span class="kv-key">Заказ</span>
                    <span class="kv-val">${EntityLink("order", upd.order_code, upd.order_code)}</span>
                  </div>`
                : ""
            }
            <div class="kv-row">
              <span class="kv-key">Сумма с НДС</span>
              <span class="kv-val">${esc(fmtMoney(upd.amount_with_vat_rub || 0))}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Оплачено</span>
              <span class="kv-val">${esc(fmtMoney(upd.paid_rub || 0))}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Статус УПД</span>
              <span class="kv-val">${StatusChip(
                upd.status || "Не оплачен",
                upd.status === "Оплачен"
                  ? "ok"
                  : upd.status === "Списан" || upd.status === "Безнадёжный долг"
                    ? "critical"
                    : "warning"
              )}</span>
            </div>
          </div>
        </section>`
      : "";

    container.innerHTML = `<div class="breadcrumb-row">
        <a href="#/money" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Деньги</span></a>
        <span>/</span>
        <span>Платёж #${esc(String(payment.pay_id))}</span>
      </div>

      <header class="detail-header-card">
        <div class="detail-header-main">
          <div class="row-12 row-wrap">
            <h1 class="t-h1">Платёж #${esc(String(payment.pay_id))}</h1>
            ${StatusChip(isMatched ? "Разнесён" : "Требует разноски", isMatched ? "ok" : "warning", { dot: true })}
          </div>
          <div class="detail-meta-row">
            <span>Плательщик: ${payerHtml}</span>
            <span>ИНН ${esc(payment.payer_inn || "—")}</span>
            <span>Дата: ${esc(dateStr)}</span>
          </div>
        </div>
        <div class="detail-header-kpis">
          <div class="detail-kpi">
            <span class="t-caption">Сумма платежа</span>
            <span class="t-amount-lg">${esc(fmtMoney(payment.amount_rub || 0))}</span>
            ${
              !isMatched
                ? `<button type="button" class="btn btn-sm btn-primary mt-8" data-confirm-payment="1">Подтвердить разноску</button>`
                : ""
            }
          </div>
        </div>
      </header>

      <div class="grid-12 mb-24">
        <div class="col-8 stack-24">
          <section class="card card-padded">
            ${SectionHeader({ title: "Детали платежа и сопоставление", compact: true })}
            <div class="quote-card mb-16">
              <div class="quote-meta">Назначение платежа</div>
              <div class="quote-text">${esc(purposeText)}</div>
            </div>
            <div class="kv-list">
              <div class="kv-row">
                <span class="kv-key">Дата и время</span>
                <span class="kv-val">${esc(dateStr)}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Канал поступления</span>
                <span class="kv-val">${esc(payment.payment_channel || "Банк-Клиент")}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Ответственный бухгалтер</span>
                <span class="kv-val">${esc(humanAccountant(payment.accountant_id))}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Предложенный УПД</span>
                <span class="kv-val">${
                  updCode
                    ? EntityLink("upd", updCode, updCode)
                    : `<span class="text-tertiary">Не определён</span>`
                }</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Уверенность сопоставления</span>
                <span class="kv-val">${
                  isMatched
                    ? StatusChip(`Подтверждён (${fmtPct(payment.confidence_pct ?? 100, { digits: 0 })})`, "ok")
                    : confidenceBadge(payment.confidence_pct)
                }</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Основание</span>
                <span class="kv-val">${esc(
                  payment.match_reason_ru ||
                    (isMatched ? "Сопоставлено и подтверждено бухгалтерией" : "Требуется проверка бухгалтера")
                )}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Платёж от третьего лица</span>
                <span class="kv-val">${esc(
                  payment.is_third_party
                    ? `Да${client?.name ? ` (в счёт ${client.name})` : ""}`
                    : "Нет"
                )}</span>
              </div>
            </div>
            ${
              !isMatched
                ? `<div class="row-between mt-16">
                    <span class="t-caption">Подтверждение привяжет платёж к УПД и обновит сальдо расчётов.</span>
                    <button type="button" class="btn btn-primary" data-confirm-payment="1">Подтвердить разноску</button>
                  </div>`
                : ""
            }
          </section>
        </div>

        <div class="col-4 stack-24">
          ${clientCardHtml}
          ${updCardHtml}
        </div>
      </div>

      ${TechSpoiler({ title: "Технические данные", data: payment })}`;
  }

  function handleClick(e) {
    const btn = e.target.closest("[data-confirm-payment]");
    if (btn && container.contains(btn)) {
      confirmPayment(payment.pay_id);
      ctx.refreshShell?.();
      showToast(
        updCode
          ? `Платёж #${payment.pay_id} разнесён на ${updCode}`
          : `Платёж #${payment.pay_id} подтверждён`
      );
      renderView();
    }
  }

  container.addEventListener("click", handleClick);
  renderView();

  return () => {
    container.removeEventListener("click", handleClick);
  };
}

export function render(container, ctx) {
  const routeHint = String(ctx?.route || window.location.hash || "").toLowerCase();
  if (routeHint.includes("payment")) {
    return renderPayment(container, ctx);
  }
  return renderUpd(container, ctx);
}

export default render;
