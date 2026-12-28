// FactoryCore v3 — Decisions Queue Screen (Section 5.2)

import {
  getData,
  getPendingDecisions,
  getResolvedDecisionsToday,
  getAllDecisionsWithState,
  resolveDecision,
  undoDecision,
  getClientById,
} from "../data.js";
import {
  esc,
  fmtMoney,
  fmtMoneyCompact,
  fmtPct,
  fmtDec,
  fmtInt,
  fmtRelDate,
  fmtIsoDate,
  fmtDaysCount,
  humanPerson,
  humanBrigade,
  humanMachine,
  pluralRu,
  NBSP,
} from "../format.js";
import { icon } from "../components/icons.js";
import {
  StatusChip,
  EntityLink,
  Tabs,
  MiniBar,
  EmptyState,
  openSidePanel,
  closeSidePanel,
  showToast,
} from "../components/ui.js";

const URGENCY_GROUPS = [
  { id: "urgent", title: "Срочно (до 12:00)", tone: "critical" },
  { id: "today", title: "Сегодня", tone: "warning" },
  { id: "later", title: "Можно позже", tone: "info" },
];

function formatDecisionAmount(d) {
  if (d.amount_text) return d.amount_text;
  if (typeof d.amount_rub === "number") {
    const formatted =
      Math.abs(d.amount_rub) < 1000000
        ? fmtMoneyCompact(d.amount_rub)
        : fmtMoney(d.amount_rub);
    return d.amount_prefix ? `${d.amount_prefix}${NBSP}${formatted}` : formatted;
  }
  return d.metric_sub || "—";
}

function decisionEntityRef(d) {
  const kind = d.entity_kind || (d.client_id ? "client" : "order");
  const id = d.entity_code || d.entity_id || d.client_id || "";
  const label = d.entity_name || d.client_name || d.entity_code || "—";
  return { kind, id, label };
}

function buildSidePanelBody(d) {
  const det = d.details || {};
  const entity = decisionEntityRef(d);
  const initiator = d.initiator_name || humanPerson(d.initiator_id);
  const client = d.client_id ? getClientById(d.client_id) : null;

  const parts = [];

  // 1. Summary & explanation
  const labelIncludesClient = Boolean(d.client_name && entity.label.includes(d.client_name));
  const linksRow = [];
  linksRow.push(EntityLink(entity.kind, entity.id, entity.label));
  if (d.client_id && entity.kind !== "client" && d.client_name && !labelIncludesClient) {
    linksRow.push(`<span class="text-tertiary">·</span>`);
    linksRow.push(EntityLink("client", d.client_id, d.client_name));
  }
  if (d.entity_code && entity.kind !== "production" && d.entity_code !== entity.label) {
    linksRow.push(`<span class="text-tertiary">·</span>`);
    linksRow.push(EntityLink(entity.kind, d.entity_code, d.entity_code));
  }

  parts.push(`<div class="sidepanel-section">
    <div class="row-8 row-wrap">${linksRow.join("")}</div>
    <p class="t-body">${esc(det.explanation || d.reason_short || "Требуется решение руководителя.")}</p>
  </div>`);

  // 2. Client context OR Production shift context
  if (d.client_id) {
    const debtRub = det.client_debt_rub ?? client?.debt_rub ?? 0;
    const overdueRub = det.client_overdue_rub ?? client?.overdue_rub ?? 0;
    const overdueDays = det.overdue_days ?? client?.max_overdue_days ?? 0;
    const limitRub = det.credit_limit_rub ?? client?.credit_limit_rub ?? 0;
    const usagePct =
      limitRub > 0
        ? det.limit_usage_pct ?? (debtRub / limitRub) * 100
        : null;

    parts.push(`<div class="sidepanel-section">
      <div class="t-h2">Финансовый профиль клиента</div>
      <div class="sidepanel-metrics">
        <div class="sidepanel-metric-box">
          <span class="t-caption">Общий долг</span>
          <span class="t-body-strong num text-left">${esc(fmtMoney(debtRub))}</span>
        </div>
        <div class="sidepanel-metric-box">
          <span class="t-caption">Просрочено</span>
          <span class="t-body-strong num text-left${overdueRub > 0 ? " text-critical" : ""}">${esc(fmtMoney(overdueRub))}</span>
          ${overdueDays > 0 ? `<span class="t-caption">${esc(fmtDaysCount(overdueDays))}</span>` : ""}
        </div>
        <div class="sidepanel-metric-box">
          <span class="t-caption">Кредитный лимит</span>
          <span class="t-body-strong num text-left">${esc(limitRub > 0 ? fmtMoney(limitRub) : "Предоплата")}</span>
        </div>
      </div>
      ${
        limitRub > 0
          ? `<div class="stack-4">
              <div class="row-between">
                <span class="t-label">Использование лимита</span>
                <span class="t-label num">${esc(fmtPct(usagePct, { digits: 0 }))}</span>
              </div>
              ${MiniBar({
                pct: Math.min(100, usagePct || 0),
                tone: usagePct > 100 ? "critical" : usagePct >= 80 ? "warning" : "ok",
                fullWidth: true,
              })}
            </div>`
          : `<div class="info-banner tone-info">
              <span>Контрагент работает по условиям 100${NBSP}% предоплаты без кредитного лимита.</span>
            </div>`
      }
    </div>`);
  } else if (det.brigade_id || d.entity_kind === "production") {
    const scrapPct = det.scrap_pct ?? 0;
    const scrapNorm = det.scrap_norm_pct ?? 3.4;
    const kwh = det.kwh_per_kg ?? 0;
    const kwhNorm = det.kwh_norm ?? 0.72;
    const shrink = det.regrind_shrinkage_pct ?? 0;

    parts.push(`<div class="sidepanel-section">
      <div class="t-h2">Показатели ночной смены</div>
      <div class="sidepanel-metrics">
        <div class="sidepanel-metric-box">
          <span class="t-caption">Брак за смену</span>
          <span class="t-body-strong num text-left text-critical">${esc(fmtPct(scrapPct))}</span>
          <span class="t-caption">норма ${esc(fmtPct(scrapNorm))}</span>
        </div>
        <div class="sidepanel-metric-box">
          <span class="t-caption">Расход энергии</span>
          <span class="t-body-strong num text-left">${esc(fmtDec(kwh, 2))}${NBSP}кВт·ч/кг</span>
          <span class="t-caption">норма ${esc(fmtDec(kwhNorm, 2))}</span>
        </div>
        <div class="sidepanel-metric-box">
          <span class="t-caption">Недостача дроблёнки</span>
          <span class="t-body-strong num text-left">${esc(fmtPct(shrink))}</span>
        </div>
      </div>
    </div>`);
  }

  // 3. Key-value details
  const kvRows = [];
  kvRows.push({ key: "Инициатор", val: esc(initiator) });
  kvRows.push({ key: "Срок решения", val: esc(d.deadline_text || "Сегодня") });
  kvRows.push({ key: "Сумма / эффект", val: esc(formatDecisionAmount(d)) });

  if (det.order_code) {
    kvRows.push({
      key: "Заказ",
      val: EntityLink("order", det.order_code, det.order_code),
    });
  }
  if (typeof det.order_amount_rub === "number") {
    kvRows.push({
      key: "Сумма заказа",
      val: esc(fmtMoney(det.order_amount_rub)),
    });
  }
  if (typeof det.unit_price_rub_kg === "number" && typeof det.list_price_rub_kg === "number") {
    kvRows.push({
      key: "Цена / прайс, ₽/кг",
      val: esc(`${fmtDec(det.unit_price_rub_kg, 2)} / ${fmtDec(det.list_price_rub_kg, 2)}`),
    });
  }
  if (typeof det.discount_pct === "number") {
    kvRows.push({
      key: "Запрошенная скидка",
      val: esc(fmtPct(det.discount_pct)),
    });
  }
  if (det.upd_code) {
    kvRows.push({
      key: "Документ УПД",
      val: EntityLink("upd", det.upd_code, det.upd_code),
    });
  }
  if (det.brigade_id) {
    kvRows.push({
      key: "Бригада",
      val: EntityLink("production", det.brigade_id, humanBrigade(det.brigade_id)),
    });
  }
  if (det.machine_code) {
    kvRows.push({
      key: "Линия",
      val: esc(humanMachine(det.machine_code)),
    });
  }
  if (Array.isArray(det.shifted_orders) && det.shifted_orders.length > 0) {
    const shiftedHtml = det.shifted_orders
      .map((code) => EntityLink("order", code, code))
      .join(", ");
    kvRows.push({
      key: "Сдвигаемые заказы",
      val: shiftedHtml,
    });
  }

  parts.push(`<div class="sidepanel-section">
    <div class="t-h2">Параметры запроса</div>
    <div class="kv-list">
      ${kvRows
        .map(
          (r) => `<div class="kv-row">
            <span class="kv-key">${esc(r.key)}</span>
            <span class="kv-val">${r.val}</span>
          </div>`
        )
        .join("")}
    </div>
  </div>`);

  // 4. Recent payments list (clickable)
  const lastPayments = Array.isArray(det.last_payments) ? det.last_payments : [];
  if (lastPayments.length > 0) {
    const payItems = lastPayments
      .map((p) => {
        const dateStr =
          p.day_offset !== null && p.day_offset !== undefined
            ? fmtRelDate(p.day_offset)
            : fmtIsoDate(p.date_iso);
        const updHtml = p.upd_code
          ? EntityLink("upd", p.upd_code, p.upd_code)
          : `<span class="text-tertiary">Без УПД</span>`;
        return `<div class="kv-row">
          <div class="stack-4">
            <div class="row-8">
              ${EntityLink("payment", p.pay_id, `Платёж #${p.pay_id}`)}
              <span class="t-caption">${esc(dateStr)}</span>
            </div>
            <div class="t-caption">${updHtml}</div>
          </div>
          <span class="kv-val">${esc(fmtMoney(p.amount_rub))}</span>
        </div>`;
      })
      .join("");

    parts.push(`<div class="sidepanel-section">
      <div class="t-h2">Последние оплаты клиента</div>
      <div class="kv-list">${payItems}</div>
    </div>`);
  }

  return parts.join("");
}

function renderDecisionRow(d) {
  const sev = ["critical", "warning", "info", "ok"].includes(d.severity)
    ? d.severity
    : "warning";
  const entity = decisionEntityRef(d);
  const initiator = d.initiator_name || humanPerson(d.initiator_id);
  const amountText = formatDecisionAmount(d);

  const labelIncludesClient = Boolean(d.client_name && entity.label.includes(d.client_name));
  const clientExtra =
    d.client_id && entity.kind !== "client" && d.client_name && !labelIncludesClient
      ? `<span class="text-tertiary">·</span>${EntityLink("client", d.client_id, d.client_name)}`
      : "";

  const actionsHtml = d.resolution
    ? `<div class="decision-row-actions">
        ${StatusChip(
          d.resolution === "approved" ? "Согласовано" : "Отклонено",
          d.resolution === "approved" ? "ok" : "info"
        )}
        <button type="button" class="btn btn-sm btn-ghost" data-decision-undo="${esc(d.id)}">Отменить</button>
        <button type="button" class="btn-icon" data-decision-open="${esc(d.id)}" aria-label="Открыть контекст решения">
          ${icon("chevron-right", { size: 16 })}
        </button>
      </div>`
    : `<div class="decision-row-actions">
        <button type="button" class="btn btn-sm btn-primary" data-decision-action="approve" data-decision-id="${esc(d.id)}">${esc(d.approve_label || "Разрешить")}</button>
        <button type="button" class="btn btn-sm btn-secondary" data-decision-action="reject" data-decision-id="${esc(d.id)}">${esc(d.reject_label || "Отказать")}</button>
        <button type="button" class="btn-icon" data-decision-open="${esc(d.id)}" aria-label="Открыть контекст решения">
          ${icon("chevron-right", { size: 16 })}
        </button>
      </div>`;

  return `<article class="decision-row severity-${sev}" data-decision-row="${esc(d.id)}" tabindex="0">
    <div class="decision-row-main">
      <div class="row-8 row-wrap">
        <span class="t-body-strong">${esc(d.title || "Требует решения")}</span>
        <span class="text-tertiary">·</span>
        ${EntityLink(entity.kind, entity.id, entity.label)}
        ${clientExtra}
      </div>
      <div class="t-body text-secondary">${esc(d.reason_short || d.context_line || "")}</div>
      <div class="decision-row-meta">
        <span>Инициатор: ${esc(initiator)}</span>
        <span>·</span>
        <span>Срок: ${esc(d.deadline_text || "сегодня")}</span>
      </div>
    </div>
    <div class="decision-row-amount">${esc(amountText)}</div>
    ${actionsHtml}
  </article>`;
}

export function openDecisionDetailPanel(decision, ctx, onAfterAction = null) {
  if (!decision) return;
  const all = getAllDecisionsWithState();
  const fresh = all.find((item) => item.id === decision.id) || decision;
  const initiator = fresh.initiator_name || humanPerson(fresh.initiator_id);

  const headerChip = fresh.resolution
    ? StatusChip(
        fresh.resolution === "approved" ? "Согласовано" : "Отклонено",
        fresh.resolution === "approved" ? "ok" : "info"
      )
    : StatusChip(
        fresh.urgency === "urgent"
          ? "Срочно"
          : fresh.urgency === "today"
            ? "Сегодня"
            : "Можно позже",
        fresh.severity || "warning"
      );

  const footerHtml = fresh.resolution
    ? `<button type="button" class="btn btn-secondary" data-panel-undo="1">Вернуть в очередь</button>
       <button type="button" class="btn btn-primary" data-sidepanel-close="1">Закрыть</button>`
    : `<button type="button" class="btn btn-secondary" data-panel-action="reject">${esc(fresh.reject_label || "Отказать")}</button>
       <button type="button" class="btn btn-primary" data-panel-action="approve">${esc(fresh.approve_label || "Разрешить")}</button>`;

  openSidePanel({
    title: fresh.title || "Детали решения",
    subtitle: `${initiator} · ${fresh.deadline_text || "сегодня"}`,
    headerActionsHtml: headerChip,
    bodyHtml: buildSidePanelBody(fresh),
    footerHtml,
    onMount(panel) {
      panel.addEventListener("click", (e) => {
        const link = e.target.closest("a[href]");
        if (link) {
          closeSidePanel();
          return;
        }
        const actionBtn = e.target.closest("[data-panel-action]");
        if (actionBtn) {
          const act = actionBtn.getAttribute("data-panel-action");
          const mapped = act === "approve" ? "approved" : "rejected";
          resolveDecision(fresh.id, mapped);
          closeSidePanel();
          ctx.refreshShell?.();
          if (typeof onAfterAction === "function") onAfterAction();
          const toastMsg =
            mapped === "approved"
              ? fresh.approve_toast || "Решение согласовано"
              : fresh.reject_toast || "Решение отклонено";
          showToast(toastMsg, {
            undoLabel: "Отменить",
            onUndo: () => {
              undoDecision(fresh.id);
              ctx.refreshShell?.();
              if (typeof onAfterAction === "function") onAfterAction();
            },
          });
          return;
        }
        const undoBtn = e.target.closest("[data-panel-undo]");
        if (undoBtn) {
          undoDecision(fresh.id);
          closeSidePanel();
          ctx.refreshShell?.();
          if (typeof onAfterAction === "function") onAfterAction();
          showToast("Решение возвращено в очередь");
        }
      });
    },
  });
}

export function render(container, ctx) {
  getData();
  let activeTab = ["pending", "resolved", "all"].includes(ctx.query?.tab)
    ? ctx.query.tab
    : "pending";
  let openedInitial = false;

  function performAction(id, action) {
    const all = getAllDecisionsWithState();
    const item = all.find((d) => d.id === id);
    if (!item) return;
    const mapped = action === "approve" ? "approved" : "rejected";
    resolveDecision(id, mapped);
    ctx.refreshShell?.();
    renderView();

    const toastText =
      mapped === "approved"
        ? item.approve_toast || "Решение согласовано"
        : item.reject_toast || "Решение отклонено";
    showToast(toastText, {
      undoLabel: "Отменить",
      onUndo: () => {
        undoDecision(id);
        ctx.refreshShell?.();
        renderView();
      },
    });
  }

  function performUndo(id) {
    undoDecision(id);
    ctx.refreshShell?.();
    renderView();
    showToast("Решение возвращено в очередь");
  }

  function renderView() {
    const pending = getPendingDecisions();
    const resolved = getResolvedDecisionsToday();
    const all = getAllDecisionsWithState();

    const headerBadge =
      pending.length > 0
        ? StatusChip(
            `${fmtInt(pending.length)} ${pluralRu(pending.length, "ждёт решения", "ждут решения", "ждут решения")}`,
            "critical",
            { dot: true }
          )
        : StatusChip("Все решения разобраны", "ok", { dot: true });

    let contentHtml = "";
    if (activeTab === "pending") {
      if (pending.length === 0) {
        contentHtml = `<div class="card">${EmptyState({
          icon: "check",
          title: "Все решения на сегодня разобраны",
          description: "Очередь согласований пуста. Вы можете просмотреть принятые решения на соседней вкладке.",
        })}</div>`;
      } else {
        contentHtml = URGENCY_GROUPS.map((grp) => {
          const items = pending.filter((d) => d.urgency === grp.id);
          if (items.length === 0) return "";
          return `<section class="decision-group">
            <div class="decision-group-title">
              <span>${esc(grp.title)}</span>
              <span class="section-count">· ${esc(fmtInt(items.length))}</span>
            </div>
            <div class="decision-list">
              ${items.map((d) => renderDecisionRow(d)).join("")}
            </div>
          </section>`;
        })
          .filter(Boolean)
          .join("");
      }
    } else if (activeTab === "resolved") {
      if (resolved.length === 0) {
        contentHtml = `<div class="card">${EmptyState({
          icon: "decisions",
          title: "Решённых за сегодня пока нет",
          description: "После согласования или отклонения запросы переходят сюда с возможностью отмены.",
        })}</div>`;
      } else {
        contentHtml = `<div class="decision-list">${resolved
          .map((d) => renderDecisionRow(d))
          .join("")}</div>`;
      }
    } else {
      const sortedAll = [
        ...pending,
        ...resolved,
      ];
      if (sortedAll.length === 0) {
        contentHtml = `<div class="card">${EmptyState({
          icon: "inbox",
          title: "Решений нет",
        })}</div>`;
      } else {
        contentHtml = `<div class="decision-list">${sortedAll
          .map((d) => renderDecisionRow(d))
          .join("")}</div>`;
      }
    }

    container.innerHTML = `<div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Решения</h1>
          <div class="t-label">Запросы отделов, требующие согласования руководителя</div>
        </div>
        <div class="page-header-right">${headerBadge}</div>
      </div>
      ${Tabs({
        activeId: activeTab,
        items: [
          { id: "pending", label: "Ждут меня", count: pending.length },
          { id: "resolved", label: "Решённые сегодня", count: resolved.length },
          { id: "all", label: "Все", count: all.length },
        ],
      })}
      <div class="decisions-body">${contentHtml}</div>`;

    if (!openedInitial && ctx.query?.open) {
      openedInitial = true;
      const target = all.find((d) => d.id === ctx.query.open);
      if (target) {
        openDecisionDetailPanel(target, ctx, renderView);
      }
    }
  }

  function handleClick(e) {
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn && container.contains(tabBtn)) {
      const nextTab = tabBtn.getAttribute("data-tab");
      if (nextTab && nextTab !== activeTab) {
        activeTab = nextTab;
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", `#/decisions?tab=${encodeURIComponent(activeTab)}`);
        }
        renderView();
      }
      return;
    }

    const actionBtn = e.target.closest("[data-decision-action]");
    if (actionBtn && container.contains(actionBtn)) {
      e.stopPropagation();
      const act = actionBtn.getAttribute("data-decision-action");
      const id = actionBtn.getAttribute("data-decision-id");
      if (id) performAction(id, act);
      return;
    }

    const undoBtn = e.target.closest("[data-decision-undo]");
    if (undoBtn && container.contains(undoBtn)) {
      e.stopPropagation();
      const id = undoBtn.getAttribute("data-decision-undo");
      if (id) performUndo(id);
      return;
    }

    const openBtn = e.target.closest("[data-decision-open]");
    if (openBtn && container.contains(openBtn)) {
      e.stopPropagation();
      const id = openBtn.getAttribute("data-decision-open");
      const item = getAllDecisionsWithState().find((d) => d.id === id);
      if (item) openDecisionDetailPanel(item, ctx, renderView);
      return;
    }

    if (e.target.closest("a, button")) return;

    const row = e.target.closest("[data-decision-row]");
    if (row && container.contains(row)) {
      const id = row.getAttribute("data-decision-row");
      const item = getAllDecisionsWithState().find((d) => d.id === id);
      if (item) openDecisionDetailPanel(item, ctx, renderView);
    }
  }

  function handleKeydown(e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("a, button")) return;
    const row = e.target.closest("[data-decision-row]");
    if (row && container.contains(row)) {
      e.preventDefault();
      const id = row.getAttribute("data-decision-row");
      const item = getAllDecisionsWithState().find((d) => d.id === id);
      if (item) openDecisionDetailPanel(item, ctx, renderView);
    }
  }

  container.addEventListener("click", handleClick);
  container.addEventListener("keydown", handleKeydown);
  renderView();

  return () => {
    container.removeEventListener("click", handleClick);
    container.removeEventListener("keydown", handleKeydown);
  };
}
