// FactoryCore v4 — УЗЕЛ 1: Живой Оптический ИИ-Конвейер (Администратор ↔ Бухгалтер → 1С)
// Никаких CRM-таблиц и списков: 89% потока пролетает автоматически по оптической трубе,
// а на передний стеклянный слой Z+1 выталкиваются только перехваченные ИИ исключения на 1 клик.

import {
  getData,
  parseIntake,
  getIntakeAction,
  setIntakeAction,
  addCreatedOrder,
  isPaymentConfirmed,
  confirmPayment,
  confirmPaymentsBulk,
} from "./data.js";
import {
  fmtMoney,
  fmtInt,
  fmtPct,
  fmtWeight,
  humanSku,
  esc,
} from "./format.js";
import {
  renderOdometerHtml,
  updateOdometer,
  mountOpticalPipeline,
} from "./visuals.js?v=6";

export function renderNodePipeline(container, ctx) {
  const { session, showToast } = ctx;
  const store = getData();
  const today = store.today;
  const entities = store.entities;

  // Focus mode defaults to logged-in role ('admin' or 'accountant'), switchable in 1 tap to see full chain!
  const currentRoleId = session.id || session.roleId;
  let activeFocus = currentRoleId === "accountant" ? "accountant" : "admin";
  let autoCount = 41 + (store.createdOrders ? store.createdOrders.length : 0);
  let savedTodayRub = 284500;
  let resolvedLocalIds = new Set();
  let customInjectedExceptions = [];
  let pipelineCtrl = null;

  const LIVE_TEST_PRESETS = [
    {
      label: "Чистая заявка (пролетит сама в 1С)",
      text: "ООО АгроПак-Урал: стрейч 500мм 23мкм, 150 рулонов (~2400 кг), втулка 76мм, безнал по счёту",
    },
    {
      label: "Брак ТЗ: втулка 152 мм на стрейч",
      text: "ТД УралЛогистик просит стрейч 500мм 23мкм 120 рулонов, но на втулке 152мм срочно на завтра!",
    },
    {
      label: "Размытое «как в прошлый раз»",
      text: "Сань, привет! Это МегаПак, повтори как в прошлый раз 80 рулонов термоусадки, только чуть потолще, налом",
    },
    {
      label: "Флексопечать без коронации",
      text: "АО ПищеПром: флексопечать 6 цветов 600мм 50мкм, 2200 кг, без коронации чтобы дешевле",
    },
  ];

  function buildAdminExceptions() {
    const dirtyMsgs = (today.intake_today || []).filter(
      (m) => (m.is_dirty || m.wait_minutes > 45) && !getIntakeAction(m.id) && !resolvedLocalIds.has(`adm-${m.id}`)
    );
    const items = [...customInjectedExceptions];
    for (const m of dirtyMsgs) {
      if (items.length >= 3) break;
      items.push({
        uid: `adm-${m.id}`,
        msgId: m.id,
        pillText: m.is_dirty ? "Перехват брака ТЗ" : `Ждёт ответа ${m.wait_minutes} мин`,
        tone: m.is_dirty ? "critical" : "warning",
        sender: m.sender_name,
        channel: m.channel,
        time: m.time,
        rawText: m.raw_text,
        caughtText: m.dirty_reason || "Клиент ожидает подтверждения спецификации и цены по актуальному прайсу гранулы.",
        replyText:
          m.suggested_reply ||
          "Добрый день! Уточните, пожалуйста, точную толщину (мкм) и подтвердите стандартную втулку Ø 76 мм для запуска в цех.",
        primaryLabel: m.is_dirty ? "Отправить уточнение →" : "Подтвердить и пустить в 1С",
        isCleanable: !m.is_dirty,
      });
    }
    return items.slice(0, 3);
  }

  function buildAccountantExceptions() {
    const items = [];
    // 1. Unmatched 3rd-party / typo bank payments
    const unmatchedPays = (today.payments_today || [])
      .concat(entities.payments || [])
      .filter((p) => p.status === "unmatched" && !isPaymentConfirmed(p.pay_id) && !resolvedLocalIds.has(`pay-${p.pay_id}`));

    if (unmatchedPays.length > 0) {
      const topPay = unmatchedPays[0];
      const highConfIds = unmatchedPays.filter((p) => (p.confidence_pct || 0) >= 95).map((p) => p.pay_id);
      items.push({
        uid: `pay-${topPay.pay_id}`,
        kind: "payment",
        payId: topPay.pay_id,
        highConfIds,
        pillText: `Уверенность ИИ ${topPay.confidence_pct || 94}%`,
        tone: (topPay.confidence_pct || 94) >= 90 ? "ok" : "warning",
        title: `${topPay.payer_name} · +${fmtMoney(topPay.amount_rub)}`,
        sub: `Сцепка с ${topPay.matched_upd_code || `УПД #${topPay.matched_upd_id}`}`,
        diffLeft: `Назначение: «${topPay.purpose || topPay.purpose_text || "Оплата за плёнку по договору"}»`,
        diffRight: `ИИ-сверка: ${topPay.match_reason_ru || "Совпали связанный плательщик (3-е лицо) и сумма счёта"}`,
        primaryLabel: "Сцепить с УПД в 1 клик",
        bulkLabel: highConfIds.length > 1 ? `Сцепить все ≥95% (${fmtInt(highConfIds.length)})` : "",
      });
    }

    // 2. Scale weight gap intercept
    const weightUpds = (entities.upds || []).filter(
      (u) => u.unbilled_rub > 0 && !resolvedLocalIds.has(`w-${u.upd_id}`)
    );
    if (weightUpds.length > 0) {
      const u = weightUpds[0];
      items.push({
        uid: `w-${u.upd_id}`,
        kind: "weight",
        updCode: u.upd_code,
        unbilledRub: u.unbilled_rub,
        pillText: "Перехват перевеса весов",
        tone: "critical",
        title: `${u.client_name} · ${u.upd_code}`,
        sub: `Весы цеха: ${fmtWeight(u.actual_weighed_kg)} vs черновик ${fmtWeight(u.invoiced_kg)}`,
        diffLeft: `Без ИИ ушло бы бесплатно: +${fmtWeight(u.actual_weighed_kg - u.invoiced_kg)} полимера`,
        diffRight: `ИИ выровнял УПД по фактическим весам: сохранено +${fmtMoney(u.unbilled_rub)}`,
        primaryLabel: "Выпустить точный УПД",
      });
    }

    // 3. VAT 20% -> 22% (425-FZ) / EAEU 0% guard
    const vatUpds = (entities.upds || []).filter(
      (u) => (u.vat_issue || (u.expected_vat_rate !== undefined && u.vat_rate !== u.expected_vat_rate)) && !resolvedLocalIds.has(`vat-${u.upd_id}`)
    );
    if (vatUpds.length > 0) {
      const v = vatUpds[0];
      items.push({
        uid: `vat-${v.upd_id}`,
        kind: "vat",
        updCode: v.upd_code,
        pillText: "Автокоррекция НДС 22%",
        tone: "warning",
        title: `${v.client_name} · ${v.upd_code}`,
        sub: `Канал: ${v.doc_channel || "ЭДО Диадок"}`,
        diffLeft: `В старой карточке стояла ставка ${Math.round((v.vat_rate || 0.2) * 100)}% (риск отказа в вычете и заморозки оплаты на 23 дня)`,
        diffRight: `ИИ подставил законную ставку ${Math.round((v.expected_vat_rate || 0.22) * 100)}% до отправки клиенту`,
        primaryLabel: "Подтвердить ставку 22% и выгрузить",
      });
    }

    return items.slice(0, 3);
  }

  function renderDeckHtml() {
    if (activeFocus === "admin") {
      const list = buildAdminExceptions();
      if (list.length === 0) {
        return `
          <div class="glass-card exception-capsule materialize" style="grid-column:1 / -1;text-align:center;padding:30px">
            <div class="t-title-md">Все спорные заявки разобраны</div>
            <div class="t-caption" style="margin-top:6px">Оптический автопилот проводит входящий поток напрямую к Бухгалтеру и в 1С без очередей. Вбросьте новую заявку выше, чтобы проверить перехват!</div>
          </div>`;
      }
      return list
        .map(
          (item, i) => `
          <article class="glass-card glass-refractive exception-capsule materialize delay-${i + 1}" data-capsule-uid="${esc(item.uid)}">
            <div style="display:flex;flex-direction:column;gap:11px">
              <div class="exc-top">
                <span class="exc-pill tone-${item.tone}">${esc(item.pillText)}</span>
                <span class="t-micro">${esc(item.channel)} · ${esc(item.time)}</span>
              </div>
              <div class="t-title-md">${esc(item.sender)}</div>
              <div class="xray-diff">
                <div style="color:var(--ink-2)">«${esc(item.rawText)}»</div>
                <div style="color:var(--sys-${item.tone === "critical" ? "red" : "amber"});font-weight:580">
                  Рентген ИИ: ${esc(item.caughtText)}
                </div>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="glass-btn glass-btn-primary" style="flex:1" data-resolve-adm="${esc(item.uid)}">
                ${esc(item.primaryLabel)}
              </button>
            </div>
          </article>`
        )
        .join("");
    }

    // Accountant exceptions deck
    const accList = buildAccountantExceptions();
    if (accList.length === 0) {
      return `
        <div class="glass-card exception-capsule materialize" style="grid-column:1 / -1;text-align:center;padding:30px">
          <div class="t-title-md">Банк, весы и НДС 22% полностью сведены</div>
          <div class="t-caption" style="margin-top:6px">Ни одного зависшего платежа или расхождения с весами цеха — выгрузка в 1С идёт автоматически.</div>
        </div>`;
    }
    return accList
      .map(
        (item, i) => `
        <article class="glass-card glass-refractive exception-capsule materialize delay-${i + 1}" data-capsule-uid="${esc(item.uid)}">
          <div style="display:flex;flex-direction:column;gap:11px">
            <div class="exc-top">
              <span class="exc-pill tone-${item.tone}">${esc(item.pillText)}</span>
              <span class="t-micro">${esc(item.sub)}</span>
            </div>
            <div class="t-title-md">${esc(item.title)}</div>
            <div class="xray-diff">
              <div style="color:var(--ink-2)">${esc(item.diffLeft)}</div>
              <div style="color:var(--sys-green);font-weight:580">${esc(item.diffRight)}</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="glass-btn glass-btn-emerald" style="flex:1" data-resolve-acc="${esc(item.uid)}" data-kind="${esc(item.kind)}" data-pay-id="${item.payId || ""}" data-bonus="${item.unbilledRub || 18500}">
              ${esc(item.primaryLabel)}
            </button>
            ${
              item.bulkLabel
                ? `<button class="glass-btn" data-bulk-pays="${esc(item.highConfIds.join(","))}">${esc(item.bulkLabel)}</button>`
                : ""
            }
          </div>
        </article>`
      )
      .join("");
  }

  container.innerHTML = `
    <section class="glass-window workspace-window materialize">
      <div class="window-header">
        <div>
          <div class="node-tag tag-flow">Узел 1 · Бестабличный ИИ-Конвейер операционки</div>
          <h1 class="t-title-xl" style="margin-top:6px">Автопилот «Клиент → Админ → Бухгалтер → 1С»</h1>
        </div>

        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <div style="text-align:right">
            <div class="t-micro">Проведено без людей сегодня</div>
            <div class="t-title-md" style="margin-top:2px">
              ${renderOdometerHtml(`${autoCount} заявок`, { boxed: true, id: "pipeAutoOdo" })}
            </div>
          </div>
          <div style="text-align:right">
            <div class="t-micro">Перехвачено потерь за смену</div>
            <div class="t-title-md" style="margin-top:2px;color:var(--sys-green)">
              ${renderOdometerHtml(`+${fmtMoney(savedTodayRub)}`, { boxed: true, id: "pipeSavedOdo" })}
            </div>
          </div>
        </div>
      </div>

      <!-- Interactive 4-Station Optical Glass Relay Tube -->
      <div class="pipeline-stage">
        <div class="pipeline-canvas-wrap">
          <canvas class="pipeline-canvas" id="opticalPipeCanvas"></canvas>
          <div class="pipeline-nodes-row">
            <div class="glass-card pipe-station ${activeFocus === "admin" ? "is-focused" : ""}" data-station="0">
              <div class="station-ring ring-blue">1</div>
              <div class="t-body" style="font-weight:620">WhatsApp и Почта</div>
              <div class="t-micro">Голос · текст · реквизиты</div>
            </div>

            <div class="glass-card pipe-station ${activeFocus === "admin" ? "is-focused" : ""}" data-station="1">
              <div class="station-ring ring-blue">89%</div>
              <div class="t-body" style="font-weight:620">ИИ-Разбор Админа</div>
              <div class="t-micro">ИНН · втулка · прайс гранулы</div>
            </div>

            <div class="glass-card pipe-station ${activeFocus === "accountant" ? "is-focused" : ""}" data-station="2">
              <div class="station-ring ring-emerald">22%</div>
              <div class="t-body" style="font-weight:620">Сверка Бухгалтера</div>
              <div class="t-micro">Оплата · НДС · 3-и лица · весы</div>
            </div>

            <div class="glass-card pipe-station" data-station="3">
              <div class="station-ring ring-emerald">1С</div>
              <div class="t-body" style="font-weight:620">Готово в 1С и Цех</div>
              <div class="t-micro">0,4 сек · без ручного ввода</div>
            </div>
          </div>
        </div>

        <!-- Live Message Injector -->
        <div class="injector-bar">
          <input
            type="text"
            id="liveInjectInput"
            class="glass-input"
            style="flex:1;min-width:250px"
            placeholder="Вставьте любое сырое сообщение клиента из WhatsApp — посмотрите, как ИИ проведёт его по трубе..."
            value="${esc(LIVE_TEST_PRESETS[0].text)}"
          />
          <button class="glass-btn glass-btn-primary" id="btnLaunchPacket">Запустить в конвейер</button>
          <div class="injector-presets" style="width:100%;padding-top:4px">
            <span class="t-micro" style="margin-right:4px">Быстрый тест потока:</span>
            ${LIVE_TEST_PRESETS.map(
              (p, idx) => `<button class="preset-chip" data-preset-idx="${idx}">${esc(p.label)}</button>`
            ).join("")}
          </div>
        </div>
      </div>

      <!-- Z+1 Foreground Intercepted Exceptions Header + Focus Switch -->
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div>
          <div class="t-title-md">Передний слой внимания — только то, что ИИ остановил для человека</div>
          <div class="t-caption">Весь стандартный поток уже прошёл мимо вас напрямую в учётную систему</div>
        </div>
        <div class="glass-seg" id="pipeFocusSeg">
          <button class="glass-seg-btn ${activeFocus === "admin" ? "is-active" : ""}" data-focus="admin">
            Перехваты Админа (ТЗ и цена)
          </button>
          <button class="glass-seg-btn ${activeFocus === "accountant" ? "is-active" : ""}" data-focus="accountant">
            Перехваты Бухгалтера (Банк, НДС, Весы)
          </button>
        </div>
      </div>

      <!-- Z+1 Floating Glass Capsules -->
      <div class="exceptions-deck" id="exceptionsDeck">${renderDeckHtml()}</div>
    </section>
  `;

  const canvas = container.querySelector("#opticalPipeCanvas");
  const stationEls = container.querySelectorAll(".pipe-station");
  pipelineCtrl = mountOpticalPipeline(canvas, stationEls);

  function refreshDeck() {
    const deck = container.querySelector("#exceptionsDeck");
    if (deck) deck.innerHTML = renderDeckHtml();
    wireDeckButtons();
    container.querySelectorAll("#pipeFocusSeg .glass-seg-btn").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-focus") === activeFocus);
    });
    stationEls.forEach((st, idx) => {
      const focused = (activeFocus === "admin" && (idx === 0 || idx === 1)) || (activeFocus === "accountant" && idx === 2);
      st.classList.toggle("is-focused", focused);
    });
  }

  function bumpCounters(deltaAuto, deltaRub) {
    autoCount += deltaAuto;
    savedTodayRub += deltaRub;
    updateOdometer(container.querySelector("#pipeAutoOdo"), `${autoCount} заявок`);
    updateOdometer(container.querySelector("#pipeSavedOdo"), `+${fmtMoney(savedTodayRub)}`);
  }

  function wireDeckButtons() {
    container.querySelectorAll("[data-resolve-adm]").forEach((btn) => {
      btn.onclick = () => {
        const uid = btn.getAttribute("data-resolve-adm");
        const card = container.querySelector(`[data-capsule-uid="${uid}"]`);
        if (card) card.classList.add("is-flying-out");

        pipelineCtrl.injectPacket({
          isClean: true,
          stopStationIndex: 3,
          onComplete: () => bumpCounters(1, 24000),
        });

        setTimeout(() => {
          resolvedLocalIds.add(uid);
          customInjectedExceptions = customInjectedExceptions.filter((x) => x.uid !== uid);
          refreshDeck();
          showToast("Уточнение отправлено клиенту — заявка передана Бухгалтеру", {
            onUndo: () => {
              resolvedLocalIds.delete(uid);
              bumpCounters(-1, -24000);
              refreshDeck();
            },
          });
        }, 260);
      };
    });

    container.querySelectorAll("[data-resolve-acc]").forEach((btn) => {
      btn.onclick = () => {
        const uid = btn.getAttribute("data-resolve-acc");
        const payId = Number(btn.getAttribute("data-pay-id") || 0);
        const bonus = Number(btn.getAttribute("data-bonus") || 18500);
        const card = container.querySelector(`[data-capsule-uid="${uid}"]`);
        if (card) card.classList.add("is-flying-out");
        if (payId) confirmPayment(payId);

        pipelineCtrl.injectPacket({
          isClean: true,
          stopStationIndex: 3,
          onComplete: () => bumpCounters(1, bonus),
        });

        setTimeout(() => {
          resolvedLocalIds.add(uid);
          refreshDeck();
          showToast("Сверка подтверждена — чистый документ выгружен в 1С", {
            onUndo: () => {
              resolvedLocalIds.delete(uid);
              bumpCounters(-1, -bonus);
              refreshDeck();
            },
          });
        }, 260);
      };
    });

    container.querySelectorAll("[data-bulk-pays]").forEach((btn) => {
      btn.onclick = () => {
        const ids = btn
          .getAttribute("data-bulk-pays")
          .split(",")
          .map(Number)
          .filter(Boolean);
        confirmPaymentsBulk(ids);
        pipelineCtrl.injectPacket({
          isClean: true,
          stopStationIndex: 3,
          onComplete: () => bumpCounters(ids.length, 62000),
        });
        refreshDeck();
        showToast(`Автоматом сцеплено и выгружено в 1С: ${fmtInt(ids.length)} платежей`);
      };
    });
  }

  // Station click switches focus smoothly
  stationEls.forEach((st) => {
    st.onclick = () => {
      const idx = Number(st.getAttribute("data-station"));
      activeFocus = idx === 2 ? "accountant" : "admin";
      refreshDeck();
    };
  });

  container.querySelectorAll("#pipeFocusSeg .glass-seg-btn").forEach((btn) => {
    btn.onclick = () => {
      activeFocus = btn.getAttribute("data-focus");
      refreshDeck();
    };
  });

  // Preset chips & Live Packet Launch!
  const inputEl = container.querySelector("#liveInjectInput");
  async function launchLiveMessage(rawText) {
    const txt = String(rawText || "").trim();
    if (!txt) return;
    const parsed = await parseIntake(txt);
    const isClean = parsed.status === "READY_FOR_1C";

    if (isClean) {
      pipelineCtrl.injectPacket({
        isClean: true,
        stopStationIndex: 3,
        onComplete: () => {
          addCreatedOrder({
            client_name: parsed.client ? parsed.client.name : "Клиент из WhatsApp",
            client_id: parsed.client ? parsed.client.client_id : 1,
            sku_code: parsed.detected_sku || "STR-500-23",
            sku_name: parsed.sku_name || humanSku(parsed.detected_sku || "STR-500-23"),
            width_mm: parsed.extracted.width_mm || 500,
            micron: parsed.extracted.micron || 23,
            core_mm: parsed.extracted.core_mm || 76,
            qty_kg: parsed.extracted.qty_kg || 2400,
            amount_rub: parsed.extracted.est_amount_no_vat_rub || 412800,
            raw_text: txt,
          });
          bumpCounters(1, 14500);
          showToast(
            `Чистая заявка (${parsed.client ? parsed.client.name : "Клиент"} · ${humanSku(parsed.detected_sku)}) за 0,4 сек прошла Админа и Бухгалтера → создана в 1С!`
          );
        },
      });
    } else {
      activeFocus = "admin";
      pipelineCtrl.injectPacket({
        isClean: false,
        stopStationIndex: 1,
        onComplete: () => {
          const reason = [...(parsed.blockers || []), ...(parsed.warnings || [])].join(" · ");
          customInjectedExceptions.unshift({
            uid: `custom-${Date.now()}`,
            pillText: "Живой перехват ИИ",
            tone: parsed.blockers && parsed.blockers.length ? "critical" : "warning",
            sender: parsed.client ? parsed.client.name : "Входящий WhatsApp",
            channel: "WhatsApp Live",
            time: "только что",
            rawText: txt,
            caughtText: reason || "Обнаружено отклонение параметров от технологической матрицы цеха",
            primaryLabel: "Отправить авто-уточнение клиенту →",
          });
          refreshDeck();
          showToast("ИИ остановил бракованную заявку на узле разбора ТЗ и вывел на передний слой!");
        },
      });
    }
  }

  container.querySelector("#btnLaunchPacket").onclick = () => launchLiveMessage(inputEl.value);
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") launchLiveMessage(inputEl.value);
  });

  container.querySelectorAll("[data-preset-idx]").forEach((chip) => {
    chip.onclick = () => {
      const preset = LIVE_TEST_PRESETS[Number(chip.getAttribute("data-preset-idx"))];
      if (preset) {
        inputEl.value = preset.text;
        launchLiveMessage(preset.text);
      }
    };
  });

  wireDeckButtons();

  return () => {
    if (pipelineCtrl) pipelineCtrl.destroy();
  };
}
