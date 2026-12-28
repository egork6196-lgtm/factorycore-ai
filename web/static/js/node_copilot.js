// FactoryCore v4 — УЗЕЛ 2: Пространственный ИИ-Ассистент Руководителя
// Гибрид Концептов №1 (visionOS Pulse Lens) + №3 (Fluid Glass Sankey & Odometer) + №4 (Orbital AI Core).
// Автоматически перестраивает все физические приборы цифр и ИИ-триггеры под роль вошедшего руководителя:
// Гендиректор, РОП, Главбух, Начальник производства, Начальник склада.

import {
  getData,
  getPendingDecisions,
  resolveDecision,
  undoDecision,
  askQuestion,
  simulateRoi,
} from "./data.js";
import {
  fmtMoney,
  fmtMoneyCompact,
  fmtInt,
  fmtPct,
  fmtWeight,
  fmtTons,
  fmtTodayHeader,
  humanAdmin,
  humanBrigade,
  esc,
} from "./format.js";
import {
  renderOdometerHtml,
  updateOdometer,
  renderPulseLensHtml,
  renderRadialGaugeSvg,
  mountFluidSankey,
  mountAiWaveform,
} from "./visuals.js";

export function renderNodeCopilot(container, ctx) {
  const { session, showToast, openTelegramModal, openEntityLens } = ctx;
  const store = getData();
  const today = store.today;
  const ov = store.overview;
  const adm = ov.full_v2.admin;
  const acc = ov.full_v2.accounting;
  const exe = ov.full_v2.executive;
  const scReal = ov.roi.scenarios.realistic;

  // 'orbit' (Concepts 1+4) or 'sankey' (Concept 3 Fluid Money River)
  let viewMode = ctx.initialViewMode || "orbit";
  let aiClamped = true;
  let simRevenueMln = Math.round(ov.meta.revenue_no_vat_rub / 1e6);
  let resolvedRoleActions = new Set();
  let waveCtrl = null;
  let sankeyCtrl = null;

  function buildRoleBlueprint(roleId) {
    const pToday = today.periods.today;
    const prodSum = today.production_24h.summary;
    const br3 = exe.brigade_summary["BR-3"];

    if (roleId === "sales") {
      return {
        tag: "Узел 2 · Пространственный ИИ-Ассистент РОПа",
        greeting: `Доброе утро, ${session.firstMiddle}`,
        sub: `${fmtTodayHeader(today.meta.as_of_time)} · ИИ контролирует прайс гранулы и скорость ответа менеджеров`,
        torus: {
          eyebrow: "Защищённый резерв маржи отдела",
          heroValue: `+${fmtMoney(ov.detected_losses_v2_rub.price_leakage)}`,
          subValue: `Новых заявок сегодня: ${fmtInt(pToday.orders_count)} на ${fmtMoney(pToday.orders_rub)}`,
          badgeText: "Контроль скидок > 5,5% активен",
        },
        capsules: [
          {
            id: "rop-1",
            tone: "critical",
            pill: "Демпинг ниже прайса",
            title: "ЗК-26-04211 · Кузнецова И.",
            metric: "−148 тыс. ₽ маржи",
            desc: "Попытка дать скидку 12% при летнем росте гранулы (+60% всех скидок отдела у Кузнецовой).",
            btnPrimary: "Выровнять по прайсу",
            toastMsg: "Скидка 12% заблокирована — заказ выставлен по актуальному прайсу",
          },
          {
            id: "rop-2",
            tone: "warning",
            pill: "Горящие лиды > 45 мин",
            title: "3 клиента ждут в WhatsApp",
            metric: "1,42 млн ₽ в очереди",
            desc: "МегаПак, СтройИзол и УралЛогистик ждут расчёта; ИИ уже подготовил черновики ответов.",
            btnPrimary: "Разослать ИИ-расчёты",
            toastMsg: "3 коммерческих расчёта отправлены клиентам в WhatsApp",
          },
          {
            id: "rop-3",
            tone: "ok",
            pill: "Гигиена базы клиентов",
            title: `${fmtInt(adm.dup_clients_found)} дубля карточек в 1С`,
            metric: "100% точность по ИНН",
            desc: "Двойные карточки размывают кредитный лимит и историю сделок менеджеров.",
            btnPrimary: "Склеить дубли по ИНН",
            toastMsg: "Дублирующиеся карточки контрагентов объединены по ИНН",
          },
        ],
        instruments: [
          {
            type: "cylinder",
            fillPct: 74,
            label: "Входящий поток за смену",
            val: fmtMoney(pToday.orders_rub),
            sub: `${fmtInt(pToday.orders_count)} заявок · 89% разобрано ИИ`,
          },
          {
            type: "gauge",
            gaugeVal: 11.1,
            normVal: 5.5,
            maxVal: 16,
            label: "Пик скидок (Кузнецова И.)",
            val: fmtMoney(adm.admin_leaderboard["ADM-4"].price_leak_rub),
            sub: `${fmtInt(adm.admin_leaderboard["ADM-4"].price_leak_cnt)} заказов ниже прайса`,
          },
          {
            type: "bars",
            label: "Потери маржи по менеджерам",
            rows: Object.entries(adm.admin_leaderboard)
              .sort((a, b) => b[1].price_leak_rub - a[1].price_leak_rub)
              .slice(0, 3)
              .map(([id, s]) => ({
                name: humanAdmin(id),
                val: fmtMoneyCompact(s.price_leak_rub),
                pct: Math.round((s.price_leak_rub / 7500000) * 100),
                alert: id === "ADM-4",
              })),
          },
        ],
        prompts: [
          "Кто из менеджеров больше всех сливал маржу в июле?",
          "Сколько заявок потеряли из-за долгого ответа?",
          "Сколько дублей клиентов найдено в базе?",
          "Какая выручка и тоннаж за весь год?",
        ],
      };
    }

    if (roleId === "chief_accountant") {
      return {
        tag: "Узел 2 · Пространственный ИИ-Ассистент Главного бухгалтера",
        greeting: `Доброе утро, ${session.firstMiddle}`,
        sub: `${fmtTodayHeader(today.meta.as_of_time)} · 3-сторонняя автосверка «Весы ↔ УПД (НДС 22%) ↔ Банк»`,
        torus: {
          eyebrow: "Точность автосверки выписок и 3-х лиц",
          heroValue: `${fmtInt(acc.auto_matched_cnt)} / ${fmtInt(acc.unmatched_total)}`,
          subValue: `Доначислено по весам: +${fmtMoney(acc.weight_underbill_rub)}`,
          badgeText: "Контроль НДС 22% / ЕАЭС 0% включён",
        },
        capsules: [
          {
            id: "acc-1",
            tone: "critical",
            pill: "Переплата НДС без УКД",
            title: `${fmtInt(acc.missing_ukd_cnt)} претензий ТОРГ-2`,
            metric: `+${fmtMoney(acc.missing_ukd_vat_rub)} к вычету`,
            desc: "Возвраты и недовесы проведены складом, но корректировочные УКД не выпущены.",
            btnPrimary: "Сформировать пакет УКД",
            toastMsg: "Пакет корректировочных УКД подготовлен к выгрузке в Диадок",
          },
          {
            id: "acc-2",
            tone: "warning",
            pill: "Старый режим НДС 20%",
            title: `${fmtInt(ov.data_quality.issues.clients_legacy_20pct_tax_regime)} карточек со ставкой 20%`,
            metric: `${fmtInt(acc.vat_doc_errors_cnt)} переделок УПД`,
            desc: "Устаревшая ставка 20% вместо 22% (425-ФЗ) замораживает оплату клиентов в среднем на 23 дня.",
            btnPrimary: "Обновить карточки на 22%",
            toastMsg: "Налоговый режим в устаревших карточках обновлён на ОСНО 22%",
          },
          {
            id: "acc-3",
            tone: "ok",
            pill: "Банк и платежи 3-х лиц",
            title: "24 платежа с точностью ≥ 95%",
            metric: `+${fmtMoney(pToday.cash_rub)} сегодня`,
            desc: "ИИ распознал оплаты от связанных ИП и счета с пропущенным дефисом в назначении.",
            btnPrimary: "Разнести точные платежи",
            toastMsg: "24 банковских платежа автоматически разнесены по УПД",
          },
        ],
        instruments: [
          {
            type: "cylinder",
            fillPct: 82,
            label: "Поступило на р/с сегодня",
            val: fmtMoney(pToday.cash_rub),
            sub: `${fmtInt(pToday.cash_count)} платежей · сверка в реальном времени`,
          },
          {
            type: "gauge",
            gaugeVal: 1.8,
            normVal: 1.8,
            maxVal: 8,
            label: "Весовой разрыв весы ↔ УПД",
            val: fmtMoney(acc.weight_underbill_rub),
            sub: `${fmtInt(acc.weight_underbill_cnt)} весовых отгрузок под контролем`,
          },
          {
            type: "bars",
            label: "Узлы финансового риска за год",
            rows: [
              { name: "Отгрузки сверх лимита", val: fmtMoneyCompact(ov.detected_losses_v2_rub.overlimit_bad_debt), pct: 95, alert: true },
              { name: "Весовой разрыв УПД", val: fmtMoneyCompact(acc.weight_underbill_rub), pct: 80, alert: false },
              { name: "Заморозка из-за НДС", val: fmtMoneyCompact(ov.detected_losses_v2_rub.upd_vat_errors), pct: 52, alert: false },
            ],
          },
        ],
        prompts: [
          "Сколько подарили клиентам на перевесе в УПД?",
          "Сколько ошибок НДС 22% и перевыставленных УПД было?",
          "Сколько должна «СибСнаб-Урал» и с какого числа?",
          "Покажи расхождения по наличной кассе",
        ],
      };
    }

    if (roleId === "production") {
      return {
        tag: "Узел 2 · Пространственный ИИ-Ассистент Начальника производства",
        greeting: `Доброе утро, ${session.firstMiddle}`,
        sub: `${fmtTodayHeader(today.meta.as_of_time)} · Телеметрия 6 линий, энергобаланса кВт·ч/кг и брака по сменам`,
        torus: {
          eyebrow: "Суточный выпуск экструзии и резки",
          heroValue: fmtTons(prodSum.output_tons),
          subValue: `Выполнение плана: ${fmtPct(prodSum.plan_pct)} · норма брака ${fmtPct(prodSum.scrap_norm_pct)}`,
          badgeText: "Внимание: аномалия Бригады 3",
        },
        capsules: [
          {
            id: "prod-1",
            tone: "critical",
            pill: "Ночная аномалия · кВт·ч и брак",
            title: `${humanBrigade("BR-3")} · Экструдер Cast-1`,
            metric: `Брак ${fmtPct(br3.avg_scrap_pct)} при норме 3,4%`,
            desc: `Усушка дроблёнки ${fmtPct(br3.regrind_shrinkage_pct)} и ${fmtInt(exe.offbook_suspect_count)} ночных смен с перерасходом > 0,72 кВт·ч/кг.`,
            btnPrimary: "Назначить ревизию смены",
            toastMsg: "Назначена внеплановая ревизия ночной смены и весов дроблёнки Бригады 3",
          },
          {
            id: "prod-2",
            tone: "warning",
            pill: "Перевес рулонных контрактов",
            title: "Завышение толщины мкм",
            metric: `${fmtTons(exe.giveaway_kg / 1000)} сырья сверх нормы`,
            desc: `Из-за сдвига допуска разнотолщинности цех отдал сверх номинала сырья на ${fmtMoney(exe.giveaway_est_rub)}.`,
            btnPrimary: "Поджать допуск толщины",
            toastMsg: "Задание на калибровку толщины отправлено мастерам экструзии",
          },
          {
            id: "prod-3",
            tone: "ok",
            pill: "Оптимизация переналадки",
            title: "Флексомашина CI-6 · ПищеПром",
            metric: "Партия 2,2 т вне очереди",
            desc: "ИИ сгруппировал печать с похожей шириной 600 мм, сократив переходный брак на 42 кг.",
            btnPrimary: "Утвердить график линии",
            toastMsg: "Оптимизированный график Флексомашины CI-6 передан мастеру смены",
          },
        ],
        instruments: [
          {
            type: "gauge",
            gaugeVal: br3.avg_scrap_pct,
            normVal: 3.4,
            maxVal: 13,
            label: humanBrigade("BR-3"),
            val: `${fmtPct(br3.avg_scrap_pct)} брак`,
            sub: `У остальных бригад: 3,38–3,41%`,
          },
          {
            type: "cylinder",
            fillPct: Math.round(prodSum.plan_pct),
            label: "Выработка День / Ночь",
            val: `${exe.day_avg_kgh} / ${exe.night_avg_kgh}`,
            sub: `кг/ч · просадка ночью −${fmtPct(exe.night_productivity_drop_pct)}`,
          },
          {
            type: "bars",
            label: "Загрузка линий за сутки",
            rows: today.production_24h.lines.slice(0, 3).map((ln) => ({
              name: ln.name.split(" (")[0],
              val: `${fmtPct(ln.plan_pct)}`,
              pct: Math.min(100, Math.round(ln.plan_pct)),
              alert: ln.scrap_pct > 5,
            })),
          },
        ],
        prompts: [
          "Какая бригада даёт больше всего брака за год?",
          "Сколько подозрительных ночных смен по электроэнергии?",
          "Сколько рулонов взвешено вручную в обход весов?",
          "Какая выручка и тоннаж отгрузки за год?",
        ],
      };
    }

    if (roleId === "warehouse") {
      return {
        tag: "Узел 2 · Пространственный ИИ-Ассистент Начальника склада",
        greeting: `Доброе утро, ${session.firstMiddle}`,
        sub: `${fmtTodayHeader(today.meta.as_of_time)} · Контроль электронных весов, QR-маркировки рулонов и ворот отгрузки`,
        torus: {
          eyebrow: "Готово к отгрузке на складе",
          heroValue: fmtTons(prodSum.warehouse_ready_tons),
          subValue: `${fmtInt(prodSum.warehouse_ready_rolls)} рулонов с QR · отгружено сегодня ${fmtTons(pToday.shipments_tons)}`,
          badgeText: "Сверка весов и QR активна",
        },
        capsules: [
          {
            id: "wh-1",
            tone: "critical",
            pill: "Обход электронных весов",
            title: `${fmtInt(exe.manual_weight_rolls)} ручных вводов веса`,
            metric: "Риск недовеса и ТОРГ-2",
            desc: "Кладовщики корректировали вес рулона вручную вместо автоматического съёма с платформы весов.",
            btnPrimary: "Закрыть ручной ввод без мастера",
            toastMsg: "Ручное редактирование веса заблокировано (доступно только по ПИН-коду мастера)",
          },
          {
            id: "wh-2",
            tone: "warning",
            pill: "Дисциплина QR-сканирования",
            title: `${fmtInt(exe.warehouse_missing_qr_rolls)} рулонов без пика QR`,
            metric: `+ ${fmtInt(exe.warehouse_double_qr_rolls)} двойных сканов`,
            desc: "Приёмка из цеха без скана QR искажает свободный остаток рулонов перед погрузкой фур.",
            btnPrimary: "Включить шлюз QR на воротах",
            toastMsg: "Обязательная блокировка выпуска УПД без полного QR-скана партии включена",
          },
          {
            id: "wh-3",
            tone: "ok",
            pill: "Контроль влажности тары",
            title: `${fmtInt(exe.heavy_wet_cores_rolls)} отсыревших шпуль`,
            metric: "+0,4 кг лишней тары",
            desc: "ИИ вычислил партию тяжёлых картонных втулок (+0,35–0,5 кг), вызывавшую претензии клиентов по весу нетто.",
            btnPrimary: "Отправить партию втулок в сушку",
            toastMsg: "Складское задание на замену и просушку партии картонных шпуль отправлено",
          },
        ],
        instruments: [
          {
            type: "cylinder",
            fillPct: 79,
            label: "Отгружено со склада сегодня",
            val: fmtTons(pToday.shipments_tons),
            sub: `На сумму ${fmtMoney(pToday.shipments_rub)}`,
          },
          {
            type: "gauge",
            gaugeVal: 3.5,
            normVal: 0.5,
            maxVal: 8,
            label: "Доля ручного ввода веса",
            val: `${fmtInt(exe.manual_weight_rolls)} рул.`,
            sub: "После блокировки падает до 0%",
          },
          {
            type: "bars",
            label: "Аномалии складского учёта",
            rows: [
              { name: "Ручной вес вместо весов", val: `${fmtInt(exe.manual_weight_rolls)}`, pct: 92, alert: true },
              { name: "Влажные шпули (+0,4 кг)", val: `${fmtInt(exe.heavy_wet_cores_rolls)}`, pct: 54, alert: false },
              { name: "Двойные / пустые QR", val: `${fmtInt(exe.warehouse_missing_qr_rolls + exe.warehouse_double_qr_rolls)}`, pct: 42, alert: false },
            ],
          },
        ],
        prompts: [
          "Сколько рулонов на складе не пропикано по QR?",
          "Сколько подарили клиентам на перевесе в УПД?",
          "Какая бригада даёт больше всего брака?",
          "Сколько претензий ТОРГ-2 пришло без УКД?",
        ],
      };
    }

    // DEFAULT: GENERAL DIRECTOR (Ершов Андрей Павлович)
    const pendingDecs = getPendingDecisions();
    const dirCapsules = pendingDecs.slice(0, 3).map((d) => ({
      id: d.id,
      isRealDecision: true,
      rawDecision: d,
      tone: d.severity === "critical" ? "critical" : "warning",
      pill: d.title,
      title: d.client_name || d.entity_name,
      metric: d.amount_text || fmtMoney(d.amount_rub),
      desc: `${d.reason_short} · ${d.deadline_text}`,
      btnPrimary: d.approve_label || "Разрешить",
      btnSecondary: d.reject_label || "Блок ИИ",
    }));

    return {
      tag: "Узел 2 · Пространственный ИИ-Ассистент Генерального директора",
      greeting: `Доброе утро, ${session.firstMiddle}`,
      sub: `${fmtTodayHeader(today.meta.as_of_time)} · ИИ-купол поверх 1С, банка и весов ООО «УралПолимерПак»`,
      torus: {
        eyebrow: "Защищённый резерв чистой прибыли в год",
        heroValue: `+${fmtMoney(scReal.annual_run_rate_rub)}`,
        subValue: `Поступило сегодня: ${fmtMoney(pToday.cash_rub)} · Окупаемость ${scReal.payback_months} мес`,
        badgeText: `Разовый приток кэша +${fmtMoney(scReal.working_capital_release_rub)}`,
      },
      capsules: dirCapsules,
      instruments: [
        {
          type: "cylinder",
          fillPct: 78,
          label: "Живые деньги сегодня",
          val: fmtMoney(pToday.cash_rub),
          sub: `▲ +${fmtPct(pToday.cash_delta_pct)} к норме дня · просрочка ${fmtMoney(pToday.overdue_debt_rub)}`,
        },
        {
          type: "gauge",
          gaugeVal: br3.avg_scrap_pct,
          normVal: 3.4,
          maxVal: 13,
          label: "Цех · Бригада 3 (Громов)",
          val: `${fmtPct(br3.avg_scrap_pct)} брак`,
          sub: `${fmtInt(exe.offbook_suspect_count)} аномальных ночных смен`,
        },
        {
          type: "bars",
          label: "Главные перехваты утечек (год)",
          rows: [
            { name: "Цех: брак и перевес", val: fmtMoneyCompact(ov.detected_losses_v2_rub.executive_ops_visibility), pct: 95, alert: true },
            { name: "Демпинг скидок (>5,5%)", val: fmtMoneyCompact(ov.detected_losses_v2_rub.price_leakage), pct: 64, alert: false },
            { name: "Должники и весы УПД", val: fmtMoneyCompact(ov.detected_losses_v2_rub.overlimit_bad_debt + ov.detected_losses_v2_rub.weight_invoice_gap), pct: 76, alert: false },
          ],
        },
      ],
      prompts: [
        "Сколько должна «СибСнаб-Урал» и с какого числа?",
        "Кто из менеджеров больше всех сливал маржу в июле?",
        "Какая бригада даёт больше всего брака за год?",
        "Сколько мы подарили клиентам на перевесе в УПД?",
      ],
    };
  }

  function renderInstrumentHtml(inst) {
    if (inst.type === "cylinder") {
      return `
        <div class="glass-card instrument-card">
          <div class="liquid-cylinder">
            <div class="liquid-fill" style="height:${Math.max(18, Math.min(94, inst.fillPct))}%"></div>
          </div>
          <div>
            <div class="t-micro">${esc(inst.label)}</div>
            <div class="t-title-md" style="font-size:1.3rem;margin:3px 0">${esc(inst.val)}</div>
            <div class="t-caption" style="font-size:0.77rem">${esc(inst.sub)}</div>
          </div>
        </div>`;
    }
    if (inst.type === "gauge") {
      return `
        <div class="glass-card instrument-card">
          ${renderRadialGaugeSvg({ valuePct: inst.gaugeVal, normPct: inst.normVal, maxPct: inst.maxVal })}
          <div>
            <div class="t-micro">${esc(inst.label)}</div>
            <div class="t-title-md" style="font-size:1.25rem;margin:3px 0">${esc(inst.val)}</div>
            <div class="t-caption" style="font-size:0.77rem">${esc(inst.sub)}</div>
          </div>
        </div>`;
    }
    return `
      <div class="glass-card instrument-card" style="flex-direction:column;align-items:stretch;justify-content:center;gap:9px">
        <div class="t-micro">${esc(inst.label)}</div>
        ${inst.rows
          .map(
            (r) => `
          <div style="display:grid;grid-template-columns:128px 1fr auto;align-items:center;gap:8px;font-size:0.78rem">
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.name)}</span>
            <div class="ai-bar-track"><div class="ai-bar-fill ${r.alert ? "is-alert" : ""}" style="width:${r.pct}%"></div></div>
            <strong style="font-variant-numeric:tabular-nums">${esc(r.val)}</strong>
          </div>`
          )
          .join("")}
      </div>`;
  }

  function renderDecisionCapsuleHtml(c) {
    if (resolvedRoleActions.has(c.id)) return "";
    return `
      <article class="glass-card glass-refractive exception-capsule materialize" data-role-cap="${esc(c.id)}" style="padding:17px 18px;gap:11px">
        <div>
          <div class="exc-top">
            <span class="exc-pill tone-${c.tone}">${esc(c.pill)}</span>
            ${
              c.isRealDecision
                ? `<button class="preset-chip" data-inspect-dec="${esc(c.id)}" title="Открыть стеклянную линзу контекста">Линза ›</button>`
                : ""
            }
          </div>
          <div class="t-body" style="font-weight:620;margin-top:7px">${esc(c.title)}</div>
          <div class="t-title-md" style="margin-top:2px;color:var(--sys-${c.tone === "critical" ? "red" : c.tone === "warning" ? "amber" : "green"})">
            ${esc(c.metric)}
          </div>
          <div class="t-caption" style="font-size:0.78rem;margin-top:5px">${esc(c.desc)}</div>
        </div>
        <div style="display:flex;gap:7px;flex-wrap:wrap">
          <button class="glass-btn glass-btn-primary" style="flex:1;padding:7px 12px;font-size:0.8rem" data-cap-act="approve" data-cap-id="${esc(c.id)}">
            ${esc(c.btnPrimary)}
          </button>
          ${
            c.btnSecondary
              ? `<button class="glass-btn glass-btn-danger" style="padding:7px 12px;font-size:0.8rem" data-cap-act="reject" data-cap-id="${esc(c.id)}">${esc(c.btnSecondary)}</button>`
              : ""
          }
        </div>
      </article>
    `;
  }

  function getSankeyStreams(scaleFactor = 1) {
    const byCat = scReal.by_category;
    return [
      {
        shortTitle: "Брак цеха и ночные смены",
        lossRub: byCat.executive_ops_visibility.baseline_loss_rub * scaleFactor,
        savedRub: byCat.executive_ops_visibility.annual_run_rate_saved_rub * scaleFactor,
        lossMln: (byCat.executive_ops_visibility.baseline_loss_rub * scaleFactor) / 1e6,
        captureRate: byCat.executive_ops_visibility.capture_rate_pct / 100,
      },
      {
        shortTitle: "Демпинг скидок ниже прайса",
        lossRub: (byCat.price_leakage.baseline_loss_rub + byCat.bad_specs.baseline_loss_rub) * scaleFactor,
        savedRub: (byCat.price_leakage.annual_run_rate_saved_rub + byCat.bad_specs.annual_run_rate_saved_rub) * scaleFactor,
        lossMln: ((byCat.price_leakage.baseline_loss_rub + byCat.bad_specs.baseline_loss_rub) * scaleFactor) / 1e6,
        captureRate: 0.47,
      },
      {
        shortTitle: "Должники сверх лимита и SLA",
        lossRub: (byCat.overlimit_bad_debt.baseline_loss_rub + byCat.sla_penalties_and_leads.baseline_loss_rub) * scaleFactor,
        savedRub: (byCat.overlimit_bad_debt.annual_run_rate_saved_rub + byCat.sla_penalties_and_leads.annual_run_rate_saved_rub) * scaleFactor,
        lossMln: ((byCat.overlimit_bad_debt.baseline_loss_rub + byCat.sla_penalties_and_leads.baseline_loss_rub) * scaleFactor) / 1e6,
        captureRate: 0.37,
      },
      {
        shortTitle: "Перевес весов, НДС 22% и выписки",
        lossRub: (byCat.weight_invoice_gap.baseline_loss_rub + byCat.upd_vat_errors.baseline_loss_rub + byCat.recon_cash_claims.baseline_loss_rub + byCat.unmatched_payments.baseline_loss_rub) * scaleFactor,
        savedRub: (byCat.weight_invoice_gap.annual_run_rate_saved_rub + byCat.upd_vat_errors.annual_run_rate_saved_rub + byCat.recon_cash_claims.annual_run_rate_saved_rub + byCat.unmatched_payments.annual_run_rate_saved_rub) * scaleFactor,
        lossMln: ((byCat.weight_invoice_gap.baseline_loss_rub + byCat.upd_vat_errors.baseline_loss_rub) * scaleFactor) / 1e6,
        captureRate: 0.65,
      },
    ];
  }

  function renderMainCenterpiece(bp) {
    if (viewMode === "sankey") {
      const baseRevMln = ov.meta.revenue_no_vat_rub / 1e6;
      const scale = simRevenueMln / baseRevMln;
      const totalSaved = scReal.annual_run_rate_rub * scale;
      const totalLoss = ov.roi.total_addressable_ops_loss_rub * scale;

      return `
        <div class="sankey-stage materialize">
          <div class="sankey-toolbar">
            <div>
              <div class="t-title-md">Живая стеклянная река денег и ИИ-клапаны утечек</div>
              <div class="t-caption">Наводите оптическую линзу на потоки или переключите клапаны, чтобы увидеть разницу с ИИ и без ИИ</div>
            </div>
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <div class="t-title-md" style="color:var(${aiClamped ? "--sys-green" : "--sys-red"})">
                ${renderOdometerHtml(aiClamped ? `+${fmtMoney(totalSaved)} / год` : `−${fmtMoney(totalLoss)} утечка`, { boxed: true, id: "sankeyHeroOdo" })}
              </div>
              <div class="glass-seg" id="valveToggleSeg">
                <button class="glass-seg-btn ${aiClamped ? "is-active" : ""}" data-clamp="1">ИИ-клапаны включены</button>
                <button class="glass-seg-btn ${!aiClamped ? "is-active" : ""}" data-clamp="0">Без ИИ (сырые утечки)</button>
              </div>
            </div>
          </div>

          <div class="sankey-svg-wrap" id="sankeyMount"></div>

          <!-- Interactive Factory Scale Slider for Live Owner Pitching -->
          <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:10px;padding-top:10px;border-top:1px solid var(--glass-well-hover);flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:12px;flex:1;min-width:260px">
              <span class="t-caption" style="white-space:nowrap">Масштаб выручки завода: <strong id="lblScaleRev">${fmtInt(simRevenueMln)} млн ₽/год</strong></span>
              <input type="range" id="sankeyRevSlider" min="300" max="5000" step="50" value="${simRevenueMln}" style="flex:1;accent-color:var(--sys-blue);cursor:pointer" />
            </div>
            <div class="t-caption" id="sankeyPaybackNote">
              Окупаемость внедрения: <strong>${scReal.payback_months} мес</strong> · Разовый возврат из оборотки: <strong>+${fmtMoney(scReal.working_capital_release_rub * scale)}</strong>
            </div>
          </div>
        </div>
      `;
    }

    // Orbit + Pulse Lens View (Concepts 1 + 4)
    const visibleCaps = bp.capsules.filter((c) => !resolvedRoleActions.has(c.id));
    const leftCaps = visibleCaps.filter((_, i) => i % 2 === 0);
    const rightCaps = visibleCaps.filter((_, i) => i % 2 === 1);

    return `
      <div class="copilot-stage-grid">
        <div class="side-orbit-stack">
          ${
            leftCaps.length
              ? leftCaps.map(renderDecisionCapsuleHtml).join("")
              : `<div class="glass-card" style="padding:20px;text-align:center"><div class="t-caption">Левая орбита чиста — срочных блокировок нет</div></div>`
          }
        </div>

        ${renderPulseLensHtml(bp.torus)}

        <div class="side-orbit-stack">
          ${
            rightCaps.length
              ? rightCaps.map(renderDecisionCapsuleHtml).join("")
              : `<div class="glass-card" style="padding:20px;text-align:center"><div class="t-caption">Правая орбита чиста — автопилот держит норму</div></div>`
          }
        </div>
      </div>

      <div class="instruments-strip">
        ${bp.instruments.map(renderInstrumentHtml).join("")}
      </div>
    `;
  }

  function formatHoloAnswerCard(question, res) {
    const m = res.metrics || {};
    const intent = res.intent || "executive_summary";
    let eyebrow = "Точный срез ИИ по базе предприятия";
    let heroVal = "";
    let summary = "";
    let bars = [];

    if (intent === "client_debt") {
      eyebrow = `Карточка долга · ${m.client_name}`;
      heroVal = fmtMoney(m.debt_rub || 0);
      summary = `Просрочено ${fmtMoney(m.overdue_rub || 0)} (максимальная задержка ${fmtInt(m.max_overdue_days || 0)} дн.) при кредитном лимите ${fmtMoney(m.credit_limit_rub || 0)}. Последний платёж: ${fmtMoney(m.last_payment_amount_rub || 0)}.`;
      bars = (m.upds || []).slice(0, 3).map((u) => ({
        label: u.upd_code,
        val: fmtMoney(u.amount_with_vat_rub),
        pct: Math.min(100, Math.round((u.amount_with_vat_rub / Math.max(m.debt_rub || 1, 1)) * 180)),
        alert: true,
      }));
    } else if (intent === "admin_dumping") {
      eyebrow = "Рентген скидок ниже динамического прайса";
      heroVal = fmtMoney(m.total_leak_rub || 11788959);
      summary = `Зафиксировано ${fmtInt(m.total_leak_cnt || 303)} заказов со скидкой глубже 5,5% без согласования. Основной очаг потерь — ${humanAdmin(m.top_admin || "ADM-4")} (продажа по зимнему прайсу на летнем пике гранулы).`;
      const list = m.by_admin || [];
      const topRub = Math.max(...list.map((x) => x.leak_rub || 1), 1);
      bars = list.map((x) => ({
        label: humanAdmin(x.admin_id),
        val: `${fmtMoney(x.leak_rub)} (${fmtInt(x.leak_orders)} зак.)`,
        pct: Math.round((x.leak_rub / topRub) * 100),
        alert: x.admin_id === "ADM-4",
      }));
    } else if (intent === "brigade_scrap") {
      eyebrow = "Сравнение технологического брака по бригадам";
      heroVal = `${fmtPct(m.worst_scrap_pct || 10.3)} брак`;
      summary = `Аномалия локализована в ${humanBrigade(m.worst_brigade || "BR-3")}: потери сырья почти втрое выше нормы цеха (3,4%), сопровождаются повышенной усушкой дроблёнки.`;
      bars = (m.brigades || []).map((b) => ({
        label: humanBrigade(b.brigade_id),
        val: `${fmtPct(b.avg_scrap_pct)} (${fmtTons(b.scrap_tons)})`,
        pct: Math.min(100, Math.round((b.avg_scrap_pct / 11) * 100)),
        alert: b.avg_scrap_pct > 5,
      }));
    } else if (intent === "weight_underbilling") {
      eyebrow = "Разрыв между электронными весами цеха и УПД";
      heroVal = fmtMoney(m.unbilled_rub || 6679801);
      summary = `В ${fmtInt(m.cnt || 464)} весовых отгрузках бухгалтерия выставила счёт по плановому весу заказа вместо реального веса с платформы весов — подарено ${fmtTons((m.unbilled_kg || 35142) / 1000)} продукции.`;
    } else if (intent === "vat_errors") {
      eyebrow = "Контроль ставки НДС 22% (425-ФЗ) и ЭДО";
      heroVal = `${fmtInt(m.reissued_cnt || 525)} переделок УПД`;
      summary = `Из-за устаревшей ставки 20% в карточках и ошибок реквизитов заморозка оплат составила в среднем ${fmtInt(m.avg_delay_days || 23)} дня, что стоило оборотке ${fmtMoney(m.freeze_cost_rub || 4091283)}.`;
    } else if (intent === "night_anomalies") {
      eyebrow = "Ночной энергобаланс и скрытая выработка";
      heroVal = `${fmtInt(m.offbook_suspects || 39)} ночных смен`;
      summary = `Ночная выработка проседает на ${fmtPct(m.night_drop_pct || 8.06)} (${m.night_kgh} против ${m.day_kgh} кг/ч днём), при этом на 39 сменах зафиксирован аномальный расход > 0,72 кВт·ч/кг и лишние втулки.`;
    } else if (intent === "warehouse_rolls") {
      eyebrow = "Складской контур: весы и QR-маркировка";
      heroVal = `${fmtInt(m.manual_weight || 9700)} ручных весов`;
      summary = `Из ${fmtInt(m.total_rolls || 273744)} рулонов ${fmtInt(m.missing_qr || 1490)} приняты без QR-скана, ${fmtInt(m.double_qr || 2233)} отсканированы дважды, а ${fmtInt(m.manual_weight || 9700)} проведены вручную в обход весов.`;
    } else if (intent === "bank_payments") {
      eyebrow = "Автоматическая сцепка банковских выписок";
      heroVal = `${fmtInt(m.unmatched_cnt || 1283)} платежей`;
      summary = `На сумму ${fmtMoney(m.unmatched_rub || 338578780)} приходили без номера счёта, с опечатками или от 3-х лиц (ИП). ИИ-матчер распознаёт их за доли секунды вместо ${m.avg_lag_days || 3.5} дней ручного разбора.`;
    } else if (intent === "claims_ukd") {
      eyebrow = "Претензии ТОРГ-2 и возврат НДС по УКД";
      heroVal = `+${fmtMoney(m.vat_overpay_rub || 1674615)} НДС`;
      summary = `По ${fmtInt(m.missing_ukd_cnt || 138)} из ${fmtInt(m.claims_cnt || 363)} претензий клиентов не проведены корректировочные УКД — эти деньги можно вернуть к вычету немедленно.`;
    } else if (intent === "cash_leakage") {
      eyebrow = "Сверка наличных отгрузок и кассы";
      heroVal = fmtMoney(m.leak_rub || 1323312);
      summary = `По ${fmtInt(m.leak_cnt || 27)} из ${fmtInt(m.cash_upds || 279)} наличных отгрузок выявлено расхождение между суммой отгруженного товара и фактическим приходом в кассу.`;
    } else if (intent === "sla_intake") {
      eyebrow = "Скорость обработки входящих чатов и почты";
      heroVal = `${fmtInt(m.lost_sla_leads || 319)} упущенных лидов`;
      summary = `Среднее время живого ответа без ИИ составляло ${fmtInt(m.avg_resp_min || 164)} мин, ещё ${fmtInt(m.late_orders || 217)} заказов вышли с просрочкой отгрузки. С ИИ-конвейером черновик готов за 0,4 сек.`;
    } else {
      eyebrow = "Годовой масштаб ООО «УралПолимерПак»";
      heroVal = fmtMoney(m.rev_no_vat || ov.meta.revenue_no_vat_rub);
      summary = `С НДС 22%: ${fmtMoney(m.rev_with_vat || ov.meta.revenue_with_vat_rub)} · Отгружено ${fmtTons(m.actual_tons || 8799.3)} по ${fmtInt(m.upd_cnt || 5088)} УПД.`;
    }

    return `
      <div class="glass-card glass-refractive ai-holo-answer materialize">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div>
            <div class="t-micro">${esc(eyebrow)} · запрос: «${esc(question)}»</div>
            <div class="t-hero-num" style="font-size:2.1rem;margin-top:4px">${renderOdometerHtml(heroVal)}</div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="glass-btn" id="btnSendHoloTg">Отправить в Telegram</button>
            <button class="glass-btn" id="btnCloseHolo" aria-label="Скрыть ответ">✕</button>
          </div>
        </div>
        <div class="t-body" style="color:var(--ink-2)">${esc(summary)}</div>
        ${
          bars.length
            ? `<div class="ai-answer-bars">
                ${bars
                  .map(
                    (b) => `
                  <div class="ai-bar-row">
                    <span style="font-weight:560">${esc(b.label)}</span>
                    <div class="ai-bar-track"><div class="ai-bar-fill ${b.alert ? "is-alert" : ""}" style="width:${b.pct}%"></div></div>
                    <strong style="font-variant-numeric:tabular-nums">${esc(b.val)}</strong>
                  </div>`
                  )
                  .join("")}
               </div>`
            : ""
        }
      </div>
    `;
  }

  function renderFull() {
    const bp = buildRoleBlueprint(session.roleId);
    container.innerHTML = `
      <section class="glass-window workspace-window materialize">
        <div class="window-header">
          <div>
            <div class="node-tag tag-ai">${esc(bp.tag)}</div>
            <h1 class="t-title-xl" style="margin-top:6px">${esc(bp.greeting)}</h1>
            <div class="t-caption" style="margin-top:2px">${esc(bp.sub)}</div>
          </div>

          <div class="glass-seg" id="copilotViewSeg">
            <button class="glass-seg-btn ${viewMode === "orbit" ? "is-active" : ""}" data-cview="orbit">
              Орбита и Пульс роли
            </button>
            <button class="glass-seg-btn ${viewMode === "sankey" ? "is-active" : ""}" data-cview="sankey">
              Река денег и Клапаны ИИ
            </button>
          </div>
        </div>

        <div id="copilotCenterMount">${renderMainCenterpiece(bp)}</div>
      </section>

      <!-- Detached Apple Intelligence Floating Core & Live Hologram Mount -->
      <div class="ai-dock-wrap">
        <div id="aiHoloMount"></div>

        <div class="glass-pill-dock ai-capsule-bar">
          <canvas class="ai-wave-canvas" id="aiWaveCanvas"></canvas>
          <input
            type="text"
            id="aiCopilotInput"
            class="ai-prompt-input"
            placeholder="Спросите ИИ-ассистента: «${esc(bp.prompts[0])}»"
          />
          <button class="glass-btn glass-btn-primary" id="btnAskAiCopilot">Спросить ИИ</button>
        </div>

        <div class="ai-quick-orbit">
          ${bp.prompts
            .map((q) => `<button class="preset-chip" data-ai-q="${esc(q)}">${esc(q)}</button>`)
            .join("")}
        </div>
      </div>
    `;

    if (waveCtrl) waveCtrl.destroy();
    waveCtrl = mountAiWaveform(container.querySelector("#aiWaveCanvas"));

    wireCenterpiece(bp);
    wireAiBar();
  }

  function wireCenterpiece(bp) {
    container.querySelectorAll("#copilotViewSeg .glass-seg-btn").forEach((btn) => {
      btn.onclick = () => {
        viewMode = btn.getAttribute("data-cview");
        container.querySelectorAll("#copilotViewSeg .glass-seg-btn").forEach((b) =>
          b.classList.toggle("is-active", b.getAttribute("data-cview") === viewMode)
        );
        container.querySelector("#copilotCenterMount").innerHTML = renderMainCenterpiece(bp);
        wireCenterpiece(bp);
      };
    });

    if (viewMode === "sankey") {
      const mountEl = container.querySelector("#sankeyMount");
      const baseRevMln = ov.meta.revenue_no_vat_rub / 1e6;
      const scale = simRevenueMln / baseRevMln;
      sankeyCtrl = mountFluidSankey(mountEl, {
        revenueRub: simRevenueMln * 1e6,
        streams: getSankeyStreams(scale),
        aiClamped,
      });

      container.querySelectorAll("#valveToggleSeg .glass-seg-btn").forEach((b) => {
        b.onclick = () => {
          aiClamped = b.getAttribute("data-clamp") === "1";
          container.querySelectorAll("#valveToggleSeg .glass-seg-btn").forEach((x) =>
            x.classList.toggle("is-active", (x.getAttribute("data-clamp") === "1") === aiClamped)
          );
          if (sankeyCtrl) sankeyCtrl.setClamped(aiClamped);
          const curScale = simRevenueMln / baseRevMln;
          const heroOdo = container.querySelector("#sankeyHeroOdo");
          if (heroOdo) {
            heroOdo.parentElement.style.color = `var(${aiClamped ? "--sys-green" : "--sys-red"})`;
            updateOdometer(
              heroOdo,
              aiClamped
                ? `+${fmtMoney(scReal.annual_run_rate_rub * curScale)} / год`
                : `−${fmtMoney(ov.roi.total_addressable_ops_loss_rub * curScale)} утечка`
            );
          }
        };
      });

      const slider = container.querySelector("#sankeyRevSlider");
      if (slider) {
        slider.oninput = async () => {
          simRevenueMln = Number(slider.value);
          container.querySelector("#lblScaleRev").textContent = `${fmtInt(simRevenueMln)} млн ₽/год`;
          const sim = await simulateRoi({ annual_revenue_mln: simRevenueMln, capex_mln: 4.8, opex_mln: 1.2 });
          const sc = sim.scenarios.realistic;
          const curScale = simRevenueMln / baseRevMln;
          sankeyCtrl = mountFluidSankey(mountEl, {
            revenueRub: simRevenueMln * 1e6,
            streams: getSankeyStreams(curScale),
            aiClamped,
          });
          updateOdometer(
            container.querySelector("#sankeyHeroOdo"),
            aiClamped
              ? `+${fmtMoney(sc.annual_run_rate_rub)} / год`
              : `−${fmtMoney(ov.roi.total_addressable_ops_loss_rub * curScale)} утечка`
          );
          container.querySelector("#sankeyPaybackNote").innerHTML =
            `Окупаемость внедрения: <strong>${sc.payback_months} мес</strong> · Разовый возврат из оборотки: <strong>+${fmtMoney(sc.working_capital_release_rub)}</strong>`;
        };
      }
      return;
    }

    // Wire Orbit Decision Capsules
    container.querySelectorAll("[data-cap-act]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-cap-id");
        const act = btn.getAttribute("data-cap-act");
        const cardEl = container.querySelector(`[data-role-cap="${id}"]`);
        const capObj = bp.capsules.find((x) => x.id === id);
        if (cardEl) cardEl.classList.add("is-flying-out");

        setTimeout(() => {
          if (capObj && capObj.isRealDecision) {
            resolveDecision(id, act === "approve" ? "approved" : "rejected");
            const msg =
              act === "approve"
                ? capObj.rawDecision.approve_toast || "Решение согласовано"
                : capObj.rawDecision.reject_toast || "Операция заблокирована ИИ";
            showToast(msg, {
              onUndo: () => {
                undoDecision(id);
                renderFull();
              },
            });
          } else {
            resolvedRoleActions.add(id);
            showToast((capObj && capObj.toastMsg) || "Команда отправлена в работу", {
              onUndo: () => {
                resolvedRoleActions.delete(id);
                renderFull();
              },
            });
          }
          renderFull();
        }, 260);
      };
    });

    container.querySelectorAll("[data-inspect-dec]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-inspect-dec");
        const capObj = bp.capsules.find((x) => x.id === id);
        if (capObj && capObj.rawDecision && openEntityLens) {
          openEntityLens(capObj.rawDecision);
        }
      };
    });
  }

  function wireAiBar() {
    const input = container.querySelector("#aiCopilotInput");
    const holoMount = container.querySelector("#aiHoloMount");

    async function runAsk(q) {
      const text = String(q || "").trim();
      if (!text) return;
      if (waveCtrl) waveCtrl.excite();
      const res = await askQuestion(text);
      holoMount.innerHTML = formatHoloAnswerCard(text, res);
      const closeBtn = holoMount.querySelector("#btnCloseHolo");
      if (closeBtn) closeBtn.onclick = () => (holoMount.innerHTML = "");
      const tgBtn = holoMount.querySelector("#btnSendHoloTg");
      if (tgBtn) tgBtn.onclick = () => openTelegramModal();
    }

    container.querySelector("#btnAskAiCopilot").onclick = () => runAsk(input.value || bpPromptFallback());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") runAsk(input.value);
    });
    container.querySelectorAll("[data-ai-q]").forEach((chip) => {
      chip.onclick = () => {
        const q = chip.getAttribute("data-ai-q");
        input.value = q;
        runAsk(q);
      };
    });

    function bpPromptFallback() {
      const bp = buildRoleBlueprint(session.roleId);
      return bp.prompts[0];
    }
  }

  renderFull();

  return () => {
    if (waveCtrl) waveCtrl.destroy();
  };
}
