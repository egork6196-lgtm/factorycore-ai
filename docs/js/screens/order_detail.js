// FactoryCore v3 — Order Detail Screen (Section 5.4)

import { getOrderBundle, addRecentEntity, isPaymentConfirmed } from "../data.js";
import {
  esc,
  fmtMoney,
  fmtDec,
  fmtPct,
  fmtWeight,
  fmtInt,
  fmtRelDate,
  fmtIsoDate,
  fmtDueDelta,
  humanAdmin,
  humanSku,
  humanStage,
  stageTone,
  humanChannel,
  humanPerson,
  pluralRu,
  NBSP,
} from "../format.js";
import { icon } from "../components/icons.js";
import {
  StatusChip,
  EntityLink,
  SectionHeader,
  Stepper,
  EmptyState,
  TechSpoiler,
  entityHref,
  createDataTable,
} from "../components/ui.js";

function cleanClerkName(raw) {
  if (!raw) return "";
  return String(raw).replace(/^WH-\d+\s*/i, "").trim();
}

function sanitizeSteps(rawSteps) {
  return rawSteps.map((s) => {
    const out = { ...s };
    if (out.dateText && /^\d{4}-\d{2}-\d{2}/.test(String(out.dateText).trim())) {
      out.dateText = fmtIsoDate(out.dateText);
    }
    if (out.owner) {
      out.owner = cleanClerkName(out.owner);
    }
    return out;
  });
}

function normalizeIssues(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string") {
        return { level: "warning", type: "other", text: item };
      }
      return {
        level: ["critical", "warning", "info"].includes(item.level) ? item.level : "warning",
        type: item.type || "other",
        text: item.text || "",
      };
    })
    .filter((i) => i.text);
}

function buildFallbackStepper(order, upds) {
  const stage = order.stage || "shipped";
  const admin = humanAdmin(order.admin_id);
  const createdStr =
    order.created_day_offset !== null && order.created_day_offset !== undefined
      ? fmtRelDate(order.created_day_offset, order.created_time || "")
      : fmtIsoDate(order.order_date);
  const shipStr =
    order.ship_date
      ? fmtIsoDate(order.ship_date)
      : upds[0]?.ship_date
        ? fmtIsoDate(upds[0].ship_date)
        : order.promised_ship_date
          ? fmtIsoDate(order.promised_ship_date)
          : "";

  const isShipped = stage === "shipped" || stage === "shipped_today" || order.status === "Отгружен";
  if (isShipped) {
    return [
      { key: "intake", label: "Заявка", state: "done", dateText: createdStr || "Оформлена", owner: admin },
      { key: "payment", label: "Оплата", state: "done", dateText: "Согласована", owner: "Бухгалтерия" },
      { key: "production", label: "Производство", state: "done", dateText: "Выпущен", owner: "Производство" },
      { key: "warehouse", label: "Склад", state: "done", dateText: "Принят на склад", owner: "Склад" },
      { key: "shipment", label: "Отгрузка", state: "done", dateText: shipStr || "Отгружен", owner: "Логистика" },
    ];
  }

  const orderMap = {
    new: 0,
    awaiting_payment: 1,
    in_production: 2,
    warehouse: 3,
    shipped_today: 4,
  };
  const currentIdx = orderMap[stage] ?? 0;
  const labels = ["Заявка", "Оплата", "Производство", "Склад", "Отгрузка"];
  const owners = [admin, "Бухгалтерия", "Производство", "Склад", "Логистика"];
  return labels.map((label, idx) => ({
    key: String(idx),
    label,
    state: idx < currentIdx ? "done" : idx === currentIdx ? "current" : "pending",
    dateText: idx === 0 ? createdStr : idx < currentIdx ? "Выполнено" : "",
    owner: owners[idx],
  }));
}

function buildFallbackHistory(order, upds, payments) {
  const items = [];
  const createdTime =
    order.created_day_offset !== null && order.created_day_offset !== undefined
      ? fmtRelDate(order.created_day_offset, order.created_time || "")
      : fmtIsoDate(order.order_date);

  items.push({
    timeText: createdTime || "—",
    actor: humanAdmin(order.admin_id),
    textHtml: `Заявка оформлена через канал ${esc(humanChannel(order.channel))}`,
  });

  for (const u of upds) {
    const uDate =
      u.day_offset !== null && u.day_offset !== undefined
        ? fmtRelDate(u.day_offset, u.time || "")
        : fmtIsoDate(u.ship_date);
    items.push({
      timeText: uDate || "—",
      actor: humanPerson(u.accountant_id || u.accountant_name),
      textHtml: `Оформлена отгрузка ${EntityLink("upd", u.upd_code, u.upd_code)} на ${esc(fmtMoney(u.amount_with_vat_rub))}`,
    });
  }

  for (const p of payments) {
    const pDate =
      p.day_offset !== null && p.day_offset !== undefined
        ? fmtRelDate(p.day_offset, p.time || "")
        : fmtIsoDate(p.pay_date);
    items.push({
      timeText: pDate || "—",
      actor: "Банк-Клиент",
      textHtml: `Поступил ${EntityLink("payment", p.pay_id, `платёж #${p.pay_id}`)} на ${esc(fmtMoney(p.amount_rub))}`,
    });
  }

  return items;
}

export function render(container, ctx) {
  const rawCode = ctx.params?.code || ctx.params?.id || "";
  const code = decodeURIComponent(String(rawCode));
  const bundle = getOrderBundle(code);

  if (!bundle || !bundle.order) {
    container.innerHTML = `<div class="breadcrumb-row">
        <a href="#/orders" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Заказы</span></a>
      </div>
      <div class="card">
        ${EmptyState({
          icon: "orders",
          title: "Заказ не найден",
          description: `Заказ «${code}» отсутствует в текущей выборке. Попробуйте найти его через глобальный поиск.`,
          actionHtml: `<a href="#/orders" class="btn btn-sm btn-primary">Вернуться к списку заказов</a>`,
        })}
      </div>`;
    return;
  }

  const order = bundle.order;
  const client = bundle.client;
  const upds = Array.isArray(bundle.upds) ? bundle.upds : [];
  const payments = Array.isArray(bundle.payments) ? bundle.payments : [];
  const intakeMessages = Array.isArray(bundle.intake_messages) ? bundle.intake_messages : [];

  const qtyKg = Number(order.qty_kg ?? order.planned_kg ?? 0);
  const qtyRolls = Number(order.qty_rolls ?? order.planned_rolls ?? 0);
  const unitPrice = Number(order.unit_price_rub_kg ?? 0);
  const listPrice = Number(order.list_price_rub_kg ?? unitPrice);
  const amountRub =
    order.amount_rub !== undefined && order.amount_rub !== null
      ? Number(order.amount_rub)
      : qtyKg * unitPrice;

  const discountPct =
    order.discount_pct !== undefined && order.discount_pct !== null
      ? Number(order.discount_pct)
      : listPrice > 0
        ? ((listPrice - unitPrice) / listPrice) * 100
        : 0;

  const marginPct =
    order.margin_pct !== undefined && order.margin_pct !== null
      ? Number(order.margin_pct)
      : null;

  const clientId = order.client_id ?? client?.client_id ?? null;
  const clientName = order.client_name || client?.name || "Контрагент";
  const stageKey = order.stage || (order.status === "Отгружен" ? "shipped" : "new");

  addRecentEntity({
    kind: "order",
    id: String(order.order_code),
    label: order.order_code,
    sub: `${clientName} · ${fmtMoney(amountRub)}`,
    href: entityHref("order", order.order_code),
  });

  const createdStr =
    order.created_day_offset !== null && order.created_day_offset !== undefined
      ? fmtRelDate(order.created_day_offset, order.created_time || "")
      : fmtIsoDate(order.order_date);

  const dueStr =
    order.due_day_offset !== null && order.due_day_offset !== undefined
      ? fmtDueDelta(order.due_day_offset)
      : fmtIsoDate(order.ship_date || order.promised_ship_date);

  const rawSteps =
    Array.isArray(bundle.stepper) && bundle.stepper.length > 0
      ? bundle.stepper
      : Array.isArray(order.stepper) && order.stepper.length > 0
        ? order.stepper
        : buildFallbackStepper(order, upds);
  const steps = sanitizeSteps(rawSteps);

  const issues = normalizeIssues(order.issues);

  const primaryMsg = intakeMessages[0] || null;
  const quoteText = primaryMsg?.raw_text || order.intake_text || "";
  const quoteChannel = humanChannel(primaryMsg?.channel || order.channel);
  const quoteTime = primaryMsg
    ? primaryMsg.day_offset !== null && primaryMsg.day_offset !== undefined
      ? fmtRelDate(primaryMsg.day_offset, primaryMsg.time || "")
      : fmtIsoDate(primaryMsg.date_iso || primaryMsg.received_at)
    : createdStr;

  // Build documents rows (UPDs + Payments) for clean 4-col table
  const docRows = [];
  for (const u of upds) {
    const uStatus = u.status || (u.written_off_bad_debt ? "Списан" : Number(u.paid_rub || 0) >= Number(u.amount_with_vat_rub || 1) - 1 ? "Оплачен" : "Не оплачен");
    const uTone = uStatus === "Оплачен" ? "ok" : uStatus === "Списан" || uStatus === "Безнадёжный долг" ? "critical" : "warning";
    docRows.push({
      kind: "upd",
      code: u.upd_code,
      label: u.upd_code,
      sub: "Отгрузка (УПД)",
      href: entityHref("upd", u.upd_code),
      dateStr:
        u.day_offset !== null && u.day_offset !== undefined
          ? fmtRelDate(u.day_offset, u.time || "")
          : fmtIsoDate(u.ship_date),
      sortTs: u.day_offset !== null && u.day_offset !== undefined ? 100000 + u.day_offset : Date.parse(u.ship_date || "") || 0,
      amount: Number(u.amount_with_vat_rub ?? u.amount_no_vat_rub ?? 0),
      statusLabel: uStatus,
      statusTone: uTone,
    });
  }
  for (const p of payments) {
    const matched = p.status === "matched" || isPaymentConfirmed(p.pay_id);
    docRows.push({
      kind: "payment",
      code: String(p.pay_id),
      label: `Платёж #${p.pay_id}`,
      sub: p.payment_channel || "Банк-Клиент",
      href: entityHref("payment", p.pay_id),
      dateStr:
        p.day_offset !== null && p.day_offset !== undefined
          ? fmtRelDate(p.day_offset, p.time || "")
          : fmtIsoDate(p.pay_date),
      sortTs: p.day_offset !== null && p.day_offset !== undefined ? 100000 + p.day_offset : Date.parse(p.pay_date || "") || 0,
      amount: Number(p.amount_rub || 0),
      statusLabel: matched ? "Разнесён" : "Не разнесён",
      statusTone: matched ? "ok" : "warning",
    });
  }

  // History timeline
  const rawHistory =
    Array.isArray(bundle.history) && bundle.history.length > 0
      ? bundle.history
      : Array.isArray(order.history) && order.history.length > 0
        ? order.history
        : null;

  const historyItems = rawHistory
    ? rawHistory.map((h) => ({
        timeText:
          h.day_offset !== null && h.day_offset !== undefined
            ? fmtRelDate(h.day_offset, h.time || "")
            : fmtIsoDate(h.date_iso || h.date),
        actor: h.actor ? humanPerson(h.actor) : "",
        textHtml: esc(h.text || ""),
      }))
    : buildFallbackHistory(order, upds, payments);

  const discountLabel =
    discountPct > 0.05
      ? `Скидка ${fmtPct(discountPct)}`
      : discountPct < -0.05
        ? `Наценка ${fmtPct(Math.abs(discountPct))}`
        : `По прайсу (${fmtPct(0)})`;

  const rollsRow = order.rolls_summary
    ? `<div class="kv-row">
        <span class="kv-key">Производство и ОТК</span>
        <span class="kv-val">${esc(
          `${fmtInt(order.rolls_summary.produced_rolls || 0)} из ${fmtInt(order.rolls_summary.planned_rolls || qtyRolls)} рул. · ОТК ${fmtInt(order.rolls_summary.qc_ok_rolls || 0)}`
        )}${order.rolls_summary.weighed_kg > 0 ? esc(` · весы ${fmtWeight(order.rolls_summary.weighed_kg)}`) : ""}</span>
      </div>`
    : "";

  const issuesHtml =
    issues.length > 0
      ? `<div class="issue-list">
          ${issues
            .map((iss) => {
              const lvlLabel =
                iss.level === "critical"
                  ? "Критично"
                  : iss.level === "warning"
                    ? "Внимание"
                    : "Инфо";
              return `<div class="issue-item level-${esc(iss.level)}">
                <div>${StatusChip(lvlLabel, iss.level)}</div>
                <div class="t-body">${esc(iss.text)}</div>
              </div>`;
            })
            .join("")}
        </div>`
      : EmptyState({
          icon: "shield-check",
          title: "Замечаний нет",
          description: "Цена, спецификация и условия оплаты соответствуют правилам.",
        });

  const timelineHtml =
    historyItems.length > 0
      ? `<div class="timeline">
          ${historyItems
            .map(
              (h) => `<div class="timeline-item">
                <span class="timeline-time">${esc(h.timeText)}</span>
                <div class="timeline-body stack-4">
                  <div>${h.textHtml}</div>
                  ${h.actor ? `<div class="t-caption">${esc(h.actor)}</div>` : ""}
                </div>
              </div>`
            )
            .join("")}
        </div>`
      : EmptyState({ icon: "clock", title: "Событий пока нет" });

  container.innerHTML = `<div class="breadcrumb-row">
      <a href="#/orders" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Заказы</span></a>
      <span>/</span>
      <span>${esc(order.order_code)}</span>
    </div>

    <header class="detail-header-card">
      <div class="detail-header-main">
        <div class="row-12 row-wrap">
          <h1 class="t-h1">${esc(order.order_code)}</h1>
          ${StatusChip(humanStage(stageKey), stageTone(stageKey), { dot: true })}
        </div>
        <div class="detail-meta-row">
          <span>Клиент: ${EntityLink("client", clientId, clientName)}</span>
          <span>Менеджер: ${esc(humanAdmin(order.admin_id))}</span>
          <span>Создан: ${esc(createdStr)}</span>
          <span>Отгрузка: ${esc(dueStr)}</span>
        </div>
      </div>
      <div class="detail-header-kpis">
        <div class="detail-kpi">
          <span class="t-caption">Сумма заказа</span>
          <span class="t-amount-lg">${esc(fmtMoney(amountRub))}</span>
        </div>
        <div class="detail-kpi">
          <span class="t-caption">Объём</span>
          <span class="t-amount-lg">${esc(fmtWeight(qtyKg))}</span>
        </div>
      </div>
    </header>

    <div class="mb-24">
      ${Stepper(steps)}
    </div>

    <div class="grid-12">
      <div class="col-8 stack-24">
        <section class="card card-padded">
          ${SectionHeader({ title: "Состав и условия", compact: true })}
          <div class="kv-list">
            <div class="kv-row">
              <span class="kv-key">Продукт</span>
              <span class="kv-val">${esc(humanSku(order.sku_code))}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Размеры</span>
              <span class="kv-val">${esc(
                `${fmtInt(order.width_mm)} мм × ${fmtInt(order.micron)} мкм`
              )}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Втулка и коронация</span>
              <span class="kv-val">${esc(
                `втулка ${fmtInt(order.core_mm)} мм · коронация: ${order.corona_required ? "да" : "нет"}`
              )}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Объём партии</span>
              <span class="kv-val">${esc(
                `${fmtWeight(qtyKg)} (${fmtInt(qtyRolls)}${NBSP}${pluralRu(qtyRolls, "рулон", "рулона", "рулонов")})`
              )}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Цена / прайс, ₽/кг</span>
              <span class="kv-val">${esc(`${fmtDec(unitPrice, 2)} / ${fmtDec(listPrice, 2)}`)}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Отклонение от прайса</span>
              <span class="kv-val${discountPct > 5.5 ? " text-critical" : ""}">${esc(discountLabel)}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Расчётная маржа</span>
              <span class="kv-val">${esc(marginPct !== null ? fmtPct(marginPct) : "—")}</span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Условия оплаты и канал</span>
              <span class="kv-val">${esc(`${order.payment_type || "—"} · ${humanChannel(order.channel)}`)}</span>
            </div>
            ${rollsRow}
          </div>
        </section>

        <section class="card card-padded">
          ${SectionHeader({ title: "Исходное сообщение клиента", compact: true })}
          ${
            quoteText
              ? `<div class="quote-card">
                  <div class="quote-meta">${esc(`${quoteChannel} · ${quoteTime} · ${clientName}`)}</div>
                  <div class="quote-text">${esc(quoteText)}</div>
                </div>`
              : EmptyState({
                  icon: "message-circle",
                  title: "Исходное сообщение не привязано",
                  description: "Заказ поступил напрямую из учётной системы без переписки.",
                })
          }
        </section>

        <section class="card card-padded">
          ${SectionHeader({ title: "Документы", count: docRows.length, compact: true })}
          <div data-order-docs="1"></div>
        </section>
      </div>

      <div class="col-4 stack-24">
        <section class="card card-padded">
          ${SectionHeader({ title: "Замечания системы", count: issues.length, compact: true })}
          ${issuesHtml}
        </section>

        <section class="card card-padded">
          ${SectionHeader({ title: "История", compact: true })}
          ${timelineHtml}
        </section>
      </div>
    </div>

    <div class="mt-24">
      ${TechSpoiler({ title: "Технические данные", data: order })}
    </div>`;

  const docsHost = container.querySelector("[data-order-docs]");
  const docsTable = createDataTable(docsHost, {
    rows: docRows,
    pageSize: 25,
    stickyHeader: false,
    compact: true,
    tallRows: true,
    emptyIcon: "reports",
    emptyText: "Связанных УПД и платежей пока нет",
    rowHref: (r) => r.href,
    columns: [
      {
        key: "label",
        label: "Документ",
        sortValue: (r) => r.label,
        render: (r) => `<div class="cell-stack">
          ${EntityLink(r.kind, r.code, r.label)}
          <span class="cell-sub">${esc(r.sub)}</span>
        </div>`,
      },
      {
        key: "date",
        label: "Дата",
        sortValue: (r) => r.sortTs,
        render: (r) => `<span class="nowrap">${esc(r.dateStr)}</span>`,
      },
      {
        key: "amount",
        label: "Сумма",
        align: "right",
        sortValue: (r) => r.amount,
        render: (r) => `<span class="t-body-strong">${esc(fmtMoney(r.amount))}</span>`,
      },
      {
        key: "status",
        label: "Статус",
        align: "right",
        sortValue: (r) => r.statusLabel,
        render: (r) => StatusChip(r.statusLabel, r.statusTone),
      },
    ],
  });

  return () => {
    docsTable?.destroy();
  };
}
