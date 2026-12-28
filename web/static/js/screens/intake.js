// FactoryCore v3 Screen: Admin Incoming Requests / Intake (Section 5.9)

import {
  esc,
  fmtInt,
  fmtMoney,
  fmtMoneyExact,
  fmtWeight,
  fmtRelDate,
  fmtIsoDate,
  humanAdmin,
  humanChannel,
  humanSku,
  NBSP,
} from "../format.js";
import {
  SectionHeader,
  StatusChip,
  EntityLink,
  FilterChips,
  EmptyState,
  showToast,
  showConfirmDialog,
} from "../components/ui.js";
import { icon } from "../components/icons.js";
import {
  getData,
  getIntakeAction,
  setIntakeAction,
  addCreatedOrder,
  parseIntake,
} from "../data.js";

const SKU_CODE_RE = /\b(STR-500-23|SHR-1200-80|LDPE-1500-100|HDPE-800-18|TECH-1500-120|FLEX-600-50)\b/g;

function humanizeIssueText(txt) {
  return String(txt || "").replace(SKU_CODE_RE, (code) => humanSku(code));
}

function getEffectiveStatus(msg) {
  const act = getIntakeAction(msg.msg_id);
  if (act && act.status === "created") {
    return { key: "created", label: "Заказ создан", tone: "ok", action: act };
  }
  if (act && act.status === "replied") {
    return { key: "replied", label: "Запрошен ответ", tone: "info", action: act };
  }
  if (msg.status === "needs_reply") {
    return { key: "needs_reply", label: "Нужен ответ", tone: "critical", action: null };
  }
  if (msg.status === "draft") {
    return { key: "draft", label: "Черновик", tone: "ok", action: null };
  }
  return { key: "new", label: "Новая", tone: "warning", action: null };
}

function buildDefaultReply(msg, parsed) {
  if (msg.suggested_reply) return msg.suggested_reply;
  const issues = [...(parsed?.blockers || []), ...(parsed?.warnings || [])];
  if (issues.length === 0) {
    return `Добрый день! Ваша заявка принята в работу. Подтвердите, пожалуйста, отгрузку и реквизиты для выставления счёта.`;
  }
  return `Добрый день! Для оформления заказа уточните, пожалуйста: ${issues.map(humanizeIssueText).join("; ")}.`;
}

export function render(container, ctx) {
  const data = ctx?.data || getData();
  const messages = data?.today?.intake_today || [];
  const skus = data?.entities?.skus || [];

  const openParam = ctx?.query?.open || "";
  const matchedInitial = messages.find(
    (m) => String(m.id) === String(openParam) || String(m.msg_id) === String(openParam)
  );

  const state = {
    filter: "all",
    selectedId: matchedInitial ? matchedInitial.msg_id : messages[0]?.msg_id || null,
    parsedCache: new Map(),
    replyOpen: false,
    replyDraft: "",
    showSimilar: true,
    parsing: false,
  };

  function filterMessages(filterId) {
    if (filterId === "needs_reply") {
      return messages.filter((m) => {
        const eff = getEffectiveStatus(m);
        return eff.key === "needs_reply" || (m.wait_minutes > 45 && eff.key !== "created" && eff.key !== "replied");
      });
    }
    if (filterId === "dirty") {
      return messages.filter((m) => Boolean(m.is_dirty));
    }
    if (filterId === "ready") {
      return messages.filter((m) => {
        const eff = getEffectiveStatus(m);
        return !m.is_dirty || eff.key === "created";
      });
    }
    return messages;
  }

  async function ensureParsed(msg) {
    if (!msg) return null;
    if (state.parsedCache.has(msg.msg_id)) {
      return state.parsedCache.get(msg.msg_id);
    }
    state.parsing = true;
    try {
      const res = await parseIntake(msg.raw_text);
      state.parsedCache.set(msg.msg_id, res);
      return res;
    } catch {
      const fallback = {
        status: msg.is_dirty ? "BLOCKED" : "READY_FOR_1C",
        detected_sku: null,
        sku_name: null,
        client: msg.client_id ? { client_id: msg.client_id, name: msg.client_name } : null,
        extracted: {},
        blockers: msg.dirty_reason ? [msg.dirty_reason] : [],
        warnings: [],
      };
      state.parsedCache.set(msg.msg_id, fallback);
      return fallback;
    } finally {
      state.parsing = false;
    }
  }

  function renderView() {
    const filtered = filterMessages(state.filter);
    if (filtered.length > 0 && !filtered.some((m) => m.msg_id === state.selectedId)) {
      state.selectedId = filtered[0].msg_id;
    }
    const selected = filtered.find((m) => m.msg_id === state.selectedId) || null;
    const parsed = selected ? state.parsedCache.get(selected.msg_id) || null : null;

    const chipsHtml = FilterChips({
      items: [
        { id: "all", label: "Все", count: messages.length },
        { id: "needs_reply", label: "Требуют ответа", count: filterMessages("needs_reply").length },
        { id: "dirty", label: "С ошибками ТЗ", count: filterMessages("dirty").length },
        { id: "ready", label: "Готовы", count: filterMessages("ready").length },
      ],
      activeId: state.filter,
      attrName: "data-intake-filter",
    });

    const listHtml =
      filtered.length === 0
        ? EmptyState({
            icon: "inbox",
            title: "Заявок по фильтру нет",
            description: "Переключите фильтр, чтобы увидеть остальные входящие сообщения за сегодня.",
          })
        : filtered
            .map((m) => {
              const eff = getEffectiveStatus(m);
              const isActive = selected && m.msg_id === selected.msg_id;
              const waitLabel =
                m.wait_minutes > 45 && eff.key !== "created" && eff.key !== "replied"
                  ? ` · ждёт ${fmtInt(m.wait_minutes)} мин`
                  : "";
              return `<button type="button" class="inbox-item${isActive ? " is-active" : ""}" data-intake-select="${esc(m.msg_id)}">
                <div class="inbox-item-head">
                  <span class="t-body-strong truncate">${esc(m.sender_name || m.client_name)}</span>
                  ${StatusChip(eff.label, eff.tone)}
                </div>
                <div class="row-between">
                  <span class="t-caption text-tertiary">${esc(humanChannel(m.channel))} · ${esc(fmtRelDate(m.day_offset ?? 0, m.time || ""))}${esc(waitLabel)}</span>
                  <span class="t-caption text-tertiary">${esc(humanAdmin(m.assigned_admin))}</span>
                </div>
                <div class="inbox-item-preview">${esc(m.raw_text)}</div>
              </button>`;
            })
            .join("");

    let rightHtml = "";
    if (!selected) {
      rightHtml = `<div class="card">${EmptyState({
        icon: "inbox",
        title: "Выберите заявку слева",
        description: "Система автоматически проверит параметры спецификации и соберёт черновик заказа.",
      })}</div>`;
    } else {
      const eff = getEffectiveStatus(selected);
      const ext = parsed?.extracted || {};
      const skuCode = parsed?.detected_sku || "";
      const skuCfg = skus.find((s) => s.sku_code === skuCode);
      const skuTitle = skuCode ? humanSku(skuCode) : parsed?.sku_name || "Не определена";
      const clientId = parsed?.client?.client_id ?? selected.client_id;
      const clientName = parsed?.client?.name || selected.client_name || selected.sender_name;

      const blockers = (parsed?.blockers || []).map(humanizeIssueText);
      const warnings = (parsed?.warnings || []).map(humanizeIssueText);
      if (selected.is_dirty && selected.dirty_reason && blockers.length === 0 && warnings.length === 0) {
        blockers.push(humanizeIssueText(selected.dirty_reason));
      }

      const parseChip =
        eff.key === "created"
          ? StatusChip("Заказ оформлен", "ok")
          : blockers.length > 0
            ? StatusChip("Есть ошибки в ТЗ", "critical")
            : warnings.length > 0
              ? StatusChip("Нужна проверка", "warning")
              : StatusChip("Готов к созданию", "ok");

      const statusBanner =
        eff.key === "created" && eff.action?.order_code
          ? `<div class="info-banner tone-ok">
              <span>Заказ ${EntityLink("order", eff.action.order_code, eff.action.order_code)} создан и передан в работу.</span>
              <a href="#/orders/${encodeURIComponent(eff.action.order_code)}" class="section-action">Открыть заказ${NBSP}→</a>
            </div>`
          : eff.key === "replied"
            ? `<div class="info-banner tone-info">
                <span>Запрос на уточнение спецификации отправлен клиенту.</span>
              </div>`
            : "";

      const widthStr = ext.width_mm ? `${fmtInt(ext.width_mm)} мм` : "Не указана";
      const micronStr = ext.micron ? `${fmtInt(ext.micron)} мкм` : "Не указана";
      const coreStr = ext.core_mm ? `Ø ${fmtInt(ext.core_mm)} мм` : "76 мм (стандарт)";
      const qtyStr = ext.qty_kg
        ? `${fmtWeight(ext.qty_kg)}${ext.qty_rolls ? ` (${fmtInt(ext.qty_rolls)} рул.)` : ""}`
        : ext.qty_rolls
          ? `${fmtInt(ext.qty_rolls)} рул.`
          : "Не указан";
      const priceVal = ext.recommended_price_rub_kg ?? skuCfg?.list_price_rub_kg ?? null;
      const estAmount = ext.est_amount_no_vat_rub ?? (ext.qty_kg && priceVal ? ext.qty_kg * priceVal : null);

      const issuesHtml =
        blockers.length > 0 || warnings.length > 0
          ? `<div class="issue-list">
              ${blockers
                .map(
                  (b) => `<div class="issue-item level-critical">
                    <div class="t-label text-critical">Критичное замечание ТЗ</div>
                    <div class="t-body">${esc(b)}</div>
                  </div>`
                )
                .join("")}
              ${warnings
                .map(
                  (w) => `<div class="issue-item level-warning">
                    <div class="t-label text-warning">Требует внимания</div>
                    <div class="t-body">${esc(w)}</div>
                  </div>`
                )
                .join("")}
            </div>`
          : `<div class="info-banner tone-ok">
              <span>Спецификация проверена: ширина, толщина, втулка и объём соответствуют параметрам производства.</span>
            </div>`;

      const replyComposerHtml = state.replyOpen
        ? `<div class="card card-subtle card-compact stack-12">
            <div class="t-label">Готовый текст ответа клиенту (${esc(humanChannel(selected.channel))})</div>
            <textarea class="textarea" id="intakeReplyText" rows="3">${esc(state.replyDraft || buildDefaultReply(selected, parsed))}</textarea>
            <div class="row-8 justify-end">
              <button type="button" class="btn btn-sm btn-secondary" data-intake-reply-cancel="1">Скрыть</button>
              <button type="button" class="btn btn-sm btn-primary" data-intake-reply-send="1">
                ${icon("copy", { size: 14 })}
                <span>Скопировать и отправить</span>
              </button>
            </div>
          </div>`
        : "";

      const similarList = selected.similar_orders || [];
      const similarHtml = state.showSimilar
        ? `<div class="card card-padded stack-12">
            ${SectionHeader({
              title: "Похожие прошлые заказы клиента",
              count: similarList.length,
              compact: true,
            })}
            ${
              similarList.length === 0
                ? `<div class="t-label text-secondary">Предыдущих заказов по этому клиенту не найдено.</div>`
                : `<table class="data-table is-compact">
                    <thead>
                      <tr>
                        <th>Заказ</th>
                        <th>Продукция</th>
                        <th class="align-right">Объём</th>
                        <th class="align-right">Сумма</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${similarList
                        .map(
                          (o) => `<tr>
                            <td>
                              <div class="cell-stack">
                                <span>${EntityLink("order", o.order_code, o.order_code)}</span>
                                <span class="cell-sub">${esc(fmtIsoDate(o.date_iso))}</span>
                              </div>
                            </td>
                            <td>
                              <div class="cell-stack">
                                <span>${esc(humanSku(o.sku_code))}</span>
                                <span class="cell-sub">${esc(fmtInt(o.width_mm))} мм · ${esc(fmtInt(o.micron))} мкм</span>
                              </div>
                            </td>
                            <td class="align-right num">${esc(fmtWeight(o.qty_kg))}</td>
                            <td class="align-right num">${esc(fmtMoney(o.amount_rub))}</td>
                          </tr>`
                        )
                        .join("")}
                    </tbody>
                  </table>`
            }
          </div>`
        : "";

      rightHtml = `
        <div class="card card-padded stack-16">
          <div class="row-between items-start row-wrap">
            <div class="stack-4">
              <div class="t-h2">${clientId ? EntityLink("client", clientId, clientName) : esc(clientName)}</div>
              <div class="t-caption text-tertiary">
                ${esc(humanChannel(selected.channel))} · ${esc(fmtRelDate(selected.day_offset ?? 0, selected.time || ""))} · ответственный: ${esc(humanAdmin(selected.assigned_admin))}
              </div>
            </div>
            ${StatusChip(eff.label, eff.tone)}
          </div>

          <div class="quote-card">
            <div class="quote-text">${esc(selected.raw_text)}</div>
            <div class="quote-meta">Отправитель: ${esc(selected.sender_name)}${selected.wait_minutes ? ` · в очереди ${fmtInt(selected.wait_minutes)} мин` : ""}</div>
          </div>

          ${statusBanner}
        </div>

        <div class="card card-padded stack-16">
          <div class="row-between items-start row-wrap">
            <div class="stack-4">
              <h2 class="t-h2">Черновик заказа</h2>
              <div class="t-caption text-tertiary">Автоматический разбор текста заявки и сверка с матрицей цеха</div>
            </div>
            ${parseChip}
          </div>

          <div class="draft-fields-grid">
            <div class="draft-field-box${!clientId ? " has-issue" : ""}">
              <span class="t-caption text-tertiary">Клиент</span>
              <span class="t-body-strong">${clientId ? EntityLink("client", clientId, clientName) : esc(clientName || "Не распознан")}</span>
            </div>
            <div class="draft-field-box${!skuCode ? " has-issue" : ""}">
              <span class="t-caption text-tertiary">Продукция</span>
              <span class="t-body-strong">${esc(skuTitle)}</span>
            </div>
            <div class="draft-field-box${!ext.width_mm || !ext.micron ? " has-issue" : ""}">
              <span class="t-caption text-tertiary">Ширина и толщина</span>
              <span class="t-body-strong num">${esc(widthStr)} × ${esc(micronStr)}</span>
            </div>
            <div class="draft-field-box${blockers.some((b) => b.toLowerCase().includes("втулк")) ? " has-issue" : ""}">
              <span class="t-caption text-tertiary">Втулка</span>
              <span class="t-body-strong num">${esc(coreStr)}</span>
            </div>
            <div class="draft-field-box${!ext.qty_kg && !ext.qty_rolls ? " has-issue" : ""}">
              <span class="t-caption text-tertiary">Объём заказа</span>
              <span class="t-body-strong num">${esc(qtyStr)}</span>
            </div>
            <div class="draft-field-box">
              <span class="t-caption text-tertiary">Прайс и оценка суммы</span>
              <span class="t-body-strong num">${
                priceVal
                  ? `${esc(fmtMoneyExact(priceVal))}/кг${estAmount ? ` · ${esc(fmtMoney(estAmount))}` : ""}`
                  : "По прайсу"
              }</span>
              <span class="t-caption text-tertiary">${esc(ext.payment_type || "Безналичный расчёт")}</span>
            </div>
          </div>

          ${issuesHtml}

          <div class="row-12 row-wrap">
            <button type="button" class="btn btn-primary" data-intake-create="1"${eff.key === "created" ? " disabled" : ""}>
              ${icon("check", { size: 15 })}
              <span>${eff.key === "created" ? "Заказ создан" : "Создать заказ"}</span>
            </button>
            <button type="button" class="btn btn-secondary" data-intake-reply-toggle="1">
              ${icon("message-circle", { size: 15 })}
              <span>Запросить уточнение у клиента</span>
            </button>
            <button type="button" class="btn btn-ghost" data-intake-similar-toggle="1">
              <span>${state.showSimilar ? "Скрыть прошлые заказы" : "Похожие прошлые заказы клиента"}</span>
            </button>
          </div>

          ${replyComposerHtml}
        </div>

        ${similarHtml}
      `;
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="t-h1">Входящие заявки</h1>
          <div class="t-label text-secondary">Обращения клиентов за сегодня, проверка спецификаций и создание заказов</div>
        </div>
      </div>

      <div class="toolbar-bar">
        ${chipsHtml}
      </div>

      <div class="grid-12 items-start">
        <div class="col-5">
          <div class="inbox-list" role="listbox" aria-label="Список входящих заявок">
            ${listHtml}
          </div>
        </div>
        <div class="col-7 stack-16">
          ${rightHtml}
        </div>
      </div>
    `;
  }

  async function selectMessage(msgId) {
    state.selectedId = Number(msgId);
    state.replyOpen = false;
    state.replyDraft = "";
    const msg = messages.find((m) => m.msg_id === state.selectedId);
    renderView();
    if (msg && !state.parsedCache.has(msg.msg_id)) {
      await ensureParsed(msg);
      renderView();
    }
  }

  async function handleClick(e) {
    const filterBtn = e.target.closest("[data-intake-filter]");
    if (filterBtn && container.contains(filterBtn)) {
      const next = filterBtn.getAttribute("data-intake-filter");
      if (next && next !== state.filter) {
        state.filter = next;
        state.replyOpen = false;
        const first = filterMessages(next)[0];
        state.selectedId = first ? first.msg_id : null;
        renderView();
        if (first && !state.parsedCache.has(first.msg_id)) {
          await ensureParsed(first);
          renderView();
        }
      }
      return;
    }

    const itemBtn = e.target.closest("[data-intake-select]");
    if (itemBtn && container.contains(itemBtn)) {
      await selectMessage(itemBtn.getAttribute("data-intake-select"));
      return;
    }

    const selected = messages.find((m) => m.msg_id === state.selectedId);
    if (!selected) return;
    const parsed = state.parsedCache.get(selected.msg_id) || (await ensureParsed(selected));

    if (e.target.closest("[data-intake-similar-toggle]")) {
      state.showSimilar = !state.showSimilar;
      renderView();
      return;
    }

    if (e.target.closest("[data-intake-reply-toggle]")) {
      state.replyOpen = !state.replyOpen;
      state.replyDraft = buildDefaultReply(selected, parsed);
      renderView();
      return;
    }

    if (e.target.closest("[data-intake-reply-cancel]")) {
      state.replyOpen = false;
      renderView();
      return;
    }

    if (e.target.closest("[data-intake-reply-send]")) {
      const ta = container.querySelector("#intakeReplyText");
      const replyText = (ta ? ta.value : state.replyDraft).trim();
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function" && replyText) {
        navigator.clipboard.writeText(replyText).catch(() => {});
      }
      setIntakeAction(selected.msg_id, { status: "replied", reply_text: replyText });
      state.replyOpen = false;
      showToast("Ответ скопирован и отмечен как отправленный клиенту");
      if (typeof ctx?.refreshShell === "function") ctx.refreshShell();
      renderView();
      return;
    }

    if (e.target.closest("[data-intake-create]")) {
      const blockers = parsed?.blockers || [];
      if (blockers.length > 0) {
        const ok = await showConfirmDialog({
          title: "В заявке есть ошибки спецификации",
          message: `Обнаружены замечания: ${blockers.map(humanizeIssueText).join("; ")}. Всё равно создать черновик заказа в системе?`,
          confirmLabel: "Создать черновик",
          cancelLabel: "Уточнить у клиента",
          tone: "danger",
        });
        if (!ok) {
          state.replyOpen = true;
          state.replyDraft = buildDefaultReply(selected, parsed);
          renderView();
          return;
        }
      }

      const ext = parsed?.extracted || {};
      const skuCode = parsed?.detected_sku || "STR-500-23";
      const skuCfg = skus.find((s) => s.sku_code === skuCode) || skus[0] || {};
      const qtyKg = Number(ext.qty_kg) || (Number(ext.qty_rolls) || 40) * (Number(skuCfg.std_roll_net_kg) || 16);
      const unitPrice = Number(ext.recommended_price_rub_kg) || Number(skuCfg.list_price_rub_kg) || 180;
      const amountRub = Math.round(qtyKg * unitPrice);
      const nextId = 4300 + (selected.msg_id % 900);
      const orderCode = selected.linked_order_code || `ЗК-26-0${nextId}`;

      const newOrder = {
        order_id: nextId,
        order_code: orderCode,
        client_id: parsed?.client?.client_id ?? selected.client_id ?? 44,
        client_name: parsed?.client?.name || selected.client_name || selected.sender_name,
        stage: "new",
        sku_code: skuCode,
        sku_name: humanSku(skuCode),
        spec_short: `${ext.width_mm || skuCfg.width_mm || 500} мм · ${ext.micron || skuCfg.micron || 23} мкм · втулка ${ext.core_mm || 76}`,
        width_mm: ext.width_mm || skuCfg.width_mm || 500,
        micron: ext.micron || skuCfg.micron || 23,
        core_mm: ext.core_mm || 76,
        qty_kg: qtyKg,
        qty_rolls: ext.qty_rolls || Math.max(1, Math.round(qtyKg / (Number(skuCfg.std_roll_net_kg) || 20))),
        unit_price_rub_kg: unitPrice,
        list_price_rub_kg: Number(skuCfg.list_price_rub_kg) || unitPrice,
        discount_pct: 0,
        amount_rub: amountRub,
        margin_pct: Number(skuCfg.target_margin_pct) || 22,
        admin_id: selected.assigned_admin || "ADM-1",
        admin_name: humanAdmin(selected.assigned_admin || "ADM-1"),
        created_day_offset: 0,
        created_time: selected.time || "09:14",
        due_day_offset: 3,
        channel: selected.channel,
        payment_type: ext.payment_type || "Предоплата (Безнал)",
        intake_text: selected.raw_text,
        issues: blockers.map(humanizeIssueText),
        has_issues: blockers.length > 0,
      };

      const created = addCreatedOrder(newOrder);
      const finalCode = created?.order_code || orderCode;
      setIntakeAction(selected.msg_id, { status: "created", order_code: finalCode });
      state.replyOpen = false;
      showToast(`Заказ ${finalCode} создан`);
      if (typeof ctx?.refreshShell === "function") ctx.refreshShell();
      renderView();
    }
  }

  let disposed = false;
  container.addEventListener("click", handleClick);
  renderView();
  if (state.selectedId) {
    const initialMsg = messages.find((m) => m.msg_id === state.selectedId);
    if (initialMsg) {
      ensureParsed(initialMsg).then(() => {
        if (!disposed) renderView();
      });
    }
  }

  return () => {
    disposed = true;
    container.removeEventListener("click", handleClick);
  };
}
