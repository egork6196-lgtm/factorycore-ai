// FactoryCore Spatial AI v5 — УЗЕЛ 2: Персональный ИИ-Ассистент Руководителя (Концепт Г-Pro 3)
// 1. Режим «4 хрустальных блока» (Г-Pro 3): просторная оптика без перегруза текстом + плашка ИИ строго ВНИЗУ (ai-bottom-dock).
// 2. Режим «Чистый экран ИИ-Ассистента» (ai_solo): на экране ТОЛЬКО изогнутая объёмная хрустальная консоль ИИ и ничего лишнего.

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
import { glyph } from "./icons.js?v=9";
import {
  renderOdometerHtml,
  renderMarginSplitSvg,
  renderConduitsManifoldSvg,
  mountAiWaveform,
} from "./visuals.js?v=9";

export function renderNodeCopilot(container, ctx) {
  const { session, showToast, openTelegramModal, openForensicModal, onScreenModeChange } = ctx;
  const store = getData();
  const today = store.today;
  const ov = store.overview;
  const adm = ov.full_v2.admin;
  const acc = ov.full_v2.accounting;
  const exe = ov.full_v2.executive;
  const scReal = ov.roi.scenarios.realistic;

  const roleId = session.id || session.roleId || "director";
  // "blocks" = 4 volumetric crystal slabs of Concept Г-Pro 3 + docked bottom AI bar
  // "ai_solo" = pure standalone curved crystal AI Assistant screen (zero other blocks on screen!)
  let screenMode = ctx.initialViewMode === "ai_solo" ? "ai_solo" : "blocks";
  let toggleSwitchState = true;
  const resolvedActions = new Set();
  let lastAiExchange = null;
  let waveCtrl = null;

  function fmtMlnShort(rub) {
    return `${(rub / 1e6).toFixed(2).replace(".", ",")}\u00A0млн\u00A0₽`;
  }

  function buildRoleGPro3Model(activeRole) {
    const pToday = today.periods.today;
    const prodSum = today.production_24h.summary;
    const br3 = exe.brigade_summary["BR-3"];
    const pendingDecs = getPendingDecisions();
    const sibDec = pendingDecs[0];

    if (activeRole === "sales") {
      return {
        dockHeadline: "Кузнецова И. дала 60% всех скидок ниже прайса (−7,1 млн ₽) · 3 лида ждут >45 мин",
        prompts: [
          "Кто из менеджеров больше всех сливал маржу в июле?",
          "Сколько заявок потеряли из-за долгого ответа?",
          "Сколько дублей клиентов найдено в базе?",
          "Какая выручка и тоннаж за весь год?",
        ],
        slab1: {
          glyph: "granuleMargin",
          tone: "amber",
          title: "Маржа и Скидки",
          topBranch: "В прайсе 89%",
          botBranch: "Демпинг −11,8 млн ₽",
          drumText: `+${fmtMlnShort(ov.detected_losses_v2_rub.price_leakage)}`,
          drumSub: "защита прайса гранулы",
          pillLabel: "Лимит скидки 5,5%",
          actionId: "rop-limit",
          toast: "Автоблокировка скидок >5,5% без визы РОПа подтверждена",
        },
        slab2: {
          glyph: "rollCore",
          tone: "cyan",
          title: "Входящий Поток",
          fillPct: 76,
          beakerMain: fmtMlnShort(pToday.orders_rub),
          beakerSub: `${fmtInt(pToday.orders_count)} заявок`,
          caption: "89% ТЗ разобрано ИИ за 0,4 сек",
          toggleLabel: "Авто-расчёт КП",
        },
        slab3: {
          glyph: "stopGate",
          tone: "amber",
          title: "Горящие Чаты",
          ringMain: "3 чата",
          ringSub: "ожидание >45 мин",
          caption: "МегаПак и СтройИзол · 1,42 млн ₽",
          btnLabel: "Разослать КП ИИ",
          btnTone: "amber",
          actionId: "rop-sla",
          toast: "3 готовых коммерческих расчёта отправлены клиентам в WhatsApp",
        },
        slab4: {
          glyph: "qrRoll",
          tone: "cyan",
          title: "Чистота Базы 1С",
          radarCallout: `${fmtInt(adm.dup_clients_found)} дубля ИНН`,
          radarSub: "размывают лимит долга",
          caption: `Пик демпинга: Кузнецова (${fmtInt(adm.admin_leaderboard["ADM-4"].price_leak_cnt)} зак.)`,
          btnLabel: "В Telegram",
          btnTone: "sapphire",
          isTelegram: true,
        },
      };
    }

    if (activeRole === "chief_accountant") {
      return {
        dockHeadline: `Сцеплено ${fmtInt(acc.auto_matched_cnt)} выписок 3-х лиц · Перехват перевеса весов +6,68 млн ₽`,
        prompts: [
          "Сколько подарили клиентам на перевесе в УПД?",
          "Сколько ошибок НДС 22% и перевыставленных УПД было?",
          "Сколько должна «СибСнаб-Урал» и с какого числа?",
          "Сколько претензий ТОРГ-2 без УКД?",
        ],
        slab1: {
          glyph: "bankVat",
          tone: "emerald",
          title: "Вычеты НДС и УКД",
          topBranch: "НДС 22% ОК",
          botBranch: `Без УКД ${fmtInt(acc.missing_ukd_cnt)} акт.`,
          drumText: `+${fmtMlnShort(acc.missing_ukd_vat_rub + acc.weight_underbill_rub)}`,
          drumSub: "возврат НДС и весов",
          pillLabel: "Выпустить пакет УКД",
          actionId: "acc-ukd",
          toast: "Корректировочные УКД по актам ТОРГ-2 сформированы для ЭДО Диадок",
        },
        slab2: {
          glyph: "bankVat",
          tone: "cyan",
          title: "Банк и 3-и Лица",
          fillPct: 82,
          beakerMain: `+${fmtMlnShort(pToday.cash_rub)}`,
          beakerSub: `${fmtInt(pToday.cash_count)} плат. сегодня`,
          caption: `${fmtInt(acc.auto_matched_cnt)} из ${fmtInt(acc.unmatched_total)} сцеплено авто`,
          toggleLabel: "Сцепка ≥95%",
        },
        slab3: {
          glyph: "platformScale",
          tone: "amber",
          title: "Весы ↔ УПД (425-ФЗ)",
          ringMain: "+195 кг",
          ringSub: "+6,68 млн ₽/год",
          caption: `${fmtInt(ov.data_quality.issues.clients_legacy_20pct_tax_regime)} старых карточек НДС 20%`,
          btnLabel: "Обновить на 22%",
          btnTone: "amber",
          actionId: "acc-vat22",
          toast: "Устаревшие карточки контрагентов переведены на ставку НДС 22%",
        },
        slab4: {
          glyph: "stopGate",
          tone: "cyan",
          title: "Просрочка и Лимиты",
          radarCallout: fmtMlnShort(pToday.overdue_debt_rub),
          radarSub: "дебиторка >30 дн.",
          caption: "СибСнаб-Урал · 1,24 млн ₽ (34 дн.)",
          btnLabel: "В Telegram",
          btnTone: "sapphire",
          isTelegram: true,
        },
      };
    }

    if (activeRole === "production") {
      return {
        dockHeadline: `Бригада 3 (Громов): брак ${fmtPct(br3.avg_scrap_pct)} против нормы 3,4% и ${fmtInt(exe.offbook_suspect_count)} ночных смен >0,72 кВт·ч/кг`,
        prompts: [
          "Какая бригада даёт больше всего брака за год?",
          "Сколько подозрительных ночных смен по электроэнергии?",
          "Сколько рулонов взвешено вручную в обход весов?",
          "Какая выручка и тоннаж отгрузки за год?",
        ],
        slab1: {
          glyph: "extruder",
          tone: "amber",
          title: "Сырьё и Допуск мкм",
          topBranch: `План ${fmtPct(prodSum.plan_pct)}`,
          botBranch: `Перерасход ${fmtTons(exe.giveaway_kg / 1000)}`,
          drumText: `+${fmtMlnShort(exe.giveaway_est_rub)}`,
          drumSub: "резерв калибровки мкм",
          pillLabel: "Поджать допуск мкм",
          actionId: "prod-gauge",
          toast: "Задание на калибровку толщины рукава передано на 6 линий экструзии",
        },
        slab2: {
          glyph: "extruder",
          tone: "cyan",
          title: "Выпуск 6 Линий",
          fillPct: Math.min(92, Math.round(prodSum.plan_pct)),
          beakerMain: fmtTons(prodSum.output_tons),
          beakerSub: "выпуск за сутки",
          caption: `День ${exe.day_avg_kgh} / Ночь ${exe.night_avg_kgh} кг/ч`,
          toggleLabel: "Контроль кВт·ч",
        },
        slab3: {
          glyph: "rollCore",
          tone: "amber",
          title: "Дроблёнка и Втулки",
          ringMain: fmtPct(br3.regrind_shrinkage_pct),
          ringSub: "усушка вторички",
          caption: "Флексо CI-6: экономия 42 кг на ширине",
          btnLabel: "Ревизия вторички",
          btnTone: "amber",
          actionId: "prod-regrind",
          toast: "Назначено контрольное взвешивание бункера вторичной гранулы",
        },
        slab4: {
          glyph: "extruder",
          tone: "amber",
          title: "Цех и Ночные Смены",
          radarCallout: `${fmtPct(br3.avg_scrap_pct)} брак`,
          radarSub: "Бригада 3 (норма 3,4%)",
          caption: `${fmtInt(exe.offbook_suspect_count)} ночных смен · 0,84 кВт·ч/кг`,
          btnLabel: "В Telegram",
          btnTone: "sapphire",
          isTelegram: true,
        },
      };
    }

    if (activeRole === "warehouse") {
      return {
        dockHeadline: `Перехвачено ${fmtInt(exe.manual_weight_rolls)} ручных вводов веса в обход тензовесов и ${fmtInt(exe.warehouse_missing_qr_rolls)} пропусков QR`,
        prompts: [
          "Сколько рулонов на складе не пропикано по QR?",
          "Сколько подарили клиентам на перевесе в УПД?",
          "Какая бригада даёт больше всего брака?",
          "Сколько претензий ТОРГ-2 пришло без УКД?",
        ],
        slab1: {
          glyph: "platformScale",
          tone: "amber",
          title: "Весовой Шлюз УПД",
          topBranch: "Авто-весы 96,5%",
          botBranch: `Ручной ввод ${fmtInt(exe.manual_weight_rolls)}`,
          drumText: `+${fmtMlnShort(acc.weight_underbill_rub)}`,
          drumSub: "спасено на перевесе",
          pillLabel: "Блок ручного веса",
          actionId: "wh-lock-manual",
          toast: "Ручной ввод веса закрыт без ПИН-кода мастера смены",
        },
        slab2: {
          glyph: "qrRoll",
          tone: "cyan",
          title: "Готовый Склад",
          fillPct: 79,
          beakerMain: fmtTons(prodSum.warehouse_ready_tons),
          beakerSub: `${fmtInt(prodSum.warehouse_ready_rolls)} рул. с QR`,
          caption: `Отгружено сегодня: ${fmtTons(pToday.shipments_tons)}`,
          toggleLabel: "Ворота QR-шлюз",
        },
        slab3: {
          glyph: "rollCore",
          tone: "amber",
          title: "Влажность Шпули",
          ringMain: "+0,4 кг",
          ringSub: `${fmtInt(exe.heavy_wet_cores_rolls)} сырых втулок`,
          caption: "Исключает споры ТОРГ-2 по нетто",
          btnLabel: "Партию в сушку",
          btnTone: "amber",
          actionId: "wh-cores",
          toast: "Партия отсыревших картонных шпуль переведена на просушку",
        },
        slab4: {
          glyph: "qrRoll",
          tone: "cyan",
          title: "Радар QR-Сканеров",
          radarCallout: `${fmtInt(exe.warehouse_missing_qr_rolls)} без QR`,
          radarSub: `+ ${fmtInt(exe.warehouse_double_qr_rolls)} двойных пиков`,
          caption: "Точность адресного остатка 98,6%",
          btnLabel: "В Telegram",
          btnTone: "sapphire",
          isTelegram: true,
        },
      };
    }

    // DEFAULT: GENERAL DIRECTOR (Концепт Г-Pro 3 — 1-to-1 clean volumetric metrics!)
    return {
      dockHeadline: "Перехвачено 3 утечки на 1,39 млн ₽: демпинг Кузнецовой (−12%), перевес +195 кг и ночной брак Бригады 3 (10,3%)",
      prompts: [
        "Сколько должна «СибСнаб-Урал» и с какого числа?",
        "Кто из менеджеров больше всех сливал маржу в июле?",
        "Какая бригада даёт больше всего брака за год?",
        "Сколько мы подарили клиентам на перевесе в УПД?",
      ],
      rawDecision: sibDec,
      slab1: {
        glyph: "granuleMargin",
        tone: "emerald",
        title: "Маржа и Демпинг",
        topBranch: "Маржа 21,4%",
        botBranch: "Демпинг −11,8 млн ₽",
        drumText: `+${fmtMlnShort(scReal.annual_run_rate_rub)}`,
        drumSub: `резерв/год · окуп. ${scReal.payback_months} мес`,
        pillLabel: "Лимит скидки 5,5%",
        actionId: "dir-limit",
        toast: "Жёсткий порог скидки 5,5% по матрице гранулы активирован",
      },
      slab2: {
        glyph: "bankVat",
        tone: "cyan",
        title: "Банк, НДС 22% и Автопилот",
        fillPct: 76,
        beakerMain: `+${fmtMlnShort(pToday.cash_rub)}`,
        beakerSub: "в банке сегодня",
        caption: "41 авто-заявка (89%) · 3-е лицо +503 тыс. ₽",
        toggleLabel: "Авто-сцепка 1С",
      },
      slab3: {
        glyph: "platformScale",
        tone: "amber",
        title: "Весы, УПД и Дебиторка",
        ringMain: "+195 кг",
        ringSub: "+6,68 млн ₽/год",
        caption: "СибСнаб · 1,24 млн ₽ (34 дн.)",
        btnLabel: resolvedActions.has("dir-stop-sib") ? "Отгрузка остановлена ✓" : "Стоп отгрузки",
        btnTone: "amber",
        actionId: "dir-stop-sib",
        isRealSibDecision: true,
        toast: "Отгрузка ООО «СибСнаб-Урал» заблокирована в 1С до погашения просрочки",
      },
      slab4: {
        glyph: "extruder",
        tone: "cyan",
        title: "Цех и Ночные Смены",
        radarCallout: `${fmtPct(br3.avg_scrap_pct)} брак`,
        radarSub: "Бригада 3 vs 3,4%",
        caption: `Выпуск ${fmtTons(prodSum.output_tons)} · 0,84 кВт·ч/кг`,
        btnLabel: "В Telegram",
        btnTone: "sapphire",
        isTelegram: true,
      },
    };
  }

  async function runAiQuery(questionText) {
    const q = (questionText || "").trim();
    if (!q) return;
    const res = await askQuestion(q);
    lastAiExchange = {
      question: q,
      headline: res.headline || "Точный ответ по проверенной базе завода",
      answer: res.answer_markdown || res.answer || res.summary || "",
      bullets: (res.key_numbers || res.facts || []).slice(0, 3),
      sql: res.sql_used || res.sql || "",
    };
    screenMode = "ai_solo";
    if (onScreenModeChange) onScreenModeChange(screenMode);
    render();
    if (waveCtrl) waveCtrl.excite();
  }

  function renderBlocksView(m) {
    return `
      <div class="gpro3-cockpit crystal-tabletop materialize">
        <div class="gpro3-stage-assembly">
          <!-- 4 Curved 3D Refractive Glass Conduits plugged directly into the 4 Volumetric Crystal Blocks -->
          <div class="conduits-manifold-wrap">
            ${renderConduitsManifoldSvg()}
          </div>

          <!-- 4 Spacious, Uncrowded 3D Wet-Crystal Blocks (Концепт Г-Pro 3) -->
          <div class="gpro3-slabs-grid">
          <!-- BLOCK 1: 3D Bifurcated Margin Split + 3D Cylindrical Crystal Drum Odometer -->
          <article class="crystal-slab gpro3-slab">
            <div class="slab-head">
              <div class="slab-title-wrap">
                <span class="glyph-chip tone-${esc(m.slab1.tone)}">${glyph(m.slab1.glyph)}</span>
                <h2 class="t-headline">${esc(m.slab1.title)}</h2>
              </div>
            </div>

            <div class="sculpture-viewport">
              ${renderMarginSplitSvg({ topLabel: m.slab1.topBranch, bottomLabel: m.slab1.botBranch })}
              <div class="t-title-xl">
                ${renderOdometerHtml(m.slab1.drumText, { drum: true })}
              </div>
              <div class="t-micro">${esc(m.slab1.drumSub)}</div>
            </div>

            <button class="glass-btn crystal-key" data-slab-action="${esc(m.slab1.actionId)}">
              ${esc(resolvedActions.has(m.slab1.actionId) ? `${m.slab1.pillLabel} · ВКЛ ✓` : m.slab1.pillLabel)}
            </button>
          </article>

          <!-- BLOCK 2: Standing 3D Cyan Liquid Glass Beaker in Carved Circular Recess + Tactile Glass Switch -->
          <article class="crystal-slab gpro3-slab">
            <div class="slab-head">
              <div class="slab-title-wrap">
                <span class="glyph-chip tone-${esc(m.slab2.tone)}">${glyph(m.slab2.glyph)}</span>
                <h2 class="t-headline">${esc(m.slab2.title)}</h2>
              </div>
            </div>

            <div class="sculpture-viewport">
              <div class="beaker-recess-ring">
                <div class="crystal-beaker">
                  <div class="beaker-liquid" style="height:${toggleSwitchState ? m.slab2.fillPct : Math.max(35, m.slab2.fillPct - 14)}%"></div>
                  <div class="beaker-readout">
                    <div class="t-headline tabular" style="font-size:0.95rem">${esc(m.slab2.beakerMain)}</div>
                    <div style="font-size:0.69rem;color:rgba(240,249,255,0.86);margin-top:2px">${esc(m.slab2.beakerSub)}</div>
                  </div>
                </div>
              </div>
              <p class="t-caption" style="text-align:center">${esc(m.slab2.caption)}</p>
            </div>

            <div class="crystal-toggle-row">
              <span class="t-caption" style="color:var(--label-primary)">${esc(m.slab2.toggleLabel)}</span>
              <button
                class="crystal-switch ${toggleSwitchState ? "is-on" : ""}"
                id="btnSlabSwitch"
                role="switch"
                aria-checked="${toggleSwitchState}"
                aria-label="${esc(m.slab2.toggleLabel)}"
              >
                <span class="crystal-switch-knob"></span>
              </button>
            </div>
          </article>

          <!-- BLOCK 3: 3D Glowing Refractive Glass Torus Ring + Glowing Warm-Amber Crystal Key -->
          <article class="crystal-slab gpro3-slab">
            <div class="slab-head">
              <div class="slab-title-wrap">
                <span class="glyph-chip tone-${esc(m.slab3.tone)}">${glyph(m.slab3.glyph)}</span>
                <h2 class="t-headline">${esc(m.slab3.title)}</h2>
              </div>
              ${
                m.rawDecision
                  ? `<button class="preset-chip" id="btnInspectSib" title="Детали просрочки и лимита">Линза ›</button>`
                  : ""
              }
            </div>

            <div class="sculpture-viewport">
              <div class="crystal-torus-ring">
                <div class="t-title-md tabular">${esc(m.slab3.ringMain)}</div>
                <div class="t-micro" style="margin-top:3px;color:var(--label-secondary)">${esc(m.slab3.ringSub)}</div>
              </div>
              <p class="t-caption" style="text-align:center">${esc(m.slab3.caption)}</p>
            </div>

            <button class="glass-btn crystal-key crystal-key-${esc(m.slab3.btnTone)}" data-slab3-action="${esc(m.slab3.actionId)}">
              ${esc(m.slab3.btnLabel)}
            </button>
          </article>

          <!-- BLOCK 4: 3D Etched Concentric Glass Radar Disk + Glowing Cool-Sapphire Crystal Key -->
          <article class="crystal-slab gpro3-slab">
            <div class="slab-head">
              <div class="slab-title-wrap">
                <span class="glyph-chip tone-${esc(m.slab4.tone)}">${glyph(m.slab4.glyph)}</span>
                <h2 class="t-headline">${esc(m.slab4.title)}</h2>
              </div>
            </div>

            <div class="sculpture-viewport">
              <div style="display:flex;align-items:center;gap:14px;width:100%;justify-content:center">
                <div class="crystal-radar-disk">
                  <div class="radar-sweep-cone"></div>
                  <div class="radar-crosshair-h"></div>
                  <div class="radar-crosshair-v"></div>
                  <span class="radar-blip tone-amber" style="left:68%;top:32%"></span>
                  <span class="radar-blip tone-cyan" style="left:62%;top:70%"></span>
                </div>
                <div style="max-width:116px">
                  <div class="t-headline tabular" style="color:var(--sys-amber);white-space:nowrap">${esc(m.slab4.radarCallout)}</div>
                  <div class="t-micro" style="margin-top:3px;white-space:nowrap">${esc(m.slab4.radarSub)}</div>
                </div>
              </div>
              <p class="t-caption" style="text-align:center">${esc(m.slab4.caption)}</p>
            </div>

            <button class="glass-btn crystal-key crystal-key-${esc(m.slab4.btnTone)}" id="btnSlab4Action">
              ${glyph("telegram")}
              <span>${esc(m.slab4.btnLabel)}</span>
            </button>
          </article>
        </div>
        </div>

        <!-- AI ASSISTANT BAR PINNED CLEANLY AT THE VERY BOTTOM (ЧЁТКО ВНИЗУ) -->
        <footer class="ai-bottom-dock">
          <div class="ai-mini-orb" aria-hidden="true"></div>
          <div class="t-caption" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:440px;color:var(--label-primary)">
            ${esc(m.dockHeadline)}
          </div>

          <form id="bottomAiForm" style="flex:1;display:flex;align-items:center;gap:8px;min-width:240px">
            <input
              type="text"
              id="bottomAiInput"
              class="glass-input"
              style="flex:1"
              placeholder="Спросить ИИ по 342 761 записям завода..."
            />
            <button type="submit" class="glass-btn glass-btn-primary">Спросить</button>
          </form>

          <button class="glass-btn" id="btnOpenSoloAi" title="Открыть чистый экран ИИ-Ассистента без карточек">
            ${glyph("aiSpark")}
            <span>Экран ИИ</span>
          </button>
        </footer>
      </div>
    `;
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

  function renderSoloAiScreen(m) {
    // Dedicated Pure AI Assistant Screen ("либо на этом экране, и кроме неё здесь ничего не должно быть")
    const defaultHeadline = m.dockHeadline;
    const activeAnswer = lastAiExchange;

    return `
      <div class="ai-solo-stage crystal-tabletop materialize">
        <section class="crystal-slab crystal-refractive-hero ai-solo-bridge">
          <div class="slab-head">
            <div class="slab-title-wrap">
              <span class="glyph-chip tone-cyan">${glyph("aiSpark")}</span>
              <div>
                <div class="t-micro">Персональный ИИ-Ассистент · ${esc(session.title)} (${esc(session.person)})</div>
                <h1 class="t-title-md" style="margin-top:2px">Прямой SQL-интеллект ООО «УралПолимерПак» · 0% галлюцинаций</h1>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:8px">
              <button class="glass-btn" id="btnSoloTg">
                ${glyph("telegram")}
                <span>В Telegram</span>
              </button>
              <button class="glass-btn" id="btnBackToBlocks">
                ← К 4 блокам пульта
              </button>
            </div>
          </div>

          <!-- Living Iridescent Apple Intelligence Light Ribbon -->
          <canvas id="soloAiWaveCanvas" class="ai-wave-canvas"></canvas>

          ${
            activeAnswer
              ? `
              <div style="display:flex;flex-direction:column;gap:12px">
                <div class="t-micro">Вопрос: «${esc(activeAnswer.question)}»</div>
                <div class="t-title-xl">${esc(cleanMarkdownText(activeAnswer.headline))}</div>
                <div class="t-body" style="color:var(--label-secondary);white-space:pre-line;max-width:86ch">${esc(cleanMarkdownText(activeAnswer.answer))}</div>
              </div>
            `
              : `
              <div style="text-align:center;padding:4px 12px">
                <h2 class="t-title-xl">${esc(defaultHeadline)}</h2>
                <p class="t-subhead" style="margin-top:8px">
                  Выберите готовый срез ниже или задайте любой вопрос по выручке, скидкам, сменам, весам и должникам за любой месяц.
                </p>
              </div>

              <div class="ai-answer-metrics">
                <div class="ai-metric-pill">
                  <div class="t-micro">Выручка завода (без НДС)</div>
                  <div class="t-title-md tabular" style="margin-top:4px">${fmtMoney(ov.meta.revenue_no_vat_rub)}</div>
                </div>
                <div class="ai-metric-pill">
                  <div class="t-micro">Найдено скрытых потерь</div>
                  <div class="t-title-md tabular" style="margin-top:4px;color:var(--sys-amber)">${fmtMoney(ov.ground_truth_total_losses_rub)}</div>
                </div>
                <div class="ai-metric-pill">
                  <div class="t-micro">Возврат прибыли с ИИ</div>
                  <div class="t-title-md tabular" style="margin-top:4px;color:var(--sys-green)">+${fmtMoney(scReal.annual_run_rate_rub)} / год</div>
                </div>
              </div>
            `
          }

          <div class="preset-row">
            ${m.prompts
              .map(
                (q) => `<button class="preset-chip" data-solo-prompt="${esc(q)}">${esc(q)}</button>`
              )
              .join("")}
          </div>

          <form id="soloAiForm" style="display:flex;gap:10px">
            <input
              type="text"
              id="soloAiInput"
              class="glass-input"
              style="flex:1;padding:12px 18px;font-size:0.95rem"
              placeholder="Задайте любой вопрос по базе завода (выручка, демпинг, смены, весы, долги)..."
            />
            <button type="submit" class="glass-btn glass-btn-primary" style="padding:10px 22px">
              Спросить ИИ →
            </button>
          </form>
        </section>
      </div>
    `;
  }

  function render() {
    if (waveCtrl) {
      waveCtrl.destroy();
      waveCtrl = null;
    }

    const m = buildRoleGPro3Model(roleId);
    container.innerHTML = screenMode === "ai_solo" ? renderSoloAiScreen(m) : renderBlocksView(m);

    if (screenMode === "ai_solo") {
      const waveCanvas = container.querySelector("#soloAiWaveCanvas");
      waveCtrl = mountAiWaveform(waveCanvas);

      container.querySelector("#btnBackToBlocks").onclick = () => {
        screenMode = "blocks";
        if (onScreenModeChange) onScreenModeChange(screenMode);
        render();
      };
      container.querySelector("#btnSoloTg").onclick = () => openTelegramModal();

      container.querySelectorAll("[data-solo-prompt]").forEach((chip) => {
        chip.onclick = () => runAiQuery(chip.getAttribute("data-solo-prompt"));
      });

      container.querySelector("#soloAiForm").onsubmit = (e) => {
        e.preventDefault();
        const val = container.querySelector("#soloAiInput").value;
        runAiQuery(val);
      };
      const inp = container.querySelector("#soloAiInput");
      if (inp) inp.focus();
      return;
    }

    // Bind events in 4-Block Concept Г-Pro 3 Mode
    const btnSlab1 = container.querySelector("[data-slab-action]");
    if (btnSlab1) {
      btnSlab1.onclick = () => {
        const id = m.slab1.actionId;
        resolvedActions.add(id);
        render();
        showToast(m.slab1.toast, {
          onUndo() {
            resolvedActions.delete(id);
            render();
          },
        });
      };
    }

    const switchBtn = container.querySelector("#btnSlabSwitch");
    if (switchBtn) {
      switchBtn.onclick = () => {
        toggleSwitchState = !toggleSwitchState;
        render();
        showToast(
          `${m.slab2.toggleLabel}: ${toggleSwitchState ? "включено" : "переведено в ручной контроль"}`
        );
      };
    }

    const inspectSib = container.querySelector("#btnInspectSib");
    if (inspectSib && m.rawDecision && openForensicModal) {
      inspectSib.onclick = () => {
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

    const btnSlab3 = container.querySelector("[data-slab3-action]");
    if (btnSlab3) {
      btnSlab3.onclick = () => {
        const id = m.slab3.actionId;
        resolvedActions.add(id);
        if (m.slab3.isRealSibDecision && m.rawDecision) {
          resolveDecision(m.rawDecision.id, "reject");
        }
        render();
        showToast(m.slab3.toast, {
          onUndo() {
            resolvedActions.delete(id);
            if (m.slab3.isRealSibDecision && m.rawDecision) {
              undoDecision(m.rawDecision.id);
            }
            render();
          },
        });
      };
    }

    const btnSlab4 = container.querySelector("#btnSlab4Action");
    if (btnSlab4) {
      btnSlab4.onclick = () => openTelegramModal();
    }

    container.querySelector("#btnOpenSoloAi").onclick = () => {
      screenMode = "ai_solo";
      if (onScreenModeChange) onScreenModeChange(screenMode);
      render();
    };

    container.querySelector("#bottomAiForm").onsubmit = (e) => {
      e.preventDefault();
      const val = container.querySelector("#bottomAiInput").value;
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

  return () => {
    if (waveCtrl) waveCtrl.destroy();
  };
}
