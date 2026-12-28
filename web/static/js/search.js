// FactoryCore v3 Global Search Engine & Command Palette (Section 7)
// Indexes all 484 clients (+ aliases/duplicates), orders, UPDs, payments, people, brigades & SKUs.
// Supports RU/EN keyboard layout conversion, ё->е, legal-form stripping, partial words, numeric amounts.

import {
  esc,
  fmtInt,
  fmtMoney,
  fmtMoneyExact,
  fmtPct,
  fmtRelDate,
  fmtIsoDate,
  humanStage,
  humanPerson,
  NBSP,
} from "./format.js";
import {
  getData,
  getCreatedOrders,
  getRecentEntities,
  addRecentEntity,
} from "./data.js";
import {
  openSearchPalette,
  updateSearchPaletteResults,
  closeSearchPalette,
  isSearchPaletteOpen,
  isSidePanelOpen,
  StatusChip,
} from "./components/ui.js";

const EN_TO_RU_MAP = {
  q: "й", w: "ц", e: "у", r: "к", t: "е", y: "н", u: "г", i: "ш", o: "щ", p: "з",
  "[": "х", "]": "ъ", a: "ф", s: "ы", d: "в", f: "а", g: "п", h: "р", j: "о", k: "л",
  l: "д", ";": "ж", "'": "э", z: "я", x: "ч", c: "с", v: "м", b: "и", n: "т", m: "ь",
  ",": "б", ".": "ю", "/": ".", "`": "е",
};

const GROUP_META = [
  { key: "clients", label: "Клиенты" },
  { key: "orders", label: "Заказы" },
  { key: "docs", label: "Документы" },
  { key: "payments", label: "Платежи" },
  { key: "people", label: "Люди" },
];

export function enToRuLayout(str) {
  const low = String(str || "").toLowerCase();
  let out = "";
  for (let i = 0; i < low.length; i += 1) {
    const ch = low[i];
    out += EN_TO_RU_MAP[ch] !== undefined ? EN_TO_RU_MAP[ch] : ch;
  }
  return out;
}

export function normalizeSearchText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'().,–—\-_/]/g, " ")
    .replace(/(^|\s)(ооо|ао|пао|зао|ип|тд|гк)(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractDigits(str) {
  return String(str || "").replace(/[^\d]/g, "");
}

function makeOrderCodeNormalized(code) {
  return String(code || "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]/g, "");
}

export function buildSearchIndex(data, createdOrders = []) {
  const items = [];
  const entities = (data && data.entities) || {};
  const today = (data && data.today) || {};

  const debtorMap = new Map();
  for (const d of (today.debtors && today.debtors.items) || []) {
    debtorMap.set(Number(d.client_id), d);
  }

  // 1. Clients (all 484 + aliases & duplicates)
  for (const c of entities.clients || []) {
    const debtor = debtorMap.get(Number(c.client_id));
    const debt = debtor ? debtor.debt_rub : Number(c.debt_rub || 0);
    const overdue = debtor ? debtor.overdue_rub : Number(c.overdue_rub || 0);
    const aliases = Array.isArray(c.aliases) ? c.aliases : [];
    const extraNames = [c.linked_payer_name, c.duplicate_of_name, ...aliases].filter(Boolean);

    const subParts = [`ИНН ${c.inn}`];
    if (overdue > 0) {
      subParts.push(`просрочка ${fmtMoney(overdue)}`);
    } else if (debt > 0) {
      subParts.push(`долг ${fmtMoney(debt)}`);
    } else {
      subParts.push(`оборот ${fmtMoney(c.annual_revenue_rub)}`);
    }
    if (c.segment) subParts.push(c.segment);

    const titleNorm = normalizeSearchText(c.name);
    const extraNorm = normalizeSearchText(extraNames.join(" "));
    items.push({
      group: "clients",
      kind: "client",
      id: c.client_id,
      title: c.name,
      sub: subParts.join(" · "),
      href: `#/clients/${encodeURIComponent(String(c.client_id))}`,
      badgeText: overdue > 0 ? "Просрочка" : "",
      badgeTone: overdue > 0 ? "critical" : "info",
      titleNorm,
      hayNorm: `${titleNorm} ${extraNorm} ${normalizeSearchText(c.segment || "")}`.trim(),
      codeCompact: String(c.inn || ""),
      digits: [String(c.inn || ""), String(c.kpp || ""), String(Math.round(debt))].filter(Boolean),
      priority: overdue * 10 + debt,
    });
  }

  // 2. Orders (created + pipeline + entities, deduplicated)
  const seenOrders = new Set();
  const allOrders = [
    ...(createdOrders || []),
    ...(today.orders_pipeline || []),
    ...(entities.orders || []),
  ];
  for (const o of allOrders) {
    if (!o || !o.order_code || seenOrders.has(o.order_code)) continue;
    seenOrders.add(o.order_code);
    const amountInt = String(Math.round(Number(o.amount_rub || 0)));
    const stageText = humanStage(o.stage);
    const title = `${o.order_code} · ${o.client_name}`;
    const sub = `${o.sku_name || o.sku_code} · ${fmtMoney(o.amount_rub)} · ${stageText}`;
    const titleNorm = normalizeSearchText(`${o.order_code} ${o.client_name}`);
    items.push({
      group: "orders",
      kind: "order",
      id: o.order_code,
      title,
      sub,
      href: `#/orders/${encodeURIComponent(String(o.order_code))}`,
      badgeText: stageText,
      badgeTone: o.has_issues ? "warning" : "info",
      titleNorm,
      hayNorm: `${titleNorm} ${normalizeSearchText(`${o.sku_name || ""} ${o.sku_code || ""} ${o.admin_name || ""}`)}`.trim(),
      codeCompact: makeOrderCodeNormalized(o.order_code),
      digits: [extractDigits(o.order_code), String(o.order_id || ""), String(o.client_inn || ""), amountInt].filter(Boolean),
      priority: (o.is_pipeline ? 1e9 : 0) + Number(o.amount_rub || 0),
    });
  }

  // 3. Documents (UPDs)
  for (const u of entities.upds || []) {
    const amountWithVat = Number(u.amount_with_vat_rub || 0);
    const amountNoVat = Number(u.amount_no_vat_rub || 0);
    const dateStr =
      u.day_offset !== null && u.day_offset !== undefined
        ? fmtRelDate(u.day_offset, u.time || "")
        : fmtIsoDate(u.ship_date);
    const title = `${u.upd_code} · ${u.client_name}`;
    const sub = `${fmtMoneyExact(amountWithVat)} · ${dateStr} · ${u.status || "Проведён"}`;
    const titleNorm = normalizeSearchText(`${u.upd_code} ${u.client_name}`);
    items.push({
      group: "docs",
      kind: "upd",
      id: u.upd_code,
      title,
      sub,
      href: `#/upd/${encodeURIComponent(String(u.upd_code))}`,
      badgeText: u.status || "",
      badgeTone: u.status === "Оплачен" ? "ok" : (u.issues && u.issues.length ? "warning" : "info"),
      titleNorm,
      hayNorm: `${titleNorm} ${normalizeSearchText(`${u.order_code || ""} ${u.accountant_name || ""}`)}`.trim(),
      codeCompact: makeOrderCodeNormalized(u.upd_code),
      digits: [
        extractDigits(u.upd_code),
        extractDigits(u.order_code),
        String(Math.round(amountWithVat)),
        String(Math.round(amountNoVat)),
      ].filter(Boolean),
    });
  }

  // 4. Payments (today + entities, deduplicated)
  const seenPays = new Set();
  const allPays = [...(today.payments_today || []), ...(entities.payments || [])];
  for (const p of allPays) {
    const pid = Number(p.pay_id);
    if (seenPays.has(pid)) continue;
    seenPays.add(pid);
    const amountNum = Number(p.amount_rub || 0);
    const dateStr =
      p.day_offset !== null && p.day_offset !== undefined
        ? fmtRelDate(p.day_offset, p.time || "")
        : fmtIsoDate(p.pay_date);
    const title = `${fmtMoneyExact(amountNum)} — ${p.payer_name}`;
    const subParts = [
      p.matched_upd_code || "Не разнесён",
      p.payer_inn ? `ИНН ${p.payer_inn}` : "",
      dateStr,
    ].filter(Boolean);
    const titleNorm = normalizeSearchText(`${p.payer_name} ${p.client_name || ""}`);
    items.push({
      group: "payments",
      kind: "payment",
      id: pid,
      title,
      sub: subParts.join(" · "),
      href: `#/payments/${encodeURIComponent(String(pid))}`,
      badgeText: p.status === "matched" ? "Разнесён" : "Требует разноски",
      badgeTone: p.status === "matched" ? "ok" : "warning",
      titleNorm,
      hayNorm: `${titleNorm} ${normalizeSearchText(`${p.matched_upd_code || ""} ${p.purpose || ""}`)}`.trim(),
      codeCompact: String(pid),
      digits: [
        String(Math.round(amountNum)),
        extractDigits(String(amountNum)),
        String(p.payer_inn || ""),
        String(pid),
        extractDigits(p.matched_upd_code),
      ].filter(Boolean),
      priority: (p.day_offset === 0 ? 1e9 : 0) + amountNum,
    });
  }

  // 5. People, Brigades & SKUs
  const people = entities.people || {};
  if (people.director) {
    const d = people.director;
    items.push({
      group: "people",
      kind: "person",
      id: d.id || "DIR",
      title: d.name,
      sub: d.role || "Генеральный директор",
      href: "#/today",
      badgeText: "Директор",
      badgeTone: "info",
      titleNorm: normalizeSearchText(d.name),
      hayNorm: normalizeSearchText(`${d.name} ${d.role || ""} директор`),
      codeCompact: "",
      digits: [],
    });
  }

  for (const adm of people.admins || []) {
    items.push({
      group: "people",
      kind: "person",
      id: adm.id,
      title: adm.name,
      sub: `${adm.role || "Администратор продаж"} · ${fmtInt(adm.orders_cnt)} заказов`,
      href: `#/orders?manager=${encodeURIComponent(adm.id)}`,
      badgeText: "Менеджер",
      badgeTone: "info",
      titleNorm: normalizeSearchText(adm.name),
      hayNorm: normalizeSearchText(`${adm.name} ${adm.id} ${adm.role || ""} менеджер администратор`),
      codeCompact: makeOrderCodeNormalized(adm.id),
      digits: [],
    });
  }

  for (const acc of people.accountants || []) {
    items.push({
      group: "people",
      kind: "person",
      id: acc.id,
      title: acc.name,
      sub: `${acc.role || "Бухгалтер"} · ${fmtInt(acc.upds_cnt)} УПД`,
      href: "#/money?tab=recon",
      badgeText: "Бухгалтерия",
      badgeTone: "info",
      titleNorm: normalizeSearchText(acc.name),
      hayNorm: normalizeSearchText(`${acc.name} ${acc.id} ${acc.role || ""} бухгалтер`),
      codeCompact: makeOrderCodeNormalized(acc.id),
      digits: [],
    });
  }

  for (const br of people.brigades || []) {
    const label = br.display_name || humanPerson(br.id);
    items.push({
      group: "people",
      kind: "brigade",
      id: br.id,
      title: label,
      sub: [br.master_name, br.avg_scrap_pct_year ? `брак ${fmtPct(br.avg_scrap_pct_year)}` : ""].filter(Boolean).join(" · "),
      href: `#/production?focus=${encodeURIComponent(br.id)}`,
      badgeText: br.is_anomaly ? "Внимание" : "Цех",
      badgeTone: br.is_anomaly ? "warning" : "info",
      titleNorm: normalizeSearchText(label),
      hayNorm: normalizeSearchText(`${label} ${br.id} ${br.master_name || ""} бригада цех`),
      codeCompact: makeOrderCodeNormalized(br.id),
      digits: [],
    });
  }

  if (people.managers) {
    for (const [mKey, mgr] of Object.entries(people.managers)) {
      const targetHref =
        mKey === "rop"
          ? "#/reports?role=sales"
          : mKey === "production_head"
            ? "#/production"
            : "#/production?tab=warehouse";
      items.push({
        group: "people",
        kind: "person",
        id: mgr.id,
        title: mgr.name,
        sub: mgr.role,
        href: targetHref,
        badgeText: "Руководитель",
        badgeTone: "info",
        titleNorm: normalizeSearchText(mgr.name),
        hayNorm: normalizeSearchText(`${mgr.name} ${mgr.role}`),
        codeCompact: "",
        digits: [],
      });
    }
  }

  for (const sku of entities.skus || []) {
    items.push({
      group: "people",
      kind: "sku",
      id: sku.sku_code,
      title: sku.name,
      sub: `${sku.short_name || sku.category} · прайс ${fmtMoneyExact(sku.list_price_rub_kg)}/кг`,
      href: `#/orders?sku=${encodeURIComponent(sku.sku_code)}`,
      badgeText: "Номенклатура",
      badgeTone: "info",
      titleNorm: normalizeSearchText(sku.name),
      hayNorm: normalizeSearchText(`${sku.name} ${sku.short_name || ""} ${sku.sku_code} ${sku.category || ""}`),
      codeCompact: makeOrderCodeNormalized(sku.sku_code),
      digits: [String(sku.width_mm || ""), String(sku.micron || "")].filter(Boolean),
    });
  }

  return items;
}

function scoreCandidate(item, variants, digitQuery, compactQuery) {
  let best = 0;

  // 1. Numeric / INN / exact amount / code digits match
  if (digitQuery.length >= 3) {
    for (const d of item.digits) {
      if (d === digitQuery) {
        best = Math.max(best, 120);
      } else if (d.startsWith(digitQuery)) {
        best = Math.max(best, 95);
      } else if (d.includes(digitQuery)) {
        best = Math.max(best, 75);
      }
    }
  }

  // 2. Compact code match (e.g. ЗК-26-04210 or УПД-26-03498)
  if (compactQuery.length >= 3 && item.codeCompact) {
    if (item.codeCompact === compactQuery) {
      best = Math.max(best, 115);
    } else if (item.codeCompact.includes(compactQuery)) {
      best = Math.max(best, 90);
    }
  }

  // 3. Textual multi-token partial matching across original & layout-converted variants
  for (const variant of variants) {
    if (!variant) continue;
    const tokens = variant.split(" ").filter(Boolean);
    if (tokens.length === 0) continue;

    const allInHay = tokens.every((tok) => item.hayNorm.includes(tok));
    if (!allInHay) continue;

    if (item.titleNorm === variant) {
      best = Math.max(best, 110);
    } else if (item.titleNorm.startsWith(variant)) {
      best = Math.max(best, 92);
    } else if (tokens.every((tok) => item.titleNorm.includes(tok))) {
      const startsAny = item.titleNorm.split(" ").some((w) => w.startsWith(tokens[0]));
      best = Math.max(best, startsAny ? 80 : 68);
    } else {
      best = Math.max(best, 48);
    }
  }

  return best;
}

export function querySearchIndex(index, rawQuery) {
  const trimmed = String(rawQuery || "").trim();
  if (!trimmed) {
    return { query: "", normalizedVariants: [], groups: [], total: 0 };
  }

  const normOrig = normalizeSearchText(trimmed);
  const ruConverted = enToRuLayout(trimmed);
  const normRu = normalizeSearchText(ruConverted);
  const variants = [];
  if (normOrig) variants.push(normOrig);
  if (normRu && normRu !== normOrig) variants.push(normRu);

  const digitQuery = extractDigits(trimmed);
  const compactQuery = makeOrderCodeNormalized(trimmed);
  const compactRu = makeOrderCodeNormalized(ruConverted);

  const buckets = new Map();
  for (const g of GROUP_META) buckets.set(g.key, []);

  for (const item of index) {
    let score = scoreCandidate(item, variants, digitQuery, compactQuery);
    if (score === 0 && compactRu !== compactQuery) {
      score = scoreCandidate(item, [], "", compactRu);
    }
    if (score > 0) {
      buckets.get(item.group).push({ item, score });
    }
  }

  const groups = [];
  let total = 0;
  for (const g of GROUP_META) {
    const hits = buckets.get(g.key);
    if (hits.length > 0) {
      hits.sort(
        (a, b) =>
          b.score - a.score ||
          (b.item.priority || 0) - (a.item.priority || 0) ||
          a.item.title.localeCompare(b.item.title, "ru")
      );
      total += hits.length;
      groups.push({
        key: g.key,
        label: g.label,
        items: hits.map((h) => h.item),
      });
    }
  }

  return {
    query: trimmed,
    normalizedVariants: variants,
    digitQuery,
    groups,
    total,
  };
}

function highlightText(rawText, variants, digitQuery) {
  const text = String(rawText || "");
  if (!text) return "";

  const lowerYo = text.toLowerCase().replace(/ё/g, "е");

  // Highlight numeric match ignoring spaces (e.g. "503720" inside "503 720 ₽")
  if (digitQuery && digitQuery.length >= 3) {
    let stripped = "";
    const idxMap = [];
    for (let i = 0; i < text.length; i += 1) {
      if (/\d/.test(text[i])) {
        stripped += text[i];
        idxMap.push(i);
      }
    }
    const pos = stripped.indexOf(digitQuery);
    if (pos !== -1) {
      const startOrig = idxMap[pos];
      const endOrig = idxMap[pos + digitQuery.length - 1] + 1;
      return `${esc(text.slice(0, startOrig))}<mark class="search-match">${esc(text.slice(startOrig, endOrig))}</mark>${esc(text.slice(endOrig))}`;
    }
  }

  // Highlight longest matching token from variants
  const tokens = [];
  for (const v of variants || []) {
    for (const t of v.split(" ")) {
      if (t.length >= 2) tokens.push(t);
    }
  }
  tokens.sort((a, b) => b.length - a.length);

  for (const tok of tokens) {
    const pos = lowerYo.indexOf(tok);
    if (pos !== -1) {
      const end = pos + tok.length;
      return `${esc(text.slice(0, pos))}<mark class="search-match">${esc(text.slice(pos, end))}</mark>${esc(text.slice(end))}`;
    }
  }

  return esc(text);
}

/* ==================== SEARCH CONTROLLER ==================== */

let cachedIndex = null;
let cachedCreatedCount = -1;
let expandedGroups = new Set();
let lastQuery = "";
let globalKeyHandler = null;
let navigateFn = null;

function ensureIndex() {
  const created = getCreatedOrders();
  if (!cachedIndex || cachedCreatedCount !== created.length) {
    cachedIndex = buildSearchIndex(getData(), created);
    cachedCreatedCount = created.length;
  }
  return cachedIndex;
}

export function invalidateSearchIndex() {
  cachedIndex = null;
  cachedCreatedCount = -1;
}

function renderRecentHtml() {
  const recent = getRecentEntities();
  if (recent.length === 0) {
    return `<div class="search-group">
      <div class="search-group-head"><span>Быстрый поиск по базе</span></div>
      <div class="p-16 stack-8">
        <div class="t-body text-secondary">Начните вводить название клиента, ИНН, номер заказа, УПД, фамилию сотрудника или сумму платежа.</div>
        <div class="t-caption">Примеры: «СибСнаб», «5902082400», «503720», «ЗК-26-04210», «УПД-26-03498»</div>
      </div>
    </div>`;
  }

  const rows = recent
    .map(
      (r) => `<button type="button" class="search-item" role="option" data-search-item="1" data-href="${esc(r.href)}" data-kind="${esc(r.kind)}" data-id="${esc(String(r.id))}" data-label="${esc(r.label)}" data-sub="${esc(r.sub || "")}">
        <span class="search-item-body">
          <span class="search-item-title">${esc(r.label)}</span>
          ${r.sub ? `<span class="search-item-sub">${esc(r.sub)}</span>` : ""}
        </span>
      </button>`
    )
    .join("");

  return `<div class="search-group">
    <div class="search-group-head"><span>Недавние</span></div>
    ${rows}
  </div>`;
}

function renderResultsHtml(res) {
  if (!res.query) return renderRecentHtml();

  if (res.groups.length === 0) {
    return `<div class="p-24 text-center stack-8">
      <div class="t-body-strong">Ничего не найдено по запросу «${esc(res.query)}»</div>
      <div class="t-caption">Проверьте ИНН, часть названия компании, номер заказа или сумму без пробелов.</div>
    </div>`;
  }

  return res.groups
    .map((group) => {
      const isExpanded = expandedGroups.has(group.key);
      const limit = isExpanded ? group.items.length : 5;
      const shown = group.items.slice(0, limit);
      const moreBtn =
        !isExpanded && group.items.length > 5
          ? `<button type="button" class="search-more-btn" data-search-expand-group="${esc(group.key)}">Показать все ${esc(fmtInt(group.items.length))}</button>`
          : "";

      const rows = shown
        .map((item) => {
          const titleHtml = highlightText(item.title, res.normalizedVariants, res.digitQuery);
          const subHtml = highlightText(item.sub, res.normalizedVariants, res.digitQuery);
          const badgeHtml = item.badgeText ? StatusChip(item.badgeText, item.badgeTone || "info") : "";
          return `<button type="button" class="search-item" role="option" data-search-item="1" data-href="${esc(item.href)}" data-kind="${esc(item.kind)}" data-id="${esc(String(item.id))}" data-label="${esc(item.title)}" data-sub="${esc(item.sub)}">
            <span class="search-item-body">
              <span class="search-item-title">${titleHtml}</span>
              <span class="search-item-sub">${subHtml}</span>
            </span>
            ${badgeHtml}
          </button>`;
        })
        .join("");

      return `<div class="search-group">
        <div class="search-group-head">
          <span>${esc(group.label)}${NBSP}·${NBSP}${esc(fmtInt(group.items.length))}</span>
          ${moreBtn}
        </div>
        ${rows}
      </div>`;
    })
    .join("");
}

export function openGlobalSearch(initialQuery = "") {
  const index = ensureIndex();
  expandedGroups = new Set();
  lastQuery = String(initialQuery || "");

  const initialHtml = lastQuery ? renderResultsHtml(querySearchIndex(index, lastQuery)) : renderRecentHtml();

  const { resultsEl } = openSearchPalette({
    placeholder: "Поиск: клиент, ИНН, заказ, УПД, сумма…",
    initialQuery: lastQuery,
    initialHtml,
    onInput(value) {
      lastQuery = value;
      expandedGroups = new Set();
      const res = querySearchIndex(index, value);
      updateSearchPaletteResults(renderResultsHtml(res));
    },
    onSelect(itemEl) {
      const href = itemEl.getAttribute("data-href");
      const kind = itemEl.getAttribute("data-kind") || "entity";
      const id = itemEl.getAttribute("data-id") || "";
      const label = itemEl.getAttribute("data-label") || "";
      const sub = itemEl.getAttribute("data-sub") || "";
      if (label && href) {
        addRecentEntity({ kind, id, label, sub, href });
      }
      closeSearchPalette();
      if (href) {
        if (typeof navigateFn === "function") {
          navigateFn(href);
        } else {
          window.location.hash = href;
        }
      }
    },
  });

  if (resultsEl) {
    resultsEl.addEventListener("click", (e) => {
      const moreBtn = e.target.closest("[data-search-expand-group]");
      if (!moreBtn) return;
      e.preventDefault();
      e.stopPropagation();
      const groupKey = moreBtn.getAttribute("data-search-expand-group");
      expandedGroups.add(groupKey);
      const res = querySearchIndex(index, lastQuery);
      updateSearchPaletteResults(renderResultsHtml(res));
    });
  }
}

export function initGlobalSearch({ navigate, isEnabled } = {}) {
  navigateFn = typeof navigate === "function" ? navigate : null;

  if (globalKeyHandler) {
    document.removeEventListener("keydown", globalKeyHandler);
  }

  globalKeyHandler = (e) => {
    if (typeof isEnabled === "function" && !isEnabled()) return;

    const keyLower = String(e.key || "").toLowerCase();
    // Ctrl+K or Cmd+K (also works on Russian layout when e.code === "KeyK")
    if ((e.ctrlKey || e.metaKey) && (keyLower === "k" || e.code === "KeyK")) {
      e.preventDefault();
      if (isSearchPaletteOpen()) {
        closeSearchPalette();
      } else {
        openGlobalSearch();
      }
      return;
    }

    // "/" outside inputs
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const active = document.activeElement;
      const tag = active ? active.tagName.toLowerCase() : "";
      const isEditable =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(active && active.isContentEditable);
      if (!isEditable && !isSearchPaletteOpen() && !isSidePanelOpen()) {
        e.preventDefault();
        openGlobalSearch();
      }
    }
  };

  document.addEventListener("keydown", globalKeyHandler);
}
