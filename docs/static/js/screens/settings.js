// FactoryCore v3 Screen: Settings (Telegram Digest & Enterprise Profile, Section 5.10)

import {
  esc,
  fmtInt,
  fmtDec,
  fmtMoney,
  fmtMoneyExact,
  fmtPct,
  fmtTons,
  fmtWeight,
  fmtTopbarDate,
  humanSku,
  NBSP,
} from "../format.js";
import {
  SectionHeader,
  StatusChip,
  createDataTable,
  TechSpoiler,
  showToast,
} from "../components/ui.js";
import { icon } from "../components/icons.js";
import { getData, getTgConfig, saveTgConfig, sendTgDigest } from "../data.js";

const DIGEST_ROLES = [
  { id: "director", label: "Директор" },
  { id: "accountant", label: "Главбух" },
  { id: "sales", label: "Руководитель отдела продаж" },
  { id: "production", label: "Производство" },
  { id: "warehouse", label: "Склад" },
];

function findRuleValue(rules, predicate, fallback = null) {
  if (!rules || typeof rules !== "object") return fallback;
  const key = Object.keys(rules).find(predicate);
  return key !== undefined ? rules[key] : fallback;
}

function buildTelegramPreview(roleId, data) {
  const today = data?.today || {};
  const overview = data?.overview || {};
  const pToday = today?.periods?.today || {};
  const pMonth = today?.periods?.month || {};
  const prod = pToday.production || today?.production_24h?.summary || {};
  const wh = today?.production_24h?.summary || {};
  const adm = overview?.full_v2?.admin || {};
  const acc = overview?.full_v2?.accounting || {};
  const exe = overview?.full_v2?.executive || {};

  const dateLine = `ООО «УралПолимерПак» · ${fmtTopbarDate()}`;

  if (roleId === "accountant") {
    return {
      title: "Утренняя сводка главного бухгалтера",
      subtitle: dateLine,
      lines: [
        `Поступления за сегодня: ${fmtMoney(pToday.cash_rub)} (${fmtInt(pToday.cash_count)} платежей)`,
        `Недовыставленный перевес по УПД за год: ${fmtInt(acc.weight_underbill_cnt)} отгрузок на ${fmtMoney(acc.weight_underbill_rub)}`,
        `Проблемные и перевыставленные УПД (НДС 22 %): ${fmtInt(acc.vat_doc_errors_cnt)} документов`,
        `Претензии без корректировочных УКД: ${fmtInt(acc.missing_ukd_cnt)} шт. (переплата НДС ${fmtMoney(acc.missing_ukd_vat_rub)})`,
      ],
    };
  }

  if (roleId === "sales") {
    const lostLeads = findRuleValue(adm, (k) => k.endsWith("_lost_leads_cnt"), 0);
    return {
      title: "Утренняя сводка руководителя отдела продаж",
      subtitle: dateLine,
      lines: [
        `Новые заявки за сегодня: ${fmtInt(pToday.orders_count)} на ${fmtMoney(pToday.orders_rub)}`,
        `Заявки без ответа дольше 45 мин: ${fmtInt(pToday.intake_unanswered_45m)} шт.`,
        `Заказы со скидкой выше 5,5 % за год: ${fmtInt(adm.price_leak_cnt)} шт. · ошибки ТЗ: ${fmtInt(adm.bad_spec_cnt)}`,
        `Ответ клиенту дольше 4 ч: потеряно ${fmtInt(lostLeads)} обращений · дублей карточек: ${fmtInt(adm.dup_clients_found)}`,
      ],
    };
  }

  if (roleId === "production") {
    return {
      title: "Утренняя сводка начальника производства",
      subtitle: dateLine,
      lines: [
        `Выпуск за сутки: ${fmtTons(prod.output_tons)} из ${fmtTons(prod.plan_tons)} (план ${fmtPct(prod.plan_pct)})`,
        `Средний брак по цеху: ${fmtPct(prod.scrap_pct)} при норме 3,4 %`,
        `Простои линий за сутки: ${fmtDec(prod.downtime_hours, 1)}${NBSP}ч`,
        `Ночной спад выработки: ${fmtPct(-(Number(exe.night_productivity_drop_pct) || 0), { signed: true })} (${fmtInt(exe.offbook_suspect_count)} подозрительных смен)`,
      ],
    };
  }

  if (roleId === "warehouse") {
    return {
      title: "Утренняя сводка начальника склада",
      subtitle: dateLine,
      lines: [
        `Готово к отгрузке на складе: ${fmtTons(wh.warehouse_ready_tons)} (${fmtInt(wh.warehouse_ready_rolls)} рул.)`,
        `Рулоны без скана приёмки QR за сутки: ${fmtInt(wh.missing_qr_today)} шт.`,
        `Двойные сканы QR за сутки: ${fmtInt(wh.double_qr_today)} шт.`,
        `Ручной ввод веса вместо поточных весов: ${fmtInt(wh.manual_weight_today)} шт.`,
      ],
    };
  }

  // Director default
  const decisionsCount = (today?.decisions || []).length;
  return {
    title: "Утренняя сводка генерального директора",
    subtitle: dateLine,
    lines: [
      `Требуют решения сегодня: ${fmtInt(decisionsCount)} согласований`,
      `Поступления за сегодня: ${fmtMoney(pToday.cash_rub)} · за месяц: ${fmtMoney(pMonth.cash_rub)}`,
      `Отгрузки за сегодня: ${fmtTons(pToday.shipments_tons)} на ${fmtMoney(pToday.shipments_rub)}`,
      `Просроченная дебиторка: ${fmtMoney(pToday.overdue_debt_rub)} · брак цеха: ${fmtPct(prod.scrap_pct)}`,
    ],
  };
}

export function render(container, ctx) {
  const data = ctx?.data || getData();
  const profiles = data?.profiles || {};
  const rawTg = getTgConfig();
  const initialTg = rawTg && typeof rawTg.then !== "function" ? rawTg : {};

  const state = {
    bot_token: initialTg.bot_token || "",
    chat_id: initialTg.chat_id || "",
    schedule_hour: Number(initialTg.schedule_hour) || 8,
    enabled: initialTg.enabled !== false,
    previewRole: "director",
    profileTab: "active",
  };

  let skuTable = null;

  function destroyTable() {
    if (skuTable) {
      skuTable.destroy();
      skuTable = null;
    }
  }

  function renderView() {
    destroyTable();

    const preview = buildTelegramPreview(state.previewRole, data);
    const activeProfile =
      state.profileTab === "template"
        ? profiles.template || {}
        : profiles.active || {};
    const ent = activeProfile.enterprise || {};
    const admRules = activeProfile.admin_rules || {};
    const accRules = activeProfile.accounting_rules || {};
    const exeRules = activeProfile.executive_rules || {};
    const skus = Array.isArray(activeProfile.skus) ? activeProfile.skus : [];

    const maxRespHours = findRuleValue(admRules, (k) => k.includes("processing_hours"), 4);
    const unmatchedMaxDays = findRuleValue(accRules, (k) => k.includes("unmatched_payment"), 2);

    const hoursOptions = [7, 8, 9, 10]
      .map(
        (h) =>
          `<option value="${h}"${state.schedule_hour === h ? " selected" : ""}>${String(h).padStart(2, "0")}:00</option>`
      )
      .join("");

    const roleOptions = DIGEST_ROLES.map(
      (r) =>
        `<option value="${esc(r.id)}"${state.previewRole === r.id ? " selected" : ""}>${esc(r.label)}</option>`
    ).join("");

    const enterpriseKv = [
      ["Предприятие", ent.name || "—"],
      ["ИНН", ent.inn || "—"],
      ["Отрасль", ent.industry || "—"],
      ["Текущая ставка НДС", fmtPct((Number(ent.vat_rate_current) || 0.22) * 100, { digits: 0 })],
      ["Налог на прибыль", fmtPct((Number(ent.profit_tax_rate) || 0.25) * 100, { digits: 0 })],
      ["Стоимость оборотного капитала", `${fmtPct((Number(ent.working_capital_rate_annual) || 0.2) * 100, { digits: 0 })} годовых`],
      ["Тариф электроэнергии", `${fmtDec(ent.electricity_rub_per_kwh, 1)}${NBSP}₽/кВт·ч`],
      ["Рабочих дней в году", fmtInt(ent.working_days_year)],
    ];

    const rulesKv = [
      ["Макс. скидка без согласования", fmtPct(admRules.max_price_discount_without_approval_pct ?? 5.5)],
      ["Предельное время ответа клиенту", `${fmtDec(maxRespHours, 0)}${NBSP}ч`],
      ["Окно поиска дублей заявок", `${fmtInt(admRules.duplicate_order_window_hours ?? 48)}${NBSP}ч`],
      ["Допуск перевеса по УПД", fmtPct(accRules.weight_invoice_tolerance_pct ?? 1.8)],
      ["Блокировка отгрузки при просрочке", `свыше ${fmtInt(accRules.max_overdue_days_block_shipment ?? 10)}${NBSP}дн.`],
      ["Срок контроля неразнесённых оплат", `${fmtInt(unmatchedMaxDays)}${NBSP}дн.`],
      ["Порог контроля брака по цеху", fmtPct(exeRules.scrap_normal_max_pct ?? 4.5)],
      ["Предел энергопотребления линии", `${fmtDec(exeRules.kwh_per_kg_max_norm ?? 0.72, 2)}${NBSP}кВт·ч/кг`],
    ];

    const renderKv = (pairs) =>
      `<div class="kv-list">${pairs
        .map(
          ([k, v]) =>
            `<div class="kv-row"><span class="kv-key">${esc(k)}</span><span class="kv-val">${esc(v)}</span></div>`
        )
        .join("")}</div>`;

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Настройки</h1>
          <div class="t-label text-secondary">Утренние сводки в Telegram и параметры контроля предприятия</div>
        </div>
      </div>

      <section class="page-section">
        <div class="grid-12">
          <div class="col-6 card card-padded stack-16">
            ${SectionHeader({ title: "Подключение Telegram-бота", compact: true })}

            <form class="stack-16" id="tgSettingsForm">
              <div class="form-field">
                <label class="form-label" for="tgBotToken">Токен бота</label>
                <input
                  id="tgBotToken"
                  type="password"
                  class="input"
                  value="${esc(state.bot_token)}"
                  placeholder="Вставьте токен из BotFather"
                  autocomplete="off"
                />
              </div>

              <div class="form-field">
                <label class="form-label" for="tgChatId">Идентификатор чата (Chat ID)</label>
                <input
                  id="tgChatId"
                  type="text"
                  class="input"
                  value="${esc(state.chat_id)}"
                  placeholder="Например: -100192837465"
                />
              </div>

              <div class="grid-12-compact">
                <div class="col-6 form-field">
                  <label class="form-label" for="tgScheduleHour">Время утренней сводки</label>
                  <select id="tgScheduleHour" class="select">${hoursOptions}</select>
                </div>
                <div class="col-6 form-field">
                  <label class="form-label" for="tgPreviewRole">Роль получателя</label>
                  <select id="tgPreviewRole" class="select">${roleOptions}</select>
                </div>
              </div>

              <label class="checkbox-label">
                <input type="checkbox" id="tgEnabled"${state.enabled ? " checked" : ""} />
                <span>Отправлять утреннюю сводку автоматически по расписанию</span>
              </label>

              <div class="row-12 row-wrap">
                <button type="submit" class="btn btn-primary">
                  ${icon("check", { size: 15 })}
                  <span>Сохранить настройки</span>
                </button>
                <button type="button" class="btn btn-secondary" data-tg-test="1">
                  ${icon("send", { size: 15 })}
                  <span>Отправить тестовую сводку</span>
                </button>
              </div>
            </form>
          </div>

          <div class="col-6 card card-padded stack-16">
            <div class="row-between">
              <h2 class="t-h2">Предпросмотр утренней сводки</h2>
              ${StatusChip(`Ежедневно в ${String(state.schedule_hour).padStart(2, "0")}:00`, state.enabled ? "ok" : "info")}
            </div>

            <div class="tg-preview-card">
              <div class="t-body-strong">${esc(preview.title)}</div>
              <div class="t-caption text-tertiary">${esc(preview.subtitle)}</div>
              <div class="stack-8 mt-8">
                ${preview.lines
                  .map((line) => `<div class="tg-preview-line">${esc(line)}</div>`)
                  .join("")}
              </div>
            </div>

            <div class="t-caption text-tertiary">
              Сводка формируется по актуальным показателям на время отправки без ручного сбора таблиц.
            </div>
          </div>
        </div>
      </section>

      <section class="page-section">
        <div class="card card-padded stack-24">
          <div class="row-between row-wrap">
            <div class="stack-4">
              <h2 class="t-h2">Профиль предприятия</h2>
              <div class="t-label text-secondary">Справочник налогов, порогов контроля и номенклатуры производства</div>
            </div>
            <div class="segmented-control" role="group" aria-label="Выбор профиля предприятия">
              <button type="button" class="segmented-btn${state.profileTab === "active" ? " is-active" : ""}" data-profile-tab="active">ООО «УралПолимерПак»</button>
              <button type="button" class="segmented-btn${state.profileTab === "template" ? " is-active" : ""}" data-profile-tab="template">ООО «УралМеталлРезка» (Шаблон)</button>
            </div>
          </div>

          <div class="grid-12">
            <div class="col-6 stack-8">
              <div class="t-body-strong">Основные параметры и налоги</div>
              ${renderKv(enterpriseKv)}
            </div>
            <div class="col-6 stack-8">
              <div class="t-body-strong">Пороги операционного контроля</div>
              ${renderKv(rulesKv)}
            </div>
          </div>

          ${
            skus.length > 0
              ? `<div class="stack-12">
                  ${SectionHeader({ title: "Матрица продукции и цен", count: skus.length, compact: true })}
                  <div class="card">
                    <div id="settingsSkuTable"></div>
                  </div>
                </div>`
              : `<div class="info-banner tone-info">
                  <span>Это типовой шаблон адаптации для предприятия другой отрасли. Для подключения достаточно заполнить перечень продукции, нормативы и пороги контроля в профиле.</span>
                </div>`
          }

          ${TechSpoiler({
            title: "Для разработчика (JSON-профиль)",
            data: activeProfile,
          })}
        </div>
      </section>
    `;

    if (skus.length > 0) {
      const host = container.querySelector("#settingsSkuTable");
      skuTable = createDataTable(host, {
        rows: skus,
        pageSize: 25,
        stickyHeader: false,
        compact: true,
        columns: [
          {
            key: "sku_code",
            label: "Продукция",
            render: (s) => `<div class="cell-stack">
              <span class="cell-main">${esc(humanSku(s.sku_code))}</span>
              <span class="cell-sub">${esc(s.category || "")}</span>
            </div>`,
          },
          {
            key: "width_mm",
            label: "Размеры и втулка",
            render: (s) =>
              `<span class="t-label text-secondary">${esc(fmtInt(s.width_mm))} мм · ${esc(fmtInt(s.micron))} мкм · втулка ${(s.valid_cores_mm || [76]).map((c) => fmtInt(c)).join("/")} мм</span>`,
          },
          {
            key: "std_roll_net_kg",
            label: "Вес рулона",
            align: "right",
            sortValue: (s) => Number(s.std_roll_net_kg) || 0,
            render: (s) => esc(fmtWeight(s.std_roll_net_kg)),
          },
          {
            key: "list_price_rub_kg",
            label: "Прайс",
            align: "right",
            sortValue: (s) => Number(s.list_price_rub_kg) || 0,
            render: (s) => `${esc(fmtMoneyExact(s.list_price_rub_kg))}/кг`,
          },
          {
            key: "raw_cost_rub_kg",
            label: "Себестоимость",
            align: "right",
            sortValue: (s) => (Number(s.raw_cost_rub_kg) || 0) + (Number(s.conversion_cost_rub_kg) || 0),
            render: (s) =>
              `${esc(fmtMoneyExact((Number(s.raw_cost_rub_kg) || 0) + (Number(s.conversion_cost_rub_kg) || 0)))}/кг`,
          },
          {
            key: "min_margin_pct",
            label: "Мин. / целевая маржа",
            align: "right",
            sortValue: (s) => Number(s.min_margin_pct) || 0,
            render: (s) => `${esc(fmtPct(s.min_margin_pct))} / ${esc(fmtPct(s.target_margin_pct))}`,
          },
        ],
      });
    }

    const form = container.querySelector("#tgSettingsForm");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        syncFormToState();
        await saveTgConfig({
          bot_token: state.bot_token,
          chat_id: state.chat_id,
          schedule_hour: state.schedule_hour,
          enabled: state.enabled,
        });
        showToast("Настройки Telegram сохранены");
        renderView();
      });
    }

    const roleSelect = container.querySelector("#tgPreviewRole");
    if (roleSelect) {
      roleSelect.addEventListener("change", () => {
        syncFormToState();
        renderView();
      });
    }

    const hourSelect = container.querySelector("#tgScheduleHour");
    if (hourSelect) {
      hourSelect.addEventListener("change", () => {
        syncFormToState();
        renderView();
      });
    }

    const enabledBox = container.querySelector("#tgEnabled");
    if (enabledBox) {
      enabledBox.addEventListener("change", () => {
        syncFormToState();
        renderView();
      });
    }
  }

  function syncFormToState() {
    const tokenEl = container.querySelector("#tgBotToken");
    const chatEl = container.querySelector("#tgChatId");
    const hourEl = container.querySelector("#tgScheduleHour");
    const roleEl = container.querySelector("#tgPreviewRole");
    const enabledEl = container.querySelector("#tgEnabled");
    if (tokenEl) state.bot_token = tokenEl.value.trim();
    if (chatEl) state.chat_id = chatEl.value.trim();
    if (hourEl) state.schedule_hour = Number(hourEl.value) || 8;
    if (roleEl) state.previewRole = roleEl.value || "director";
    if (enabledEl) state.enabled = Boolean(enabledEl.checked);
  }

  async function handleClick(e) {
    const profileBtn = e.target.closest("[data-profile-tab]");
    if (profileBtn && container.contains(profileBtn)) {
      const next = profileBtn.getAttribute("data-profile-tab");
      if (next && next !== state.profileTab) {
        syncFormToState();
        state.profileTab = next;
        renderView();
      }
      return;
    }

    const testBtn = e.target.closest("[data-tg-test]");
    if (testBtn && container.contains(testBtn)) {
      syncFormToState();
      testBtn.disabled = true;
      try {
        const res = await sendTgDigest(state.previewRole, {
          bot_token: state.bot_token,
          chat_id: state.chat_id,
          schedule_hour: state.schedule_hour,
          enabled: state.enabled,
        });
        showToast(
          res?.ok
            ? "Тестовая сводка отправлена в Telegram"
            : res?.message || "Тестовая сводка сформирована в демо-режиме"
        );
      } catch {
        showToast("Не удалось выполнить отправку тестовой сводки");
      } finally {
        testBtn.disabled = false;
      }
    }
  }

  let disposed = false;
  container.addEventListener("click", handleClick);

  if (rawTg && typeof rawTg.then === "function") {
    rawTg.then((cfg) => {
      if (cfg && !disposed) {
        state.bot_token = cfg.bot_token || "";
        state.chat_id = cfg.chat_id || "";
        state.schedule_hour = Number(cfg.schedule_hour) || 8;
        state.enabled = cfg.enabled !== false;
        renderView();
      }
    });
  }

  renderView();

  return () => {
    disposed = true;
    destroyTable();
    container.removeEventListener("click", handleClick);
  };
}
