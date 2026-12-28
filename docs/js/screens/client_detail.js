// FactoryCore v3 — Client Detail Screen (Section 5.5)

import {
  getClientBundle,
  isClientMerged,
  mergeClient,
  isPaymentConfirmed,
  addRecentEntity,
} from "../data.js";
import {
  esc,
  fmtMoney,
  fmtWeight,
  fmtPct,
  fmtInt,
  fmtRelDate,
  fmtIsoDate,
  fmtDaysCount,
  humanAdmin,
  humanSku,
  humanStage,
  stageTone,
  humanChannel,
} from "../format.js";
import { icon } from "../components/icons.js";
import {
  StatusChip,
  EntityLink,
  SectionHeader,
  Tabs,
  MiniBar,
  EmptyState,
  entityHref,
  createDataTable,
  showConfirmDialog,
  showToast,
} from "../components/ui.js";

const MONTHS_FULL = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

function buildMonthlyBarsSvg(values = []) {
  const arr = Array.from({ length: 12 }, (_, idx) => Math.max(0, Number(values[idx] || 0)));
  const maxVal = Math.max(...arr, 1);
  const w = 240;
  const h = 96;
  const barSlot = w / 12;
  const barW = 14;
  const padTop = 8;
  const maxH = h - padTop - 4;

  const rects = arr
    .map((val, idx) => {
      const barH = val > 0 ? Math.max(4, Math.round((val / maxVal) * maxH)) : 2;
      const x = Math.round(idx * barSlot + (barSlot - barW) / 2);
      const y = h - 4 - barH;
      const cls = idx === 11 ? "mini-month-bar is-latest" : "mini-month-bar";
      const label = `${MONTHS_FULL[idx]}: ${fmtMoney(val)}`;
      return `<rect class="${cls}" x="${x}" y="${y}" width="${barW}" height="${barH}" rx="2"><title>${esc(label)}</title></rect>`;
    })
    .join("");

  return `<div class="stack-4">
    <svg class="mini-months-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Оборот по месяцам за 12 месяцев">
      ${rects}
    </svg>
    <div class="row-between t-caption">
      <span>Янв</span>
      <span>Апр</span>
      <span>Июл</span>
      <span>Окт</span>
      <span>Дек</span>
    </div>
  </div>`;
}

export function render(container, ctx) {
  const rawId = ctx.params?.id || "";
  const bundle = getClientBundle(rawId);

  if (!bundle || !bundle.client) {
    container.innerHTML = `<div class="breadcrumb-row">
        <a href="#/clients" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Клиенты</span></a>
      </div>
      <div class="card">
        ${EmptyState({
          icon: "clients",
          title: "Клиент не найден",
          description: "Проверьте ссылку или найдите контрагента через глобальный поиск.",
          actionHtml: `<a href="#/clients" class="btn btn-sm btn-primary">К списку клиентов</a>`,
        })}
      </div>`;
    return;
  }

  const client = bundle.client;
  const orders = Array.isArray(bundle.orders) ? bundle.orders : [];
  const upds = Array.isArray(bundle.upds) ? bundle.upds : [];
  const payments = Array.isArray(bundle.payments) ? bundle.payments : [];
  const claims = Array.isArray(bundle.claims) ? bundle.claims : [];
  const messages = Array.isArray(bundle.intake_messages) ? bundle.intake_messages : [];
  const duplicates = Array.isArray(bundle.duplicates) ? bundle.duplicates : [];

  addRecentEntity({
    kind: "client",
    id: String(client.client_id),
    label: client.name,
    sub: `ИНН ${client.inn || "—"} · долг ${fmtMoney(client.debt_rub || 0)}`,
    href: entityHref("client", client.client_id),
  });

  let activeTab = ["orders", "upds", "payments", "claims", "messages"].includes(ctx.query?.tab)
    ? ctx.query.tab
    : "orders";
  let tabTable = null;

  function destroyTabTable() {
    if (tabTable && typeof tabTable.destroy === "function") {
      tabTable.destroy();
      tabTable = null;
    }
  }

  function renderActiveTab(host) {
    destroyTabTable();
    if (!host) return;

    if (activeTab === "orders") {
      tabTable = createDataTable(host, {
        rows: orders,
        pageSize: 25,
        stickyHeader: false,
        compact: true,
        tallRows: true,
        emptyIcon: "orders",
        emptyText: "Заказов по этому клиенту в выборке нет",
        rowHref: (o) => entityHref("order", o.order_code),
        columns: [
          {
            key: "order_code",
            label: "Заказ",
            sortValue: (o) => o.order_code || "",
            render: (o) => EntityLink("order", o.order_code, o.order_code),
          },
          {
            key: "sku_code",
            label: "Продукт",
            sortValue: (o) => humanSku(o.sku_code),
            render: (o) => {
              const name = humanSku(o.sku_code);
              const spec =
                o.width_mm && o.micron
                  ? `${fmtInt(o.width_mm)} мм · ${fmtInt(o.micron)} мкм`
                  : "";
              return `<div class="cell-stack">
                <span class="cell-main cell-ellipsis-sm" title="${esc(name)}">${esc(name)}</span>
                ${spec ? `<span class="cell-sub">${esc(spec)}</span>` : ""}
              </div>`;
            },
          },
          {
            key: "qty_kg",
            label: "Объём",
            align: "right",
            sortValue: (o) => Number(o.qty_kg || o.planned_kg || 0),
            render: (o) => esc(fmtWeight(o.qty_kg || o.planned_kg || 0)),
          },
          {
            key: "amount_rub",
            label: "Сумма",
            align: "right",
            sortValue: (o) => Number(o.amount_rub || 0),
            render: (o) => `<span class="t-body-strong">${esc(fmtMoney(o.amount_rub || 0))}</span>`,
          },
          {
            key: "stage",
            label: "Этап",
            sortValue: (o) => humanStage(o.stage),
            render: (o) => StatusChip(humanStage(o.stage || "shipped"), stageTone(o.stage || "shipped")),
          },
          {
            key: "date",
            label: "Дата",
            align: "right",
            sortValue: (o) =>
              o.created_day_offset !== null && o.created_day_offset !== undefined
                ? 100000 + Number(o.created_day_offset)
                : Date.parse(o.order_date || "") || 0,
            render: (o) => {
              const dt =
                o.created_day_offset !== null && o.created_day_offset !== undefined
                  ? fmtRelDate(o.created_day_offset)
                  : fmtIsoDate(o.order_date || o.ship_date);
              return `<span class="nowrap">${esc(dt)}</span>`;
            },
          },
        ],
      });
      return;
    }

    if (activeTab === "upds") {
      tabTable = createDataTable(host, {
        rows: upds,
        pageSize: 25,
        stickyHeader: false,
        compact: true,
        tallRows: true,
        emptyIcon: "reports",
        emptyText: "Отгрузок и УПД в выборке нет",
        rowHref: (u) => entityHref("upd", u.upd_code),
        columns: [
          {
            key: "upd_code",
            label: "УПД",
            sortValue: (u) => u.upd_code || "",
            render: (u) => EntityLink("upd", u.upd_code, u.upd_code),
          },
          {
            key: "order_code",
            label: "Заказ",
            sortValue: (u) => u.order_code || "",
            render: (u) =>
              u.order_code
                ? EntityLink("order", u.order_code, u.order_code)
                : `<span class="text-tertiary">—</span>`,
          },
          {
            key: "date",
            label: "Дата",
            sortValue: (u) =>
              u.day_offset !== null && u.day_offset !== undefined
                ? 100000 + Number(u.day_offset)
                : Date.parse(u.ship_date || "") || 0,
            render: (u) => {
              const dt =
                u.day_offset !== null && u.day_offset !== undefined
                  ? fmtRelDate(u.day_offset, u.time || "")
                  : fmtIsoDate(u.ship_date);
              return `<span class="nowrap">${esc(dt)}</span>`;
            },
          },
          {
            key: "amount_with_vat_rub",
            label: "Сумма с НДС",
            align: "right",
            sortValue: (u) => Number(u.amount_with_vat_rub || 0),
            render: (u) => `<span class="t-body-strong">${esc(fmtMoney(u.amount_with_vat_rub || 0))}</span>`,
          },
          {
            key: "paid_rub",
            label: "Оплачено",
            align: "right",
            sortValue: (u) => Number(u.paid_rub || 0),
            render: (u) => esc(fmtMoney(u.paid_rub || 0)),
          },
          {
            key: "status",
            label: "Статус",
            align: "right",
            sortValue: (u) => u.status || "",
            render: (u) => {
              const st = u.status || (u.written_off_bad_debt ? "Списан" : "Не оплачен");
              const tone =
                st === "Оплачен"
                  ? "ok"
                  : st === "Списан" || st === "Безнадёжный долг"
                    ? "critical"
                    : "warning";
              return StatusChip(st, tone);
            },
          },
        ],
      });
      return;
    }

    if (activeTab === "payments") {
      tabTable = createDataTable(host, {
        rows: payments,
        pageSize: 25,
        stickyHeader: false,
        compact: true,
        tallRows: true,
        emptyIcon: "money",
        emptyText: "Платежей в выборке нет",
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
            key: "matched_upd_code",
            label: "За что (УПД)",
            sortValue: (p) => p.matched_upd_code || "",
            render: (p) =>
              p.matched_upd_code
                ? EntityLink("upd", p.matched_upd_code, p.matched_upd_code)
                : `<span class="text-tertiary">—</span>`,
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
      return;
    }

    if (activeTab === "claims") {
      tabTable = createDataTable(host, {
        rows: claims,
        pageSize: 25,
        stickyHeader: false,
        compact: true,
        tallRows: true,
        emptyIcon: "shield-check",
        emptyText: "Претензий от клиента не поступало",
        rowHref: (cl) => (cl.upd_code ? entityHref("upd", cl.upd_code) : null),
        columns: [
          {
            key: "claim_type",
            label: "Претензия",
            sortValue: (cl) => cl.claim_type || "",
            render: (cl) => `<div class="cell-stack">
              <span class="cell-main cell-ellipsis-sm" title="${esc(cl.claim_type || "")}">${esc(cl.claim_type || "Претензия")}</span>
              <span class="cell-sub">#${esc(String(cl.claim_id || ""))}</span>
            </div>`,
          },
          {
            key: "upd_code",
            label: "УПД",
            sortValue: (cl) => cl.upd_code || "",
            render: (cl) =>
              cl.upd_code
                ? EntityLink("upd", cl.upd_code, cl.upd_code)
                : `<span class="text-tertiary">—</span>`,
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
            label: "Статус",
            align: "right",
            sortValue: (cl) => (cl.ukd_issued ? 1 : 0),
            render: (cl) =>
              cl.ukd_issued
                ? StatusChip("УКД выставлен", "ok")
                : StatusChip("Нет УКД", "warning"),
          },
        ],
      });
      return;
    }

    // messages tab
    if (messages.length === 0) {
      host.innerHTML = EmptyState({
        icon: "message-circle",
        title: "Переписка по клиенту не найдена",
        description: "Входящие заявки из WhatsApp, Telegram и почты появятся здесь.",
      });
      return;
    }

    host.innerHTML = `<div class="stack-12">
      ${messages
        .map((m) => {
          const dt =
            m.day_offset !== null && m.day_offset !== undefined
              ? fmtRelDate(m.day_offset, m.time || "")
              : fmtIsoDate(m.received_at || m.date_iso);
          const ch = humanChannel(m.channel);
          const orderLink = m.linked_order_code
            ? ` · ${EntityLink("order", m.linked_order_code, m.linked_order_code)}`
            : "";
          return `<div class="quote-card">
            <div class="quote-meta">${esc(`${ch} · ${dt}`)}${orderLink}</div>
            <div class="quote-text">${esc(m.raw_text || m.text || "")}</div>
          </div>`;
        })
        .join("")}
    </div>`;
  }

  function renderView() {
    destroyTabTable();
    const merged = isClientMerged(client.client_id);
    const limitRub = Number(client.credit_limit_rub || 0);
    const debtRub = Number(client.debt_rub || 0);
    const overdueRub = Number(client.overdue_rub || 0);
    const usagePct = limitRub > 0 ? (debtRub / limitRub) * 100 : 0;

    let dupBannerHtml = "";
    if (client.duplicate_of_id && !merged) {
      const targetLink = EntityLink(
        "client",
        client.duplicate_of_id,
        client.duplicate_of_name || `Карточка #${client.duplicate_of_id}`
      );
      const reason = client.duplicate_reason || "совпадают реквизиты";
      dupBannerHtml = `<div class="info-banner tone-warning mb-16">
        <span>Похоже на дубль: ${targetLink} (${esc(reason)})</span>
        <button type="button" class="btn btn-sm btn-secondary" data-merge-client="1">Объединить</button>
      </div>`;
    } else if (client.duplicate_of_id && merged) {
      const targetLink = EntityLink(
        "client",
        client.duplicate_of_id,
        client.duplicate_of_name || `Карточка #${client.duplicate_of_id}`
      );
      dupBannerHtml = `<div class="info-banner tone-ok mb-16">
        <span>Карточка помечена как объединённая с ${targetLink}.</span>
      </div>`;
    } else {
      const activeDups = duplicates.filter((d) => !isClientMerged(d.client_id));
      if (activeDups.length > 0) {
        const dupLinks = activeDups
          .map((d) => EntityLink("client", d.client_id, d.name))
          .join(", ");
        dupBannerHtml = `<div class="info-banner tone-info mb-16">
          <span>Найдены возможные дубли этой карточки: ${dupLinks}</span>
        </div>`;
      }
    }

    const termsText =
      Number(client.payment_terms_days || 0) > 0
        ? `отсрочка ${fmtDaysCount(client.payment_terms_days)}`
        : "предоплата 100 %";

    const limitBlockHtml =
      limitRub > 0
        ? `<div class="row-12 row-wrap mt-8">
            <span class="t-label">Лимит ${esc(fmtMoney(limitRub))}</span>
            ${MiniBar({
              pct: Math.min(100, usagePct),
              tone: usagePct > 100 ? "critical" : usagePct >= 80 ? "warning" : "ok",
              label: fmtPct(usagePct, { digits: 0 }),
            })}
          </div>`
        : `<div class="mt-8">${StatusChip("Предоплата 100 % · лимит не установлен", "info")}</div>`;

    container.innerHTML = `<div class="breadcrumb-row">
        <a href="#/clients" class="entity-link">${icon("arrow-left", { size: 14 })}<span>Клиенты</span></a>
        <span>/</span>
        <span>${esc(client.name)}</span>
      </div>

      ${dupBannerHtml}

      <header class="detail-header-card">
        <div class="detail-header-main">
          <div class="row-12 row-wrap">
            <h1 class="t-h1">${esc(client.name)}</h1>
            ${StatusChip(client.segment || "Контрагент", "info")}
          </div>
          <div class="detail-meta-row">
            <span>ИНН ${esc(client.inn || "—")}${client.kpp ? esc(` · КПП ${client.kpp}`) : ""}</span>
            <span>Менеджер: ${esc(humanAdmin(client.primary_admin_id))}</span>
            <span>Условия: ${esc(termsText)}</span>
            ${client.tax_regime ? `<span>${esc(client.tax_regime)}</span>` : ""}
            ${client.linked_payer_name ? `<span>Плательщик: ${esc(client.linked_payer_name)}</span>` : ""}
          </div>
          ${limitBlockHtml}
        </div>
        <div class="detail-header-kpis">
          <div class="detail-kpi">
            <span class="t-caption">Общий долг</span>
            <span class="t-amount-lg">${esc(fmtMoney(debtRub))}</span>
          </div>
          <div class="detail-kpi">
            <span class="t-caption">Просрочено</span>
            <span class="t-amount-lg${overdueRub > 0 ? " text-critical" : ""}">${esc(fmtMoney(overdueRub))}</span>
            ${client.max_overdue_days > 0 ? `<span class="t-caption">до ${esc(fmtDaysCount(client.max_overdue_days))}</span>` : ""}
          </div>
        </div>
      </header>

      <div class="grid-12">
        <div class="col-8">
          <section class="card card-padded">
            ${Tabs({
              activeId: activeTab,
              attrName: "data-client-tab",
              items: [
                { id: "orders", label: "Заказы", count: orders.length },
                { id: "upds", label: "Отгрузки и УПД", count: upds.length },
                { id: "payments", label: "Платежи", count: payments.length },
                { id: "claims", label: "Претензии", count: claims.length },
                { id: "messages", label: "Переписка", count: messages.length },
              ],
            })}
            <div data-client-tab-body="1"></div>
          </section>
        </div>

        <div class="col-4">
          <section class="card card-padded stack-16">
            ${SectionHeader({ title: "Сводка за 12 месяцев", compact: true })}
            <div class="stack-4">
              <span class="t-caption">Оборот за год</span>
              <span class="t-amount-lg">${esc(fmtMoney(client.annual_revenue_rub || 0))}</span>
            </div>
            ${buildMonthlyBarsSvg(client.monthly_rev_12m || [])}
            <div class="kv-list">
              <div class="kv-row">
                <span class="kv-key">Средняя скидка к прайсу</span>
                <span class="kv-val">${esc(fmtPct(client.avg_discount_pct || 0))}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Средний срок оплаты</span>
                <span class="kv-val">${esc(client.avg_pay_days ? fmtDaysCount(client.avg_pay_days) : "—")}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Заказов за год</span>
                <span class="kv-val">${esc(fmtInt(client.orders_cnt ?? orders.length))}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Претензий</span>
                <span class="kv-val">${esc(fmtInt(claims.length))}</span>
              </div>
              <div class="kv-row">
                <span class="kv-key">Последний заказ</span>
                <span class="kv-val">${esc(client.last_order_date ? fmtIsoDate(client.last_order_date) : "—")}</span>
              </div>
            </div>
          </section>
        </div>
      </div>`;

    renderActiveTab(container.querySelector("[data-client-tab-body]"));
  }

  async function handleClick(e) {
    const tabBtn = e.target.closest("[data-client-tab]");
    if (tabBtn && container.contains(tabBtn)) {
      const next = tabBtn.getAttribute("data-client-tab");
      if (next && next !== activeTab) {
        activeTab = next;
        renderView();
      }
      return;
    }

    const mergeBtn = e.target.closest("[data-merge-client]");
    if (mergeBtn && container.contains(mergeBtn)) {
      const targetName = client.duplicate_of_name || `карточкой #${client.duplicate_of_id}`;
      const ok = await showConfirmDialog({
        title: "Объединить карточки контрагента?",
        message: `Карточка «${client.name}» будет объединена с «${targetName}». История заказов, УПД и долгов привяжется к основному контрагенту.`,
        confirmLabel: "Объединить",
        cancelLabel: "Отмена",
      });
      if (ok) {
        mergeClient(client.client_id);
        showToast(`Карточка «${client.name}» объединена с «${targetName}»`);
        renderView();
      }
    }
  }

  container.addEventListener("click", handleClick);
  renderView();

  return () => {
    destroyTabTable();
    container.removeEventListener("click", handleClick);
  };
}
