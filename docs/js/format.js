// FactoryCore v3 Unified Formatting, Date & Humanizer Module (Section 9)
// This is the ONLY file in the frontend permitted to call toFixed or toLocaleString.

export const NBSP = "\u00A0";
export const NNBSP = "\u202F";
export const MINUS = "\u2212";

const WEEKDAYS_FULL = [
  "Воскресенье",
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
];

const WEEKDAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

const MONTHS_GENITIVE = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

const MONTHS_SHORT = [
  "янв",
  "фев",
  "мар",
  "апр",
  "май",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];

const ADMINS = {
  "ADM-1": "Соколова Е.",
  "ADM-2": "Морозова А.",
  "ADM-3": "Волкова Н.",
  "ADM-4": "Кузнецова И.",
};

const ACCOUNTANTS = {
  "ACC-1": "Белова О.",
  "ACC-2": "Орлова Т.",
  "ACC-3": "Захарова М.",
};

const BRIGADES = {
  "BR-1": "Бригада 1 (Алексеев)",
  "BR-2": "Бригада 2 (Дмитриев)",
  "BR-3": "Бригада 3 (Громов)",
  "BR-4": "Бригада 4 (Егоров)",
};

const SKUS = {
  "STR-500-23": "Стрейч-плёнка ПВД первичная",
  "SHR-1200-80": "Термоусадочная плёнка ПВД",
  "LDPE-1500-100": "Рукав ПВД первичный",
  "HDPE-800-18": "Плёнка ПНД фасовочная",
  "TECH-1500-120": "Техплёнка ПВД вторичная",
  "FLEX-600-50": "Плёнка с флексопечатью 6 цв.",
};

const MACHINES = {
  "EXT-01": "Экструдер 1",
  "EXT-02": "Экструдер 2",
  "EXT-03": "Экструдер 3",
  "EXT-04": "Экструдер 4",
  "EXT-05": "Экструдер 5",
  "SLIT-01": "Бобинорезка 1",
  "SLIT-02": "Бобинорезка 2",
  "SLIT-03": "Бобинорезка 3",
  "FLEX-01": "Флексомашина 1",
  "REC-01": "Линия грануляции 1",
};

const STAGES = {
  new: "Новый",
  awaiting_payment: "Ждёт оплаты",
  in_production: "В производстве",
  warehouse: "На складе",
  shipped_today: "Отгружен сегодня",
  shipped: "Отгружен",
  problem: "Проблемный",
  "Новый": "Новый",
  "Ждёт оплаты": "Ждёт оплаты",
  "В производстве": "В производстве",
  "На складе": "На складе",
  "Отгружен сегодня": "Отгружен сегодня",
  "Отгружен": "Отгружен",
  "Проблемный": "Проблемный",
};

const STAGE_TONES = {
  new: "info",
  awaiting_payment: "warning",
  in_production: "info",
  warehouse: "ok",
  shipped_today: "ok",
  shipped: "ok",
  problem: "critical",
  "Новый": "info",
  "Ждёт оплаты": "warning",
  "В производстве": "info",
  "На складе": "ok",
  "Отгружен сегодня": "ok",
  "Отгружен": "ok",
  "Проблемный": "critical",
};

const CHANNELS = {
  whatsapp: "WhatsApp",
  WhatsApp: "WhatsApp",
  telegram: "Telegram",
  Telegram: "Telegram",
  email: "Почта",
  Email: "Почта",
  phone: "Телефон",
  Phone: "Телефон",
  "1c": "1С",
  "1C": "1С",
  portal: "Портал",
};

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function groupIntStr(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
}

function formatUnsignedFixed(absNum, digits) {
  const safeDigits = Math.max(0, Math.min(6, Math.trunc(digits)));
  const raw = absNum.toFixed(safeDigits);
  const parts = raw.split(".");
  const grouped = groupIntStr(parts[0]);
  return parts.length > 1 ? `${grouped},${parts[1]}` : grouped;
}

function signPrefix(num, signed) {
  if (num < 0) return MINUS;
  if (signed && num > 0) return "+";
  return "";
}

/**
 * Russian pluralization: pluralRu(3, "день", "дня", "дней") -> "дня"
 */
export function pluralRu(n, one, few, many) {
  const abs = Math.abs(Math.trunc(Number(n) || 0));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/**
 * Integer with U+202F thousands separator and U+2212 minus.
 */
export function fmtInt(n, opts = {}) {
  const num = toNum(n);
  if (num === null) return "—";
  const rounded = Math.round(num);
  return `${signPrefix(rounded, Boolean(opts.signed))}${groupIntStr(String(Math.abs(rounded)))}`;
}

/**
 * Decimal with Russian comma and U+202F thousands separator.
 */
export function fmtDec(n, digits = 1, opts = {}) {
  const num = toNum(n);
  if (num === null) return "—";
  const roundedCheck = Number(num.toFixed(digits));
  return `${signPrefix(roundedCheck, Boolean(opts.signed))}${formatUnsignedFixed(Math.abs(num), digits)}`;
}

/**
 * Money formatter strictly following Section 9 tiers:
 * < 1M: integer + ₽ (503 720 ₽)
 * 1M..10M: 2 decimals (6,68 млн ₽)
 * 10M..100M: 1 decimal (75,7 млн ₽)
 * 100M..1B: 0 decimals (412 млн ₽)
 * >= 1B: 2 decimals (1,76 млрд ₽)
 */
export function fmtMoney(rub, opts = {}) {
  const num = toNum(rub);
  if (num === null) return "—";
  const signed = Boolean(opts.signed);
  const showCurrency = opts.showCurrency !== false;
  const currency = showCurrency ? `${NBSP}₽` : "";
  const abs = Math.abs(num);
  const sign = signPrefix(num, signed);

  if (opts.forceMillions) {
    const mlns = abs / 1e6;
    const digits = opts.digits !== undefined ? opts.digits : (mlns >= 100 ? 1 : 2);
    return `${sign}${formatUnsignedFixed(mlns, digits)}${NBSP}млн${currency}`;
  }

  if (abs < 999999.5) {
    const rounded = Math.round(abs);
    const s = rounded === 0 ? "" : sign;
    return `${s}${groupIntStr(String(rounded))}${currency}`;
  }
  if (abs < 9995000) {
    return `${sign}${formatUnsignedFixed(abs / 1e6, 2)}${NBSP}млн${currency}`;
  }
  if (abs < 99950000) {
    return `${sign}${formatUnsignedFixed(abs / 1e6, 1)}${NBSP}млн${currency}`;
  }
  if (abs < 999500000) {
    return `${sign}${formatUnsignedFixed(abs / 1e6, 0)}${NBSP}млн${currency}`;
  }
  return `${sign}${formatUnsignedFixed(abs / 1e9, 2)}${NBSP}млрд${currency}`;
}

/**
 * Compact money for deltas and decision cards:
 * < 10k: exact integer rubles
 * 10k..1M: integer thousands ("148 тыс. ₽", "−148 тыс. ₽")
 * >= 1M: delegates to fmtMoney
 */
export function fmtMoneyCompact(rub, opts = {}) {
  const num = toNum(rub);
  if (num === null) return "—";
  const abs = Math.abs(num);
  if (abs >= 999500) {
    return fmtMoney(num, opts);
  }
  const signed = Boolean(opts.signed);
  const showCurrency = opts.showCurrency !== false;
  const currency = showCurrency ? `${NBSP}₽` : "";
  const sign = signPrefix(num, signed);

  if (abs >= 10000) {
    const k = Math.round(abs / 1000);
    return `${sign}${groupIntStr(String(k))}${NBSP}тыс.${currency}`;
  }
  const rounded = Math.round(abs);
  const s = rounded === 0 ? "" : sign;
  return `${s}${groupIntStr(String(rounded))}${currency}`;
}

/**
 * Exact integer rubles with U+202F thousands separator and U+00A0 ₽.
 */
export function fmtMoneyExact(rub, opts = {}) {
  const num = toNum(rub);
  if (num === null) return "—";
  const rounded = Math.round(num);
  const sign = rounded === 0 ? "" : signPrefix(rounded, Boolean(opts.signed));
  const showCurrency = opts.showCurrency !== false;
  return `${sign}${groupIntStr(String(Math.abs(rounded)))}${showCurrency ? `${NBSP}₽` : ""}`;
}

/**
 * Percentage with 1 decimal by default, Russian comma, non-breaking space before %.
 */
export function fmtPct(pct, opts = {}) {
  const num = toNum(pct);
  if (num === null) return "—";
  const digits = opts.digits !== undefined ? opts.digits : 1;
  const check = Number(num.toFixed(digits));
  const sign = check === 0 ? "" : signPrefix(check, Boolean(opts.signed));
  return `${sign}${formatUnsignedFixed(Math.abs(num), digits)}${NBSP}%`;
}

/**
 * Weight from kilograms: < 1000 kg -> "821,6 кг", >= 1000 kg -> "42,6 т".
 */
export function fmtWeight(kg) {
  const num = toNum(kg);
  if (num === null) return "—";
  if (Math.abs(num) < 1000) {
    return `${fmtDec(num, 1)}${NBSP}кг`;
  }
  return `${fmtDec(num / 1000, 1)}${NBSP}т`;
}

/**
 * Weight already in tons -> "42,6 т".
 */
export function fmtTons(tons, digits = 1) {
  const num = toNum(tons);
  if (num === null) return "—";
  return `${fmtDec(num, digits)}${NBSP}т`;
}

/**
 * Hours helper -> "3,5 ч".
 */
export function fmtHours(hours, digits = 1) {
  const num = toNum(hours);
  if (num === null) return "—";
  return `${fmtDec(num, digits)}${NBSP}ч`;
}

/**
 * Semantic delta with directional arrow and tone:
 * fmtDelta(18, "к среднему", { polarity: "higherIsGood" }) -> { text: "▲ 18 % к среднему", tone: "ok", direction: "up" }
 * Supports both { polarity: "higherIsGood" | "lowerIsGood" | "neutral" } and { higherIsGood: true | false }.
 */
export function fmtDelta(pctOrStr, baseLabel = "", opts = {}) {
  const {
    direction: explicitDirection = null,
    polarity = undefined,
    higherIsGood: explicitHigherIsGood = undefined,
    isMoney = false,
    digits = undefined,
  } = opts || {};

  let higherIsGood = true;
  let isNeutral = false;
  if (typeof explicitHigherIsGood === "boolean") {
    higherIsGood = explicitHigherIsGood;
  } else if (polarity === "lowerIsGood" || polarity === "lower" || polarity === "negative") {
    higherIsGood = false;
  } else if (polarity === "neutral" || polarity === "info") {
    isNeutral = true;
  }

  let dir = explicitDirection;
  let valueStr = "";

  if (typeof pctOrStr === "number") {
    if (!Number.isFinite(pctOrStr)) {
      return { text: "—", tone: "info", direction: "flat" };
    }
    if (!dir) {
      dir = pctOrStr > 0.0001 ? "up" : (pctOrStr < -0.0001 ? "down" : "flat");
    }
    const absVal = Math.abs(pctOrStr);
    if (dir === "flat") {
      return {
        text: baseLabel ? `Без изменений ${baseLabel}` : "Без изменений",
        tone: "info",
        direction: "flat",
      };
    }
    if (isMoney) {
      valueStr = fmtMoneyCompact(absVal);
    } else {
      const autoDigits = digits !== undefined ? digits : (Math.abs(absVal - Math.round(absVal)) > 0.05 ? 1 : 0);
      valueStr = `${formatUnsignedFixed(absVal, autoDigits)}${NBSP}%`;
    }
  } else if (typeof pctOrStr === "string" && pctOrStr.trim()) {
    const trimmed = pctOrStr.trim();
    if (!dir) {
      if (trimmed.startsWith("▲") || trimmed.startsWith("+")) dir = "up";
      else if (trimmed.startsWith("▼") || trimmed.startsWith("-") || trimmed.startsWith(MINUS)) dir = "down";
      else dir = "flat";
    }
    valueStr = trimmed.replace(/^[▲▼+\-\u2212]\s*/, "");
  } else {
    return { text: baseLabel || "—", tone: "info", direction: "flat" };
  }

  const arrow = dir === "up" ? "▲" : (dir === "down" ? "▼" : "");
  let tone = "info";
  if (!isNeutral && dir !== "flat") {
    const isGood = (dir === "up" && higherIsGood) || (dir === "down" && !higherIsGood);
    tone = isGood ? "ok" : "critical";
  }

  const prefix = arrow ? `${arrow}${NBSP}` : "";
  const suffix = baseLabel ? ` ${baseLabel}` : "";
  return {
    text: `${prefix}${valueStr}${suffix}`,
    tone,
    direction: dir,
  };
}

/* ==================== DATE & TIME ==================== */

export function getTodayDate() {
  return new Date();
}

export function offsetToDate(dayOffset = 0, baseDate = getTodayDate()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  d.setDate(d.getDate() + Math.trunc(Number(dayOffset) || 0));
  return d;
}

export function fmtTodayHeader(asOfTime = "09:14", baseDate = getTodayDate()) {
  const wd = WEEKDAYS_FULL[baseDate.getDay()];
  const day = baseDate.getDate();
  const mon = MONTHS_GENITIVE[baseDate.getMonth()];
  const datePart = `${wd}, ${day}${NBSP}${mon}`;
  return asOfTime ? `${datePart} · данные на ${asOfTime}` : datePart;
}

export function fmtTopbarDate(baseDate = getTodayDate()) {
  const wd = WEEKDAYS_SHORT[baseDate.getDay()];
  const day = baseDate.getDate();
  const mon = MONTHS_GENITIVE[baseDate.getMonth()];
  return `${wd}, ${day}${NBSP}${mon}`;
}

function fmtCalendarDate(d, baseDate = getTodayDate()) {
  if (d.getFullYear() === baseDate.getFullYear()) {
    return `${d.getDate()}${NBSP}${MONTHS_SHORT[d.getMonth()]}`;
  }
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getFullYear()}`;
}

export function fmtShortChartDate(dayOffset = 0, baseDate = getTodayDate()) {
  const d = offsetToDate(dayOffset, baseDate);
  return `${d.getDate()}${NBSP}${MONTHS_SHORT[d.getMonth()]}`;
}

/**
 * Relative day offset formatter:
 * 0 -> "сегодня, 09:02" (or "сегодня")
 * -1 -> "вчера, 17:40" (or "вчера")
 * same year -> "15 сен"
 * other year -> "15.09.2025"
 */
export function fmtRelDate(dayOffset, timeStr = "", baseDate = getTodayDate()) {
  const offset = toNum(dayOffset);
  if (offset === null) return "—";
  const offInt = Math.trunc(offset);
  const timePart = timeStr ? `, ${timeStr}` : "";
  if (offInt === 0) return `сегодня${timePart}`;
  if (offInt === -1) return `вчера${timePart}`;
  if (offInt === 1) return `завтра${timePart}`;
  return fmtCalendarDate(offsetToDate(offInt, baseDate), baseDate);
}

/**
 * Converts ISO date ("2026-09-15" or "2026-09-15T09:02:00") to Russian date.
 * Never returns YYYY-MM-DD.
 */
export function fmtIsoDate(isoStr, baseDate = getTodayDate()) {
  if (!isoStr) return "—";
  const str = String(isoStr).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (!m) return str;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const time = m[4] || "";
  const d = new Date(year, month, day);
  if (Number.isNaN(d.getTime())) return "—";

  const todayStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const diffDays = Math.round((d.getTime() - todayStart.getTime()) / 86400000);
  if (diffDays === 0) return time ? `сегодня, ${time}` : "сегодня";
  if (diffDays === -1) return time ? `вчера, ${time}` : "вчера";
  return fmtCalendarDate(d, baseDate);
}

/**
 * Due date offset in days relative to today:
 * 0 -> "сегодня", 1 -> "завтра", >1 -> "через N дня/дней", <0 -> "просрочен на N дня/дней"
 */
export function fmtDueDelta(daysOffset) {
  const n = toNum(daysOffset);
  if (n === null) return "—";
  const d = Math.trunc(n);
  if (d === 0) return "сегодня";
  if (d === 1) return "завтра";
  if (d > 1) {
    return `через ${d}${NBSP}${pluralRu(d, "день", "дня", "дней")}`;
  }
  const over = Math.abs(d);
  return `просрочен на ${over}${NBSP}${pluralRu(over, "день", "дня", "дней")}`;
}

export function fmtDaysCount(days) {
  const n = toNum(days);
  if (n === null) return "—";
  const abs = Math.abs(Math.trunc(n));
  return `${abs}${NBSP}${pluralRu(abs, "день", "дня", "дней")}`;
}

/* ==================== HUMANIZERS (Section 9 Dictionary) ==================== */

export function humanAdmin(id) {
  if (!id) return "—";
  const key = String(id).trim();
  return ADMINS[key] || key;
}

export function humanAccountant(id) {
  if (!id) return "—";
  const key = String(id).trim();
  return ACCOUNTANTS[key] || key;
}

export function humanBrigade(id) {
  if (!id) return "—";
  const key = String(id).trim();
  return BRIGADES[key] || key;
}

export function humanSku(code) {
  if (!code) return "—";
  const key = String(code).trim();
  return SKUS[key] || key;
}

export function humanMachine(code) {
  if (!code) return "—";
  const key = String(code).trim();
  return MACHINES[key] || key;
}

export function humanStage(stage) {
  if (!stage) return "—";
  const key = String(stage).trim();
  return STAGES[key] || key;
}

export function stageTone(stage) {
  if (!stage) return "info";
  const key = String(stage).trim();
  return STAGE_TONES[key] || "info";
}

export function humanChannel(channel) {
  if (!channel) return "—";
  const key = String(channel).trim();
  return CHANNELS[key] || key;
}

export function humanPerson(id) {
  if (!id) return "—";
  const key = String(id).trim();
  return ADMINS[key] || ACCOUNTANTS[key] || BRIGADES[key] || key;
}

/* ==================== ESCAPING & SAFE MARKDOWN ==================== */

export function esc(s) {
  if (s === null || s === undefined) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineMarkdown(rawLine) {
  let out = esc(rawLine);
  // Inline backticks -> proportional styled token (zero raw backticks remain)
  out = out.replace(/`([^`]+)`/g, '<span class="md-token">$1</span>');
  // Strong **text** -> weight 600 strong
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong class="md-strong">$1</strong>');
  // Italic *text*
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  // Remove any stray unmatched backticks
  out = out.replace(/`/g, "");
  return out;
}

/**
 * Renders trusted/local Markdown (e.g. failure notes in Presentation mode)
 * safely to structured HTML with zero raw backticks and zero inline styles.
 */
export function renderSafeMarkdown(md) {
  if (!md) return "";
  const lines = String(md).replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(trimmed)) {
      blocks.push('<hr class="md-hr" />');
      i += 1;
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const cls = level === 1 ? "md-h1" : (level === 2 ? "md-h2" : "md-h3");
      const tag = level === 1 ? "h2" : (level === 2 ? "h3" : "h4");
      blocks.push(`<${tag} class="${cls}">${renderInlineMarkdown(hMatch[2])}</${tag}>`);
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const inner = quoteLines.map((l) => `<p class="md-p">${renderInlineMarkdown(l)}</p>`).join("");
      blocks.push(`<blockquote class="md-quote">${inner}</blockquote>`);
      continue;
    }

    // Pipe Table
    if (trimmed.startsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|?$/.test(lines[i + 1].trim())) {
      const parseCells = (rowStr) =>
        rowStr
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseCells(lines[i]);
      const alignSpec = parseCells(lines[i + 1]).map((c) => (c.endsWith(":") && !c.startsWith(":") ? "num" : ""));
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        bodyRows.push(parseCells(lines[i]));
        i += 1;
      }
      const thead = headers
        .map((h, idx) => `<th class="${alignSpec[idx] || ""}">${renderInlineMarkdown(h)}</th>`)
        .join("");
      const tbody = bodyRows
        .map((r) => {
          const tds = r
            .map((c, idx) => `<td class="${alignSpec[idx] || ""}">${renderInlineMarkdown(c)}</td>`)
            .join("");
          return `<tr>${tds}</tr>`;
        })
        .join("");
      blocks.push(`<table class="md-table"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>`);
      continue;
    }

    // Unordered list (* or -)
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMarkdown(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
        i += 1;
      }
      blocks.push(`<ul class="md-list">${items.join("")}</ul>`);
      continue;
    }

    // Ordered list (1. ...)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
        i += 1;
      }
      blocks.push(`<ol class="md-list">${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{1,3}\s/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !lines[i].trim().startsWith("|") &&
      !/^-{3,}$/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push(`<p class="md-p">${renderInlineMarkdown(para.join(" "))}</p>`);
  }

  return `<div class="md-content">${blocks.join("")}</div>`;
}
