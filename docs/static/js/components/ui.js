// FactoryCore v3 Unified UI Component Library (Section 8.6)
// All numeric and date formatting delegates to ../format.js.

import {
  esc,
  fmtMoney,
  fmtMoneyCompact,
  fmtInt,
  fmtRelDate,
  humanPerson,
  NBSP,
} from "../format.js";
import { icon } from "./icons.js";

function roundCoord(n) {
  return Math.round(n * 10) / 10;
}

/* ==================== 1. StatusChip ==================== */

export function StatusChip(label, tone = "info", opts = {}) {
  const safeTone = ["critical", "warning", "ok", "info"].includes(tone) ? tone : "info";
  const dotHtml = opts.dot ? '<span class="status-dot" aria-hidden="true"></span>' : "";
  const titleAttr = opts.title ? ` title="${esc(opts.title)}"` : "";
  return `<span class="status-chip chip-${safeTone}"${titleAttr}>${dotHtml}${esc(label)}</span>`;
}

/* ==================== 2. EntityLink ==================== */

export function entityHref(kind, idOrCode) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === "") {
    return "#/today";
  }
  const encoded = encodeURIComponent(String(idOrCode));
  switch (kind) {
    case "client":
      return `#/clients/${encoded}`;
    case "order":
      return `#/orders/${encoded}`;
    case "upd":
      return `#/upd/${encoded}`;
    case "payment":
      return `#/payments/${encoded}`;
    case "production":
    case "brigade":
    case "line":
      return `#/production?focus=${encoded}`;
    case "decision":
      return `#/decisions?open=${encoded}`;
    case "intake":
      return `#/inbox?open=${encoded}`;
    default:
      return `#/${encodeURIComponent(String(kind))}/${encoded}`;
  }
}

export function EntityLink(kind, idOrCode, label, opts = {}) {
  const display = label !== undefined && label !== null && label !== "" ? label : String(idOrCode || "—");
  if (idOrCode === null || idOrCode === undefined || idOrCode === "") {
    return `<span class="t-body-strong">${esc(display)}</span>`;
  }
  const href = opts.href || entityHref(kind, idOrCode);
  const cls = opts.className ? `entity-link ${opts.className}` : "entity-link";
  const title = opts.title ? ` title="${esc(opts.title)}"` : ` title="${esc(display)}"`;
  return `<a href="${esc(href)}" class="${esc(cls)}" data-entity-link="1" data-entity-kind="${esc(kind)}" data-entity-id="${esc(idOrCode)}"${title}>${esc(display)}</a>`;
}

/* ==================== 3. SectionHeader ==================== */

export function SectionHeader({
  title,
  count = null,
  actionLabel = "",
  actionHref = "",
  actionAttr = "",
  subtitle = "",
  compact = false,
} = {}) {
  const countHtml =
    count !== null && count !== undefined
      ? `<span class="section-count">· ${esc(fmtInt(count))}</span>`
      : "";
  const subHtml = subtitle ? `<div class="section-subtitle">${esc(subtitle)}</div>` : "";

  let actionHtml = "";
  if (actionLabel) {
    const labelWithArrow = `${esc(actionLabel)}${NBSP}→`;
    if (actionHref) {
      actionHtml = `<a href="${esc(actionHref)}" class="section-action">${labelWithArrow}</a>`;
    } else {
      actionHtml = `<button type="button" class="section-action" ${actionAttr}>${labelWithArrow}</button>`;
    }
  }

  return `<div class="section-header${compact ? " section-header-compact" : ""}">
    <div class="section-header-left">
      <div class="section-title-row">
        <h2 class="section-title">${esc(title)}</h2>
        ${countHtml}
      </div>
      ${subHtml}
    </div>
    ${actionHtml}
  </div>`;
}

/* ==================== 4. Data Viz Primitives ==================== */

/**
 * 14-point minimal sparkline SVG (height 28px, 1.5px stroke, zero axes/dots).
 */
export function SparklineSvg(values = [], tone = "info") {
  const safeTone = ["ok", "critical", "warning", "accent", "info"].includes(tone) ? tone : "info";
  const nums = Array.isArray(values) ? values.map(Number).filter((v) => Number.isFinite(v)) : [];
  if (nums.length < 2) {
    return `<svg class="sparkline-svg tone-${safeTone}" viewBox="0 0 140 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline class="sparkline-path" points="0,14 140,14" />
    </svg>`;
  }

  const w = 140;
  const h = 28;
  const padY = 3;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min;

  const points = nums
    .map((v, idx) => {
      const x = roundCoord((idx / (nums.length - 1)) * w);
      const norm = span > 0 ? (v - min) / span : 0.5;
      const y = roundCoord(h - padY - norm * (h - padY * 2));
      return `${x},${y}`;
    })
    .join(" ");

  return `<svg class="sparkline-svg tone-${safeTone}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <polyline class="sparkline-path" points="${points}" />
  </svg>`;
}

/**
 * Vector plan/fact bullet bar (zero inline styles).
 * Supports either { plan, fact } or { valuePct, normPct }.
 */
export function BulletBar({
  plan = null,
  fact = null,
  normPct = 100,
  valuePct = null,
  tone = "info",
  wide = false,
  label = "",
} = {}) {
  let pct = 0;
  let normMark = 80;

  if (plan !== null && fact !== null && Number(plan) > 0) {
    const p = Number(plan);
    const f = Number(fact);
    const maxScale = Math.max(p, f) * 1.1;
    pct = Math.max(0, Math.min(100, (f / maxScale) * 100));
    normMark = Math.max(4, Math.min(96, (p / maxScale) * 100));
  } else if (valuePct !== null) {
    const v = Math.max(0, Number(valuePct) || 0);
    const norm = Math.max(1, Number(normPct) || 100);
    const maxScale = Math.max(norm * 1.4, v * 1.1, 100);
    pct = Math.max(0, Math.min(100, (v / maxScale) * 100));
    normMark = Math.max(4, Math.min(96, (norm / maxScale) * 100));
  }

  const safeTone = ["ok", "warning", "critical", "accent", "info"].includes(tone) ? tone : "info";
  const fillClass = safeTone === "info" ? "bullet-fill" : `bullet-fill tone-${safeTone}`;
  const svgClass = wide ? "bullet-svg-wide" : "bullet-svg";
  const fillW = roundCoord((pct / 100) * 200);
  const normX = roundCoord((normMark / 100) * 200);

  return `<div class="bullet-wrap">
    <svg class="${svgClass}" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true">
      <rect class="bullet-track" x="0" y="4" width="200" height="8" rx="4" />
      <rect class="${fillClass}" x="0" y="4" width="${fillW}" height="8" rx="4" />
      <line class="bullet-norm" x1="${normX}" y1="1" x2="${normX}" y2="15" />
    </svg>
    ${label ? `<span class="t-caption num">${esc(label)}</span>` : ""}
  </div>`;
}

/**
 * Vector compact horizontal progress bar (credit limit usage, order stage bars).
 */
export function MiniBar({ pct = 0, tone = "accent", fullWidth = false, label = "" } = {}) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const safeTone = ["ok", "warning", "critical", "accent", "info"].includes(tone) ? tone : "accent";
  const svgClass = fullWidth ? "minibar-svg-full" : "minibar-svg";
  const fillW = roundCoord(clamped);

  return `<div class="minibar-wrap">
    <svg class="${svgClass}" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
      <rect class="minibar-track" x="0" y="0" width="100" height="8" rx="4" />
      <rect class="minibar-fill tone-${safeTone}" x="0" y="0" width="${fillW}" height="8" rx="4" />
    </svg>
    ${label ? `<span class="t-caption num">${esc(label)}</span>` : ""}
  </div>`;
}

/**
 * Full-width vector stacked bar with legend (e.g. debt aging buckets).
 * segments: [{ label, value, valueText, pct, tone }]
 */
export function StackedBar(segments = []) {
  if (!Array.isArray(segments) || segments.length === 0) return "";
  const total = segments.reduce((acc, s) => acc + Math.max(0, Number(s.value) || 0), 0);

  let cursor = 0;
  const rects = segments.map((s) => {
    const share =
      typeof s.pct === "number"
        ? Math.max(0, s.pct) / 100
        : total > 0
          ? Math.max(0, Number(s.value) || 0) / total
          : 0;
    const width = roundCoord(share * 1000);
    const x = roundCoord(cursor);
    cursor += width;
    const tone = esc(s.tone || "info");
    return `<rect class="stacked-seg tone-${tone}" x="${x}" y="0" width="${width}" height="12"><title>${esc(s.label)}: ${esc(s.valueText || "")}</title></rect>`;
  });

  const legendItems = segments
    .map((s) => {
      const tone = esc(s.tone || "info");
      const valHtml = s.valueText ? `<span class="t-body-strong num">${esc(s.valueText)}</span>` : "";
      return `<div class="stacked-legend-item">
        <span class="stacked-swatch tone-${tone}" aria-hidden="true"></span>
        <span class="text-secondary">${esc(s.label)}</span>
        ${valHtml}
      </div>`;
    })
    .join("");

  return `<div class="stacked-bar-wrap">
    <svg class="stacked-svg" viewBox="0 0 1000 12" preserveAspectRatio="none" role="img" aria-label="Структура по периодам">
      ${rects.join("")}
    </svg>
    <div class="stacked-legend">${legendItems}</div>
  </div>`;
}

/* ==================== 5. KpiCard ==================== */

export function KpiCard({
  label = "",
  value = "—",
  subText = "",
  deltaText = "",
  deltaTone = "info",
  sparklineData = null,
  sparklineTone = null,
  compact = false,
} = {}) {
  const safeTone = ["ok", "critical", "warning", "info"].includes(deltaTone) ? deltaTone : "info";
  const subHtml = subText ? `<span class="kpi-sub">${esc(subText)}</span>` : "";
  const deltaHtml = deltaText
    ? `<div class="kpi-delta tone-${safeTone}" title="${esc(deltaText)}">${esc(deltaText)}</div>`
    : "";
  const sparkHtml =
    Array.isArray(sparklineData) && sparklineData.length > 0
      ? `<div class="kpi-sparkline">${SparklineSvg(sparklineData, sparklineTone || safeTone)}</div>`
      : "";

  return `<article class="kpi-card${compact ? " is-compact" : ""}">
    <div class="kpi-label" title="${esc(label)}">${esc(label)}</div>
    <div class="kpi-value-row">
      <div class="kpi-value">${esc(value)}</div>
      ${subHtml}
    </div>
    ${deltaHtml}
    ${sparkHtml}
  </article>`;
}

/* ==================== 6. DecisionCard ==================== */

export function DecisionCard(decision = {}) {
  const id = decision.id || "";
  const severity = ["critical", "warning", "info", "ok"].includes(decision.severity)
    ? decision.severity
    : "warning";

  const entityKind = decision.entity_kind || (decision.client_id ? "client" : "order");
  const entityId = decision.entity_id ?? decision.entity_code ?? decision.client_id ?? "";
  const entityLabel = decision.entity_name || decision.client_name || decision.entity_code || "—";

  const secondaryEntity =
    decision.initiator_name && decision.entity_kind === "order"
      ? `<span>· ${esc(decision.initiator_name)}</span>`
      : decision.metric_sub && decision.amount_rub === null
        ? ""
        : "";

  let amountDisplay = "";
  if (decision.amount_text) {
    amountDisplay = decision.amount_text;
  } else if (typeof decision.amount_rub === "number") {
    const formatted = Math.abs(decision.amount_rub) < 1000000
      ? fmtMoneyCompact(decision.amount_rub)
      : fmtMoney(decision.amount_rub);
    amountDisplay = decision.amount_prefix ? `${decision.amount_prefix}${NBSP}${formatted}` : formatted;
  } else if (decision.metric_sub) {
    amountDisplay = decision.metric_sub;
  }

  const metricSubHtml =
    decision.metric_sub && typeof decision.amount_rub === "number"
      ? `<span class="decision-metric-sub">${esc(decision.metric_sub)}</span>`
      : "";

  const contextText =
    decision.context_line ||
    [decision.reason_short, decision.deadline_text].filter(Boolean).join(" · ");

  const approveLabel = decision.approve_label || "Разрешить";
  const rejectLabel = decision.reject_label || "Отказать";

  const actionsHtml = decision.resolution
    ? `<div class="decision-actions">
        ${StatusChip(decision.resolution === "approved" ? "Согласовано" : "Отклонено", decision.resolution === "approved" ? "ok" : "info")}
        <button type="button" class="btn-icon decision-open-btn" data-decision-open="${esc(id)}" aria-label="Подробнее о решении">
          ${icon("chevron-right", { size: 16 })}
        </button>
      </div>`
    : `<div class="decision-actions">
        <button type="button" class="btn btn-sm btn-primary" data-decision-action="approve" data-decision-id="${esc(id)}">${esc(approveLabel)}</button>
        <button type="button" class="btn btn-sm btn-secondary" data-decision-action="reject" data-decision-id="${esc(id)}">${esc(rejectLabel)}</button>
        <button type="button" class="btn-icon decision-open-btn" data-decision-open="${esc(id)}" aria-label="Подробнее о решении">
          ${icon("chevron-right", { size: 16 })}
        </button>
      </div>`;

  return `<article class="decision-card severity-${severity}" data-decision-card="${esc(id)}">
    <div class="decision-card-head">
      <div class="decision-title" title="${esc(decision.title || "")}">${esc(decision.title || "Требует решения")}</div>
      <div class="decision-entity-row">
        ${EntityLink(entityKind, entityId, entityLabel)}
        ${secondaryEntity}
      </div>
    </div>
    <div class="stack-4">
      ${
        amountDisplay
          ? `<div class="decision-amount-row">
              <span class="decision-amount">${esc(amountDisplay)}</span>
              ${metricSubHtml}
            </div>`
          : ""
      }
      <div class="decision-context" title="${esc(contextText)}">${esc(contextText)}</div>
    </div>
    ${actionsHtml}
  </article>`;
}

/* ==================== 7. EmptyState & Skeleton ==================== */

export function EmptyState({
  icon: iconName = "inbox",
  title = "Нет данных",
  description = "",
  actionHtml = "",
} = {}) {
  return `<div class="empty-state">
    <div class="empty-state-icon">${icon(iconName, { size: 22 })}</div>
    <div class="empty-state-title">${esc(title)}</div>
    ${description ? `<div class="empty-state-desc">${esc(description)}</div>` : ""}
    ${actionHtml ? `<div class="mt-8">${actionHtml}</div>` : ""}
  </div>`;
}

export function Skeleton(variant = "card", count = 1) {
  const n = Math.max(1, Number(count) || 1);
  const items = [];
  for (let i = 0; i < n; i += 1) {
    if (variant === "kpi") {
      items.push(`<div class="skeleton-card">
        <div class="skeleton-box skeleton-line-sm"></div>
        <div class="skeleton-box skeleton-line-lg"></div>
        <div class="skeleton-box skeleton-line-sm"></div>
      </div>`);
    } else if (variant === "table") {
      const rows = Array.from({ length: 6 })
        .map(
          () => `<div class="skeleton-table-row">
            <div class="skeleton-box skeleton-line-sm flex-1"></div>
            <div class="skeleton-box skeleton-line-sm"></div>
          </div>`
        )
        .join("");
      items.push(`<div class="card">${rows}</div>`);
    } else if (variant === "text") {
      items.push(`<div class="stack-8">
        <div class="skeleton-box skeleton-line"></div>
        <div class="skeleton-box skeleton-line-sm"></div>
      </div>`);
    } else {
      items.push(`<div class="skeleton-card">
        <div class="skeleton-box skeleton-line-sm"></div>
        <div class="skeleton-box skeleton-line"></div>
        <div class="skeleton-box skeleton-line"></div>
      </div>`);
    }
  }
  return items.join("");
}

/* ==================== 8. DataTable (Section 8.3) ==================== */

const ruCollator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

/**
 * Interactive sortable & paginated data table with sticky header and keyboard support.
 * Returns { update(newRows, newSummaryText), setSort(key, dir), destroy() }.
 */
export function createDataTable(container, config = {}) {
  if (!container) return null;

  const {
    columns = [],
    pageSize = 25,
    defaultSort = null,
    emptyIcon = "inbox",
    emptyText = "Нет данных по выбранным условиям",
    emptyDescription = "",
    footerRow = null,
    rowHref = null,
    onRowClick = null,
    rowClass = null,
    stickyHeader = true,
    compact = false,
    tallRows = false,
  } = config;

  let allRows = Array.isArray(config.rows) ? [...config.rows] : [];
  let summaryText = config.summaryText || "";
  let sortState = defaultSort ? { key: defaultSort.key, dir: defaultSort.dir || "desc" } : null;
  let visibleCount = pageSize;

  function getSortVal(row, col) {
    if (typeof col.sortValue === "function") return col.sortValue(row);
    const key = col.sortKey || col.key;
    return row ? row[key] : null;
  }

  function getSortedRows() {
    if (!sortState) return allRows;
    const col = columns.find((c) => c.key === sortState.key);
    if (!col) return allRows;
    const dirMul = sortState.dir === "asc" ? 1 : -1;

    return [...allRows].sort((a, b) => {
      const va = getSortVal(a, col);
      const vb = getSortVal(b, col);
      const aEmpty = va === null || va === undefined || va === "";
      const bEmpty = vb === null || vb === undefined || vb === "";
      if (aEmpty && bEmpty) return 0;
      if (aEmpty) return 1;
      if (bEmpty) return -1;
      if (typeof va === "number" && typeof vb === "number") {
        return (va - vb) * dirMul;
      }
      return ruCollator.compare(String(va), String(vb)) * dirMul;
    });
  }

  function render() {
    const sorted = getSortedRows();
    const summaryHtml = summaryText
      ? `<div class="table-summary-bar"><span>${esc(summaryText)}</span></div>`
      : "";

    if (sorted.length === 0) {
      container.innerHTML = `<div class="data-table-shell">
        ${summaryHtml}
        ${EmptyState({ icon: emptyIcon, title: emptyText, description: emptyDescription })}
      </div>`;
      return;
    }

    const shown = sorted.slice(0, visibleCount);
    const clickable = typeof onRowClick === "function" || typeof rowHref === "function";

    const theadHtml = columns
      .map((col) => {
        const isRight = col.align === "right";
        const isSortable = col.sortable !== false;
        const isSorted = sortState && sortState.key === col.key;
        const ariaSort = isSorted
          ? sortState.dir === "asc"
            ? "ascending"
            : "descending"
          : "none";
        const thCls = [isRight ? "align-right" : "", col.headerClass || ""].filter(Boolean).join(" ");

        if (!isSortable) {
          return `<th class="${esc(thCls)}">${esc(col.label)}</th>`;
        }
        const sortIconName = isSorted
          ? sortState.dir === "asc"
            ? "arrow-up"
            : "arrow-down"
          : "sort-none";
        return `<th class="${esc(thCls)}" aria-sort="${ariaSort}">
          <button type="button" class="th-sort-btn${isSorted ? " is-sorted" : ""}" data-sort-key="${esc(col.key)}">
            <span>${esc(col.label)}</span>
            <span class="sort-icon">${icon(sortIconName, { size: 14 })}</span>
          </button>
        </th>`;
      })
      .join("");

    const tbodyHtml = shown
      .map((row, idx) => {
        const extraCls = typeof rowClass === "function" ? rowClass(row) || "" : "";
        const trCls = [clickable ? "is-clickable" : "", extraCls].filter(Boolean).join(" ");
        const keyAttr = clickable ? ` tabindex="0" data-row-idx="${idx}"` : "";
        const tds = columns
          .map((col) => {
            const isRight = col.align === "right";
            const tdCls = [isRight ? "align-right num" : "", col.className || ""].filter(Boolean).join(" ");
            const content = typeof col.render === "function" ? col.render(row) : esc(row[col.key] ?? "—");
            return `<td class="${esc(tdCls)}">${content}</td>`;
          })
          .join("");
        return `<tr class="${esc(trCls)}"${keyAttr}>${tds}</tr>`;
      })
      .join("");

    let tfootHtml = "";
    if (footerRow) {
      const cells = columns
        .map((col) => {
          const isRight = col.align === "right";
          const tdCls = [isRight ? "align-right num" : "", col.className || ""].filter(Boolean).join(" ");
          const val = typeof footerRow === "function" ? footerRow(col, sorted) : footerRow[col.key];
          return `<td class="${esc(tdCls)}">${val !== undefined && val !== null ? val : ""}</td>`;
        })
        .join("");
      tfootHtml = `<tfoot><tr>${cells}</tr></tfoot>`;
    }

    const remaining = sorted.length - shown.length;
    const footerBarHtml =
      sorted.length > pageSize
        ? `<div class="table-footer">
            <span class="table-footer-meta">Показано ${esc(fmtInt(shown.length))} из ${esc(fmtInt(sorted.length))}</span>
            ${
              remaining > 0
                ? `<button type="button" class="btn btn-sm btn-secondary" data-table-more="1">Показать ещё ${esc(fmtInt(Math.min(pageSize, remaining)))}</button>`
                : ""
            }
          </div>`
        : "";

    const tableCls = [
      "data-table",
      stickyHeader ? "is-sticky" : "",
      compact ? "is-compact" : "",
      tallRows ? "is-tall" : "",
    ]
      .filter(Boolean)
      .join(" ");

    container.innerHTML = `<div class="data-table-shell">
      ${summaryHtml}
      <div class="table-wrap">
        <table class="${tableCls}">
          <thead><tr>${theadHtml}</tr></thead>
          <tbody>${tbodyHtml}</tbody>
          ${tfootHtml}
        </table>
      </div>
      ${footerBarHtml}
    </div>`;

    container._sortedShown = shown;
  }

  function activateRow(idx) {
    const shown = container._sortedShown || [];
    const row = shown[idx];
    if (!row) return;
    if (typeof onRowClick === "function") {
      onRowClick(row);
    } else if (typeof rowHref === "function") {
      const href = rowHref(row);
      if (href) window.location.hash = href;
    }
  }

  function handleClick(e) {
    const sortBtn = e.target.closest("[data-sort-key]");
    if (sortBtn && container.contains(sortBtn)) {
      const key = sortBtn.getAttribute("data-sort-key");
      if (sortState && sortState.key === key) {
        sortState = { key, dir: sortState.dir === "asc" ? "desc" : "asc" };
      } else {
        const col = columns.find((c) => c.key === key);
        const initialDir = col && col.align === "right" ? "desc" : "asc";
        sortState = { key, dir: initialDir };
      }
      visibleCount = pageSize;
      render();
      return;
    }

    const moreBtn = e.target.closest("[data-table-more]");
    if (moreBtn && container.contains(moreBtn)) {
      visibleCount += pageSize;
      render();
      return;
    }

    // Ignore clicks on nested interactive links/buttons
    if (e.target.closest("a, button, input, select, [data-entity-link]")) {
      return;
    }

    const tr = e.target.closest("tr[data-row-idx]");
    if (tr && container.contains(tr)) {
      activateRow(Number(tr.getAttribute("data-row-idx")));
    }
  }

  function handleKeydown(e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("a, button, input, select")) return;
    const tr = e.target.closest("tr[data-row-idx]");
    if (tr && container.contains(tr)) {
      e.preventDefault();
      activateRow(Number(tr.getAttribute("data-row-idx")));
    }
  }

  container.addEventListener("click", handleClick);
  container.addEventListener("keydown", handleKeydown);
  render();

  return {
    update(newRows, newSummaryText) {
      allRows = Array.isArray(newRows) ? [...newRows] : [];
      if (newSummaryText !== undefined) summaryText = newSummaryText;
      visibleCount = pageSize;
      render();
    },
    setSort(key, dir = "desc") {
      sortState = { key, dir };
      render();
    },
    destroy() {
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keydown", handleKeydown);
    },
  };
}

/* ==================== 9. Stepper (Order Pipeline) ==================== */

export function Stepper(steps = []) {
  if (!Array.isArray(steps) || steps.length === 0) return "";
  const items = steps
    .map((step, idx) => {
      const state = ["done", "current", "pending", "issue"].includes(step.state)
        ? step.state
        : "pending";
      const nodeContent =
        state === "done"
          ? icon("check", { size: 12 })
          : state === "issue"
            ? icon("alert-triangle", { size: 12 })
            : esc(String(idx + 1));

      const dateStr =
        step.dateText ||
        (step.day_offset !== null && step.day_offset !== undefined
          ? fmtRelDate(step.day_offset, step.time || "")
          : "");
      const ownerStr = step.owner ? humanPerson(step.owner) : "";

      return `<div class="stepper-step is-${state}">
        <div class="stepper-track-row">
          <div class="stepper-node" aria-hidden="true">${nodeContent}</div>
          <div class="stepper-line" aria-hidden="true"></div>
        </div>
        <div class="stepper-label">${esc(step.label || "")}</div>
        <div class="stepper-meta">
          ${dateStr ? `<span>${esc(dateStr)}</span>` : "<span>Ожидает</span>"}
          ${ownerStr ? `<span>${esc(ownerStr)}</span>` : ""}
        </div>
      </div>`;
    })
    .join("");

  return `<div class="stepper" role="list" aria-label="Этапы выполнения заказа">${items}</div>`;
}

/* ==================== 10. Tabs & FilterChips ==================== */

export function Tabs({ items = [], activeId = "", attrName = "data-tab", className = "" } = {}) {
  const cls = className ? `tabs ${className}` : "tabs";
  const btns = items
    .map((item) => {
      const isActive = item.id === activeId;
      const countHtml =
        item.count !== null && item.count !== undefined
          ? `<span class="tab-count">${esc(fmtInt(item.count))}</span>`
          : "";
      return `<button type="button" role="tab" aria-selected="${isActive ? "true" : "false"}" class="tab-btn${isActive ? " is-active" : ""}" ${attrName}="${esc(item.id)}">
        <span>${esc(item.label)}</span>
        ${countHtml}
      </button>`;
    })
    .join("");
  return `<div class="${esc(cls)}" role="tablist">${btns}</div>`;
}

export function FilterChips({ items = [], activeId = "", attrName = "data-filter", className = "" } = {}) {
  const cls = className ? `filter-chips ${className}` : "filter-chips";
  const btns = items
    .map((item) => {
      const isActive = item.id === activeId;
      const countHtml =
        item.count !== null && item.count !== undefined
          ? `<span class="filter-chip-count">${esc(fmtInt(item.count))}</span>`
          : "";
      return `<button type="button" aria-pressed="${isActive ? "true" : "false"}" class="filter-chip${isActive ? " is-active" : ""}" ${attrName}="${esc(item.id)}">
        <span>${esc(item.label)}</span>
        ${countHtml}
      </button>`;
    })
    .join("");
  return `<div class="${esc(cls)}">${btns}</div>`;
}

/* ==================== 11. SidePanel (640px) ==================== */

let sidePanelState = {
  backdrop: null,
  panel: null,
  onClose: null,
  prevFocus: null,
  escHandler: null,
};

function ensureSidePanelNodes() {
  if (sidePanelState.backdrop && sidePanelState.panel) return;

  const backdrop = document.createElement("div");
  backdrop.className = "sidepanel-backdrop";
  backdrop.addEventListener("click", () => closeSidePanel());

  const panel = document.createElement("aside");
  panel.className = "sidepanel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Детальная панель");

  document.body.appendChild(backdrop);
  document.body.appendChild(panel);
  sidePanelState.backdrop = backdrop;
  sidePanelState.panel = panel;
}

export function openSidePanel({
  title = "",
  subtitle = "",
  bodyHtml = "",
  headerActionsHtml = "",
  footerHtml = "",
  onMount = null,
  onClose = null,
} = {}) {
  ensureSidePanelNodes();
  sidePanelState.prevFocus = document.activeElement;
  sidePanelState.onClose = typeof onClose === "function" ? onClose : null;

  const { backdrop, panel } = sidePanelState;
  panel.setAttribute("aria-label", title || "Детальная панель");
  panel.innerHTML = `<div class="sidepanel-header">
      <div class="sidepanel-title-wrap">
        <h2 class="sidepanel-title">${esc(title)}</h2>
        ${subtitle ? `<div class="sidepanel-subtitle">${esc(subtitle)}</div>` : ""}
      </div>
      <div class="sidepanel-header-right">
        ${headerActionsHtml || ""}
        <button type="button" class="btn-icon" data-sidepanel-close="1" aria-label="Закрыть панель">
          ${icon("x", { size: 18 })}
        </button>
      </div>
    </div>
    <div class="sidepanel-body">${bodyHtml}</div>
    ${footerHtml ? `<div class="sidepanel-footer">${footerHtml}</div>` : ""}`;

  const closeBtn = panel.querySelector("[data-sidepanel-close]");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => closeSidePanel());
  }

  if (sidePanelState.escHandler) {
    document.removeEventListener("keydown", sidePanelState.escHandler);
  }
  sidePanelState.escHandler = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeSidePanel();
    }
  };
  document.addEventListener("keydown", sidePanelState.escHandler);

  document.body.classList.add("scroll-locked");
  requestAnimationFrame(() => {
    backdrop.classList.add("is-open");
    panel.classList.add("is-open");
    if (closeBtn) closeBtn.focus();
  });

  if (typeof onMount === "function") {
    onMount(panel);
  }
}

export function closeSidePanel() {
  const { backdrop, panel, onClose, prevFocus, escHandler } = sidePanelState;
  if (!panel || !panel.classList.contains("is-open")) return;

  backdrop.classList.remove("is-open");
  panel.classList.remove("is-open");
  document.body.classList.remove("scroll-locked");

  if (escHandler) {
    document.removeEventListener("keydown", escHandler);
    sidePanelState.escHandler = null;
  }

  sidePanelState.onClose = null;
  if (typeof onClose === "function") onClose();
  if (prevFocus && typeof prevFocus.focus === "function") {
    prevFocus.focus();
  }
}

export function isSidePanelOpen() {
  return Boolean(sidePanelState.panel && sidePanelState.panel.classList.contains("is-open"));
}

/* ==================== 12. SearchPalette Shell (Section 7) ==================== */

let searchPaletteState = {
  backdrop: null,
  resultsEl: null,
  inputEl: null,
  prevFocus: null,
  onClose: null,
  onSelect: null,
  selectedIdx: 0,
};

export function openSearchPalette({
  placeholder = "Поиск: клиент, ИНН, заказ, УПД, сумма…",
  initialQuery = "",
  initialHtml = "",
  onInput = null,
  onSelect = null,
  onClose = null,
} = {}) {
  closeSearchPalette();
  searchPaletteState.prevFocus = document.activeElement;
  searchPaletteState.onClose = typeof onClose === "function" ? onClose : null;
  searchPaletteState.onSelect = typeof onSelect === "function" ? onSelect : null;
  searchPaletteState.selectedIdx = 0;

  const backdrop = document.createElement("div");
  backdrop.className = "search-backdrop";
  backdrop.innerHTML = `<div class="search-modal" role="dialog" aria-modal="true" aria-label="Глобальный поиск">
    <div class="search-input-row">
      <span class="search-input-icon">${icon("search", { size: 18 })}</span>
      <input type="text" class="search-input" value="${esc(initialQuery)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" />
      <button type="button" class="btn-icon" data-search-close="1" aria-label="Закрыть поиск">${icon("x", { size: 16 })}</button>
    </div>
    <div class="search-results" role="listbox">${initialHtml}</div>
    <div class="search-footer">
      <span>↑↓ выбор · Enter открыть · Esc закрыть</span>
      <span>ИНН, название, код или сумма</span>
    </div>
  </div>`;

  const inputEl = backdrop.querySelector(".search-input");
  const resultsEl = backdrop.querySelector(".search-results");

  function syncSelection() {
    const items = Array.from(resultsEl.querySelectorAll("[data-search-item]"));
    if (items.length === 0) {
      searchPaletteState.selectedIdx = 0;
      return;
    }
    searchPaletteState.selectedIdx = Math.max(0, Math.min(items.length - 1, searchPaletteState.selectedIdx));
    items.forEach((el, idx) => {
      el.classList.toggle("is-selected", idx === searchPaletteState.selectedIdx);
    });
    const active = items[searchPaletteState.selectedIdx];
    if (active && typeof active.scrollIntoView === "function") {
      active.scrollIntoView({ block: "nearest" });
    }
  }

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop || e.target.closest("[data-search-close]")) {
      closeSearchPalette();
      return;
    }
    const itemEl = e.target.closest("[data-search-item]");
    if (itemEl && searchPaletteState.onSelect) {
      searchPaletteState.onSelect(itemEl);
    }
  });

  inputEl.addEventListener("input", () => {
    searchPaletteState.selectedIdx = 0;
    if (typeof onInput === "function") onInput(inputEl.value);
    syncSelection();
  });

  backdrop.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeSearchPalette();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      searchPaletteState.selectedIdx += 1;
      syncSelection();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      searchPaletteState.selectedIdx -= 1;
      syncSelection();
      return;
    }
    if (e.key === "Enter") {
      const items = Array.from(resultsEl.querySelectorAll("[data-search-item]"));
      const active = items[searchPaletteState.selectedIdx];
      if (active && searchPaletteState.onSelect) {
        e.preventDefault();
        searchPaletteState.onSelect(active);
      }
    }
  });

  document.body.appendChild(backdrop);
  document.body.classList.add("scroll-locked");
  searchPaletteState.backdrop = backdrop;
  searchPaletteState.resultsEl = resultsEl;
  searchPaletteState.inputEl = inputEl;

  syncSelection();
  inputEl.focus();
  return { inputEl, resultsEl };
}

export function updateSearchPaletteResults(html) {
  if (!searchPaletteState.resultsEl) return;
  searchPaletteState.resultsEl.innerHTML = html;
  searchPaletteState.selectedIdx = 0;
  const first = searchPaletteState.resultsEl.querySelector("[data-search-item]");
  if (first) first.classList.add("is-selected");
}

export function closeSearchPalette() {
  const { backdrop, prevFocus, onClose } = searchPaletteState;
  if (!backdrop) return;
  backdrop.remove();
  searchPaletteState.backdrop = null;
  searchPaletteState.resultsEl = null;
  searchPaletteState.inputEl = null;
  if (!isSidePanelOpen()) {
    document.body.classList.remove("scroll-locked");
  }
  if (typeof onClose === "function") onClose();
  if (prevFocus && typeof prevFocus.focus === "function") {
    prevFocus.focus();
  }
}

export function isSearchPaletteOpen() {
  return Boolean(searchPaletteState.backdrop);
}

/* ==================== 13. Toast (5s Undoable) ==================== */

let toastContainer = null;

function ensureToastContainer() {
  if (toastContainer && document.body.contains(toastContainer)) return toastContainer;
  toastContainer = document.createElement("div");
  toastContainer.className = "toast-container";
  toastContainer.setAttribute("role", "status");
  toastContainer.setAttribute("aria-live", "polite");
  document.body.appendChild(toastContainer);
  return toastContainer;
}

export function showToast(message, opts = {}) {
  const {
    undoLabel = "",
    onUndo = null,
    durationMs = 5000,
  } = opts || {};

  const root = ensureToastContainer();
  const toastEl = document.createElement("div");
  toastEl.className = "toast";

  const showUndo = typeof onUndo === "function";
  const undoText = undoLabel || "Отменить";

  toastEl.innerHTML = `<span class="toast-message">${esc(message)}</span>
    ${showUndo ? `<button type="button" class="toast-undo-btn">${esc(undoText)}</button>` : ""}
    <button type="button" class="toast-close-btn" aria-label="Закрыть уведомление">${icon("x", { size: 14 })}</button>`;

  let timer = null;
  let dismissed = false;

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    if (timer) clearTimeout(timer);
    toastEl.remove();
  }

  if (showUndo) {
    const undoBtn = toastEl.querySelector(".toast-undo-btn");
    undoBtn.addEventListener("click", () => {
      dismiss();
      onUndo();
    });
  }

  const closeBtn = toastEl.querySelector(".toast-close-btn");
  closeBtn.addEventListener("click", dismiss);

  root.appendChild(toastEl);
  if (durationMs > 0) {
    timer = setTimeout(dismiss, durationMs);
  }

  return { dismiss };
}

/* ==================== 14. ConfirmDialog ==================== */

export function showConfirmDialog({
  title = "Подтвердите действие",
  message = "",
  confirmLabel = "Подтвердить",
  cancelLabel = "Отмена",
  tone = "primary",
} = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";

    const confirmBtnCls = tone === "danger" || tone === "critical" ? "btn btn-danger" : "btn btn-primary";
    backdrop.innerHTML = `<div class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="fc-confirm-title">
      <h2 class="confirm-title" id="fc-confirm-title">${esc(title)}</h2>
      <p class="confirm-message">${esc(message)}</p>
      <div class="confirm-actions">
        <button type="button" class="btn btn-secondary" data-confirm-cancel="1">${esc(cancelLabel)}</button>
        <button type="button" class="${confirmBtnCls}" data-confirm-ok="1">${esc(confirmLabel)}</button>
      </div>
    </div>`;

    const cancelBtn = backdrop.querySelector("[data-confirm-cancel]");
    const okBtn = backdrop.querySelector("[data-confirm-ok]");

    function finish(result) {
      document.removeEventListener("keydown", onKeydown);
      backdrop.remove();
      if (!isSidePanelOpen() && !isSearchPaletteOpen()) {
        document.body.classList.remove("scroll-locked");
      }
      if (prevFocus && typeof prevFocus.focus === "function") {
        prevFocus.focus();
      }
      resolve(result);
    }

    function onKeydown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
        return;
      }
      if (e.key === "Tab") {
        if (e.shiftKey && document.activeElement === cancelBtn) {
          e.preventDefault();
          okBtn.focus();
        } else if (!e.shiftKey && document.activeElement === okBtn) {
          e.preventDefault();
          cancelBtn.focus();
        }
      }
    }

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) finish(false);
    });
    cancelBtn.addEventListener("click", () => finish(false));
    okBtn.addEventListener("click", () => finish(true));

    document.addEventListener("keydown", onKeydown);
    document.body.classList.add("scroll-locked");
    document.body.appendChild(backdrop);
    okBtn.focus();
  });
}

/* ==================== 15. TechSpoiler Helper ==================== */

export function TechSpoiler({ title = "Технические данные", data = null, isSql = false } = {}) {
  const cls = isSql ? "demo-sql" : "tech-spoiler";
  const text =
    typeof data === "string"
      ? data
      : JSON.stringify(data ?? {}, null, 2);
  return `<details class="${cls}">
    <summary>${esc(title)}</summary>
    <pre>${esc(text)}</pre>
  </details>`;
}
