// FactoryCore v3 Unified Data Layer, State Persistence & Entity Bundles
// Dual-mode: FastAPI (/api/*) or Static GitHub Pages (./data/*.json).
// All numeric and date formatting delegates strictly to ./format.js.

import {
  fmtInt,
  fmtMoney,
  fmtPct,
  fmtIsoDate,
  humanAdmin,
  humanAccountant,
  humanBrigade,
  humanSku,
} from "./format.js";

export const ROLES = [
  {
    id: "director",
    title: "Генеральный директор",
    person: "Ершов А. П.",
    fullName: "Ершов Андрей Павлович",
    firstMiddle: "Андрей Павлович",
    initials: "АЕ",
    startRoute: "#/today",
  },
  {
    id: "admin",
    title: "Администратор",
    person: "Соколова Е.",
    fullName: "Соколова Елена",
    firstMiddle: "Елена",
    initials: "ЕС",
    startRoute: "#/intake",
  },
  {
    id: "accountant",
    title: "Бухгалтер",
    person: "Белова О.",
    fullName: "Белова Ольга",
    firstMiddle: "Ольга",
    initials: "ОБ",
    startRoute: "#/recon",
  },
  {
    id: "sales",
    title: "Руководитель отдела продаж",
    person: "Морозова А.",
    fullName: "Морозова Анна",
    firstMiddle: "Анна",
    initials: "АМ",
    startRoute: "#/reports?role=sales",
  },
  {
    id: "production",
    title: "Начальник производства",
    person: "Алексеев С.",
    fullName: "Алексеев Сергей",
    firstMiddle: "Сергей",
    initials: "СА",
    startRoute: "#/reports?role=production",
  },
  {
    id: "warehouse",
    title: "Начальник склада",
    person: "Фролов Д.",
    fullName: "Фролов Дмитрий",
    firstMiddle: "Дмитрий",
    initials: "ДФ",
    startRoute: "#/reports?role=warehouse",
  },
];

const LS_SESSION = "fc_session";
const LS_DECISIONS = "fc_decisions_v3";
const LS_CONFIRMED_PAYS = "fc_confirmed_pays_v3";
const LS_MERGED_CLIENTS = "fc_merged_clients_v3";
const LS_INTAKE_ACTIONS = "fc_intake_actions_v3";
const LS_CREATED_ORDERS = "fc_created_orders_v3";
const LS_RECENT_ENTITIES = "fc_recent_entities_v3";
const LS_TG_CFG = "fc_tg_cfg_v3";

const store = {
  loaded: false,
  staticMode: false,
  today: null,
  entities: null,
  overview: null,
  profiles: null,
  aiKb: null,
  forensic: null,
  tgServerConfig: null,
  maps: {
    clientById: new Map(),
    debtorByClientId: new Map(),
    pipelineById: new Map(),
    pipelineByCode: new Map(),
    orderById: new Map(),
    orderByCode: new Map(),
    updById: new Map(),
    updByCode: new Map(),
    payById: new Map(),
    skuByCode: new Map(),
  },
};

let loadPromise = null;

function hasStorage() {
  try {
    return typeof localStorage !== "undefined" && localStorage !== null;
  } catch (_) {
    return false;
  }
}

function readLs(key, fallback) {
  if (!hasStorage()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function writeLs(key, value) {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {
    // Ignore storage quota errors in restricted environments
  }
}

function removeLs(key) {
  if (!hasStorage()) return;
  try {
    localStorage.removeItem(key);
  } catch (_) {
    // Ignore
  }
}

function round1(n) {
  return Math.round(Number(n || 0) * 10) / 10;
}

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function isStaticOrigin() {
  if (typeof document !== "undefined" && typeof document.querySelector === "function") {
    const meta = document.querySelector('meta[name="fc-mode"]');
    if (meta && meta.getAttribute("content") === "static") return true;
  }
  if (typeof location === "undefined") return true;
  return location.hostname.endsWith("github.io") || location.protocol === "file:";
}

async function fetchJson(url, opts = undefined) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} for ${url}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function rebuildMaps() {
  const m = store.maps;
  m.clientById.clear();
  m.debtorByClientId.clear();
  m.pipelineById.clear();
  m.pipelineByCode.clear();
  m.orderById.clear();
  m.orderByCode.clear();
  m.updById.clear();
  m.updByCode.clear();
  m.payById.clear();
  m.skuByCode.clear();

  const debtors = (store.today && store.today.debtors && store.today.debtors.items) || [];
  for (const d of debtors) {
    m.debtorByClientId.set(Number(d.client_id), d);
  }

  const clients = (store.entities && store.entities.clients) || [];
  for (const c of clients) {
    const cid = Number(c.client_id);
    const debtor = m.debtorByClientId.get(cid);
    const enriched = debtor
      ? {
          ...c,
          debt_rub: debtor.debt_rub,
          overdue_rub: debtor.overdue_rub,
          max_overdue_days: debtor.max_overdue_days,
          limit_usage_pct: debtor.limit_usage_pct,
          last_payment_day_offset: debtor.last_payment_day_offset,
          last_payment_amount_rub: debtor.last_payment_amount_rub,
          unpaid_upds_cnt: debtor.unpaid_upds_cnt,
          is_prepay_only: debtor.is_prepay_only,
        }
      : {
          ...c,
          limit_usage_pct:
            c.credit_limit_rub > 0 ? round1((Number(c.debt_rub || 0) / c.credit_limit_rub) * 100) : 0,
        };
    m.clientById.set(cid, enriched);
  }

  const pipeline = (store.today && store.today.orders_pipeline) || [];
  for (const o of pipeline) {
    m.pipelineById.set(Number(o.order_id), o);
    if (o.order_code) m.pipelineByCode.set(String(o.order_code).toUpperCase(), o);
  }

  const entOrders = (store.entities && store.entities.orders) || [];
  for (const o of entOrders) {
    const merged = m.pipelineById.get(Number(o.order_id)) || o;
    m.orderById.set(Number(o.order_id), merged);
    if (o.order_code) m.orderByCode.set(String(o.order_code).toUpperCase(), merged);
  }
  for (const o of pipeline) {
    if (!m.orderById.has(Number(o.order_id))) {
      m.orderById.set(Number(o.order_id), o);
    }
    if (o.order_code && !m.orderByCode.has(String(o.order_code).toUpperCase())) {
      m.orderByCode.set(String(o.order_code).toUpperCase(), o);
    }
  }

  const upds = (store.entities && store.entities.upds) || [];
  for (const u of upds) {
    m.updById.set(Number(u.upd_id), u);
    if (u.upd_code) m.updByCode.set(String(u.upd_code).toUpperCase(), u);
  }

  const entPays = (store.entities && store.entities.payments) || [];
  for (const p of entPays) {
    m.payById.set(Number(p.pay_id), p);
  }
  const todayPays = (store.today && store.today.payments_today) || [];
  for (const p of todayPays) {
    m.payById.set(Number(p.pay_id), p);
  }

  const skus =
    (store.entities && store.entities.skus) ||
    (store.profiles && store.profiles.active && store.profiles.active.skus) ||
    [];
  for (const s of skus) {
    m.skuByCode.set(String(s.sku_code), s);
  }
}

export async function loadAllData() {
  if (store.loaded) return getData();
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    let useStatic = isStaticOrigin();

    if (!useStatic) {
      try {
        const today = await fetchJson("/api/today");
        const [entities, overview, profiles] = await Promise.all([
          fetchJson("/api/entities"),
          fetchJson("/api/overview"),
          fetchJson("/api/profiles"),
        ]);
        store.staticMode = false;
        store.today = today;
        store.entities = entities;
        store.overview = overview;
        store.profiles = profiles;
        store.aiKb = null;
        store.forensic = { order: {}, upd: {}, payment: {} };
        store.tgServerConfig = (overview && overview.telegram) || null;
        if (overview && Array.isArray(overview.confirmed_payments) && overview.confirmed_payments.length > 0) {
          const existing = new Set(readLs(LS_CONFIRMED_PAYS, []).map(Number));
          for (const pid of overview.confirmed_payments) existing.add(Number(pid));
          writeLs(LS_CONFIRMED_PAYS, [...existing]);
        }
        rebuildMaps();
        store.loaded = true;
        return getData();
      } catch (_) {
        useStatic = true;
      }
    }

    const [today, entities, overview, profiles, aiKb, forensic] = await Promise.all([
      fetchJson("./data/today.json?v=3"),
      fetchJson("./data/entities.json?v=3"),
      fetchJson("./data/overview.json?v=3"),
      fetchJson("./data/profiles.json?v=3"),
      fetchJson("./data/ai_knowledge.json?v=3"),
      fetchJson("./data/forensic_records.json?v=3"),
    ]);

    store.staticMode = true;
    store.today = today;
    store.entities = entities;
    store.overview = overview;
    store.profiles = profiles;
    store.aiKb = aiKb;
    store.forensic = forensic;
    store.tgServerConfig = (overview && overview.telegram) || null;
    rebuildMaps();
    store.loaded = true;
    return getData();
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

export function getData() {
  return {
    loaded: store.loaded,
    staticMode: store.staticMode,
    today: store.today,
    entities: store.entities,
    overview: store.overview,
    profiles: store.profiles,
    aiKb: store.aiKb,
    forensic: store.forensic,
  };
}

/* ==================== SESSION ==================== */

export function getRoleById(roleId) {
  return ROLES.find((r) => r.id === roleId) || ROLES[0];
}

export function getSession() {
  const saved = readLs(LS_SESSION, null);
  if (!saved || !saved.roleId) return null;
  const role = getRoleById(saved.roleId);
  return {
    ...role,
    roleId: role.id,
    email: saved.email || "",
    loggedInAt: saved.loggedInAt || 0,
  };
}

export function setSession(roleId, email = "") {
  const role = getRoleById(roleId);
  const payload = {
    roleId: role.id,
    email: String(email || "").trim(),
    person: role.person,
    fullName: role.fullName,
    title: role.title,
    loggedInAt: Date.now(),
  };
  writeLs(LS_SESSION, payload);
  return {
    ...role,
    ...payload,
  };
}

export function clearSession() {
  removeLs(LS_SESSION);
}

/* ==================== DECISIONS STATE ==================== */

function readDecisionsMap() {
  return readLs(LS_DECISIONS, {});
}

export function getDecisionState(id) {
  const map = readDecisionsMap();
  const item = map[String(id)];
  return item ? item.action : null;
}

export function resolveDecision(id, action) {
  const safeAction =
    action === "rejected" || action === "reject" ? "rejected" : "approved";
  const map = readDecisionsMap();
  map[String(id)] = { action: safeAction, at: Date.now() };
  writeLs(LS_DECISIONS, map);
  return safeAction;
}

export function undoDecision(id) {
  const map = readDecisionsMap();
  delete map[String(id)];
  writeLs(LS_DECISIONS, map);
}

export function getAllDecisionsWithState() {
  const list = (store.today && store.today.decisions) || [];
  const map = readDecisionsMap();
  return list.map((d) => {
    const state = map[String(d.id)];
    return {
      ...d,
      resolution: state ? state.action : null,
      resolved_at: state ? state.at : null,
    };
  });
}

export function getPendingDecisions() {
  return getAllDecisionsWithState().filter((d) => !d.resolution);
}

export function getResolvedDecisionsToday() {
  return getAllDecisionsWithState().filter((d) => Boolean(d.resolution));
}

/* ==================== PAYMENTS CONFIRMATION ==================== */

export function isPaymentConfirmed(payId) {
  const id = Number(payId);
  const arr = readLs(LS_CONFIRMED_PAYS, []);
  return arr.some((x) => Number(x) === id);
}

export function confirmPayment(payId) {
  const id = Number(payId);
  const set = new Set(readLs(LS_CONFIRMED_PAYS, []).map(Number));
  set.add(id);
  writeLs(LS_CONFIRMED_PAYS, [...set]);
  if (!store.staticMode && Number.isFinite(id)) {
    fetch(`/api/accounting/confirm-payment/${id}`, { method: "POST" }).catch(() => {});
  }
  return true;
}

export function confirmPaymentsBulk(payIds = []) {
  const set = new Set(readLs(LS_CONFIRMED_PAYS, []).map(Number));
  const ids = payIds.map(Number).filter((n) => Number.isFinite(n));
  for (const id of ids) {
    set.add(id);
    if (!store.staticMode) {
      fetch(`/api/accounting/confirm-payment/${id}`, { method: "POST" }).catch(() => {});
    }
  }
  writeLs(LS_CONFIRMED_PAYS, [...set]);
  return ids.length;
}

/* ==================== CLIENT MERGE STATE ==================== */

export function isClientMerged(clientId) {
  const id = Number(clientId);
  const arr = readLs(LS_MERGED_CLIENTS, []);
  return arr.some((x) => Number(x) === id);
}

export function mergeClient(clientId) {
  const id = Number(clientId);
  const set = new Set(readLs(LS_MERGED_CLIENTS, []).map(Number));
  set.add(id);
  writeLs(LS_MERGED_CLIENTS, [...set]);
  return true;
}

/* ==================== INTAKE & CREATED ORDERS ==================== */

export function getIntakeAction(msgId) {
  const map = readLs(LS_INTAKE_ACTIONS, {});
  return map[String(msgId)] || null;
}

export function setIntakeAction(msgId, actionObj) {
  const map = readLs(LS_INTAKE_ACTIONS, {});
  map[String(msgId)] = { ...(actionObj || {}), at: Date.now() };
  writeLs(LS_INTAKE_ACTIONS, map);
  return map[String(msgId)];
}

export function getCreatedOrders() {
  const arr = readLs(LS_CREATED_ORDERS, []);
  return Array.isArray(arr) ? arr : [];
}

export function addCreatedOrder(orderObj = {}) {
  const existing = getCreatedOrders();
  const nextId = Number(orderObj.order_id) || 4300 + existing.length + 1;
  const padded = String(nextId).padStart(5, "0");
  const code = orderObj.order_code || `ЗК-26-${padded}`;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const createdTime = orderObj.created_time || `${hh}:${mm}`;
  const adminId = orderObj.admin_id || "ADM-1";
  const adminName = orderObj.admin_name || humanAdmin(adminId);
  const skuCode = orderObj.sku_code || "STR-500-23";
  const skuName = orderObj.sku_name || humanSku(skuCode);
  const widthMm = orderObj.width_mm ?? null;
  const micron = orderObj.micron ?? null;
  const coreMm = orderObj.core_mm ?? 76;
  const specShort =
    orderObj.spec_short ||
    [widthMm ? `${widthMm} мм` : "", micron ? `${micron} мкм` : "", `втулка ${coreMm}`]
      .filter(Boolean)
      .join(" · ");

  const normalized = {
    order_id: nextId,
    order_code: code,
    client_id: orderObj.client_id ? Number(orderObj.client_id) : null,
    client_name: orderObj.client_name || "Не указан",
    client_inn: orderObj.client_inn || "",
    stage: orderObj.stage || "new",
    sku_code: skuCode,
    sku_name: skuName,
    spec_short: specShort,
    width_mm: widthMm,
    micron,
    core_mm: coreMm,
    corona_required: Boolean(orderObj.corona_required),
    qty_kg: Number(orderObj.qty_kg || 0),
    qty_rolls: Number(orderObj.qty_rolls || 0),
    unit_price_rub_kg: Number(orderObj.unit_price_rub_kg || 0),
    list_price_rub_kg: Number(orderObj.list_price_rub_kg || orderObj.unit_price_rub_kg || 0),
    discount_pct: Number(orderObj.discount_pct || 0),
    amount_rub: Number(orderObj.amount_rub || 0),
    margin_pct: Number(orderObj.margin_pct || 22),
    admin_id: adminId,
    admin_name: adminName,
    created_day_offset: 0,
    created_time: createdTime,
    due_day_offset: orderObj.due_day_offset !== undefined ? Number(orderObj.due_day_offset) : 3,
    channel: orderObj.channel || "WhatsApp",
    payment_type: orderObj.payment_type || "Отсрочка (Безнал)",
    issues: Array.isArray(orderObj.issues) ? orderObj.issues : [],
    has_issues: Array.isArray(orderObj.issues) && orderObj.issues.length > 0,
    intake_text: orderObj.intake_text || "",
    linked_upd_codes: [],
    linked_upd_ids: [],
    linked_payment_ids: [],
    stepper: orderObj.stepper || [
      { key: "intake", label: "Заявка", state: "done", day_offset: 0, time: createdTime, owner: adminName },
      { key: "payment", label: "Оплата", state: "current", day_offset: null, time: null, owner: "Орлова Т." },
      { key: "production", label: "Производство", state: "pending", day_offset: null, time: null, owner: "Бригада 1 (Алексеев)" },
      { key: "warehouse", label: "Склад", state: "pending", day_offset: null, time: null, owner: "Участок отгрузки" },
      { key: "shipment", label: "Отгрузка", state: "pending", day_offset: null, time: null, owner: "Логистика" },
    ],
    history: orderObj.history || [
      { day_offset: 0, time: createdTime, actor: adminName, text: "Заказ создан из входящей заявки" },
    ],
    is_pipeline: true,
    is_created_today: true,
  };

  const filtered = existing.filter((o) => o.order_code !== normalized.order_code);
  filtered.unshift(normalized);
  writeLs(LS_CREATED_ORDERS, filtered);
  return normalized;
}

/* ==================== RECENT ENTITIES ==================== */

export function addRecentEntity({ kind, id, label, sub = "", href = "" } = {}) {
  if (!kind || id === undefined || id === null || !label) return;
  const key = `${kind}:${id}`;
  const current = readLs(LS_RECENT_ENTITIES, []);
  const next = [
    { kind, id, label, sub, href, at: Date.now() },
    ...current.filter((item) => `${item.kind}:${item.id}` !== key),
  ].slice(0, 5);
  writeLs(LS_RECENT_ENTITIES, next);
}

export function getRecentEntities() {
  const list = readLs(LS_RECENT_ENTITIES, []);
  return Array.isArray(list) ? list.slice(0, 5) : [];
}

/* ==================== RESET DEMO DAY ==================== */

export function resetDemoDay() {
  removeLs(LS_DECISIONS);
  removeLs(LS_CONFIRMED_PAYS);
  removeLs(LS_MERGED_CLIENTS);
  removeLs(LS_INTAKE_ACTIONS);
  removeLs(LS_CREATED_ORDERS);
}

/* ==================== ENTITY RESOLVERS & BUNDLES ==================== */

export function getClientById(clientId) {
  if (clientId === null || clientId === undefined || clientId === "") return null;
  const cid = Number(clientId);
  return store.maps.clientById.get(cid) || null;
}

export function getClientBundle(clientId) {
  const client = getClientById(clientId);
  if (!client) return null;
  const cid = Number(client.client_id);

  // Deduplicated orders (created -> pipeline -> entities)
  const orderMap = new Map();
  for (const o of getCreatedOrders()) {
    if (Number(o.client_id) === cid) orderMap.set(o.order_code, o);
  }
  const pipeline = (store.today && store.today.orders_pipeline) || [];
  for (const o of pipeline) {
    if (Number(o.client_id) === cid && !orderMap.has(o.order_code)) {
      orderMap.set(o.order_code, o);
    }
  }
  const entOrders = (store.entities && store.entities.orders) || [];
  for (const o of entOrders) {
    if (Number(o.client_id) === cid && !orderMap.has(o.order_code)) {
      orderMap.set(o.order_code, o);
    }
  }
  const orders = [...orderMap.values()].sort((a, b) => {
    if (Boolean(a.is_pipeline) !== Boolean(b.is_pipeline)) return a.is_pipeline ? -1 : 1;
    return Number(b.order_id || 0) - Number(a.order_id || 0);
  });

  // UPDs
  const entUpds = (store.entities && store.entities.upds) || [];
  const upds = entUpds
    .filter((u) => Number(u.client_id) === cid)
    .sort((a, b) => Number(b.upd_id || 0) - Number(a.upd_id || 0));

  // Payments (today + entities, deduplicated)
  const payMap = new Map();
  const todayPays = (store.today && store.today.payments_today) || [];
  for (const p of todayPays) {
    if (Number(p.client_id) === cid) payMap.set(Number(p.pay_id), p);
  }
  const entPays = (store.entities && store.entities.payments) || [];
  for (const p of entPays) {
    if (Number(p.client_id) === cid && !payMap.has(Number(p.pay_id))) {
      payMap.set(Number(p.pay_id), p);
    }
  }
  const payments = [...payMap.values()].sort((a, b) => Number(b.pay_id || 0) - Number(a.pay_id || 0));

  // Claims
  const entClaims = (store.entities && store.entities.claims) || [];
  const claims = entClaims.filter((c) => Number(c.client_id) === cid);

  // Intake messages
  const intakeToday = (store.today && store.today.intake_today) || [];
  const intake_messages = intakeToday.filter((m) => Number(m.client_id) === cid);

  // Duplicates
  const allClients = (store.entities && store.entities.clients) || [];
  const dupSet = new Map();
  if (client.duplicate_of_id) {
    const canon = getClientById(client.duplicate_of_id);
    if (canon) dupSet.set(canon.client_id, canon);
  }
  for (const other of allClients) {
    if (Number(other.duplicate_of_id) === cid && Number(other.client_id) !== cid) {
      dupSet.set(other.client_id, getClientById(other.client_id) || other);
    }
  }
  const duplicates = [...dupSet.values()];

  return {
    client,
    orders,
    upds,
    payments,
    claims,
    intake_messages,
    duplicates,
  };
}

function normalizeForensicOrder(recBundle) {
  if (!recBundle || !recBundle.record) return null;
  const r = recBundle.record;
  const client = recBundle.client || getClientById(r.client_id);
  const listPrice = Number(r.list_price_rub_kg || r.unit_price_rub_kg || 0);
  const unitPrice = Number(r.unit_price_rub_kg || 0);
  const discPct = listPrice > 0 ? round1(((listPrice - unitPrice) / listPrice) * 100) : 0;
  const qtyKg = Number(r.planned_kg || 0);
  const amountRub = round2(qtyKg * unitPrice);
  return {
    order_id: Number(r.order_id),
    order_code: r.order_code,
    order_date: r.order_date,
    promised_ship_date: r.promised_ship_date,
    client_id: Number(r.client_id),
    client_name: client ? client.name : `Клиент #${r.client_id}`,
    client_inn: client ? client.inn : "",
    stage: r.status === "Отгружен" ? "shipped" : "in_production",
    sku_code: r.sku_code,
    sku_name: humanSku(r.sku_code),
    spec_short: [r.width_mm ? `${r.width_mm} мм` : "", r.micron ? `${r.micron} мкм` : "", `втулка ${r.core_mm || 76}`]
      .filter(Boolean)
      .join(" · "),
    width_mm: r.width_mm,
    micron: r.micron,
    core_mm: r.core_mm || 76,
    corona_required: Boolean(r.corona_required),
    qty_kg: qtyKg,
    qty_rolls: Number(r.planned_rolls || 0),
    unit_price_rub_kg: unitPrice,
    list_price_rub_kg: listPrice,
    discount_pct: discPct,
    amount_rub: amountRub,
    margin_pct: r.resin_cost_rub_kg && unitPrice > 0 ? round1(((unitPrice - r.resin_cost_rub_kg) / unitPrice) * 100) : 20,
    admin_id: r.admin_id,
    admin_name: humanAdmin(r.admin_id),
    channel: r.channel || "1С-Портал",
    payment_type: r.payment_type || "Отсрочка (Безнал)",
    issues: [],
    has_issues: false,
    is_pipeline: false,
    _forensic: recBundle,
  };
}

function buildDefaultStepper(order, upds) {
  if (Array.isArray(order.stepper) && order.stepper.length > 0) {
    return order.stepper;
  }
  const ownerAdmin = order.admin_name || humanAdmin(order.admin_id);
  const firstUpd = upds && upds[0];
  const accOwner = firstUpd ? firstUpd.accountant_name || humanAccountant(firstUpd.accountant_id) : "Белова О.";
  const stageOrder = ["new", "awaiting_payment", "in_production", "warehouse", "shipped_today", "shipped"];
  const idx = stageOrder.indexOf(order.stage);
  const isShipped = order.stage === "shipped" || order.stage === "shipped_today";

  const stepState = (stepIdx) => {
    if (isShipped) return "done";
    if (idx < 0) return stepIdx === 0 ? "current" : "pending";
    if (stepIdx < idx) return "done";
    if (stepIdx === idx) return "current";
    return "pending";
  };

  const warehouseOwner =
    firstUpd && firstUpd.warehouse_clerk
      ? String(firstUpd.warehouse_clerk).replace(/^WH-\d+\s+/i, "")
      : "Участок отгрузки";

  return [
    {
      key: "intake",
      label: "Заявка",
      state: stepState(0),
      day_offset: order.created_day_offset ?? null,
      time: order.created_time || "",
      dateText: order.created_day_offset === undefined && order.order_date ? fmtIsoDate(order.order_date) : "",
      owner: ownerAdmin,
    },
    {
      key: "payment",
      label: "Оплата",
      state: stepState(1),
      day_offset: firstUpd && firstUpd.day_offset !== undefined ? firstUpd.day_offset : null,
      dateText: firstUpd && firstUpd.paid_date ? fmtIsoDate(firstUpd.paid_date) : "",
      owner: accOwner,
    },
    {
      key: "production",
      label: "Производство",
      state: stepState(2),
      day_offset: null,
      dateText: isShipped && (order.ship_date || order.promised_ship_date) ? fmtIsoDate(order.ship_date || order.promised_ship_date) : "",
      owner: humanBrigade("BR-1"),
    },
    {
      key: "warehouse",
      label: "Склад",
      state: stepState(3),
      day_offset: null,
      dateText: firstUpd && firstUpd.ship_date ? fmtIsoDate(firstUpd.ship_date) : "",
      owner: warehouseOwner,
    },
    {
      key: "shipment",
      label: "Отгрузка",
      state: stepState(4),
      day_offset: order.stage === "shipped_today" ? 0 : null,
      dateText: order.ship_date ? fmtIsoDate(order.ship_date) : firstUpd && firstUpd.ship_date ? fmtIsoDate(firstUpd.ship_date) : "",
      owner: "Логистика",
    },
  ];
}

function buildDefaultHistory(order, upds, payments, intakeMsgs) {
  if (Array.isArray(order.history) && order.history.length > 0) {
    return order.history;
  }
  const items = [];
  items.push({
    day_offset: order.created_day_offset ?? null,
    time: order.created_time || "",
    date_iso: order.order_date || null,
    actor: order.admin_name || humanAdmin(order.admin_id),
    text: `Заказ ${order.order_code} оформлен (${order.channel || "1С"})`,
  });
  for (const m of intakeMsgs || []) {
    items.push({
      day_offset: m.day_offset ?? 0,
      time: m.time || "",
      date_iso: m.date_iso || null,
      actor: m.sender_name || order.client_name,
      text: `Получено сообщение из канала ${m.channel || "WhatsApp"}`,
    });
  }
  for (const u of upds || []) {
    items.push({
      day_offset: u.day_offset ?? null,
      time: u.time || "",
      date_iso: u.ship_date || null,
      actor: u.accountant_name || humanAccountant(u.accountant_id),
      text: `Оформлен документ ${u.upd_code} на ${fmtMoney(u.amount_with_vat_rub)}`,
    });
  }
  for (const p of payments || []) {
    items.push({
      day_offset: p.day_offset ?? null,
      time: p.time || "",
      date_iso: p.pay_date || null,
      actor: p.payer_name || order.client_name,
      text: `Поступил платёж ${fmtMoney(p.amount_rub)}`,
    });
  }
  return items;
}

export function getOrderBundle(idOrCode) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === "") return null;
  const raw = decodeURIComponent(String(idOrCode)).trim();
  const upper = raw.toUpperCase();
  const asNum = Number(raw);

  // 1. Created orders
  let order = getCreatedOrders().find(
    (o) => String(o.order_code || "").toUpperCase() === upper || (Number.isFinite(asNum) && Number(o.order_id) === asNum)
  );
  // 2. Pipeline
  if (!order) {
    order = store.maps.pipelineByCode.get(upper) || (Number.isFinite(asNum) ? store.maps.pipelineById.get(asNum) : null);
  }
  // 3. Entities orders
  if (!order) {
    order = store.maps.orderByCode.get(upper) || (Number.isFinite(asNum) ? store.maps.orderById.get(asNum) : null);
  }
  // 4. Forensic fallback
  let forensicOrder = null;
  if (!order && store.forensic && store.forensic.order) {
    if (Number.isFinite(asNum) && store.forensic.order[String(asNum)]) {
      forensicOrder = store.forensic.order[String(asNum)];
    } else {
      forensicOrder = Object.values(store.forensic.order).find(
        (entry) => entry && entry.record && String(entry.record.order_code || "").toUpperCase() === upper
      );
    }
    if (forensicOrder) {
      order = normalizeForensicOrder(forensicOrder);
    }
  }
  if (!order) return null;

  const client = getClientById(order.client_id) || (forensicOrder && forensicOrder.client) || null;

  // Linked UPDs
  const updMap = new Map();
  const entUpds = (store.entities && store.entities.upds) || [];
  for (const u of entUpds) {
    if (
      Number(u.order_id) === Number(order.order_id) ||
      (order.order_code && u.order_code === order.order_code) ||
      (Array.isArray(order.linked_upd_ids) && order.linked_upd_ids.includes(Number(u.upd_id)))
    ) {
      updMap.set(Number(u.upd_id), u);
    }
  }
  if (forensicOrder && Array.isArray(forensicOrder.shipments)) {
    for (const s of forensicOrder.shipments) {
      if (!updMap.has(Number(s.upd_id))) {
        updMap.set(Number(s.upd_id), {
          ...s,
          order_id: order.order_id,
          order_code: order.order_code,
          client_id: order.client_id,
          client_name: order.client_name,
          status: Number(s.paid_rub || 0) >= Number(s.amount_with_vat_rub || 0) - 1 ? "Оплачен" : "Не оплачен",
        });
      }
    }
  }
  const upds = [...updMap.values()];

  // Linked Payments
  const payMap = new Map();
  const updIds = new Set(upds.map((u) => Number(u.upd_id)));
  const linkedPayIds = new Set((order.linked_payment_ids || []).map(Number));
  for (const p of store.maps.payById.values()) {
    if (linkedPayIds.has(Number(p.pay_id)) || (p.matched_upd_id && updIds.has(Number(p.matched_upd_id)))) {
      payMap.set(Number(p.pay_id), p);
    }
  }
  const payments = [...payMap.values()];

  // Intake messages
  const intakeToday = (store.today && store.today.intake_today) || [];
  let intake_messages = intakeToday.filter((m) => m.linked_order_code === order.order_code);
  if (intake_messages.length === 0 && forensicOrder && Array.isArray(forensicOrder.intake_messages)) {
    intake_messages = forensicOrder.intake_messages.map((m) => ({
      msg_id: m.msg_id,
      channel: m.channel,
      sender_name: order.client_name,
      raw_text: m.raw_text,
      date_iso: m.received_at,
    }));
  }
  if (intake_messages.length === 0 && order.intake_text) {
    intake_messages = [
      {
        msg_id: order.order_id,
        channel: order.channel || "WhatsApp",
        sender_name: order.client_name,
        raw_text: order.intake_text,
        day_offset: order.created_day_offset ?? 0,
        time: order.created_time || "",
      },
    ];
  }

  const stepper = buildDefaultStepper(order, upds);
  const history = buildDefaultHistory(order, upds, payments, intake_messages);

  return {
    order,
    client,
    upds,
    payments,
    intake_messages,
    stepper,
    history,
  };
}

function normalizeForensicUpd(entry) {
  if (!entry || !entry.record) return null;
  const r = entry.record;
  const client = entry.client || getClientById(r.client_id);
  const order = entry.order || null;
  const diffKg = round1(Number(r.actual_weighed_kg || 0) - Number(r.invoiced_kg || 0));
  return {
    upd_id: Number(r.upd_id),
    upd_code: r.upd_code,
    ship_date: r.ship_date,
    order_id: Number(r.order_id),
    order_code: order ? order.order_code : `ЗК-26-${String(r.order_id).padStart(5, "0")}`,
    client_id: Number(r.client_id),
    client_name: client ? client.name : `Клиент #${r.client_id}`,
    accountant_id: r.accountant_id,
    accountant_name: humanAccountant(r.accountant_id),
    warehouse_clerk: r.warehouse_clerk || "",
    doc_channel: r.doc_channel || "",
    planned_kg: Number(r.planned_kg || 0),
    actual_weighed_kg: Number(r.actual_weighed_kg || 0),
    invoiced_kg: Number(r.invoiced_kg || 0),
    weight_diff_kg: diffKg,
    weight_diff_pct: r.invoiced_kg > 0 ? round1((diffKg / r.invoiced_kg) * 100) : 0,
    unbilled_rub: diffKg > 0 ? round2(diffKg * Number(r.unit_price_rub_kg || 0)) : 0,
    unit_price_rub_kg: Number(r.unit_price_rub_kg || 0),
    vat_rate: Number(r.vat_rate || 0),
    expected_vat_rate: client && String(client.tax_regime || "").includes("0%") ? 0 : 0.22,
    vat_issue: "",
    doc_reissued: Boolean(r.doc_reissued),
    doc_delay_days: Number(r.doc_delay_days || 0),
    amount_no_vat_rub: Number(r.amount_no_vat_rub || 0),
    amount_with_vat_rub: Number(r.amount_with_vat_rub || 0),
    payment_due_date: r.payment_due_date,
    paid_rub: Number(r.paid_rub || 0),
    paid_date: r.paid_date,
    written_off_bad_debt: Boolean(r.written_off_bad_debt),
    client_debt_at_ship_rub: Number(r.client_debt_at_ship_rub || 0),
    client_overdue_days_at_ship: Number(r.client_overdue_days_at_ship || 0),
    status: r.written_off_bad_debt
      ? "Безнадёжный долг"
      : Number(r.paid_rub || 0) >= Number(r.amount_with_vat_rub || 0) - 1
        ? "Оплачен"
        : "Не оплачен",
    issues: [],
    issue_types: [],
    linked_payment_ids: [],
    linked_claim_ids: [],
  };
}

export function getUpdBundle(idOrCode) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === "") return null;
  const raw = decodeURIComponent(String(idOrCode)).trim();
  const upper = raw.toUpperCase();
  const asNum = Number(raw);

  let upd = store.maps.updByCode.get(upper) || (Number.isFinite(asNum) ? store.maps.updById.get(asNum) : null);
  let forensicEntry = null;
  if (!upd && store.forensic && store.forensic.upd) {
    if (Number.isFinite(asNum) && store.forensic.upd[String(asNum)]) {
      forensicEntry = store.forensic.upd[String(asNum)];
    } else {
      forensicEntry = Object.values(store.forensic.upd).find(
        (e) => e && e.record && String(e.record.upd_code || "").toUpperCase() === upper
      );
    }
    if (forensicEntry) {
      upd = normalizeForensicUpd(forensicEntry);
    }
  }
  if (!upd) return null;

  const client = getClientById(upd.client_id) || (forensicEntry && forensicEntry.client) || null;
  const order =
    store.maps.orderById.get(Number(upd.order_id)) ||
    (upd.order_code ? store.maps.orderByCode.get(String(upd.order_code).toUpperCase()) : null) ||
    (forensicEntry && forensicEntry.order ? normalizeForensicOrder({ record: forensicEntry.order, client }) : null);

  const payMap = new Map();
  const linkedIds = new Set((upd.linked_payment_ids || []).map(Number));
  for (const p of store.maps.payById.values()) {
    if (
      Number(p.matched_upd_id) === Number(upd.upd_id) ||
      (upd.upd_code && p.matched_upd_code === upd.upd_code) ||
      linkedIds.has(Number(p.pay_id))
    ) {
      payMap.set(Number(p.pay_id), p);
    }
  }
  if (forensicEntry && Array.isArray(forensicEntry.payments)) {
    for (const p of forensicEntry.payments) {
      if (!payMap.has(Number(p.pay_id))) {
        payMap.set(Number(p.pay_id), {
          ...p,
          purpose: p.purpose || p.purpose_text || "",
          status: p.matched_upd_id ? "matched" : "unmatched",
        });
      }
    }
  }
  const payments = [...payMap.values()];

  const entClaims = (store.entities && store.entities.claims) || [];
  const claimMap = new Map();
  for (const c of entClaims) {
    if (Number(c.upd_id) === Number(upd.upd_id) || (upd.upd_code && c.upd_code === upd.upd_code)) {
      claimMap.set(Number(c.claim_id), c);
    }
  }
  if (forensicEntry && Array.isArray(forensicEntry.claims)) {
    for (const c of forensicEntry.claims) {
      if (!claimMap.has(Number(c.claim_id))) claimMap.set(Number(c.claim_id), c);
    }
  }
  const claims = [...claimMap.values()];

  return { upd, client, order, payments, claims };
}

export function getPaymentBundle(payId) {
  if (payId === null || payId === undefined || payId === "") return null;
  const cleaned = decodeURIComponent(String(payId)).trim().replace(/^#/, "");
  const pid = Number(cleaned);
  if (!Number.isFinite(pid)) return null;

  let payment = store.maps.payById.get(pid) || null;
  let forensicEntry = null;
  if (!payment && store.forensic && store.forensic.payment && store.forensic.payment[String(pid)]) {
    forensicEntry = store.forensic.payment[String(pid)];
    const r = forensicEntry.record;
    payment = {
      pay_id: Number(r.pay_id),
      pay_date: r.pay_date,
      payer_name: r.payer_name,
      payer_inn: r.payer_inn,
      client_id: r.client_id,
      client_name: forensicEntry.client ? forensicEntry.client.name : r.payer_name,
      amount_rub: Number(r.amount_rub || 0),
      purpose: r.purpose_text || r.purpose || "",
      matched_upd_id: r.matched_upd_id,
      matched_upd_code: r.matched_upd_id ? `УПД-26-${String(r.matched_upd_id).padStart(5, "0")}` : null,
      payment_channel: r.payment_channel || "Банк-Клиент",
      accountant_id: r.accountant_id || "ACC-1",
      status: r.matched_upd_id ? "matched" : "unmatched",
      confidence_pct: r.matched_upd_id ? 98 : 0,
      match_reason_ru: r.matched_upd_id ? "Совпадение реквизитов и суммы" : "Требуется ручная проверка",
      is_third_party: false,
    };
  }
  if (!payment) return null;

  const confirmed = isPaymentConfirmed(pid);
  const enrichedPay = {
    ...payment,
    confirmed,
    status: confirmed ? "matched" : payment.status,
  };

  const client =
    (payment.client_id ? getClientById(payment.client_id) : null) ||
    (forensicEntry && forensicEntry.client) ||
    null;

  let upd = null;
  if (payment.matched_upd_id) {
    upd = store.maps.updById.get(Number(payment.matched_upd_id)) || null;
  }
  if (!upd && payment.matched_upd_code) {
    upd = store.maps.updByCode.get(String(payment.matched_upd_code).toUpperCase()) || null;
  }

  return { payment: enrichedPay, client, upd };
}

/* ==================== INTAKE PARSER ==================== */

function normRuBasic(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'().,–—\-_/]/g, " ")
    .replace(/(^|\s)(ооо|ао|пао|зао|тд|гк|ип|торговый|дом)(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function localParseIntake(rawText) {
  const txt = String(rawText || "").trim();
  const low = txt.toLowerCase().replace(/ё/g, "е");
  const warnings = [];
  const blockers = [];

  const skus =
    (store.profiles && store.profiles.active && store.profiles.active.skus) ||
    (store.entities && store.entities.skus) ||
    [];
  const skuMap = Object.fromEntries(skus.map((s) => [s.sku_code, s]));

  let detectedSku = null;
  const hasNoPrint = /без\s+печат/.test(low);
  const isFlexo = !hasNoPrint && /флексо|печат[а-яё]*\s*\d*\s*цв|\d\s*цв(?:ет|\.)|логотип|с\s+печатью/.test(low);
  if (isFlexo) {
    detectedSku = "FLEX-600-50";
  } else {
    const skuMatchers = [
      ["STR-500-23", ["стрейч", "stretch", "паллет"]],
      ["SHR-1200-80", ["термоусад", "термо"]],
      ["TECH-1500-120", ["техплен", "вторич", "технич"]],
      ["HDPE-800-18", ["пнд", "фасов"]],
      ["LDPE-1500-100", ["рукав", "пвд"]],
    ];
    for (const [code, kws] of skuMatchers) {
      if (kws.some((k) => low.includes(k))) {
        detectedSku = code;
        break;
      }
    }
  }
  if (!detectedSku) {
    blockers.push("Не определён тип плёнки — уточните материал у клиента");
  }

  let coreMm = 76;
  let lowNoCore = low;
  const mCore = low.match(/(?:втулк[а-яё]*|шпул[а-яё]*|гильз[а-яё]*|ø|d\s*=)\s*(?:ø|d\s*=)?\s*(\d{2,3})(?:\s*мм)?/);
  if (mCore) {
    coreMm = Number(mCore[1]);
    lowNoCore = `${low.slice(0, mCore.index)} ${low.slice(mCore.index + mCore[0].length)}`;
  }

  const mW = lowNoCore.match(/(\d{3,4})\s*мм/);
  const mMkm = lowNoCore.match(/(\d{1,3})\s*мкм/);
  const mKg = lowNoCore.match(/(\d{1,3}(?:\s\d{3})+|\d+(?:[.,]\d+)?)\s*(кг|тн(?![а-яё])|тонн[а-яё]*|т(?![а-яё]))/);
  const mRolls = lowNoCore.match(/(\d+)\s*(?:рул|шт)/);
  const mMeters = lowNoCore.match(/(\d{1,3}(?:\s\d{3})+|\d+)\s*м(?:\s|$|[.,;])/);

  const widthMm = mW ? Number(mW[1]) : null;
  const micron = mMkm ? Number(mMkm[1]) : null;
  let qtyKg = null;
  if (mKg) {
    const v = Number(mKg[1].replace(/\s/g, "").replace(",", "."));
    qtyKg = mKg[2].startsWith("т") ? round1(v * 1000) : round1(v);
  }
  const qtyRolls = mRolls ? Number(mRolls[1]) : null;
  const qtyMeters = mMeters ? Number(mMeters[1].replace(/\s/g, "")) : null;

  if (/как в прошлый раз|потолще|потоньше|примерно|на глаз|пару паллет/.test(low)) {
    blockers.push("Размытая формулировка объёма или параметров — требуется точное ТЗ");
  }

  const skuCfg = detectedSku ? skuMap[detectedSku] : null;
  if (widthMm === null) {
    blockers.push("Не указана ширина рулона (мм)");
  } else if (skuCfg && Array.isArray(skuCfg.valid_widths_mm) && !skuCfg.valid_widths_mm.includes(widthMm)) {
    blockers.push(`Ширина ${widthMm} мм не входит в матрицу (${skuCfg.valid_widths_mm.join(", ")} мм)`);
  }

  if (micron === null) {
    blockers.push("Не указана толщина плёнки (мкм)");
  } else if (micron < 8 || micron > 250) {
    blockers.push(`Толщина ${micron} мкм вне допусков цеха (8–250 мкм)`);
  }

  const validCores = (skuCfg && skuCfg.valid_cores_mm) || [76];
  if (skuCfg && !validCores.includes(coreMm)) {
    blockers.push(`Недопустимая втулка ${coreMm} мм (допустимо: ${validCores.join(" / ")} мм)`);
  }

  if (detectedSku === "FLEX-600-50") {
    if (/без\s+корон/.test(low)) {
      blockers.push("Флексопечать без коронации невозможна — краска не закрепится на плёнке");
    } else if (!/корон|активац|дин/.test(low)) {
      warnings.push("Для флексопечати автоматически добавлена обязательная коронация ≥ 38 дин/см");
    }
  }

  if (qtyKg === null && qtyRolls === null && qtyMeters === null) {
    blockers.push("Не указан объём заказа (кг, метры или рулоны)");
  } else if (qtyKg === null && qtyRolls && skuCfg) {
    qtyKg = round1(qtyRolls * Number(skuCfg.std_roll_net_kg || 20));
  } else if (qtyKg === null && qtyMeters && widthMm && micron && skuCfg) {
    const density = Number(skuCfg.density || 0.92);
    qtyKg = round1((qtyMeters * (widthMm / 1000) * micron * density) / 1000);
  }

  let payType = "Предоплата (Безнал)";
  if (/(^|[^а-яё])безнал/.test(low)) {
    payType = low.includes("отсроч") ? "Отсрочка (Безнал)" : "Предоплата (Безнал)";
  } else if (/(^|[^а-яё])нал(?:ом|ичн[а-яё]*)?(?![а-яё])/.test(low)) {
    payType = "Наличные";
  } else if (low.includes("отсроч")) {
    payType = "Отсрочка (Безнал)";
  }

  let matchedClient = null;
  const clients = (store.entities && store.entities.clients) || [];
  const mInn = low.match(/\b(\d{10}|\d{12})\b/);
  if (mInn) {
    const hit = clients.find((c) => String(c.inn) === mInn[1]);
    if (hit) matchedClient = { ...hit, match_score: 100 };
  }
  if (!matchedClient) {
    const nTxt = normRuBasic(txt);
    for (const c of clients) {
      const cn = normRuBasic(c.name);
      if (cn.length >= 5 && (nTxt.includes(cn) || cn.split(" ").some((tok) => tok.length >= 6 && nTxt.includes(tok)))) {
        matchedClient = { ...c, match_score: nTxt.includes(cn) ? 98 : 88.5 };
        break;
      }
    }
  }
  if (!matchedClient) {
    warnings.push("Контрагент не найден в справочнике — выберите карточку по ИНН");
  }

  const estPrice = skuCfg ? Number(skuCfg.list_price_rub_kg) : null;
  const estAmount = qtyKg && estPrice ? round2(qtyKg * estPrice) : null;

  return {
    status: blockers.length ? "BLOCKED" : warnings.length ? "REVIEW" : "READY_FOR_1C",
    detected_sku: detectedSku,
    sku_name: skuCfg ? skuCfg.name : detectedSku ? humanSku(detectedSku) : null,
    client: matchedClient,
    extracted: {
      width_mm: widthMm,
      micron,
      core_mm: coreMm,
      qty_rolls: qtyRolls,
      qty_kg: qtyKg,
      payment_type: payType,
      recommended_price_rub_kg: estPrice,
      est_amount_no_vat_rub: estAmount,
    },
    blockers,
    warnings,
  };
}

export async function parseIntake(rawText) {
  if (!store.staticMode) {
    try {
      return await fetchJson("/api/admin/parse-intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: String(rawText || "") }),
      });
    } catch (_) {
      // Fallback to local parser
    }
  }
  return localParseIntake(rawText);
}

/* ==================== ASK QUESTION (Section 5.8) ==================== */

const ASK_CLIENT_STOPWORDS = new Set([
  "сколько", "должна", "должен", "должны", "долг", "долги", "дебиторка", "дебиторская",
  "просрочка", "просрочено", "просроченный", "клиент", "клиента", "клиентов", "компания",
  "оплата", "оплаты", "платеж", "платежи", "лимит", "заказ", "заказы", "заказов",
  "выручка", "отгрузки", "отгрузка", "какого", "числа", "сегодня", "месяц", "неделю",
  "покажи", "найти", "найди", "баланс", "сверка", "уралполимерпак", "бригада", "громов",
  "кузнецова", "соколова", "морозова", "волкова", "белова", "орлова", "захарова",
]);

function matchClientInQuestion(question) {
  const clients = (store.entities && store.entities.clients) || [];
  if (clients.length === 0) return null;

  const raw = String(question || "").trim();
  const innMatch = raw.match(/\b(\d{10}|\d{12})\b/);
  if (innMatch) {
    const byInn = clients.find((c) => String(c.inn) === innMatch[1]);
    if (byInn) return getClientById(byInn.client_id) || byInn;
  }

  const normQ = normRuBasic(raw);
  if (!normQ) return null;

  // 1. Exact full normalized name substring (prefer longest match, then debtors)
  let bestFull = null;
  let bestScore = -1;
  for (const c of clients) {
    const cn = normRuBasic(c.name);
    if (cn.length >= 5 && normQ.includes(cn)) {
      const score = cn.length * 10 + (c.debt_rub > 0 ? 5 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestFull = c;
      }
    }
  }
  if (bestFull) return getClientById(bestFull.client_id) || bestFull;

  // 2. Quoted text inside question (e.g. «СибСнаб-Урал» or "СибСнаб")
  const quoteMatch = raw.match(/[«"]([^»"]{3,})[»"]/);
  if (quoteMatch) {
    const qNorm = normRuBasic(quoteMatch[1]);
    if (qNorm.length >= 3) {
      let bestQuoted = null;
      let qScore = -1;
      for (const c of clients) {
        const cn = normRuBasic(c.name);
        if (cn.includes(qNorm) || qNorm.includes(cn)) {
          const score = (cn === qNorm ? 1000 : 200) + (c.debt_rub > 0 ? 50 : 0) - cn.length;
          if (score > qScore) {
            qScore = score;
            bestQuoted = c;
          }
        }
      }
      if (bestQuoted) return getClientById(bestQuoted.client_id) || bestQuoted;
    }
  }

  // 3. Distinctive company stem token match (e.g. "сколько должна сибснаб")
  const tokens = normQ
    .split(" ")
    .filter((t) => t.length >= 5 && !ASK_CLIENT_STOPWORDS.has(t));
  if (tokens.length > 0) {
    let bestTokClient = null;
    let bestTokScore = 0;
    for (const c of clients) {
      const cn = normRuBasic(c.name);
      const cTokens = cn.split(" ").filter((t) => t.length >= 4);
      let matchedChars = 0;
      let matchedCount = 0;
      for (const qt of tokens) {
        if (cTokens.some((ct) => ct.startsWith(qt) || qt.startsWith(ct))) {
          matchedChars += qt.length;
          matchedCount += 1;
        }
      }
      if (matchedCount > 0 && (matchedCount >= 2 || matchedChars >= 6)) {
        const score = matchedCount * 100 + matchedChars * 5 + (c.debt_rub > 0 ? 40 : 0) + (c.overdue_rub > 0 ? 25 : 0);
        if (score > bestTokScore) {
          bestTokScore = score;
          bestTokClient = c;
        }
      }
    }
    if (bestTokClient) return getClientById(bestTokClient.client_id) || bestTokClient;
  }

  return null;
}

function buildClientDebtAnswer(client) {
  const bundle = getClientBundle(client.client_id);
  const debtor = store.maps.debtorByClientId.get(Number(client.client_id));
  const upds = (bundle && bundle.upds) || [];
  const unpaidUpds = upds.filter((u) => Number(u.paid_rub || 0) < Number(u.amount_with_vat_rub || 0) - 1);
  const lastPay = bundle && bundle.payments && bundle.payments[0];

  return {
    intent: "client_debt",
    metrics: {
      client_id: client.client_id,
      client_name: client.name,
      client_inn: client.inn,
      debt_rub: debtor ? debtor.debt_rub : Number(client.debt_rub || 0),
      overdue_rub: debtor ? debtor.overdue_rub : Number(client.overdue_rub || 0),
      max_overdue_days: debtor ? debtor.max_overdue_days : Number(client.max_overdue_days || 0),
      credit_limit_rub: Number(client.credit_limit_rub || 0),
      unpaid_upds_cnt: debtor ? debtor.unpaid_upds_cnt : unpaidUpds.length,
      last_payment_day_offset:
        debtor && debtor.last_payment_day_offset !== undefined
          ? debtor.last_payment_day_offset
          : lastPay && lastPay.day_offset !== undefined
            ? lastPay.day_offset
            : null,
      last_payment_amount_rub:
        debtor && debtor.last_payment_amount_rub !== undefined
          ? debtor.last_payment_amount_rub
          : lastPay
            ? Number(lastPay.amount_rub || 0)
            : 0,
      upds: (unpaidUpds.length > 0 ? unpaidUpds : upds).slice(0, 8),
    },
  };
}

function localAskKb(question) {
  const q = String(question || "").trim().toLowerCase().replace(/ё/g, "е");
  const mPatterns = [
    [1, /(^|[^а-яё])январ/],
    [2, /(^|[^а-яё])феврал/],
    [3, /(^|[^а-яё])март/],
    [4, /(^|[^а-яё])апрел/],
    [5, /(^|[^а-яё])ма[йяею](?![а-яё])/],
    [6, /(^|[^а-яё])июн/],
    [7, /(^|[^а-яё])июл/],
    [8, /(^|[^а-яё])август/],
    [9, /(^|[^а-яё])сентябр/],
    [10, /(^|[^а-яё])октябр/],
    [11, /(^|[^а-яё])ноябр/],
    [12, /(^|[^а-яё])декабр/],
  ];
  let monthKey = "0";
  for (const [m, rx] of mPatterns) {
    if (rx.test(q)) {
      monthKey = String(m);
      break;
    }
  }

  let intent = "executive_summary";
  if (/налич|касс/.test(q)) intent = "cash_leakage";
  else if (/выручк|оборот|продаж|тоннаж/.test(q)) intent = "revenue";
  else if (/перевес|недовыстав|весов|дарим/.test(q)) intent = "weight_underbilling";
  else if (/дебитор|пдз|долг|просроч|безнадеж|лимит|списан/.test(q)) intent = "bad_debt";
  else if (/ндс|упд|первичк|перевыстав|20%|22%|экспорт|еаэс/.test(q)) intent = "vat_errors";
  else if (/платеж|банк|выписк|неразнес|3-х лиц|треть|оплат/.test(q)) intent = "bank_payments";
  else if (/менеджер|админ|демпинг|скидк|марж|прайс/.test(q)) intent = "admin_dumping";
  else if (/бригад|брак|отход|дробл|вторич|громов/.test(q)) intent = "brigade_scrap";
  else if (/ноч|электр|квт|левы|просто|смен|oee|экструд/.test(q)) intent = "night_anomalies";
  else if (/склад|qr|рулон|шпул|втулк|ручн|весы/.test(q)) intent = "warehouse_rolls";
  else if (/рекламац|торг-2|возврат|укд|претенз/.test(q)) intent = "claims_ukd";
  else if (/дубл|контрагент|гряз|качество данных|инн|клиент/.test(q)) intent = "data_quality_clients";
  else if (/лид|заявк|whatsapp|мессендж|(^|[^а-яё])чат|ответ|дольше/.test(q)) intent = "sla_intake";

  const kb = store.aiKb || {};
  const byIntent = kb[intent] || kb.executive_summary || {};
  return byIntent[monthKey] || byIntent["0"] || { intent, metrics: {} };
}

export async function askQuestion(question) {
  const matchedClient = matchClientInQuestion(question);
  if (matchedClient) {
    return buildClientDebtAnswer(matchedClient);
  }

  if (!store.staticMode) {
    try {
      return await fetchJson("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: String(question || "") }),
      });
    } catch (_) {
      // Fall back to KB if available
    }
  }
  return localAskKb(question);
}

/* ==================== ECONOMICS SIMULATOR (Presentation Mode) ==================== */

function localSimulateEconomics({ annual_revenue_mln, capex_mln, opex_mln }) {
  const ov = store.overview;
  const prof = store.profiles && store.profiles.active;
  if (!ov || !prof) return { scenarios: {} };

  const baseRev = Number(ov.meta.revenue_no_vat_rub || 1);
  const targetRev = Math.max(100, Number(annual_revenue_mln || 1757.3)) * 1e6;
  const scale = targetRev / Math.max(baseRev, 1);
  const initCost = Math.max(0.5, Number(capex_mln || 4.8)) * 1e6;
  const yearlySupport = Math.max(0.2, Number(opex_mln || 1.2)) * 1e6;

  const rates = prof.roi_model.capture_rates;
  const baseBuckets = { ...ov.detected_losses_v2_rub };
  for (const k of Object.keys(baseBuckets)) {
    baseBuckets[k] = Number(baseBuckets[k] || 0) * scale;
  }
  baseBuckets.linear_labor_fot = Number(ov.roi.linear_routine_payroll_rub || 0) * Math.pow(scale, 0.55);

  const ramp = (m) => (m <= 3 ? 0 : m <= 8 ? (m - 3) / 5 : 1);
  const scenarios = {};

  for (const sName of ["conservative", "realistic", "optimistic"]) {
    const cr = rates[sName] || {};
    let fullEffect = 0;
    const byCategory = {};
    for (const [k, v] of Object.entries(baseBuckets)) {
      const rate = cr[k] || 0.35;
      const saved = v * rate;
      fullEffect += saved;
      byCategory[k] = {
        baseline_loss_rub: round2(v),
        capture_rate_pct: round1(rate * 100),
        annual_run_rate_saved_rub: round2(saved),
      };
    }

    let cum = -initCost;
    const curve = [Math.round(cum)];
    let pb = 36;
    let found = false;
    let y1Gross = 0;

    for (let m = 1; m <= 36; m += 1) {
      const gM = (fullEffect / 12) * ramp(m);
      if (m <= 12) y1Gross += gM;
      const netM = gM - yearlySupport / 12;
      const prev = cum;
      cum += netM;
      curve.push(Math.round(cum));
      if (!found && prev < 0 && cum >= 0) {
        pb = round1(m - 1 + (-prev) / Math.max(netM, 1));
        found = true;
      }
    }

    const totalCost = initCost + 3 * yearlySupport;
    const wcMult = sName === "conservative" ? 0.008 : sName === "realistic" ? 0.0124 : 0.0161;
    scenarios[sName] = {
      annual_run_rate_rub: round2(fullEffect),
      annual_run_rate_pct_revenue: round2((fullEffect / targetRev) * 100),
      year1_net_after_capex_opex_rub: round2(y1Gross - initCost - yearlySupport),
      three_year_net_rub: round2(cum),
      three_year_roi_pct: round1((cum / Math.max(totalCost, 1)) * 100),
      payback_months: pb,
      working_capital_release_rub: round2(targetRev * wcMult),
      cumulative_cashflow_36m_rub: curve,
      by_category: byCategory,
    };
  }

  return { scenarios };
}

export async function simulateRoi({ annual_revenue_mln, capex_mln, opex_mln }) {
  if (!store.staticMode) {
    try {
      return await fetchJson("/api/roi/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annual_revenue_mln, capex_mln, opex_mln }),
      });
    } catch (_) {
      // Fallback to local calculation
    }
  }
  return localSimulateEconomics({ annual_revenue_mln, capex_mln, opex_mln });
}

/* ==================== TELEGRAM CONFIG ==================== */

export function getTgConfig() {
  const saved = readLs(LS_TG_CFG, null);
  const srv = store.tgServerConfig || {};
  const botToken = saved && saved.bot_token ? saved.bot_token : "";
  const chatId = (saved && saved.chat_id) || srv.chat_id || "";
  const enabled = saved && typeof saved.enabled === "boolean" ? saved.enabled : srv.enabled !== false;
  const scheduleHour = (saved && saved.schedule_hour) || srv.schedule_hour || 8;
  return {
    bot_token: botToken,
    chat_id: chatId,
    enabled,
    schedule_hour: scheduleHour,
    configured: Boolean((botToken && chatId) || srv.configured),
  };
}

export async function saveTgConfig(cfg = {}) {
  const next = {
    bot_token: String(cfg.bot_token || "").trim(),
    chat_id: String(cfg.chat_id || "").trim(),
    enabled: cfg.enabled !== false,
    schedule_hour: Number(cfg.schedule_hour || 8),
  };
  next.configured = Boolean(next.bot_token && next.chat_id);
  writeLs(LS_TG_CFG, next);

  if (!store.staticMode) {
    try {
      const res = await fetchJson("/api/telegram/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (res && res.config) store.tgServerConfig = res.config;
      return res;
    } catch (_) {
      // Keep local save
    }
  }
  return { ok: true, config: next };
}

function buildPlainTelegramDigest(role) {
  const t = store.today;
  const p = t && t.periods ? t.periods.today : null;
  const prod = t && t.production_24h ? t.production_24h.summary : null;
  const pendingCnt = getPendingDecisions().length;

  const titles = {
    director: "Сводка Генерального директора — ООО «УралПолимерПак»",
    accountant: "Отчёт Главного бухгалтера — ООО «УралПолимерПак»",
    sales: "Отчёт Руководителя отдела продаж — ООО «УралПолимерПак»",
    production: "Отчёт Начальника производства — ООО «УралПолимерПак»",
    warehouse: "Отчёт Начальника склада — ООО «УралПолимерПак»",
  };
  const header = titles[role] || titles.director;
  if (!p || !prod) return header;

  return [
    header,
    `Поступило сегодня: ${fmtMoney(p.cash_rub)} (${fmtInt(p.cash_count)} плат.)`,
    `Отгружено сегодня: ${fmtMoney(p.shipments_rub)}`,
    `Просроченная дебиторка: ${fmtMoney(p.overdue_debt_rub)}`,
    `Выпуск за сутки: ${fmtPct(prod.plan_pct)} от плана, брак ${fmtPct(prod.scrap_pct)}`,
    `Ожидают решения директора: ${fmtInt(pendingCnt)}`,
  ].join("\n");
}

export async function sendTgDigest(role = "director", cfg = {}) {
  const merged = { ...getTgConfig(), ...(cfg || {}) };

  if (!store.staticMode) {
    try {
      return await fetchJson("/api/telegram/send-digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          bot_token: merged.bot_token || "",
          chat_id: merged.chat_id || "",
        }),
      });
    } catch (_) {
      // Fallback below
    }
  }

  if (merged.bot_token && merged.chat_id) {
    try {
      const text = buildPlainTelegramDigest(role);
      const r = await fetch(`https://api.telegram.org/bot${merged.bot_token.trim()}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: merged.chat_id.trim(), text }),
      });
      const j = await r.json();
      if (r.ok && j.ok) {
        return { ok: true, message: "Сводка отправлена в Telegram." };
      }
      return { ok: false, message: `Telegram: ${j.description || "проверьте токен и Chat ID"}` };
    } catch (_) {
      return { ok: false, message: "Не удалось связаться с Telegram — проверьте токен и Chat ID." };
    }
  }

  return {
    ok: false,
    message: "Укажите токен бота и Chat ID в разделе «Настройки», чтобы отправить сводку в Telegram.",
  };
}
