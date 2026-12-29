// FactoryCore Spatial AI v6 — УЗЕЛ 2: Персональный ИИ-Ассистент Руководителя
// 1. Режим «4 блока Г-Pro 3» (plate_gpro3.jpg + WebGL2 mode 2): попиксельное наложение цифр, барабана, стакана, тумблера,
//    кольца и радара без перегруза текстом + плашка ИИ строго ВНИЗУ экрана (ai-bottom-dock).
// 2. Режим «Чистый экран ИИ-Ассистента» (plate_ai_solo.jpg + WebGL2 mode 3): на экране ТОЛЬКО объёмная изогнутая
//    3D-хрустальная плита ИИ с радужной волной и вводом прямо внутри выточенного стеклянного желоба.

import {
  getData,
  getPendingDecisions,
  resolveDecision,
  undoDecision,
  askQuestion,
} from "./data.js";
import {
  fmtMoney,
  fmtInt,
  fmtPct,
  fmtTons,
  humanAdmin,
  humanBrigade,
  esc,
} from "./format.js";
import { glyph } from "./icons.js?v=12";
import { renderOdometerHtml } from "./visuals.js?v=12";

export function renderNodeCopilot(domLayer, bottomDockSlot, stageFrameEl, ctx) {
  const {
    session,
    showToast,
    openTelegramModal,
    openForensicModal,
    webglStage,
    stageFx,
    onScreenModeChange,
  } = ctx;

  const store = getData();
  const today = store.today;
  const ov = store.overview;
  const adm = ov.full_v2.admin;
  const acc = ov.full_v2.accounting;
  const exe = ov.full_v2.executive;
  const scReal = ov.roi.scenarios.realistic;

  const roleId = session.id || session.roleId || "director";
  let screenMode = ctx.initialViewMode === "ai_solo" ? "ai_solo" : "blocks";
  let toggleSwitchState = true;
  const resolvedActions = new Set();
  let lastAiExchange = null;

  function fmtMln(rub) {
    return `${(rub / 1e6).toFixed(2).replace(".", ",")}\u00A0млн\u00A0₽`;
  }

  function cleanMarkdownText(md) {
    return String(md || "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\bADM-[1-5]\b/g, (code) => humanAdmin(code))
      .replace(/\bBR-[1-4]\b/g, (code) => humanBrigade(code))
      .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
      .trim();
  }

  function buildRoleModel(activeRole) {
    const pToday = today.periods.today;
    const prodSum = today.production_24h.summary;
    const br3 = exe.brigade_summary["BR-3"];
    const pendingDecs = getPendingDecisions();
    const sibDec = pendingDecs[0];

    if (activeRole === "sales") {
      return {
        topSummary: "Прайс первичной гранулы · Контроль скидок и скорости ответа",
        dockHeadline: "Кузнецова И. дала 60% всех скидок ниже прайса (−7,1 млн ₽) · 3 чата ждут >45 мин",
        prompts: [
          "Кто из менеджеров больше всех сливал маржу в июле?",
          "Сколько заявок потеряли из-за долгого ответа?",
          "Сколько дублей клиентов найдено в базе?",
          "Какая выручка и тоннаж за весь год?",
        ],
        s1: {
          glyph: "granuleMargin",
          title: "Маржа и Скидки",
          topCallout: "89% прайс",
          botCallout: "−11,8 млн",
          drum: `+${fmtMln(ov.detected_losses_v2_rub.price_leakage)}`,
          btn: "Лимит 5,5%",
          actId: "rop-limit",
          toast: "Автоблокировка скидок >5,5% без визы РОПа подтверждена",
        },
        s2: {
          beakerMain: fmtMln(pToday.orders_rub),
          beakerSub: `${fmtInt(pToday.orders_count)} заявок`,
          caption: "Поток продаж · 89% авто за 0,4 сек",
          switchHint: "Авто-КП",
        },
        s3: {
          glyph: "stopGate",
          title: "Горящие Чаты",
          ringMain: "3 чата",
          ringSub: "ждут >45 мин",
          caption: "МегаПак и СтройИзол · 1,42 млн ₽",
          btn: "Разослать КП",
          actId: "rop-sla",
          toast: "3 готовых коммерческих расчёта отправлены клиентам в WhatsApp",
        },
        s4: {
          glyph: "qrRoll",
          title: "Гигиена Базы 1С",
          caption: `${fmtInt(adm.dup_clients_found)} дубля ИНН · Кузнецова 183 зак.`,
          btn: "В Telegram",
        },
      };
    }

    if (activeRole === "chief_accountant") {
      return {
        topSummary: "Трёхсторонняя сверка: Банк ↔ УПД (НДС 22% / 425-ФЗ) ↔ Тензовесы",
        dockHeadline: `Сцеплено ${fmtInt(acc.auto_matched_cnt)} выписок 3-х лиц · Перехват перевеса весов +6,68 млн ₽`,
        prompts: [
          "Сколько подарили клиентам на перевесе в УПД?",
          "Сколько ошибок НДС 22% и перевыставленных УПД было?",
          "Сколько должна «СибСнаб-Урал» и с какого числа?",
          "Сколько претензий ТОРГ-2 без УКД?",
        ],
        s1: {
          glyph: "bankVat",
          title: "Вычеты НДС и УКД",
          topCallout: "НДС 22%",
          botCallout: `${fmtInt(acc.missing_ukd_cnt)} без УКД`,
          drum: `+${fmtMln(acc.missing_ukd_vat_rub + acc.weight_underbill_rub)}`,
          btn: "Пакет УКД",
          actId: "acc-ukd",
          toast: "Корректировочные УКД по актам ТОРГ-2 сформированы для ЭДО Диадок",
        },
        s2: {
          beakerMain: `+${fmtMln(pToday.cash_rub)}`,
          beakerSub: `${fmtInt(pToday.cash_count)} плат.`,
          caption: `Банк 3-х лиц · ${fmtInt(acc.auto_matched_cnt)} сцеплено`,
          switchHint: "Сцепка ≥95%",
        },
        s3: {
          glyph: "platformScale",
          title: "Весы ↔ УПД",
          ringMain: "+195 кг",
          ringSub: "+6,68 млн/г",
          caption: `${fmtInt(ov.data_quality.issues.clients_legacy_20pct_tax_regime)} старых карточек 20%`,
          btn: "Ставка 22%",
          actId: "acc-vat22",
          toast: "Устаревшие карточки контрагентов переведены на ставку НДС 22%",
        },
        s4: {
          glyph: "stopGate",
          title: "Дебиторка >30 дн.",
          caption: `Просрочка ${fmtMln(pToday.overdue_debt_rub)} · СибСнаб 34 дн.`,
          btn: "В Telegram",
        },
      };
    }

    if (activeRole === "production") {
      return {
        topSummary: "6 линий экструзии рукавной плёнки · Энергобаланс кВт·ч/кг и смены",
        dockHeadline: `Бригада 3 (Громов): брак ${fmtPct(br3.avg_scrap_pct)} против нормы 3,4% и ${fmtInt(exe.offbook_suspect_count)} ночных смен >0,72 кВт·ч/кг`,
        prompts: [
          "Какая бригада даёт больше всего брака за год?",
          "Сколько подозрительных ночных смен по электроэнергии?",
          "Сколько рулонов взвешено вручную в обход весов?",
          "Какая выручка и тоннаж отгрузки за год?",
        ],
        s1: {
          glyph: "extruder",
          title: "Сырьё и Толщина мкм",
          topCallout: `${fmtPct(prodSum.plan_pct)} план`,
          botCallout: `−${fmtTons(exe.giveaway_kg / 1000)}`,
          drum: `+${fmtMln(exe.giveaway_est_rub)}`,
          btn: "Калибровка",
          actId: "prod-cal",
          toast: "Задание на калибровку толщины рукава передано на 6 линий экструзии",
        },
        s2: {
          beakerMain: fmtTons(prodSum.output_tons),
          beakerSub: "за сутки",
          caption: `День ${exe.day_avg_kgh} / Ночь ${exe.night_avg_kgh} кг/ч`,
          switchHint: "Лимит кВт·ч",
        },
        s3: {
          glyph: "rollCore",
          title: "Вторичка и Втулки",
          ringMain: fmtPct(br3.regrind_shrinkage_pct),
          ringSub: "усушка втор.",
          caption: "Флексо CI-6: экономия 42 кг",
          btn: "Ревизия",
          actId: "prod-reg",
          toast: "Назначено контрольное взвешивание бункера вторичной гранулы",
        },
        s4: {
          glyph: "extruder",
          title: "Радар Ночных Смен",
          caption: `Бригада 3: брак ${fmtPct(br3.avg_scrap_pct)} · 0,84 кВт·ч/кг`,
          btn: "В Telegram",
        },
      };
    }

    if (activeRole === "warehouse") {
      return {
        topSummary: "Электронные тензовесы отгрузки · Шлюз QR-маркировки рулонов",
        dockHeadline: `Перехвачено ${fmtInt(exe.manual_weight_rolls)} ручных вводов веса в обход весов и ${fmtInt(exe.warehouse_missing_qr_rolls)} пропусков QR`,
        prompts: [
          "Сколько рулонов на складе не пропикано по QR?",
          "Сколько подарили клиентам на перевесе в УПД?",
          "Какая бригада даёт больше всего брака?",
          "Сколько претензий ТОРГ-2 пришло без УКД?",
        ],
        s1: {
          glyph: "platformScale",
          title: "Весовой Шлюз УПД",
          topCallout: "96,5% авто",
          botCallout: `${fmtInt(exe.manual_weight_rolls)} ручн.`,
          drum: `+${fmtMln(acc.weight_underbill_rub)}`,
          btn: "Блок ручн.",
          actId: "wh-lock",
          toast: "Ручной ввод веса закрыт без ПИН-кода мастера смены",
        },
        s2: {
          beakerMain: fmtTons(prodSum.warehouse_ready_tons),
          beakerSub: `${fmtInt(prodSum.warehouse_ready_rolls)} рул.`,
          caption: `Отгружено сегодня: ${fmtTons(pToday.shipments_tons)}`,
          switchHint: "QR-ворота",
        },
        s3: {
          glyph: "rollCore",
          title: "Влажность Шпули",
          ringMain: "+0,4 кг",
          ringSub: `${fmtInt(exe.heavy_wet_cores_rolls)} втулок`,
          caption: "Защита от претензий ТОРГ-2",
          btn: "В сушку",
          actId: "wh-dry",
          toast: "Партия отсыревших картонных шпуль переведена на просушку",
        },
        s4: {
          glyph: "qrRoll",
          title: "Дисциплина QR",
          caption: `${fmtInt(exe.warehouse_missing_qr_rolls)} без пика · +${fmtInt(exe.warehouse_double_qr_rolls)} дублей`,
          btn: "В Telegram",
        },
      };
    }

    // DEFAULT: GENERAL DIRECTOR (Концепт Г-Pro 3)
    return {
      topSummary: `Выручка ${fmtMoney(ov.meta.revenue_no_vat_rub)} · Защищённый резерв ИИ +${fmtMln(scReal.annual_run_rate_rub)}/год`,
      dockHeadline: "Перехвачено 3 утечки на 1,39 млн ₽: демпинг Кузнецовой (−12%), перевес +195 кг и ночной брак Бригады 3 (10,3%)",
      prompts: [
        "Сколько должна «СибСнаб-Урал» и с какого числа?",
        "Кто из менеджеров больше всех сливал маржу в июле?",
        "Какая бригада даёт больше всего брака за год?",
        "Сколько мы подарили клиентам на перевесе в УПД?",
      ],
      rawDecision: sibDec,
      s1: {
        glyph: "granuleMargin",
        title: "Маржа и Демпинг",
        topCallout: "21,4%",
        botCallout: "−11,8 млн",
        drum: `+${fmtMln(scReal.annual_run_rate_rub)}`,
        btn: "Лимит 5,5%",
        actId: "dir-limit",
        toast: "Жёсткий порог скидки 5,5% по матрице гранулы активирован",
      },
      s2: {
        beakerMain: `+${fmtMln(pToday.cash_rub)}`,
        beakerSub: "в банке",
        caption: "Банк и НДС 22% · 41 авто-заявка",
        switchHint: "Авто 1С",
      },
      s3: {
        glyph: "platformScale",
        title: "Весы и Дебиторка",
        ringMain: "+195 кг",
        ringSub: "+6,68 млн/г",
        caption: "СибСнаб · 1,24 млн ₽ (34 дн.)",
        btn: resolvedActions.has("dir-stop-sib") ? "Стоп ВКЛ ✓" : "Стоп отгрузки",
        actId: "dir-stop-sib",
        isSibStop: true,
        toast: "Отгрузка ООО «СибСнаб-Урал» заблокирована в 1С до погашения просрочки",
      },
      s4: {
        glyph: "extruder",
        title: "Цех и Ночные Смены",
        caption: `Бригада 3: ${fmtPct(br3.avg_scrap_pct)} брак · ${fmtTons(prodSum.output_tons)}`,
        btn: "В Telegram",
      },
    };
  }

  async function runAiQuery(qText) {
    const q = (qText || "").trim();
    if (!q) return;
    const res = await askQuestion(q);
    let headline = cleanMarkdownText(res.headline || "Точный ответ по проверенной базе завода");
    let answer = cleanMarkdownText(res.answer_markdown || res.answer || res.summary || "");
    if (!answer && res.intent === "client_debt" && res.metrics) {
      const m = res.metrics;
      headline = `${m.client_name} · ИНН ${m.client_inn || "—"}`;
      answer = `Общая задолженность: ${fmtMoney(m.debt_rub)} · Просрочено: ${fmtMoney(m.overdue_rub)} (${fmtInt(m.max_overdue_days)} дн.) · Неоплаченных УПД: ${fmtInt(m.unpaid_upds_cnt)} шт. · Лимит: ${fmtMoney(m.credit_limit_rub)}`;
    }
    lastAiExchange = {
      question: q,
      headline,
      answer,
    };
    screenMode = "ai_solo";
    if (onScreenModeChange) onScreenModeChange(screenMode);
    render();
    stageFx.exciteAiWave();
  }

  function render() {
    const m = buildRoleModel(roleId);
    if (window.innerWidth <= 920) {
      const slot = document.querySelector(".rt-stage-slot");
      if (slot) slot.scrollTop = 0;
    }

    if (screenMode === "ai_solo") {
      // DEDICATED SOLO AI SCREEN ("на этом экране кроме неё ничего не должно быть")
      webglStage.setScene("ai_solo", 3);
      stageFx.setMode(3);
      stageFrameEl.classList.add("no-bottom-dock");
      bottomDockSlot.innerHTML = "";

      domLayer.innerHTML = `
        <!-- Header inside curved 3D wet-crystal slab (shifted down cleanly clear of top curved bevel) -->
        <div class="rt-pin c1-mob-slab c1-solo-head materialize" style="left:18.2%;top:26.8%;width:63.6%;display:flex;align-items:center;justify-content:space-between;gap:1cqw">
          <div style="display:flex;align-items:center;gap:0.6cqw">
            <span class="rt-glyph" style="color:var(--sys-cyan)">${glyph("aiSpark")}</span>
            <div>
              <div class="cqw-micro" style="color:var(--label-secondary)">ИИ-Ассистент · ${esc(session.title)} (${esc(session.person)})</div>
              <div class="cqw-headline">Прямой SQL-интеллект ООО «УралПолимерПак» · База: 342 761 запись</div>
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:0.5cqw;flex-shrink:0">
            <button class="rt-lens-tag" id="btnSoloTg" style="padding:0.32cqw 0.85cqw;font-size:0.74cqw">В Telegram</button>
            <button class="rt-lens-tag" id="btnBackBlocks" style="padding:0.32cqw 0.85cqw;font-size:0.74cqw">← К 4 блокам</button>
          </div>
        </div>

        <!-- Centerpiece Answer / Summary Zone below the Iridescent Wave (y: 41.5%..61.5%) -->
        <div class="rt-pin c1-mob-slab c1-solo-body materialize" style="left:18.0%;top:41.8%;width:64.0%;height:19.5%;display:flex;flex-direction:column;justify-content:space-between">
          ${
            lastAiExchange
              ? `
              <div style="overflow-y:auto;padding-right:0.4cqw">
                <div class="cqw-micro" style="color:var(--sys-cyan)">Запрос: «${esc(lastAiExchange.question)}»</div>
                <div class="cqw-title" style="margin-top:0.25cqw">${esc(lastAiExchange.headline)}</div>
                <div class="cqw-sub" style="margin-top:0.35cqw;white-space:pre-line;color:var(--label-primary)">${esc(lastAiExchange.answer)}</div>
              </div>
            `
              : `
              <div style="text-align:center;padding-top:0.4cqw">
                <div class="cqw-title">${esc(m.dockHeadline)}</div>
                <div class="c1-solo-kpis" style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.9cqw;margin-top:0.9cqw">
                  <div class="c1-solo-well" style="padding:0.55cqw;border-radius:0.7cqw;background:rgba(12,18,28,0.34);box-shadow:inset 0 1px 0 rgba(255,255,255,0.2)">
                    <div class="cqw-micro">Выручка без НДС</div>
                    <div class="cqw-headline tabular" style="margin-top:0.18cqw">${fmtMoney(ov.meta.revenue_no_vat_rub)}</div>
                  </div>
                  <div class="c1-solo-well" style="padding:0.55cqw;border-radius:0.7cqw;background:rgba(12,18,28,0.34);box-shadow:inset 0 1px 0 rgba(255,255,255,0.2)">
                    <div class="cqw-micro">Выявлено потерь ИИ</div>
                    <div class="cqw-headline tabular" style="margin-top:0.18cqw;color:var(--sys-amber)">${fmtMoney(Object.values(ov.detected_losses_v2_rub || {}).reduce((s, v) => s + (Number(v) || 0), 0))}</div>
                  </div>
                  <div class="c1-solo-well" style="padding:0.55cqw;border-radius:0.7cqw;background:rgba(12,18,28,0.34);box-shadow:inset 0 1px 0 rgba(255,255,255,0.2)">
                    <div class="cqw-micro">Возврат прибыли ИИ</div>
                    <div class="cqw-headline tabular" style="margin-top:0.18cqw;color:var(--sys-green)">+${fmtMoney(scReal.annual_run_rate_rub)}</div>
                  </div>
                </div>
              </div>
            `
          }

          <div style="display:flex;gap:0.45cqw;flex-wrap:wrap;justify-content:center">
            ${m.prompts
              .map((p) => `<button class="rt-lens-tag" data-solo-q="${esc(p)}">${esc(p)}</button>`)
              .join("")}
          </div>
        </div>

        <!-- LIVE PROMPT INPUT CENTERED SYMMETRICALLY INSIDE THE RAY-TRACED CARVED 3D CRYSTAL TROUGH -->
        <form id="soloTroughForm" class="rt-pin rt-trough-form c1-mob-slab c1-mob-trough" style="left:29.4%;top:63.3%;width:41.6%;height:6.5%">
          <input
            type="text"
            id="soloTroughInput"
            class="rt-trough-input"
            placeholder="Задайте вопрос ИИ по базе завода (выручка, скидки, смены, весы)..."
          />
          <button type="submit" class="rt-lens-tag" style="padding:0.42cqw 0.95cqw;font-size:0.76cqw;background:rgba(56,152,255,0.35);color:#fff">
            Спросить →
          </button>
        </form>
      `;

      domLayer.querySelector("#btnBackBlocks").onclick = () => {
        screenMode = "blocks";
        if (onScreenModeChange) onScreenModeChange(screenMode);
        render();
      };
      domLayer.querySelector("#btnSoloTg").onclick = () => openTelegramModal();

      domLayer.querySelectorAll("[data-solo-q]").forEach((chip) => {
        chip.onclick = (ev) => {
          webglStage.triggerShockwave(ev.clientX, ev.clientY, [0.45, 0.78, 1.0]);
          runAiQuery(chip.getAttribute("data-solo-q"));
        };
      });

      domLayer.querySelector("#soloTroughForm").onsubmit = (e) => {
        e.preventDefault();
        runAiQuery(domLayer.querySelector("#soloTroughInput").value);
      };

      const inp = domLayer.querySelector("#soloTroughInput");
      if (inp && window.innerWidth > 920) inp.focus();
      return;
    }

    // MODE 1: 4 VOLUMETRIC 3D WET-CRYSTAL BLOCKS (КОНЦЕПТ Г-PRO 3) + BOTTOM DOCKED AI BAR
    webglStage.setScene("gpro3", 2);
    stageFx.setMode(2);
    stageFrameEl.classList.remove("no-bottom-dock");

    domLayer.innerHTML = `
      <!-- Subtle Etched Role Telemetry Strip above Top Crystal Collector -->
      <div class="rt-pin cqw-micro c1-mob-summary-strip" style="left:26%;top:3.2%;width:48%;text-align:center;color:var(--label-secondary)">
        ${esc(m.topSummary)}
      </div>

      <div class="c1-mob-wrap c1-mob-grid-gpro">
        <!-- ==================== BLOCK 1: Маржа и Демпинг + 3D Crystal Drum ==================== -->
        <div class="c1-mob-wrap c1-mob-slab tone-emerald c1-gpro-card">
          <div class="rt-pin" style="left:11.0%;top:55.5%;width:16.8%;display:flex;align-items:center;gap:0.42cqw">
            <span class="rt-glyph" style="color:var(--sys-green)">${glyph(m.s1.glyph)}</span>
            <span class="cqw-headline">${esc(m.s1.title)}</span>
          </div>
          <div class="c1-mob-wrap c1-gpro-callouts">
            <div class="rt-pin cqw-micro tabular" style="left:22.1%;top:59.5%;color:var(--sys-green)">${esc(m.s1.topCallout)}</div>
            <div class="rt-pin cqw-micro tabular" style="left:21.5%;top:68.0%;color:var(--sys-amber)">${esc(m.s1.botCallout)}</div>
          </div>

          <!-- Rolling Odometer directly inside Block 1's Ray-Traced 3D Glass Drum Barrel -->
          <div class="rt-pin rt-drum-slot cqw-title" style="left:9.3%;top:72.6%;width:16.3%;height:6.9%;font-size:1.34cqw;font-weight:680">
            ${renderOdometerHtml(m.s1.drum, { drum: false })}
          </div>

          <!-- Clickable Ray-Traced Clear Crystal Button 1 -->
          <button class="rt-crystal-btn tone-emerald" id="btnGProSlab1" style="left:12.0%;top:81.6%;width:8.3%;height:4.3%;font-size:0.70cqw">
            ${esc(resolvedActions.has(m.s1.actId) ? `${m.s1.btn} ✓` : m.s1.btn)}
          </button>
        </div>

        <!-- ==================== BLOCK 2: Standing 3D Cyan Liquid Beaker + 3D Crystal Toggle ==================== -->
        <div class="c1-mob-wrap c1-mob-slab c1-gpro-card">
          <div class="c1-mob-only c1-gpro-mob-head">
            <span class="rt-glyph" style="color:var(--sys-cyan)">${glyph("bankVat")}</span>
            <span class="cqw-headline">Банк и Автопилот 1С</span>
          </div>
          <div class="rt-pin" style="left:35.3%;top:64.3%;width:8.2%;text-align:center;pointer-events:none">
            <div class="cqw-headline tabular" style="font-size:0.86cqw;color:#fff">${esc(m.s2.beakerMain)}</div>
            <div class="cqw-micro" style="color:rgba(235,248,255,0.88)">${esc(m.s2.beakerSub)}</div>
          </div>

          <div class="rt-pin cqw-sub" style="left:29.8%;top:76.6%;width:18.6%;text-align:center;font-size:0.73cqw">
            ${esc(m.s2.caption)}
          </div>

          <!-- Clickable Ray-Traced 3D Crystal Toggle Switch -->
          <div class="c1-mob-wrap c1-gpro-switch-row">
            <button
              class="rt-switch-hit ${toggleSwitchState ? "is-on" : ""}"
              id="btnGProSwitch"
              style="left:36.0%;top:81.8%;width:6.3%;height:4.1%"
              role="switch"
              aria-checked="${toggleSwitchState}"
              title="${esc(m.s2.switchHint)}"
            >
              <span class="rt-switch-dot"></span>
            </button>
            <div class="rt-pin cqw-micro" style="left:42.8%;top:82.7%;color:${toggleSwitchState ? "var(--sys-green)" : "var(--label-tertiary)"}">
              ${esc(m.s2.switchHint)}
            </div>
          </div>
        </div>

        <!-- ==================== BLOCK 3: 3D Glowing Crystal Torus Ring + Amber Crystal Button ==================== -->
        <div class="c1-mob-wrap c1-mob-slab tone-amber c1-gpro-card">
          <div class="rt-pin" style="left:52.0%;top:55.5%;width:17.8%;display:flex;align-items:center;justify-content:space-between">
            <div style="display:flex;align-items:center;gap:0.42cqw">
              <span class="rt-glyph" style="color:var(--sys-amber)">${glyph(m.s3.glyph)}</span>
              <span class="cqw-headline">${esc(m.s3.title)}</span>
            </div>
            ${m.rawDecision ? `<button class="rt-lens-tag" id="btnInspectSib">Линза ›</button>` : ""}
          </div>

          <!-- Inside the 3D Crystal Torus Ring -->
          <div class="rt-pin" style="left:55.4%;top:63.8%;width:9.6%;text-align:center;pointer-events:none">
            <div class="cqw-title tabular" style="font-size:1.12cqw">${esc(m.s3.ringMain)}</div>
            <div class="cqw-micro" style="color:var(--label-secondary)">${esc(m.s3.ringSub)}</div>
          </div>

          <div class="rt-pin cqw-sub" style="left:51.6%;top:76.6%;width:18.8%;text-align:center;font-size:0.73cqw">
            ${esc(m.s3.caption)}
          </div>

          <!-- Clickable Ray-Traced Glowing Amber Crystal Button 3 -->
          <button class="rt-crystal-btn tone-amber" id="btnGProSlab3" style="left:56.2%;top:81.6%;width:9.5%;height:4.3%;font-size:0.70cqw">
            ${esc(m.s3.btn)}
          </button>
        </div>

        <!-- ==================== BLOCK 4: 3D Etched Glass Radar + Sapphire Crystal Button ==================== -->
        <div class="c1-mob-wrap c1-mob-slab c1-gpro-card">
          <div class="rt-pin" style="left:72.2%;top:55.5%;width:19.0%;display:flex;align-items:center;gap:0.42cqw">
            <span class="rt-glyph" style="color:var(--sys-cyan)">${glyph(m.s4.glyph)}</span>
            <span class="cqw-headline">${esc(m.s4.title)}</span>
          </div>

          <div class="rt-pin cqw-sub" style="left:72.0%;top:76.6%;width:20.2%;text-align:center;font-size:0.73cqw">
            ${esc(m.s4.caption)}
          </div>

          <!-- Clickable Ray-Traced Glowing Sapphire Crystal Button 4 -->
          <button class="rt-crystal-btn tone-sapphire" id="btnGProSlab4" style="left:79.2%;top:81.6%;width:8.9%;height:4.3%;font-size:0.70cqw">
            ${esc(m.s4.btn)}
          </button>
        </div>
      </div>
    `;

    // DOCKED BOTTOM AI ASSISTANT BAR (ЧЁТКО ВНИЗУ ЭКРАНА)
    bottomDockSlot.innerHTML = `
      <footer class="ai-bottom-dock c1-copilot-dock materialize">
        <div class="ai-mini-orb" aria-hidden="true"></div>
        <div class="t-caption c1-dock-headline" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:430px;color:var(--label-primary)">
          ${esc(m.dockHeadline)}
        </div>

        <form id="bottomAiForm" class="c1-bottom-ai-form" style="flex:1;display:flex;align-items:center;gap:8px;min-width:230px">
          <input
            type="text"
            id="bottomAiInput"
            class="glass-input"
            style="flex:1"
            placeholder="Спросить ИИ по 342 761 записям завода..."
          />
          <button type="submit" class="glass-btn glass-btn-primary">Спросить</button>
        </form>

        <button class="glass-btn" id="btnOpenSoloAi" title="Открыть чистый экран ИИ-Ассистента">
          ${glyph("aiSpark")}
          <span class="hide-xs-label">Экран </span><span>ИИ</span>
        </button>
      </footer>
    `;

    // Bind 4-block interactions
    domLayer.querySelector("#btnGProSlab1").onclick = (ev) => {
      webglStage.triggerShockwave(ev.clientX, ev.clientY, [0.32, 0.9, 0.65]);
      resolvedActions.add(m.s1.actId);
      render();
      showToast(m.s1.toast, {
        onUndo() {
          resolvedActions.delete(m.s1.actId);
          render();
        },
      });
    };

    domLayer.querySelector("#btnGProSwitch").onclick = (ev) => {
      webglStage.triggerShockwave(ev.clientX, ev.clientY, [0.36, 0.85, 1.0]);
      toggleSwitchState = !toggleSwitchState;
      render();
      showToast(`${m.s2.switchHint}: ${toggleSwitchState ? "автопилот ВКЛ" : "ручной режим"}`);
    };

    const inspectBtn = domLayer.querySelector("#btnInspectSib");
    if (inspectBtn && m.rawDecision && openForensicModal) {
      inspectBtn.onclick = () => {
        const d = m.rawDecision;
        const det = d.details || {};
        openForensicModal({
          pill: d.title,
          title: `${d.client_name || d.entity_name} · ${fmtMoney(d.amount_rub)}`,
          raw: `Текущий долг: ${fmtMoney(det.client_debt_rub || d.amount_rub)} · Просрочка: ${fmtMoney(det.client_overdue_rub || 1240000)} (${fmtInt(det.overdue_days || 34)} дн.) · Лимит: ${fmtMoney(det.credit_limit_rub || 1500000)}.`,
          diagnosis: det.explanation || d.reason_short,
        });
      };
    }

    domLayer.querySelector("#btnGProSlab3").onclick = (ev) => {
      webglStage.triggerShockwave(ev.clientX, ev.clientY, [1.0, 0.72, 0.28]);
      resolvedActions.add(m.s3.actId);
      if (m.s3.isSibStop && m.rawDecision) {
        resolveDecision(m.rawDecision.id, "reject");
      }
      render();
      showToast(m.s3.toast, {
        onUndo() {
          resolvedActions.delete(m.s3.actId);
          if (m.s3.isSibStop && m.rawDecision) {
            undoDecision(m.rawDecision.id);
          }
          render();
        },
      });
    };

    domLayer.querySelector("#btnGProSlab4").onclick = (ev) => {
      webglStage.triggerShockwave(ev.clientX, ev.clientY, [0.32, 0.75, 1.0]);
      openTelegramModal();
    };

    bottomDockSlot.querySelector("#btnOpenSoloAi").onclick = () => {
      screenMode = "ai_solo";
      if (onScreenModeChange) onScreenModeChange(screenMode);
      render();
    };

    bottomDockSlot.querySelector("#bottomAiForm").onsubmit = (e) => {
      e.preventDefault();
      const val = bottomDockSlot.querySelector("#bottomAiInput").value;
      if ((val || "").trim()) {
        runAiQuery(val);
      } else {
        screenMode = "ai_solo";
        if (onScreenModeChange) onScreenModeChange(screenMode);
        render();
      }
    };
  }

  render();

  return () => {};
}
