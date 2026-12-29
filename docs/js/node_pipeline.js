// FactoryCore Spatial AI v5 — УЗЕЛ 1: Живой органический поток (Поток 1А)
// Свободные чуть хаотичные струи жидкости без труб, которые подсобираются строго на 3 толстых 3D-хрустальных блоках
// («1. ИИ-Разбор Админа» -> «2. Сверка Бухгалтера» -> «Чистая выгрузка в 1С»), а сбои стекают вниз в 3 хрустальных блока решений.

import {
  getData,
  parseIntake,
  getIntakeAction,
  setIntakeAction,
  addCreatedOrder,
  isPaymentConfirmed,
  confirmPayment,
} from "./data.js";
import {
  fmtMoney,
  fmtInt,
  fmtWeight,
  esc,
} from "./format.js";
import { glyph } from "./icons.js?v=9";
import {
  renderOdometerHtml,
  updateOdometer,
  mountLivingFluidRiver,
} from "./visuals.js?v=9";

export function renderNodePipeline(container, ctx) {
  const { session, showToast, openForensicModal } = ctx;
  const store = getData();
  const today = store.today;
  const entities = store.entities;
  const acc = store.overview.full_v2.accounting;

  const roleId = session.id || session.roleId || "admin";
  // "all" shows the signature 3 cross-pipeline intercepts from Flow 1A; clicking Block 1 or Block 2 focuses that role
  let filterStage = "all";
  let showInjector = false;
  let autoOrdersCount = 41 + (store.createdOrders ? store.createdOrders.length : 0);
  // Base annual + live today intercepted savings shown on the 3D crystal drum (+6,68 млн ₽ base weight/1C autopilot)
  let savedRubTotal = acc.weight_underbill_rub || 6680000;
  const resolvedUids = new Set();
  const customInjected = [];
  let riverCtrl = null;

  const LIVE_TEST_PRESETS = [
    {
      label: "Чистая заявка → сразу в 1С",
      text: "ООО АгроПак-Урал: стрейч 500мм 23мкм, 150 рулонов (~2400 кг), втулка 76мм, безнал по счёту",
    },
    {
      label: "Брак шпули 152→76 мм",
      text: "ТД УралЛогистик просит стрейч 500мм 23мкм 120 рулонов, но на втулке 152мм срочно на завтра!",
    },
    {
      label: "Размытое «как в прошлый раз»",
      text: "Сань, привет! Это МегаПак, повтори как в прошлый раз 80 рулонов термоусадки, только потолще",
    },
    {
      label: "Флексопечать без коронации",
      text: "АО ПищеПром: флексопечать 6 цветов 600мм 50мкм, 2200 кг, без коронации чтобы дешевле",
    },
  ];

  function fmtMlnDrum(rub) {
    const mln = rub / 1e6;
    return `+ ${mln.toFixed(2).replace(".", ",")} млн ₽`;
  }

  function collectExceptionPool() {
    const pool = [...customInjected];

    // 1. Spec / Core diameter 152->76mm & dirty intake messages (Admin stage)
    const dirtyMsgs = (today.intake_today || []).filter(
      (m) => (m.is_dirty || m.wait_minutes > 45) && !getIntakeAction(m.id) && !resolvedUids.has(`adm-${m.id}`)
    );

    if (!resolvedUids.has("seed-core-152")) {
      const m0 = dirtyMsgs[0];
      pool.push({
        uid: "seed-core-152",
        stage: "admin",
        msgId: m0 ? m0.id : null,
        glyphName: "rollCore",
        glyphTone: "amber",
        title: "Ошибка ТЗ · Втулка 152→76 мм",
        subtitle: "ООО УралЛогистик · 120 рул. стрейча 500 мм",
        btnLabel: "Уточнить в WhatsApp",
        btnClass: "crystal-key-amber",
        bonusRub: 42000,
        lensTitle: "Перехват нестандартной шпули (намотчик стрейча)",
        lensRaw: m0
          ? m0.raw_text
          : "ТД УралЛогистик: стрейч 500мм × 23мкм, 120 рулонов на втулке 152мм срочно в ночную смену",
        lensDiagnosis:
          "Автомат резки стрейча работает на шпуле Ø 76 мм (152 мм — только джамбо-рулон). Запуск без уточнения дал бы 100% возврат партии.",
        toastMsg: "Уточнение по шпуле Ø 76 мм отправлено клиенту в WhatsApp",
      });
    }

    // 2. Price dumping below granule matrix (Admin / Sales price filter)
    if (!resolvedUids.has("seed-dumping-12")) {
      pool.push({
        uid: "seed-dumping-12",
        stage: "admin",
        glyphName: "granuleMargin",
        glyphTone: "amber",
        title: "Демпинг −12% к прайсу",
        subtitle: "Кузнецова И. · −148 тыс. ₽ маржи на партии",
        btnLabel: "Выровнять прайс",
        btnClass: "crystal-key-amber",
        bonusRub: 148000,
        lensTitle: "Защита маржи первичной гранулы ПВД/ЛПЭНП",
        lensRaw: "Черновик ЗК-26-04211: цена выставлена по старому майскому прайсу (−12% к текущей котировке гранулы).",
        lensDiagnosis:
          "ИИ остановил выгрузку счёта до ухода клиенту: пересчёт по актуальной матрице сохраняет 148 000 ₽ чистой маржи.",
        toastMsg: "Счёт выровнен по актуальному прайсу гранулы и передан в 1С",
      });
    }

    // 3. 3rd-party payment + Scale overweight +195 kg (Accountant stage)
    const unmatchedPays = (today.payments_today || [])
      .concat(entities.payments || [])
      .filter((p) => p.status === "unmatched" && !isPaymentConfirmed(p.pay_id) && !resolvedUids.has(`pay-${p.pay_id}`));

    const topPay = unmatchedPays[0];
    if (!resolvedUids.has("seed-bank-scale")) {
      pool.push({
        uid: "seed-bank-scale",
        stage: "accountant",
        payId: topPay ? topPay.pay_id : null,
        glyphName: "platformScale",
        glyphTone: "emerald",
        title: `Платёж 3-го лица · +${topPay ? fmtMoney(topPay.amount_rub) : "503 720 ₽"}`,
        subtitle: `Сцепка с ${topPay ? topPay.matched_upd_code || "УПД-03498" : "УПД-03498"} · Весы +195 кг`,
        btnLabel: "Провести в 1С",
        btnClass: "crystal-key-emerald",
        bonusRub: 41200,
        lensTitle: "Трёхсторонняя сверка: Банк ↔ УПД (НДС 22%) ↔ Тензовесы",
        lensRaw: topPay
          ? `${topPay.payer_name}: «${topPay.purpose || topPay.purpose_text || "Оплата за полимерную плёнку"}»`
          : "Оплата от связанного ИП за ООО СибСнаб + фактический вес рулонов на весах +195 кг к черновику.",
        lensDiagnosis:
          "ИИ сцепил платёж 3-го лица (точность 96%), проверил ставку НДС 22% (425-ФЗ) и доначислил +195 кг по тензовесам цеха.",
        toastMsg: "Платёж 3-го лица и весовой УПД проведены в 1С без ручной сверки",
      });
    }

    // Additional live dirty messages from today.json as replacements once top 3 are resolved
    for (const m of dirtyMsgs.slice(1)) {
      pool.push({
        uid: `adm-${m.id}`,
        stage: "admin",
        msgId: m.id,
        glyphName: "rollCore",
        glyphTone: m.is_dirty ? "coral" : "amber",
        title: `${m.sender_name}`,
        subtitle: m.dirty_reason || `Ожидает расчёта ${m.wait_minutes} мин · ${m.channel}`,
        btnLabel: m.is_dirty ? "Уточнить в WhatsApp" : "Пустить в 1С",
        btnClass: m.is_dirty ? "crystal-key-amber" : "crystal-key-emerald",
        bonusRub: 26500,
        lensTitle: `Входящий запрос · ${m.channel} (${m.time})`,
        lensRaw: m.raw_text,
        lensDiagnosis: m.dirty_reason || "ИИ распознал реквизиты и подготовил расчёт партии по прайсу.",
        toastMsg: `Заявка «${m.sender_name}» обработана ИИ`,
      });
    }

    // Additional scale weight underbilled UPDs from entities.json
    const weightUpds = (entities.upds || []).filter(
      (u) => u.unbilled_rub > 0 && !resolvedUids.has(`w-${u.upd_id}`)
    );
    for (const u of weightUpds.slice(0, 3)) {
      pool.push({
        uid: `w-${u.upd_id}`,
        stage: "accountant",
        glyphName: "platformScale",
        glyphTone: "coral",
        title: `Перевес весов · +${fmtWeight(u.actual_weighed_kg - u.invoiced_kg)}`,
        subtitle: `${u.client_name} · ${u.upd_code} (+${fmtMoney(u.unbilled_rub)})`,
        btnLabel: "Доначислить УПД",
        btnClass: "crystal-key-emerald",
        bonusRub: u.unbilled_rub,
        lensTitle: `Расхождение тензовесов и черновика ${u.upd_code}`,
        lensRaw: `Факт на платформенных весах: ${fmtWeight(u.actual_weighed_kg)} · В черновике счёта: ${fmtWeight(u.invoiced_kg)}.`,
        lensDiagnosis: `ИИ заблокировал отгрузку бесплатного перевеса полимера на сумму +${fmtMoney(u.unbilled_rub)} (НДС 22%).`,
        toastMsg: `${u.upd_code} выровнен по фактическим весам (+${fmtMoney(u.unbilled_rub)})`,
      });
    }

    const filtered =
      filterStage === "all" ? pool : pool.filter((item) => item.stage === filterStage);
    return filtered.slice(0, 3);
  }

  function renderExceptionsHtml() {
    const cards = collectExceptionPool();
    if (cards.length === 0) {
      return `
        <div class="crystal-slab exception-crystal-slab materialize" style="grid-column:1 / -1;align-items:center;text-align:center;justify-content:center">
          <div class="t-headline">Все перехваченные отклонения закрыты</div>
          <div class="t-caption">Живой поток уходит напрямую в 1С без участия человека. Откройте тест WhatsApp внизу, чтобы вбросить новую заявку.</div>
        </div>
      `;
    }

    return cards
      .map(
        (c) => `
        <article class="crystal-slab exception-crystal-slab materialize" data-exc-slab="${esc(c.uid)}">
          <div style="display:flex;flex-direction:column;gap:8px">
            <div class="slab-head">
              <div class="slab-title-wrap">
                <span class="glyph-chip tone-${esc(c.glyphTone)}">${glyph(c.glyphName)}</span>
                <h3 class="t-headline">${esc(c.title)}</h3>
              </div>
              <button class="preset-chip" data-open-lens="${esc(c.uid)}" title="Посмотреть исходник и рентген ИИ">Рентген ›</button>
            </div>
            <p class="t-subhead" style="padding-left:36px">${esc(c.subtitle)}</p>
          </div>

          <button class="glass-btn crystal-key ${esc(c.btnClass)}" data-resolve-exc="${esc(c.uid)}">
            ${esc(c.btnLabel)}
          </button>
        </article>
      `
      )
      .join("");
  }

  container.innerHTML = `
    <canvas id="livingRiverCanvas" class="living-river-canvas" aria-hidden="true"></canvas>

    <div class="flow1a-stage crystal-tabletop">
      <!-- UPPER LIVING FLUID RIVER & 3 GATHERED 3D WET-CRYSTAL BLOCKS -->
      <div class="flow1a-river-zone" id="riverZone">
        <!-- 3 Floating Source Pills (Left) -->
        <div class="flow1a-sources">
          <div class="source-crystal-pill" data-river-source="0">
            <span>WhatsApp</span>
            <span class="t-caption tabular">24 заявки</span>
          </div>
          <div class="source-crystal-pill" data-river-source="1">
            <span>Почта и ЭДО</span>
            <span class="t-caption tabular">15 писем</span>
          </div>
          <div class="source-crystal-pill" data-river-source="2">
            <span>Банк</span>
            <span class="t-caption tabular" style="color:var(--sys-cyan)">+7,11 млн ₽</span>
          </div>
        </div>

        <!-- Gathered Crystal Info Block 1: Admin AI -->
        <div class="crystal-slab flow-checkpoint-slab ${roleId === "admin" ? "is-active-focus" : ""}" data-river-block="0" id="chkAdmin">
          <div class="slab-head">
            <span class="checkpoint-step-num">1.</span>
            <span class="glyph-chip tone-cyan" title="Контроль шпули, ширины рулона и прайса гранулы">${glyph("rollCore")}</span>
          </div>
          <div>
            <h2 class="t-title-md">ИИ-Разбор Админа</h2>
            <p class="t-caption" style="margin-top:5px">89% авто · 0,4 сек · ИНН, ТЗ и Прайс</p>
          </div>
        </div>

        <!-- Floating Mid-Stream Order Tags positioned dynamically in the open gap between Block 1 and Block 2 -->
        <div class="midstream-tag" id="midTagTop">МегаПак · 4,8 т</div>
        <div class="midstream-tag" id="midTagBot" style="animation-delay:-2.1s">СибСнаб · 1,24 млн ₽</div>

        <!-- Gathered Crystal Info Block 2: Accountant AI -->
        <div class="crystal-slab flow-checkpoint-slab ${roleId === "accountant" ? "is-active-focus" : ""}" data-river-block="1" id="chkAcc">
          <div class="slab-head">
            <span class="checkpoint-step-num">2.</span>
            <span class="glyph-chip tone-emerald" title="Сверка банка, НДС 22% и тензовесов цеха">${glyph("bankVat")}</span>
          </div>
          <div>
            <h2 class="t-title-md">Сверка Бухгалтера</h2>
            <p class="t-caption" style="margin-top:5px">НДС 22% · Сцепка Банка и Весов 99%</p>
          </div>
        </div>

        <!-- Gathered Crystal Info Block 3: Clean 1C Output + 3D Cylindrical Drum Odometer -->
        <div class="crystal-slab flow-checkpoint-slab" data-river-block="2" id="chk1C" style="align-items:center;text-align:center">
          <div class="slab-title-wrap">
            <span class="glyph-chip tone-emerald">${glyph("erpSync")}</span>
            <span class="t-subhead" style="color:var(--label-primary);font-weight:560">
              Чистая выгрузка в 1С · <span id="flowAutoCount" class="tabular">${fmtInt(autoOrdersCount)}</span> заказ
            </span>
          </div>

          <div class="t-hero-num" id="flowDrumWrap">
            ${renderOdometerHtml(fmtMlnDrum(savedRubTotal), { drum: true, id: "flowSavedOdo" })}
          </div>

          <div class="t-micro">спасено за год · без ручного ввода</div>
        </div>
      </div>

      <!-- OPTIONAL LIVE WHATSAPP INJECTOR DRAWER -->
      <div id="injectorMount" style="display:none">
        <div class="injector-drawer materialize">
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <input
              type="text"
              id="liveInjectInput"
              class="glass-input"
              style="flex:1;min-width:260px"
              value="${esc(LIVE_TEST_PRESETS[0].text)}"
              placeholder="Вставьте сообщение клиента из WhatsApp — поток проверит шпулю, толщину и прайс..."
            />
            <button class="glass-btn glass-btn-primary" id="btnRunInject">Пустить в поток →</button>
          </div>
          <div class="preset-row">
            <span class="t-micro">Быстрые сценарии цеха:</span>
            ${LIVE_TEST_PRESETS.map(
              (p, idx) => `<button class="preset-chip" data-inject-preset="${idx}">${esc(p.label)}</button>`
            ).join("")}
          </div>
        </div>
      </div>

      <!-- BOTTOM ROW: 3 NEAT GATHERED 3D WET-CRYSTAL EXCEPTION SLABS -->
      <div class="flow1a-exceptions-grid" id="flowExceptionsGrid">
        ${renderExceptionsHtml()}
      </div>

      <!-- CLEAN BOTTOM CONTROL DOCK (ЧЁТКО ВНИЗУ) -->
      <footer class="ai-bottom-dock">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="t-micro">Фокус перехватов:</span>
          <button class="preset-chip" data-stage-filter="all" style="background:rgba(255,255,255,0.16);color:#fff">Весь поток</button>
          <button class="preset-chip" data-stage-filter="admin">1. Узел Админа</button>
          <button class="preset-chip" data-stage-filter="accountant">2. Узел Бухгалтера</button>
        </div>

        <div style="margin-left:auto;display:flex;align-items:center;gap:8px">
          <button class="glass-btn" id="btnToggleInjector">
            ⚡ Вбросить заявку из WhatsApp
          </button>
        </div>
      </footer>
    </div>
  `;

  const riverCanvas = container.querySelector("#livingRiverCanvas");
  const excGrid = container.querySelector("#flowExceptionsGrid");
  const drumWrap = container.querySelector("#flowDrumWrap");
  const autoCountEl = container.querySelector("#flowAutoCount");
  const chk1CEl = container.querySelector("#chk1C");

  const midTagTop = container.querySelector("#midTagTop");
  const midTagBot = container.querySelector("#midTagBot");
  const riverZoneEl = container.querySelector("#riverZone");

  function measureAnchors() {
    const srcEls = container.querySelectorAll("[data-river-source]");
    const blkEls = container.querySelectorAll("[data-river-block]");
    const excEls = container.querySelectorAll("[data-exc-slab]");

    const sources = Array.from(srcEls).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.right - 4, y: r.top + r.height * 0.5 };
    });

    const blkRects = Array.from(blkEls).map((el) => el.getBoundingClientRect());
    const blocks = blkRects.map((r) => ({
      cx: r.left + r.width * 0.5,
      cy: r.top + r.height * 0.5,
      w: r.width,
      h: r.height,
    }));

    // Keep mid-stream tags centered cleanly above/below the open gap between Block 1 and Block 2 (zero overlap!)
    if (blkRects.length >= 2 && riverZoneEl && midTagTop && midTagBot) {
      const zr = riverZoneEl.getBoundingClientRect();
      const gapCenterX = (blkRects[0].right + blkRects[1].left) * 0.5 - zr.left;
      const topY = blkRects[0].top - zr.top - 36;
      const botY = blkRects[0].bottom - zr.top + 14;
      midTagTop.style.left = `${(gapCenterX - midTagTop.offsetWidth * 0.5).toFixed(0)}px`;
      midTagTop.style.top = `${topY.toFixed(0)}px`;
      midTagBot.style.left = `${(gapCenterX - midTagBot.offsetWidth * 0.5).toFixed(0)}px`;
      midTagBot.style.top = `${botY.toFixed(0)}px`;
    }

    const exceptions = Array.from(excEls).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * 0.5, y: r.top + 4 };
    });

    return { sources, blocks, exceptions };
  }

  riverCtrl = mountLivingFluidRiver(riverCanvas, measureAnchors, {
    onAmbient1C() {
      chk1CEl.classList.remove("is-pulsing");
      void chk1CEl.offsetWidth;
      chk1CEl.classList.add("is-pulsing");
    },
  });

  function bindExceptionEvents() {
    const currentCards = collectExceptionPool();

    excGrid.querySelectorAll("[data-open-lens]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const uid = btn.getAttribute("data-open-lens");
        const item = currentCards.find((x) => x.uid === uid);
        if (item && openForensicModal) {
          openForensicModal({
            pill: item.title,
            title: item.lensTitle,
            raw: item.lensRaw,
            diagnosis: item.lensDiagnosis,
          });
        }
      };
    });

    excGrid.querySelectorAll("[data-resolve-exc]").forEach((btn) => {
      btn.onclick = () => {
        const uid = btn.getAttribute("data-resolve-exc");
        const item = currentCards.find((x) => x.uid === uid);
        if (!item) return;

        const slabEl = excGrid.querySelector(`[data-exc-slab="${CSS.escape(uid)}"]`);
        const r = slabEl ? slabEl.getBoundingClientRect() : btn.getBoundingClientRect();

        if (item.msgId) setIntakeAction(item.msgId, "resolved");
        if (item.payId) confirmPayment(item.payId);
        resolvedUids.add(uid);

        if (slabEl) slabEl.classList.add("is-flying-out");

        riverCtrl.triggerResolveSurge({
          fromX: r.left + r.width * 0.5,
          fromY: r.top + 16,
          onDone() {
            autoOrdersCount += 1;
            savedRubTotal += item.bonusRub || 35000;
            if (autoCountEl) autoCountEl.textContent = fmtInt(autoOrdersCount);
            updateOdometer(drumWrap, fmtMlnDrum(savedRubTotal));
            chk1CEl.classList.remove("is-pulsing");
            void chk1CEl.offsetWidth;
            chk1CEl.classList.add("is-pulsing");
          },
        });

        showToast(item.toastMsg, {
          onUndo() {
            resolvedUids.delete(uid);
            autoOrdersCount = Math.max(41, autoOrdersCount - 1);
            savedRubTotal = Math.max(6680000, savedRubTotal - (item.bonusRub || 35000));
            if (autoCountEl) autoCountEl.textContent = fmtInt(autoOrdersCount);
            updateOdometer(drumWrap, fmtMlnDrum(savedRubTotal));
            excGrid.innerHTML = renderExceptionsHtml();
            bindExceptionEvents();
          },
        });

        setTimeout(() => {
          excGrid.innerHTML = renderExceptionsHtml();
          bindExceptionEvents();
        }, 250);
      };
    });
  }

  function applyFilter(nextStage) {
    filterStage = nextStage;
    container.querySelectorAll("[data-stage-filter]").forEach((b) => {
      const active = b.getAttribute("data-stage-filter") === filterStage;
      b.style.background = active ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.07)";
      b.style.color = active ? "#ffffff" : "var(--label-secondary)";
    });
    container.querySelector("#chkAdmin").classList.toggle("is-active-focus", filterStage === "admin");
    container.querySelector("#chkAcc").classList.toggle("is-active-focus", filterStage === "accountant");
    excGrid.innerHTML = renderExceptionsHtml();
    bindExceptionEvents();
  }

  container.querySelectorAll("[data-stage-filter]").forEach((b) => {
    b.onclick = () => applyFilter(b.getAttribute("data-stage-filter"));
  });

  container.querySelector("#chkAdmin").onclick = () =>
    applyFilter(filterStage === "admin" ? "all" : "admin");
  container.querySelector("#chkAcc").onclick = () =>
    applyFilter(filterStage === "accountant" ? "all" : "accountant");

  // Collapsible WhatsApp Live Injector
  const injectorMount = container.querySelector("#injectorMount");
  const injectInput = container.querySelector("#liveInjectInput");

  container.querySelector("#btnToggleInjector").onclick = () => {
    showInjector = !showInjector;
    injectorMount.style.display = showInjector ? "block" : "none";
    if (showInjector && injectInput) injectInput.focus();
  };

  container.querySelectorAll("[data-inject-preset]").forEach((chip) => {
    chip.onclick = () => {
      const idx = Number(chip.getAttribute("data-inject-preset")) || 0;
      injectInput.value = LIVE_TEST_PRESETS[idx].text;
    };
  });

  container.querySelector("#btnRunInject").onclick = async () => {
    const raw = (injectInput.value || "").trim();
    if (!raw) return;
    const parsed = await parseIntake(raw);
    const hasWarnings = (parsed.warnings && parsed.warnings.length > 0) || !parsed.can_auto_submit;

    riverCtrl.injectPacket({
      isClean: !hasWarnings,
      onComplete() {
        if (!hasWarnings) {
          addCreatedOrder({
            client_name: parsed.client_name || "Клиент из WhatsApp",
            amount_rub: parsed.estimated_total_rub || 310000,
          });
          autoOrdersCount += 1;
          savedRubTotal += 25000;
          autoCountEl.textContent = fmtInt(autoOrdersCount);
          updateOdometer(drumWrap, fmtMlnDrum(savedRubTotal));
          chk1CEl.classList.remove("is-pulsing");
          void chk1CEl.offsetWidth;
          chk1CEl.classList.add("is-pulsing");
          showToast(`Заявка «${parsed.client_name || "Клиент"}» прошла поток в 1С за 0,4 сек!`);
        } else {
          const warnText =
            (parsed.warnings && parsed.warnings[0]) ||
            "Неполная спецификация рулона или нестандартная шпуля — остановлено фильтром Админа";
          customInjected.unshift({
            uid: `custom-${Date.now()}`,
            stage: "admin",
            glyphName: "rollCore",
            glyphTone: "coral",
            title: `Перехват ТЗ · ${parsed.client_name || "Новый запрос"}`,
            subtitle: warnText,
            btnLabel: "Уточнить в WhatsApp",
            btnClass: "crystal-key-amber",
            bonusRub: 32000,
            lensTitle: "Живой разбор вашей заявки ИИ-фильтром",
            lensRaw: raw,
            lensDiagnosis: warnText,
            toastMsg: "Уточнение отправлено клиенту — брак не допущен в цех",
          });
          filterStage = "all";
          excGrid.innerHTML = renderExceptionsHtml();
          bindExceptionEvents();
          showToast("ИИ перехватил ошибку в заявке и отвёл её в нижний хрустальный блок");
        }
      },
    });
  };

  bindExceptionEvents();

  return () => {
    if (riverCtrl) riverCtrl.destroy();
  };
}
