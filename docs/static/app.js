/* FactoryCore v2.1 — Clean Enterprise Financial & Operations Controller */

(function () {
  let DATA = null;
  let PROFILES = null;
  let activeScenario = "realistic";
  let activeAdminTab = "leaks";
  let activeAccTab = "payments";
  let activeRole = "director";
  let activeProfileKey = "active";
  let confirmedPays = new Set();
  const charts = {};

  let STATIC_MODE = location.hostname.endsWith("github.io") || location.protocol === "file:";
  let staticCache = { overview: null, profiles: null, clients: null, forensic: null, aiKb: null };

  const $ = (id) => document.getElementById(id);
  const ADMIN_NAMES = { "ADM-1": "Соколова Е.", "ADM-2": "Морозова А.", "ADM-3": "Волкова Н.", "ADM-4": "Кузнецова И." };
  const ACC_NAMES = { "ACC-1": "Белова О.", "ACC-2": "Орлова Т.", "ACC-3": "Захарова М." };
  const fmtMln = (v) =>
    `${(Number(v || 0) / 1e6).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} млн ₽`;
  const fmtMln1 = (v) =>
    `${(Number(v || 0) / 1e6).toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} млн ₽`;
  const fmtRub = (v) => `${Math.round(Number(v || 0)).toLocaleString("ru-RU")} ₽`;
  const fmtInt = (v) => Math.round(Number(v || 0)).toLocaleString("ru-RU");
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function toast(msg) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    $("toastWrap").appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s";
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  /* ---------- Static GitHub Pages Client Engine ---------- */
  async function loadJson(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`Не удалось загрузить ${path}`);
    return res.json();
  }

  function normRu(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[«»"'().,]/g, " ")
      .replace(/\b(ооо|ао|пао|зао|тд|гк|ип|нал|безнал|торговый|дом)\b/g, " ")
      .replace(/[-_/]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function staticParseIntake(rawText) {
    const txt = String(rawText || "").trim();
    const low = txt.toLowerCase().replace(/ё/g, "е");
    const warnings = [];
    const blockers = [];
    const skus = (staticCache.profiles && staticCache.profiles.active && staticCache.profiles.active.skus) || [];
    const skuMap = Object.fromEntries(skus.map((s) => [s.sku_code, s]));

    let detectedSku = null;
    const hasNoPrint = /без\s+печат/.test(low);
    const isFlexo = !hasNoPrint && /флексо|печат\w*\s*\d*\s*цв|\b\d\s*цв(?:ет|\.)|логотип|с\s+печатью/.test(low);
    if (isFlexo) detectedSku = "FLEX-600-50";
    else {
      for (const [code, kws] of [
        ["STR-500-23", ["стрейч", "stretch", "паллет"]],
        ["SHR-1200-80", ["термоусад", "термо"]],
        ["TECH-1500-120", ["техплен", "вторич", "технич"]],
        ["HDPE-800-18", ["пнд", "фасов"]],
        ["LDPE-1500-100", ["рукав", "пвд"]],
      ]) {
        if (kws.some((k) => low.includes(k))) {
          detectedSku = code;
          break;
        }
      }
    }
    if (!detectedSku) blockers.push("Не определён тип плёнки (SKU) — уточните материал у клиента");

    let coreMm = 76;
    let lowNoCore = low;
    const mCore = low.match(/(?:втулк\w*|шпул\w*|гильз\w*|ø|d\s*=)\s*(?:ø|d\s*=)?\s*(\d{2,3})(?:\s*мм)?/);
    if (mCore) {
      coreMm = Number(mCore[1]);
      lowNoCore = low.slice(0, mCore.index) + " " + low.slice(mCore.index + mCore[0].length);
    }

    const mW = lowNoCore.match(/(\d{3,4})\s*мм/);
    const mMkm = lowNoCore.match(/(\d{1,3})\s*мкм/);
    const mKg = lowNoCore.match(/(\d{1,3}(?:\s\d{3})+|\d+(?:[.,]\d+)?)\s*(кг|тн\b|тонн\w*|т\b)/);
    const mRolls = lowNoCore.match(/(\d+)\s*(?:рул|шт)/);
    const mMeters = lowNoCore.match(/(\d{1,3}(?:\s\d{3})+|\d+)\s*м(?:\s|$|[.,;])/);

    const widthMm = mW ? Number(mW[1]) : null;
    const micron = mMkm ? Number(mMkm[1]) : null;
    let qtyKg = null;
    if (mKg) {
      const v = Number(mKg[1].replace(/\s/g, "").replace(",", "."));
      qtyKg = mKg[2].startsWith("т") ? +(v * 1000).toFixed(1) : +v.toFixed(1);
    }
    const qtyRolls = mRolls ? Number(mRolls[1]) : null;
    const qtyMeters = mMeters ? Number(mMeters[1].replace(/\s/g, "")) : null;

    if (/как в прошлый раз|потолще|потоньше|примерно|на глаз/.test(low)) {
      blockers.push("Размытая формулировка («как в прошлый раз» / «потолще») — требуется точное ТЗ");
    }

    const skuCfg = detectedSku ? skuMap[detectedSku] : null;
    if (widthMm === null) blockers.push("Не указана ширина рулона (мм)");
    else if (skuCfg && !skuCfg.valid_widths_mm.includes(widthMm)) {
      blockers.push(`Ширина ${widthMm} мм не входит в матрицу ${detectedSku} (${skuCfg.valid_widths_mm.join(", ")} мм)`);
    }
    if (micron === null) blockers.push("Не указана толщина плёнки (мкм)");
    else if (micron < 8 || micron > 250) blockers.push(`Толщина ${micron} мкм вне допусков цеха (8–250 мкм)`);

    if (skuCfg && !(skuCfg.valid_cores_mm || [76]).includes(coreMm)) {
      blockers.push(`Недопустимая втулка Ø${coreMm} мм для ${detectedSku} (допустимо: Ø${(skuCfg.valid_cores_mm || [76]).join(" / Ø")} мм)`);
    }
    if (detectedSku === "FLEX-600-50" && !/корон|активац|дин/.test(low)) {
      warnings.push("Для флексопечати автоматически добавлена обязательная коронация ≥38 дин/см");
    }
    if (qtyKg === null && qtyRolls === null && qtyMeters === null) {
      blockers.push("Не указан объём заказа (кг, метры или рулоны)");
    } else if (qtyKg === null && qtyRolls && skuCfg) {
      qtyKg = +(qtyRolls * skuCfg.std_roll_net_kg).toFixed(1);
    } else if (qtyKg === null && qtyMeters && widthMm && micron && skuCfg) {
      qtyKg = +((qtyMeters * (widthMm / 1000) * micron * skuCfg.density) / 1000).toFixed(1);
    }

    let payType = "Предоплата (Безнал)";
    if (/\bбезнал\w*\b/.test(low)) payType = low.includes("отсроч") ? "Отсрочка (Безнал)" : "Предоплата (Безнал)";
    else if (/\bнал(?:ом|ичн\w*)?\b/.test(low)) payType = "Наличные";
    else if (low.includes("отсроч")) payType = "Отсрочка (Безнал)";

    let matchedClient = null;
    const clients = staticCache.clients || [];
    const mInn = low.match(/\b(\d{10}|\d{12})\b/);
    if (mInn) {
      const hit = clients.find((c) => String(c.inn) === mInn[1]);
      if (hit) matchedClient = { ...hit, match_score: 100.0 };
    }
    if (!matchedClient) {
      const nTxt = normRu(txt);
      for (const c of clients) {
        const cn = normRu(c.name);
        if (cn.length >= 5 && (nTxt.includes(cn) || cn.split(" ").some((tok) => tok.length >= 6 && nTxt.includes(tok)))) {
          matchedClient = { ...c, match_score: nTxt.includes(cn) ? 98.0 : 88.5 };
          break;
        }
      }
    }
    if (!matchedClient) warnings.push("Контрагент не найден в справочнике — выберите карточку по ИНН");

    const estPrice = skuCfg ? skuCfg.list_price_rub_kg : null;
    const estAmount = qtyKg && estPrice ? +(qtyKg * estPrice).toFixed(2) : null;
    return {
      status: blockers.length ? "BLOCKED" : warnings.length ? "REVIEW" : "READY_FOR_1C",
      detected_sku: detectedSku,
      sku_name: skuCfg ? skuCfg.name : null,
      client: matchedClient,
      extracted: {
        width_mm: widthMm, micron, core_mm: coreMm, qty_rolls: qtyRolls, qty_kg: qtyKg,
        payment_type: payType, recommended_price_rub_kg: estPrice, est_amount_no_vat_rub: estAmount,
      },
      blockers,
      warnings,
    };
  }

  function staticAskAi(question) {
    const q = String(question || "").trim().toLowerCase().replace(/ё/g, "е");
    const mPatterns = [
      [1, /\bянвар/], [2, /\bфеврал/], [3, /\bмарт/], [4, /\bапрел/], [5, /\bма[йяею]\b/], [6, /\bиюн/],
      [7, /\bиюл/], [8, /\bавгуст/], [9, /\bсентябр/], [10, /\bоктябр/], [11, /\bноябр/], [12, /\bдекабр/],
    ];
    let monthKey = "0";
    for (const [m, rx] of mPatterns) {
      if (rx.test(q)) { monthKey = String(m); break; }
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
    else if (/sla|лид|заявк|whatsapp|мессендж|\bчат/.test(q)) intent = "sla_intake";
    const entry = (staticCache.aiKb && staticCache.aiKb[intent] && staticCache.aiKb[intent][monthKey]) || staticCache.aiKb.executive_summary["0"];
    return entry;
  }

  function staticSimulateRoi({ annual_revenue_mln, capex_mln, opex_mln }) {
    const baseRev = DATA.meta.revenue_no_vat_rub;
    const targetRev = Math.max(100, annual_revenue_mln) * 1e6;
    const scale = targetRev / Math.max(baseRev, 1);
    const capex = Math.max(0.5, capex_mln) * 1e6;
    const opex = Math.max(0.2, opex_mln) * 1e6;
    const rates = staticCache.profiles.active.roi_model.capture_rates;
    const baseBuckets = { ...DATA.detected_losses_v2_rub };
    for (const k of Object.keys(baseBuckets)) baseBuckets[k] *= scale;
    baseBuckets.linear_labor_fot = DATA.roi.linear_routine_payroll_rub * Math.pow(scale, 0.55);

    const ramp = (m) => (m <= 3 ? 0 : m <= 8 ? (m - 3) / 5 : 1);
    const scenarios = {};
    for (const sName of ["conservative", "realistic", "optimistic"]) {
      const cr = rates[sName];
      let runRate = 0;
      for (const [k, v] of Object.entries(baseBuckets)) runRate += v * (cr[k] || 0.35);
      let cum = -capex;
      const curve = [cum];
      let pb = 36.0;
      let found = false;
      let y1Gross = 0;
      for (let m = 1; m <= 36; m++) {
        const gM = (runRate / 12) * ramp(m);
        if (m <= 12) y1Gross += gM;
        const netM = gM - opex / 12;
        const prev = cum;
        cum += netM;
        curve.push(Math.round(cum));
        if (!found && prev < 0 && cum >= 0) {
          pb = +(m - 1 + (-prev) / Math.max(netM, 1)).toFixed(1);
          found = true;
        }
      }
      const totalCost = capex + 3 * opex;
      const wcMult = sName === "conservative" ? 0.008 : sName === "realistic" ? 0.0124 : 0.0161;
      scenarios[sName] = {
        annual_run_rate_rub: runRate,
        annual_run_rate_pct_revenue: +((runRate / targetRev) * 100).toFixed(2),
        year1_net_after_capex_opex_rub: y1Gross - capex - opex,
        three_year_net_rub: cum,
        three_year_roi_pct: +((cum / Math.max(totalCost, 1)) * 100).toFixed(1),
        payback_months: pb,
        working_capital_release_rub: targetRev * wcMult,
        cumulative_cashflow_36m_rub: curve,
      };
    }
    return { scenarios };
  }

  async function api(url, opts = {}) {
    if (!STATIC_MODE) {
      try {
        const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
        if (res.status === 404 && url === "/api/overview") {
          STATIC_MODE = true;
        } else {
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.detail || "Ошибка сервера");
          return json;
        }
      } catch (err) {
        if (url === "/api/overview") STATIC_MODE = true;
        else throw err;
      }
    }

    const body = opts.body ? JSON.parse(opts.body) : {};
    if (url === "/api/overview") {
      const [ov, pr, cl, fo, kb] = await Promise.all([
        loadJson("./data/overview.json"),
        loadJson("./data/profiles.json"),
        loadJson("./data/clients_slim.json"),
        loadJson("./data/forensic_records.json"),
        loadJson("./data/ai_knowledge.json"),
      ]);
      staticCache = { overview: ov, profiles: pr, clients: cl, forensic: fo, aiKb: kb };
      ov.confirmed_payments = JSON.parse(localStorage.getItem("fc_confirmed_pays") || "[]");
      return ov;
    }
    if (url === "/api/profiles") return staticCache.profiles;
    if (url === "/api/admin/parse-intake") return staticParseIntake(body.raw_text);
    if (url === "/api/ai/ask") return staticAskAi(body.question);
    if (url === "/api/roi/simulate") return staticSimulateRoi(body);
    if (url.startsWith("/api/record/")) {
      const [, , , kind, id] = url.split("/");
      const rec = staticCache.forensic && staticCache.forensic[kind] && staticCache.forensic[kind][id];
      if (!rec) throw new Error("Документ не найден в локальном срезе");
      return rec;
    }
    if (url.startsWith("/api/accounting/confirm-payment/")) {
      const pid = Number(url.split("/").pop());
      const set = new Set(JSON.parse(localStorage.getItem("fc_confirmed_pays") || "[]"));
      set.add(pid);
      localStorage.setItem("fc_confirmed_pays", JSON.stringify([...set]));
      return { ok: true, pay_id: pid };
    }
    if (url === "/api/telegram/config") {
      localStorage.setItem("fc_tg_cfg", JSON.stringify({ chat_id: body.chat_id || "", configured: Boolean(body.bot_token && body.chat_id) }));
      return { ok: true, config: { configured: Boolean(body.bot_token && body.chat_id), chat_id: body.chat_id || "" } };
    }
    if (url === "/api/telegram/send-digest") {
      if (body.bot_token && body.chat_id) {
        try {
          const text = $("tgPreviewBubble").textContent;
          const r = await fetch(`https://api.telegram.org/bot${body.bot_token.trim()}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: body.chat_id.trim(), text }),
          });
          const j = await r.json();
          if (r.ok && j.ok) return { ok: true, message: "Сводка доставлена в ваш Telegram." };
          return { ok: false, message: `Telegram API: ${j.description || "проверьте токен"}` };
        } catch (_) {
          return { ok: false, message: "Укажите токен @BotFather и Chat ID в разделе «Настройки и Telegram»." };
        }
      }
      return { ok: false, message: "Для реальной отправки введите Bot Token и Chat ID в разделе «Настройки и Telegram»." };
    }
    throw new Error(`Unsupported endpoint: ${url}`);
  }

  /* ---------- Navigation ---------- */
  function switchView(view) {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
    window.scrollTo({ top: 0, behavior: "instant" });
    if (view === "overview") renderOverviewChart();
    if (view === "roi") updateRoiSim();
  }

  /* ---------- 1. OVERVIEW (DIRECTOR SUMMARY) ---------- */
  function renderOverview() {
    const m = DATA.meta;
    const sc = DATA.roi.scenarios[activeScenario];
    const scenLabel = { conservative: "Консервативный", realistic: "Реалистичный", optimistic: "Оптимистичный" }[activeScenario];
    $("ovScenBadge").textContent = `Сценарий: ${scenLabel}`;

    $("ovKpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Выручка за 2026 год (без НДС)</div>
        <div class="kpi-value">${fmtMln1(m.revenue_no_vat_rub)}</div>
        <div class="kpi-foot"><span>С НДС 22%: ${fmtMln1(m.revenue_with_vat_rub)}</span><span>·</span><span>${fmtInt(DATA.full_v2.accounting.upds_scanned)} УПД</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Выявленные операционные потери</div>
        <div class="kpi-value bad">${fmtMln(DATA.roi.total_addressable_ops_loss_rub)}</div>
        <div class="kpi-foot"><span class="badge red">${((DATA.roi.total_addressable_ops_loss_rub / m.revenue_no_vat_rub) * 100).toFixed(2)}% выручки</span><span>по 11 статьям учёта</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Потенциал возврата прибыли / год</div>
        <div class="kpi-value good">+${fmtMln(sc.annual_run_rate_rub)}</div>
        <div class="kpi-foot"><span class="badge green">Payback ${sc.payback_months} мес</span><span>Админ+Бух: +${fmtMln(sc.annual_run_rate_admin_acc_only_rub)}</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Высвобождение оборотного капитала</div>
        <div class="kpi-value">+${fmtMln(sc.working_capital_release_rub)}</div>
        <div class="kpi-foot"><span class="badge blue">Разовый приток кэша</span><span>ПДЗ, УПД и неликвиды</span></div>
      </div>
    `;

    const metaRows = [
      ["executive_ops_visibility", "Цеховые потери (перевес рулонов, брак БР-3, ночь)", "Цех и склад", "roles", "production"],
      ["price_leakage", "Снижение цены ниже прайса и старый прайс-лист", "Администратор", "admin", "leaks"],
      ["overlimit_bad_debt", "Отгрузка должникам сверх лимита и предоплатникам", "Бухгалтерия", "accounting", "overlimit"],
      ["weight_invoice_gap", "Весовой разрыв: УПД по плану вместо фактических весов", "Бухгалтерия", "accounting", "weight"],
      ["sla_penalties_and_leads", "Штрафы за срыв сроков и потерянные заявки (SLA >4 ч)", "Администратор", "admin", "leaks"],
      ["linear_labor_fot", "Ручной труд на ввод заявок и сверки (4 адм + 3 бух)", "ФОТ (линейный)", "roi", null],
      ["bad_specs", "Ошибки спецификаций (ширина, мкм, втулка, коронация)", "Администратор", "admin", "specs"],
      ["upd_vat_errors", "Ошибки НДС 22% / ЕАЭС 0% и перевыпуск УПД (заморозка)", "Бухгалтерия", "accounting", "vat"],
      ["recon_cash_claims", "Непроведённые УКД по ТОРГ-2 и наличные расхождения", "Бухгалтерия", "accounting", "cash"],
      ["dup_orders", "Двойной запуск одинаковых заявок (WhatsApp + почта)", "Администратор", "admin", "dups"],
      ["unmatched_payments", "Зависшие платежи без № счёта и от третьих лиц", "Бухгалтерия", "accounting", "payments"],
      ["dup_clients", "Дубли карточек клиентов в 1С (разрыв актов сверок)", "Администратор", "admin", "clients"],
    ];

    const byCat = sc.by_category;
    metaRows.sort((a, b) => byCat[b[0]].baseline_loss_rub - byCat[a[0]].baseline_loss_rub);
    let sumBase = 0, sumSave = 0;

    const bodyHtml = metaRows
      .map(([k, title, dept, jumpView, jumpSub]) => {
        const c = byCat[k];
        sumBase += c.baseline_loss_rub;
        sumSave += c.annual_run_rate_saved_rub;
        return `<tr>
          <td><strong>${title}</strong></td>
          <td><span class="badge neutral">${dept}</span></td>
          <td class="num mono">${fmtMln(c.baseline_loss_rub)}</td>
          <td class="num mono">${c.capture_rate_pct}%</td>
          <td class="num mono" style="color:var(--green);font-weight:600">+${fmtMln(c.annual_run_rate_saved_rub)}</td>
          <td class="num"><button class="btn btn-ghost btn-sm" data-jump-view="${jumpView}" data-jump-sub="${jumpSub || ""}">Открыть →</button></td>
        </tr>`;
      })
      .join("");

    $("ovLossTable").innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Статья потерь / рутины</th>
            <th>Контур</th>
            <th class="num">Выявлено за год</th>
            <th class="num">Удержание</th>
            <th class="num">Возврат в год</th>
            <th class="num">Детали</th>
          </tr>
        </thead>
        <tbody>
          ${bodyHtml}
          <tr style="background:var(--surface-subtle);font-weight:700">
            <td colspan="2">
              Итого база расчёта (до налога на прибыль)
              <div class="cell-sub" style="font-weight:400">Операционные потери ${fmtMln(DATA.roi.total_addressable_ops_loss_rub)} + линейный ФОТ рутины ${fmtMln(DATA.roi.linear_routine_payroll_rub)}</div>
            </td>
            <td class="num mono">${fmtMln(sumBase)}</td>
            <td class="num mono">${((sumSave / sumBase) * 100).toFixed(1)}%</td>
            <td class="num mono" style="color:var(--green)">+${fmtMln(sumSave)}</td>
            <td></td>
          </tr>
        </tbody>
      </table>`;

    renderOverviewChart();
  }

  function renderOverviewChart() {
    if (typeof window.Chart === "undefined") return;
    const ms = DATA.monthly_series;
    if (charts.ov) charts.ov.destroy();
    charts.ov = new window.Chart($("chartOverviewMonthly"), {
      type: "bar",
      data: {
        labels: ms.map((x) => x.month_label),
        datasets: [
          {
            label: "Выручка без НДС (млн ₽)",
            data: ms.map((x) => +(x.revenue_no_vat_rub / 1e6).toFixed(1)),
            backgroundColor: "rgba(219, 234, 254, 0.85)",
            borderColor: "#3b82f6",
            borderWidth: 1,
            borderRadius: 4,
            yAxisID: "y",
            order: 2,
          },
          {
            type: "line",
            label: "Выявленные потери Админ + Бух (млн ₽)",
            data: ms.map((x) => +(x.admin_acc_losses_rub / 1e6).toFixed(2)),
            borderColor: "#dc2626",
            backgroundColor: "#dc2626",
            borderWidth: 2.5,
            pointRadius: 4,
            pointBackgroundColor: "#ffffff",
            pointBorderColor: "#dc2626",
            pointBorderWidth: 2,
            tension: 0.25,
            yAxisID: "y1",
            order: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", align: "end", labels: { color: "#334155", boxWidth: 12, font: { family: "Inter", size: 12 } } },
        },
        scales: {
          x: { ticks: { color: "#475569" }, grid: { display: false } },
          y: { position: "left", title: { display: true, text: "Выручка, млн ₽", color: "#64748b", font: { size: 11 } }, ticks: { color: "#64748b" }, grid: { color: "#f1f5f9" } },
          y1: { position: "right", title: { display: true, text: "Потери, млн ₽", color: "#b91c1c", font: { size: 11 } }, ticks: { color: "#b91c1c" }, grid: { drawOnChartArea: false } },
        },
      },
    });
  }

  /* ---------- 2. ADMIN WORKSPACE ---------- */
  function renderAdmin() {
    const adm = DATA.full_v2.admin;
    const det = DATA.detected_losses_v2_rub;
    $("cntAdmin").textContent = fmtInt(adm.price_leak_cnt + adm.bad_spec_cnt + adm.dup_order_cnt);

    const cards = [
      ["leaks", "Утечка маржи (>5,5%)", fmtMln(det.price_leakage), `${adm.price_leak_cnt} заказов`, "bad"],
      ["specs", "Ошибки спецификаций ТЗ", fmtMln(det.bad_specs), `${adm.bad_spec_cnt} заказов`, "bad"],
      ["dups", "Дубли заявок в цех", fmtMln(det.dup_orders), `${adm.dup_order_cnt} повторных`, ""],
      ["clients", "Дубли клиентов в 1С", `${adm.dup_clients_found} карт.`, `из 484 в справочнике`, ""],
    ];

    $("adminFilterCards").innerHTML = cards
      .map(
        ([tab, lbl, val, sub, cls]) => `
        <div class="kpi-card clickable ${activeAdminTab === tab ? "selected" : ""}" data-select-atab="${tab}">
          <div class="kpi-label">${lbl}</div>
          <div class="kpi-value ${cls}">${val}</div>
          <div class="kpi-foot">${sub}</div>
        </div>`
      )
      .join("");

    const names = { "ADM-1": "Соколова Е.", "ADM-2": "Морозова А.", "ADM-3": "Волкова Н.", "ADM-4": "Кузнецова И." };
    $("adminStaffTable").innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Сотрудник</th>
            <th class="num">Заказов</th>
            <th class="num">Объём продаж</th>
            <th class="num">Заказов с демпингом</th>
            <th class="num">Утечка маржи</th>
            <th class="num">Ошибки ТЗ</th>
            <th class="num">Просрочка SLA (&gt;4ч)</th>
          </tr>
        </thead>
        <tbody>${Object.entries(adm.admin_leaderboard)
          .sort((a, b) => b[1].price_leak_rub - a[1].price_leak_rub)
          .map(
            ([id, s]) => `<tr>
              <td><strong>${id} · ${names[id] || ""}</strong> ${id === "ADM-4" ? '<span class="badge red">Требует разбора</span>' : ""}</td>
              <td class="num mono">${fmtInt(s.orders_cnt)}</td>
              <td class="num mono">${fmtMln(s.revenue_no_vat_rub)}</td>
              <td class="num mono">${s.price_leak_cnt}</td>
              <td class="num mono" style="color:${id === "ADM-4" ? "var(--red)" : "var(--ink)"};font-weight:600">${fmtMln(s.price_leak_rub)}</td>
              <td class="num mono">${s.bad_spec_cnt}</td>
              <td class="num mono">${s.sla_breach_cnt}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>`;

    renderAdminTable();
  }

  function renderAdminTable() {
    const adm = DATA.full_v2.admin;
    const q = ($("adminSearch").value || "").trim().toLowerCase();
    const titles = {
      leaks: "Заказы со снижением цены ниже динамического прайса (>5,5%)",
      specs: "Заказы с неполной или бракованной спецификацией",
      dups: "Повторно заведённые заказы (кросс-канальные дубли за 48 ч)",
      clients: "Обнаруженные дубли карточек контрагентов в 1С",
    };
    $("adminTableTitle").textContent = titles[activeAdminTab];
    document.querySelectorAll("#adminTabs .tab-link").forEach((b) => b.classList.toggle("active", b.dataset.atab === activeAdminTab));
    document.querySelectorAll("#adminFilterCards .kpi-card").forEach((c) => c.classList.toggle("selected", c.dataset.selectAtab === activeAdminTab));

    if (activeAdminTab === "leaks") {
      const rows = adm.sample_price_leaks.filter((x) => {
        const hay = `${x.order_code} ${x.sku_code} ${x.admin_id} ${ADMIN_NAMES[x.admin_id] || ""} ${x.order_date}`.toLowerCase();
        return !q || hay.includes(q);
      });
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Номер заказа</th><th>Дата</th><th>Менеджер</th><th>Номенклатура</th><th class="num">Скидка к прайсу</th><th class="num">Факт. маржа</th><th class="num">Потеря маржи</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="order" data-open-id="${x.order_id}">
                <td class="mono"><strong>${esc(x.order_code)}</strong></td>
                <td class="mono">${esc(x.order_date)}</td>
                <td class="nowrap"><span class="badge ${x.admin_id === "ADM-4" ? "red" : "neutral"}">${esc(x.admin_id)} · ${esc(ADMIN_NAMES[x.admin_id] || "")}</span></td>
                <td class="mono">${esc(x.sku_code)}</td>
                <td class="num mono" style="color:var(--red)">-${x.disc_pct}%</td>
                <td class="num mono">${x.fact_margin_pct}%</td>
                <td class="num mono" style="color:var(--red);font-weight:600">${fmtRub(x.leak_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAdminTab === "specs") {
      const errNames = {
        invalid_or_missing_micron: "Не указана толщина (мкм)",
        invalid_or_missing_width: "Недопустимая ширина",
        missing_flexo_corona_activation: "Нет коронации для печати",
        vague_intake_spec_text: "Размытое ТЗ из чата",
      };
      const rows = adm.sample_bad_specs.filter((x) => {
        const hay = `${x.order_code} ${x.sku_code} ${x.admin_id} ${ADMIN_NAMES[x.admin_id] || ""}`.toLowerCase();
        return !q || hay.includes(q);
      });
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Номер заказа</th><th>Номенклатура</th><th>Менеджер</th><th class="num">Объём, кг</th><th>Причина блокировки</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="order" data-open-id="${x.order_id}">
                <td class="mono"><strong>${esc(x.order_code)}</strong></td>
                <td class="mono">${esc(x.sku_code)}</td>
                <td class="nowrap">${esc(x.admin_id)} · ${esc(ADMIN_NAMES[x.admin_id] || "")}</td>
                <td class="num mono">${fmtInt(x.planned_kg)}</td>
                <td>${x.errors.map((e) => `<span class="badge red">${esc(errNames[e] || e)}</span>`).join(" ")}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAdminTab === "dups") {
      const rows = adm.sample_dup_orders.filter((x) => !q || `${x.order_code} ${x.sku_code}`.toLowerCase().includes(q));
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Повторный заказ</th><th>Исходный заказ</th><th>Клиент (канон.)</th><th>Номенклатура</th><th class="num">Объём, кг</th><th class="num">Себестоимость риска</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="order" data-open-id="${x.order_id}">
                <td class="mono"><strong>${esc(x.order_code)}</strong></td>
                <td class="mono">ЗК-26-${String(x.orig_order_id).padStart(5, "0")}</td>
                <td class="mono">ID ${x.client_canonical_id}</td>
                <td class="mono">${esc(x.sku_code)}</td>
                <td class="num mono">${fmtInt(x.planned_kg)}</td>
                <td class="num mono" style="color:var(--amber);font-weight:600">${fmtRub(x.est_cost_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else {
      const rows = adm.sample_dup_clients.filter((x) => !q || `${x.name} ${x.reason}`.toLowerCase().includes(q));
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Дублирующая карточка</th><th>Основная карточка</th><th>Название дубля в 1С</th><th>Основание объединения</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr>
                <td class="mono">ID ${x.dup_id}</td>
                <td class="mono"><span class="badge green">ID ${x.canonical_id}</span></td>
                <td><strong>${esc(x.name)}</strong></td>
                <td><span class="badge neutral">${esc(x.reason)}</span></td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    }
  }

  async function runWaParse() {
    const txt = $("waInput").value.trim();
    if (!txt) return;
    const res = await api("/api/admin/parse-intake", { method: "POST", body: JSON.stringify({ raw_text: txt }) });
    const cls = res.status === "READY_FOR_1C" ? "ok" : res.status === "REVIEW" ? "warn" : "block";
    const statusText =
      res.status === "READY_FOR_1C"
        ? "Проверка пройдена — готово к передаче в 1С и производство"
        : res.status === "REVIEW"
        ? "Требуется уточнение администратора"
        : "Заблокировано — обнаружен риск брака или неполное ТЗ";

    $("waResultCard").innerHTML = `
      <div class="doc-card">
        <div class="doc-card-banner ${cls}">
          <span>${statusText}</span>
          ${res.detected_sku ? `<span class="mono" style="font-size:12px">${esc(res.detected_sku)}</span>` : ""}
        </div>
        <div class="kv-grid">
          <div class="kv-item">
            <div class="k">Контрагент</div>
            <div class="v">${res.client ? `${esc(res.client.name)} <span class="cell-sub">(ИНН ${esc(res.client.inn)})</span>` : "Не распознан"}</div>
          </div>
          <div class="kv-item">
            <div class="k">Номенклатура (SKU)</div>
            <div class="v">${esc(res.sku_name || "Не определена")}</div>
          </div>
          <div class="kv-item">
            <div class="k">Геометрия и втулка</div>
            <div class="v mono">${res.extracted.width_mm ?? "—"} мм × ${res.extracted.micron ?? "—"} мкм · Ø${res.extracted.core_mm} мм</div>
          </div>
          <div class="kv-item">
            <div class="k">Объём и сумма (без НДС)</div>
            <div class="v mono">${res.extracted.qty_kg ? `${fmtInt(res.extracted.qty_kg)} кг` : "—"}${res.extracted.est_amount_no_vat_rub ? ` · ${fmtRub(res.extracted.est_amount_no_vat_rub)}` : ""}</div>
          </div>
          <div class="kv-item">
            <div class="k">Условия оплаты</div>
            <div class="v">${esc(res.extracted.payment_type)}</div>
          </div>
          <div class="kv-item">
            <div class="k">Прайс-цена / кг</div>
            <div class="v mono">${res.extracted.recommended_price_rub_kg ? `${res.extracted.recommended_price_rub_kg} ₽/кг` : "—"}</div>
          </div>
        </div>
        ${
          res.blockers.length || res.warnings.length
            ? `<div class="issue-list">
                 ${res.blockers.map((b) => `<div style="color:var(--red)"><strong>Ошибка:</strong> ${esc(b)}</div>`).join("")}
                 ${res.warnings.map((w) => `<div style="color:var(--amber)"><strong>Примечание:</strong> ${esc(w)}</div>`).join("")}
               </div>`
            : ""
        }
      </div>`;
  }

  /* ---------- 3. ACCOUNTING WORKSPACE ---------- */
  function renderAccounting() {
    const acc = DATA.full_v2.accounting;
    $("cntAcc").textContent = fmtInt(acc.unmatched_total);

    const cards = [
      ["payments", "Неразнесённые платежи", `${fmtInt(acc.auto_matched_cnt)} / ${fmtInt(acc.unmatched_total)}`, "Найдены автоматом (100% Holdout)", "good"],
      ["weight", "Недовыставленный перевес УПД", fmtMln(acc.weight_underbill_rub), `${acc.weight_underbill_cnt} весовых отгрузок`, "bad"],
      ["vat", "Ошибки НДС 22% и УПД", `${acc.vat_doc_errors_cnt} док.`, "Переделка первички / заморозка", ""],
      ["overlimit", "Отгрузки должникам / ПДЗ", `${acc.overlimit_cnt} отгр.`, `Без УКД: ${acc.missing_ukd_cnt} (${fmtMln(acc.missing_ukd_vat_rub)})`, "bad"],
    ];

    $("accFilterCards").innerHTML = cards
      .map(
        ([tab, lbl, val, sub, cls]) => `
        <div class="kpi-card clickable ${activeAccTab === tab ? "selected" : ""}" data-select-btab="${tab}">
          <div class="kpi-label">${lbl}</div>
          <div class="kpi-value ${cls}">${val}</div>
          <div class="kpi-foot">${sub}</div>
        </div>`
      )
      .join("");

    const names = { "ACC-1": "Белова О.", "ACC-2": "Орлова Т.", "ACC-3": "Захарова М." };
    $("accStaffTable").innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Бухгалтер</th>
            <th class="num">УПД за год</th>
            <th class="num">Ошибки НДС 22% / УПД</th>
            <th class="num">Недовыст. перевес (шт)</th>
            <th class="num">Подарено на перевесе</th>
            <th class="num">Отгрузки сверх лимита</th>
          </tr>
        </thead>
        <tbody>${Object.entries(acc.accountant_leaderboard)
          .map(
            ([id, s]) => `<tr>
              <td><strong>${id} · ${names[id] || ""}</strong> ${id === "ACC-3" ? '<span class="badge amber">Высокая доля ошибок НДС 20%</span>' : ""}</td>
              <td class="num mono">${fmtInt(s.upds_cnt)}</td>
              <td class="num mono" style="color:${id === "ACC-3" ? "var(--red)" : "var(--ink)"};font-weight:600">${s.vat_doc_errors_cnt}</td>
              <td class="num mono">${s.weight_underbill_cnt}</td>
              <td class="num mono">${fmtMln(s.weight_underbill_rub)}</td>
              <td class="num mono">${s.overlimit_cnt}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>`;

    renderAccTable();
  }

  function renderAccTable() {
    const acc = DATA.full_v2.accounting;
    const q = ($("accSearch").value || "").trim().toLowerCase();
    const titles = {
      payments: "Автоматическая разноска банковских платежей (включая 3-х лиц и опечатки)",
      weight: "Весовой разрыв: отгружено больше, чем выставлено в УПД (весовые контракты)",
      vat: "Ошибки ставки НДС (20% вместо 22% / ЕАЭС 0%) и перевыставленные УПД",
      overlimit: "Отгрузки с нарушением кредитного лимита, просрочки или предоплаты",
      cash: "Расхождения между суммой УПД и приходом в наличной кассе",
    };
    $("accTableTitle").textContent = titles[activeAccTab];
    $("btnConfirmAllPays").style.display = activeAccTab === "payments" ? "inline-flex" : "none";
    document.querySelectorAll("#accTabs .tab-link").forEach((b) => b.classList.toggle("active", b.dataset.btab === activeAccTab));
    document.querySelectorAll("#accFilterCards .kpi-card").forEach((c) => c.classList.toggle("selected", c.dataset.selectBtab === activeAccTab));

    const methodRu = {
      "3rd_party_payer+amount_window": "3-е лицо + сумма",
      "client_inn+amount_window": "ИНН + сумма",
      "typo_order_code+amount": "Номер с опечаткой",
      "upd_code_regex": "Номер УПД",
    };

    if (activeAccTab === "payments") {
      const rows = acc.sample_auto_matched.filter((x) => !q || `${x.pay_id} ${x.payer_name} ${x.purpose} ${x.matched_upd_id}`.toLowerCase().includes(q));
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Дата</th><th>Плательщик</th><th>Назначение платежа</th><th class="num">Сумма</th><th>Подобранный УПД</th><th class="num">Статус</th></tr></thead>
          <tbody>${rows
            .map((x) => {
              const done = confirmedPays.has(x.pay_id);
              return `<tr class="row-link" data-open-kind="payment" data-open-id="${x.pay_id}">
                <td class="mono">${esc(x.pay_date)}</td>
                <td><strong>${esc(x.payer_name)}</strong><div class="cell-sub">Платёж #${x.pay_id}</div></td>
                <td style="max-width:320px">${esc(x.purpose)}</td>
                <td class="num mono" style="font-weight:600">${fmtRub(x.amount_rub)}</td>
                <td><span class="badge blue">УПД #${x.matched_upd_id}</span> <span class="cell-sub">${esc(methodRu[x.method] || x.method)}</span></td>
                <td class="num">${
                  done
                    ? `<span class="badge green">Разнесён</span>`
                    : `<button class="btn btn-sm" data-confirm-pay="${x.pay_id}">Подтвердить</button>`
                }</td>
              </tr>`;
            })
            .join("")}</tbody>
        </table>`;
    } else if (activeAccTab === "weight") {
      const rows = acc.sample_weight_underbill.filter((x) => !q || `${x.upd_code} ${x.accountant_id} ${ACC_NAMES[x.accountant_id] || ""} ${x.ship_date}`.toLowerCase().includes(q));
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Номер УПД</th><th>Дата</th><th>Бухгалтер</th><th class="num">В счёте, кг</th><th class="num">На весах, кг</th><th class="num">Перевес</th><th class="num">Недовыставлено</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="upd" data-open-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td class="nowrap">${esc(x.accountant_id)} · ${esc(ACC_NAMES[x.accountant_id] || "")}</td>
                <td class="num mono">${x.invoiced_kg.toFixed(1)}</td>
                <td class="num mono" style="font-weight:600">${x.actual_kg.toFixed(1)}</td>
                <td class="num mono">+${x.diff_kg} кг (+${x.diff_pct}%)</td>
                <td class="num mono" style="color:var(--red);font-weight:600">${fmtRub(x.unbilled_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAccTab === "vat") {
      const rows = acc.sample_vat_errors.filter((x) => !q || `${x.upd_code} ${x.doc_channel} ${x.ship_date}`.toLowerCase().includes(q));
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Номер УПД</th><th>Дата</th><th>Канал</th><th class="num">В УПД</th><th class="num">По закону</th><th class="num">Задержка оплаты</th><th class="num">Убыток заморозки</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="upd" data-open-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td><span class="badge neutral">${esc(x.doc_channel)}</span></td>
                <td class="num mono" style="color:var(--red)">${Math.round(x.vat_rate * 100)}%</td>
                <td class="num mono" style="color:var(--green)">${Math.round(x.expected_vat * 100)}%</td>
                <td class="num mono">+${x.delay_days} дн.</td>
                <td class="num mono" style="color:var(--amber);font-weight:600">${fmtRub(x.freeze_cost_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAccTab === "overlimit") {
      const rRu = { prepay_shipped_unpaid: "Предоплатник с долгом", overdue_block: "Просрочка >10 дн.", credit_limit_exceeded: "Превышен лимит" };
      const rows = acc.sample_overlimit.filter((x) => !q || `${x.upd_code} ${x.client_name}`.toLowerCase().includes(q));
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Номер УПД</th><th>Дата</th><th>Контрагент</th><th>Нарушение</th><th class="num">Долг при отгр.</th><th class="num">Лимит</th><th class="num">Списание / Риск</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="upd" data-open-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td><strong>${esc(x.client_name)}</strong></td>
                <td><span class="badge red">${esc(rRu[x.reason] || x.reason)}</span></td>
                <td class="num mono">${fmtRub(x.debt_rub)}</td>
                <td class="num mono">${x.limit_rub === 0 ? "0 ₽ (предопл.)" : fmtRub(x.limit_rub)}</td>
                <td class="num mono" style="color:var(--red);font-weight:600">${x.written_off ? "Списано: " : ""}${fmtRub(x.est_risk_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else {
      const rows = acc.sample_cash_leaks.filter((x) => !q || `${x.upd_code} ${x.accountant_id}`.toLowerCase().includes(q));
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Номер УПД</th><th>Дата</th><th>Бухгалтер</th><th class="num">По документу</th><th class="num">Внесено в кассу</th><th class="num">Недостача</th></tr></thead>
          <tbody>${rows
            .map(
              (x) => `<tr class="row-link" data-open-kind="upd" data-open-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td>${esc(x.accountant_id)}</td>
                <td class="num mono">${fmtRub(x.expected_rub)}</td>
                <td class="num mono">${fmtRub(x.recorded_rub)}</td>
                <td class="num mono" style="color:var(--red);font-weight:600">-${fmtRub(x.leak_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    }
  }

  /* ---------- 4. DEPARTMENTAL EXECUTIVE SHEETS ---------- */
  function renderRoleSheet() {
    document.querySelectorAll("#roleTabs .tab-link").forEach((b) => b.classList.toggle("active", b.dataset.role === activeRole));
    const adm = DATA.full_v2.admin;
    const acc = DATA.full_v2.accounting;
    const exe = DATA.full_v2.executive;
    const sc = DATA.roi.scenarios.realistic;
    const det = DATA.detected_losses_v2_rub;

    const sheets = {
      director: {
        title: "Управленческий отчёт Генерального директора (итоги 2026 года)",
        metrics: [
          ["Выручка (без НДС)", fmtMln1(DATA.meta.revenue_no_vat_rub), "5 088 УПД"],
          ["Адресные потери", fmtMln(DATA.roi.total_addressable_ops_loss_rub), "4,31% от выручки"],
          ["Возврат прибыли / год", `+${fmtMln(sc.annual_run_rate_rub)}`, `Payback ${sc.payback_months} мес`],
          ["Высвобождение кэша", `+${fmtMln(sc.working_capital_release_rub)}`, "Разово из оборотки"],
        ],
        actions: [
          `Включить жёсткую блокировку отгрузок должникам и предоплатникам — за год проведено ${acc.overlimit_cnt} нарушений на ${fmtMln(det.overlimit_bad_debt)}.`,
          `Ограничить ручные скидки ниже прайса — менеджер ADM-4 Кузнецова И. допустила утечку маржи на ${fmtMln(adm.admin_leaderboard["ADM-4"].price_leak_rub)}.`,
          `Перевести выписку УПД по весовым контрактам на фактический вес с весов — возврат части из ${fmtMln(acc.weight_underbill_rub)} подаренной продукции.`,
          `Провести внеплановый аудит бригады BR-3 (Мастер Громов): брак ${exe.brigade_summary["BR-3"].avg_scrap_pct}% при норме 3,4% и ${exe.offbook_suspect_count} аномальных ночных смен.`,
        ],
      },
      accountant: {
        title: "Отчёт Главного бухгалтера (налоговые и расчётные риски)",
        metrics: [
          ["Авторазноска выписок", `${fmtInt(acc.auto_matched_cnt)} / ${fmtInt(acc.unmatched_total)}`, "100% точность (Holdout)"],
          ["Недовыставленный вес", fmtMln(acc.weight_underbill_rub), `${acc.weight_underbill_cnt} весовых УПД`],
          ["Ошибки НДС 22% / УПД", `${acc.vat_doc_errors_cnt} док.`, `Заморозка: ${fmtMln(det.upd_vat_errors)}`],
          ["Рекламации без УКД", `${acc.missing_ukd_cnt} шт.`, `Переплата НДС: ${fmtMln(acc.missing_ukd_vat_rub)}`],
        ],
        actions: [
          `Исправить устаревший режим «ОСНО 20%» в карточках контрагентов (17 карточек) и включить автоконтроль ставки 22% / Экспорт ЕАЭС 0% (425-ФЗ).`,
          `Выпустить корректировочные УКД по ${acc.missing_ukd_cnt} рекламациям ТОРГ-2 для возврата переплаченного НДС (${fmtMln(acc.missing_ukd_vat_rub)}).`,
          `Утверждать автосопоставленные платежи от третьих лиц в 1 клик вместо 2–4 дней ручного разбора.`,
        ],
      },
      sales: {
        title: "Отчёт Руководителя отдела продаж (маржа, SLA и гигиена CRM)",
        metrics: [
          ["Утечка маржи (>5,5%)", fmtMln(det.price_leakage), `${adm.price_leak_cnt} заказов`],
          ["Ошибки спецификаций", fmtMln(det.bad_specs), `${adm.bad_spec_cnt} заказов`],
          ["Потеряно лидов (SLA >4ч)", `${adm.sla_lost_leads_cnt} лидов`, `+ ${adm.sla_late_orders_cnt} просрочек`],
          ["Дублей клиентов в 1С", `${adm.dup_clients_found} карт.`, "Подлежат слиянию по ИНН"],
        ],
        actions: [
          `Запретить проведение заказа со скидкой >5,5% от динамического прайса без согласования РОПа.`,
          `Внедрить обязательный валидатор ТЗ (ширина, толщина, втулка Ø76/152, коронация печати) на этапе приёма заявок из WhatsApp.`,
          `Включить эскалацию входящего обращения через 45 минут без ответа менеджера.`,
        ],
      },
      production: {
        title: "Отчёт Начальника производства (брак, смены и перевес)",
        metrics: [
          ["Выработка День / Ночь", `${Number(exe.day_avg_kgh).toFixed(1).replace(".", ",")} / ${Number(exe.night_avg_kgh).toFixed(1).replace(".", ",")}`, `кг/ч · ночью ниже на ${exe.night_productivity_drop_pct}%`],
          ["Брак бригады BR-3", `${exe.brigade_summary["BR-3"].avg_scrap_pct}%`, `Норма по остальным: 3,4%`],
          ["Ночные аномалии кВт·ч", `${exe.offbook_suspect_count} смен`, `Оценка: ${fmtMln(exe.offbook_est_rub)}`],
          ["Рулонный перевес", `${fmtInt(exe.giveaway_kg)} кг`, `Потери сырья: ${fmtMln(exe.giveaway_est_rub)}`],
        ],
        actions: [
          `Проверить бригаду BR-3 (Громов): расхождение «сданный брак → принятая дроблёнка» составляет ${exe.brigade_summary["BR-3"].regrind_shrinkage_pct}% (при норме 4–5%).`,
          `Сверить показания электросчётчиков и расход втулок Ø76 мм на ${exe.offbook_suspect_count} ночных сменах с записанным «ремонтом».`,
          `Снизить допуск разнотолщинности на рулонных/метражных контрактах — текущее завышение толщины дарит ${fmtInt(exe.giveaway_kg)} кг полимера в год.`,
        ],
      },
      warehouse: {
        title: "Отчёт Начальника склада (дисциплина QR, весы и тара)",
        metrics: [
          ["Рулоны без QR-скана", `${fmtInt(exe.warehouse_missing_qr_rolls)} шт.`, "Нет подтверждения приёмки"],
          ["Двойные сканы QR", `${fmtInt(exe.warehouse_double_qr_rolls)} шт.`, "Искажают остатки 1С"],
          ["Ручной ввод веса", `${fmtInt(exe.manual_weight_rolls)} рул.`, "Обход электронных весов"],
          ["Влажные тяжёлые шпули", `${fmtInt(exe.heavy_wet_cores_rolls)} рул.`, "Причина актов ТОРГ-2"],
        ],
        actions: [
          `Отключить ручное редактирование веса рулона без прав мастера смены (${fmtInt(exe.manual_weight_rolls)} ручных вводов за год).`,
          `Ввести контроль влажности на складе картонных шпуль (намокшая втулка добавляет +0,3–0,5 кг к весу брутто).`,
          `Запретить выпуск УПД без сверки фактического веса отгруженной партии.`,
        ],
      },
    };

    const s = sheets[activeRole];
    let extra = "";
    if (activeRole === "production") {
      extra = `
        <h4 style="font-size:13px;font-weight:600;margin:20px 0 10px">Сравнение 4 производственных бригад (экструзия, без незакрытых смен)</h4>
        <div class="table-wrap" style="border:1px solid var(--border);border-radius:8px">
          <table>
            <thead><tr><th>Бригада</th><th>Мастер</th><th class="num">Смен</th><th class="num">Выпуск, т</th><th class="num">Средний брак</th><th class="num">Усушка дроблёнки</th><th class="num">Оценка потерь</th><th>Статус</th></tr></thead>
            <tbody>${Object.entries(exe.brigade_summary)
              .map(
                ([bid, b]) => `<tr>
                  <td class="mono"><strong>${bid}</strong></td>
                  <td>${esc(b.master)}</td>
                  <td class="num mono">${b.shifts_cnt}</td>
                  <td class="num mono">${b.good_tons}</td>
                  <td class="num mono" style="color:${b.is_anomaly ? "var(--red)" : "var(--green)"};font-weight:600">${b.avg_scrap_pct}%</td>
                  <td class="num mono">${b.regrind_shrinkage_pct}%</td>
                  <td class="num mono">${fmtMln(b.est_excess_scrap_rub)}</td>
                  <td>${b.is_anomaly ? '<span class="badge red">Аномалия</span>' : '<span class="badge green">Норма</span>'}</td>
                </tr>`
              )
              .join("")}</tbody>
          </table>
        </div>`;
    }

    $("roleSheetBody").innerHTML = `
      <h2 style="font-size:17px;font-weight:700;margin-bottom:16px">${s.title}</h2>
      <div class="kpi-row" style="margin-bottom:18px">
        ${s.metrics
          .map(
            ([l, v, sub]) => `
          <div class="kpi-card" style="background:var(--surface-subtle)">
            <div class="kpi-label">${l}</div>
            <div class="kpi-value" style="font-size:22px">${v}</div>
            <div class="kpi-foot">${sub}</div>
          </div>`
          )
          .join("")}
      </div>
      <div style="border:1px solid var(--border);border-radius:8px;padding:16px 18px;background:var(--surface)">
        <div style="font-size:12.5px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:0.4px;margin-bottom:10px">Приоритетные меры по результатам 2026 года</div>
        <ol style="padding-left:18px;display:grid;gap:8px;font-size:13.5px;color:var(--ink-2)">
          ${s.actions.map((a) => `<li>${a}</li>`).join("")}
        </ol>
      </div>
      ${extra}
    `;
  }

  /* ---------- 5. SQL QUERY SCREEN ---------- */
  function appendChat(role, text, meta = null) {
    const div = document.createElement("div");
    div.className = `chat-entry ${role}`;
    if (role === "user") {
      div.textContent = text;
    } else {
      div.innerHTML = `
        <div class="chat-answer">${esc(text)}</div>
        ${
          meta
            ? `<div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                 <span class="badge green">Выполнено за ${meta.latency_ms} мс</span>
                 <span class="badge neutral">READ-ONLY SQL</span>
               </div>
               <details class="sql-details">
                 <summary>Показать исполненный SQL-запрос</summary>
                 <pre>${esc(meta.sql)}</pre>
               </details>`
            : ""
        }`;
    }
    $("chatFeed").appendChild(div);
    $("chatFeed").scrollTop = $("chatFeed").scrollHeight;
  }

  async function runQuery(q) {
    const text = q.trim();
    if (!text) return;
    appendChat("user", text);
    $("queryInput").value = "";
    const res = await api("/api/ai/ask", { method: "POST", body: JSON.stringify({ question: text }) });
    appendChat("bot", res.answer, res);
  }

  /* ---------- 6. ROI CALCULATOR ---------- */
  async function updateRoiSim() {
    const rawRev = Number($("slRev").value);
    const capex = Number($("slCapex").value);
    const opex = Number($("slOpex").value);
    const baseRevMln = DATA.meta.revenue_no_vat_rub / 1e6;
    const isBaseline = Math.abs(rawRev - Math.round(baseRevMln)) === 0 && Math.abs(capex - 4.8) < 0.05 && Math.abs(opex - 1.2) < 0.05;
    const rev = isBaseline ? baseRevMln : rawRev;

    $("lblRev").textContent = `${rev.toLocaleString("ru-RU", { minimumFractionDigits: isBaseline ? 1 : 0, maximumFractionDigits: 1 })} млн ₽`;
    $("lblCapex").textContent = `${capex.toFixed(1).replace(".", ",")} млн ₽`;
    $("lblOpex").textContent = `${opex.toFixed(1).replace(".", ",")} млн ₽`;

    const res = isBaseline
      ? DATA.roi
      : await api("/api/roi/simulate", {
          method: "POST",
          body: JSON.stringify({ annual_revenue_mln: rev, capex_mln: capex, opex_mln: opex }),
        });
    const sc = res.scenarios;
    $("roiCompareTable").innerHTML = `
      <table>
        <thead><tr><th>Показатель</th><th class="num">Консерв.</th><th class="num">Реалистичный</th><th class="num">Оптимист.</th></tr></thead>
        <tbody>
          <tr><td>Возврат прибыли / год</td><td class="num mono">+${fmtMln(sc.conservative.annual_run_rate_rub)}</td><td class="num mono" style="color:var(--green);font-weight:700">+${fmtMln(sc.realistic.annual_run_rate_rub)}</td><td class="num mono">+${fmtMln(sc.optimistic.annual_run_rate_rub)}</td></tr>
          <tr><td>Доля от выручки</td><td class="num mono">${sc.conservative.annual_run_rate_pct_revenue}%</td><td class="num mono" style="font-weight:600">${sc.realistic.annual_run_rate_pct_revenue}%</td><td class="num mono">${sc.optimistic.annual_run_rate_pct_revenue}%</td></tr>
          <tr><td>Срок окупаемости</td><td class="num mono">${sc.conservative.payback_months} мес</td><td class="num mono" style="color:var(--primary);font-weight:700">${sc.realistic.payback_months} мес</td><td class="num mono">${sc.optimistic.payback_months} мес</td></tr>
          <tr><td>Чистый эффект (36 мес)</td><td class="num mono">+${fmtMln(sc.conservative.three_year_net_rub)}</td><td class="num mono" style="font-weight:600">+${fmtMln(sc.realistic.three_year_net_rub)}</td><td class="num mono">+${fmtMln(sc.optimistic.three_year_net_rub)}</td></tr>
          <tr><td>3-летний ROI (до налога)</td><td class="num mono">${sc.conservative.three_year_roi_pct}%</td><td class="num mono" style="font-weight:600">${sc.realistic.three_year_roi_pct}%</td><td class="num mono">${sc.optimistic.three_year_roi_pct}%</td></tr>
          <tr><td>Высвобождение кэша</td><td class="num mono">+${fmtMln(sc.conservative.working_capital_release_rub)}</td><td class="num mono">+${fmtMln(sc.realistic.working_capital_release_rub)}</td><td class="num mono">+${fmtMln(sc.optimistic.working_capital_release_rub)}</td></tr>
        </tbody>
      </table>`;

    if (typeof window.Chart !== "undefined") {
      if (charts.roi) charts.roi.destroy();
      const labels = Array.from({ length: 37 }, (_, i) => (i === 0 ? "Старт" : `${i} м`));
      charts.roi = new window.Chart($("chartRoiCurve"), {
        type: "line",
        data: {
          labels,
          datasets: [
            { label: "Консервативный", data: sc.conservative.cumulative_cashflow_36m_rub.map((v) => +(v / 1e6).toFixed(2)), borderColor: "#d97706", borderWidth: 2, pointRadius: 0, tension: 0.2 },
            { label: "Реалистичный", data: sc.realistic.cumulative_cashflow_36m_rub.map((v) => +(v / 1e6).toFixed(2)), borderColor: "#1d4ed8", borderWidth: 2.5, pointRadius: 0, tension: 0.2 },
            { label: "Оптимистичный", data: sc.optimistic.cumulative_cashflow_36m_rub.map((v) => +(v / 1e6).toFixed(2)), borderColor: "#047857", borderWidth: 2, pointRadius: 0, tension: 0.2 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "top", align: "end", labels: { color: "#334155", boxWidth: 14 } } },
          scales: {
            x: { ticks: { maxTicksLimit: 13, color: "#64748b" }, grid: { display: false } },
            y: { title: { display: true, text: "Накопленный кэш, млн ₽", color: "#64748b" }, ticks: { color: "#64748b" }, grid: { color: "#f1f5f9" } },
          },
        },
      });
    }
  }

  /* ---------- 7. CORE AUDIT (v1 -> v2) ---------- */
  function renderAudit() {
    const ai = DATA.ai_analyst_benchmark_60q;
    const dq = DATA.data_quality;
    $("auditKpis").innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Записей в полигоне</div><div class="kpi-value">${fmtInt(DATA.meta.total_rows_db)}</div><div class="kpi-foot">Полный прогон v2.1: ${(DATA.meta.full_v2_runtime_ms / 1000).toFixed(2)} сек</div></div>
      <div class="kpi-card"><div class="kpi-label">Индекс чистоты базы (DQ)</div><div class="kpi-value">${dq.dq_health_score_pct}%</div><div class="kpi-foot">${dq.issues.shifts_unclosed_gt_14h} незакр. смен · ${fmtInt(dq.issues.rolls_manual_weight_entry)} ручн. весов</div></div>
      <div class="kpi-card"><div class="kpi-label">Тест ИИ-аналитика (SQL)</div><div class="kpi-value good">${ai.exact_numeric_pass} / ${ai.total_questions}</div><div class="kpi-foot">0 галлюцинаций · медиана ${ai.latency_p50_ms} мс</div></div>
      <div class="kpi-card"><div class="kpi-label">Авторазноска банка (Holdout)</div><div class="kpi-value good">100,0%</div><div class="kpi-foot">Было 0,0% в сырой версии v1</div></div>
    `;

    const detNames = {
      client_dedup: "Дедупликация клиентов 1С",
      admin_bad_spec: "Бракованные спецификации ТЗ",
      admin_dup_order: "Дубли заявок (кросс-канал)",
      admin_price_leak: "Демпинг и старый прайс",
      acc_overlimit_ship: "Стоп-лист должников и предоплат",
      acc_weight_underbill: "Недовыставленный перевес УПД (kg)",
      acc_vat_doc_errors: "Ошибки НДС 22% / ЕАЭС 0% / УПД",
      acc_payment_automatch: "Авторазноска выписок и 3-х лиц",
    };

    $("auditDetectorsTable").innerHTML = `
      <table>
        <thead><tr><th>Детектор ядра</th><th class="num">v1 Dev</th><th class="num">v2.1 Dev</th><th class="num">v2.1 Holdout</th></tr></thead>
        <tbody>${Object.entries(detNames)
          .map(([k, lbl]) => {
            const d1 = DATA.ab_dev_v1.detectors[k].f1_pct;
            const d2 = DATA.ab_dev_v2.detectors[k].f1_pct;
            const dh = DATA.holdout_v2.detectors[k].f1_pct;
            return `<tr>
              <td>${lbl}</td>
              <td class="num mono" style="color:${d1 < 65 ? "var(--red)" : "var(--muted)"}">${d1}%</td>
              <td class="num mono">${d2}%</td>
              <td class="num mono" style="color:var(--green);font-weight:700">${dh}%</td>
            </tr>`;
          })
          .join("")}</tbody>
      </table>`;

    const iss = dq.issues;
    const dqRows = [
      ["Ручной ввод веса в обход весов RS-232", iss.rolls_manual_weight_entry, "Исключён из расчёта перевеса giveaway"],
      ["Неразнесённые банковские платежи", iss.payments_unmatched_upd, "Сопоставлены 4-этапным матчером v2.1"],
      ["Двойные сканы QR на складе", iss.rolls_double_qr_scan, "Флаг для отчёта Нач. склада"],
      ["Рулоны без QR-скана приёмки", iss.rolls_missing_qr_scan, "Вынесены в контроль потерь склада"],
      ["Пустой вес рулона (NULL)", iss.rolls_null_weight, "Очищается до агрегации тоннажа"],
      ["Рулоны без привязки к заказу", iss.rolls_orphan_no_order, "Маркируются как внезаказной выпуск"],
      ["Незакрытые смены >14 часов", iss.shifts_unclosed_gt_14h, "Исключены из расчёта OEE и кг/час"],
      ["Смены без показаний э/э (NULL kWh)", iss.shifts_null_kwh, "Исключены из детектора кВт·ч/кг"],
      ["Карточки клиентов с устар. ОСНО 20%", iss.clients_legacy_20pct_tax_regime, "Флаг для Главбуха (425-ФЗ: 22%)"],
      ["Карточки клиентов без ИНН", iss.clients_missing_inn, "Дедупликация по очищенному имени"],
    ];
    $("auditDqTable").innerHTML = `
      <table>
        <thead><tr><th>Проблема исходных данных</th><th class="num">Записей</th><th>Обработка в ядре v2.1</th></tr></thead>
        <tbody>${dqRows
          .map(([t, n, fix]) => `<tr><td>${t}</td><td class="num mono" style="font-weight:600">${fmtInt(n)}</td><td style="color:var(--muted);font-size:12px">${fix}</td></tr>`)
          .join("")}</tbody>
      </table>`;

    const bugs = [
      ["Дедупликация клиентов 1С", "17,4% → 100%", "v1 склеил 196 разных компаний из-за «ООО» и «-Урал».", "Каскад v2: точный ИНН → 1-цифровая опечатка ИНН → очистка оргформ."],
      ["Авторазноска выписок банка", "0% → 100%", "v1 не сматчил 148 платежей (опечатки «ЗК-260123», нет №, ИП 3-х лиц).", "4-этапный leak-free матчер: толерантный regex + «, за <Клиент>» + окно дат."],
      ["НДС 22% и Экспорт ЕАЭС 0%", "37,6% → 99,9%", "v1 выдавал ложные тревоги на законный экспорт 0% и пропускал переделки.", "Налоговая матрица НК РФ 2026 (22% РФ / 0% ЕАЭС) + учёт перевыпуска."],
      ["Летний демпинг при росте сырья", "59,3% → 99,8%", "v1 сверял цену со статичным зимним прайсом и пропустил 27 демпингов в июле.", "Сверка с динамическим прайсом, индексированным по сырью, + пол маржи."],
      ["Отгрузка предоплатникам", "89,5% → 100%", "v1 проверял только `credit_limit > 0`, пропуская предоплатников с долгом до 927 т.₽.", "Явная блокировка `credit_limit == 0` при долге >100 ₽ + свод по ИНН."],
      ["Кросс-дубли заявок", "75% → 90%", "v1 искал по сырому client_id и точному весу (<0,1 кг), пропуская ±1 рулон.", "Группировка по каноническому ИНН + допуск объёма ±5% за 48 часов."],
      ["Спецификации ТЗ и парсер чата", "36,3% → 86,2%", "v1 пропускал втулку Ø152, флексо без коронации, «в наличии» триггерил наличные.", "SKU-матрица втулок/ширин + защита границ слов + вырезка втулки до ширины."],
      ["Двойной счёт перевеса и грязь OEE", "Устранён", "v1 считал перевес дважды (УПД + рулоны) и смешивал 30-часовые незакрытые смены.", "Разделены весовые (`kg`) и рулонные контракты + пред-очистка DataQuality."],
    ];
    $("auditBugsTable").innerHTML = `
      <table>
        <thead><tr><th>Узел ядра</th><th class="num">Рост F1</th><th>Что ломалось в v1</th><th>Архитектурное решение v2.1</th></tr></thead>
        <tbody>${bugs
          .map(([n, d, c, f]) => `<tr><td><strong>${n}</strong></td><td class="num"><span class="badge green">${d}</span></td><td style="color:var(--red)">${c}</td><td>${f}</td></tr>`)
          .join("")}</tbody>
      </table>`;
  }

  /* ---------- 8. SETTINGS & TELEGRAM ---------- */
  function renderProfileHuman() {
    if (!PROFILES) return;
    document.querySelectorAll("#profileSwitchSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.prof === activeProfileKey));
    const p = PROFILES[activeProfileKey];
    const ent = p.enterprise || {};
    const admR = p.admin_rules || {};
    const accR = p.accounting_rules || {};
    $("profileCardTitle").textContent = `Профиль: ${ent.name || "Предприятие"}`;

    const skuHtml = p.skus && p.skus.length
      ? `<h4 style="font-size:13px;font-weight:600;margin:18px 0 8px">Номенклатурная матрица и пороги маржи (${p.skus.length} базовых SKU)</h4>
         <div class="table-wrap" style="border:1px solid var(--border);border-radius:8px">
           <table>
             <thead><tr><th>Код SKU</th><th>Наименование</th><th>Расчёт</th><th class="num">Ширины (мм)</th><th class="num">Прайс, ₽/кг</th><th class="num">Мин. маржа</th></tr></thead>
             <tbody>${p.skus
               .map(
                 (s) => `<tr>
                   <td class="mono"><strong>${esc(s.sku_code)}</strong></td>
                   <td>${esc(s.name)}</td>
                   <td><span class="badge neutral">${s.pricing_mode === "kg" ? "По весу (кг)" : s.pricing_mode === "roll" ? "По рулонам" : "По метражу"}</span></td>
                   <td class="num mono">${(s.valid_widths_mm || []).join(", ")}</td>
                   <td class="num mono">${s.list_price_rub_kg} ₽</td>
                   <td class="num mono">${s.min_margin_pct}%</td>
                 </tr>`
               )
               .join("")}</tbody>
           </table>
         </div>`
      : `<div style="margin-top:14px;padding:12px 14px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);font-size:13px;color:var(--ink-2)">
           Это чистый шаблон для переноса ядра на другое производство (например, металлообработка). Достаточно добавить номенклатуру и подключить CSV/1С-выгрузку — код Python в папке <code>core/</code> менять не требуется.
         </div>`;

    $("profileHumanView").innerHTML = `
      <div class="kv-grid" style="padding:0;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:8px">
        <div class="kv-item"><div class="k">Отрасль</div><div class="v">${esc(ent.industry || "—")}</div></div>
        <div class="kv-item"><div class="k">Ставка НДС (РФ 2026)</div><div class="v mono">${Math.round((accR.expected_vat_rate || 0.22) * 100)}% (контроль старой 20%)</div></div>
        <div class="kv-item"><div class="k">Порог скидки без РОП / Вес УПД</div><div class="v mono">&gt;${admR.max_price_discount_without_approval_pct ?? 5.5}% / ±${accR.weight_invoice_tolerance_pct ?? 1.8}%</div></div>
        <div class="kv-item"><div class="k">Блокировка отгрузки (ПДЗ)</div><div class="v mono">Просрочка &gt;${accR.max_overdue_days_block_shipment ?? 10} дн.</div></div>
      </div>
      ${skuHtml}
      <details class="sql-details" style="margin-top:16px">
        <summary>Показать исходный JSON-профиль (для разработчика)</summary>
        <pre>${esc(JSON.stringify(p, null, 2))}</pre>
      </details>
    `;

    // Telegram realistic preview text
    const sc = DATA.roi.scenarios.realistic;
    const acc = DATA.full_v2.accounting;
    const exe = DATA.full_v2.executive;
    $("tgPreviewBubble").textContent =
      `Утренняя сводка · ООО «УралПолимерПак»\n\n` +
      `Выручка (2026): ${(DATA.meta.revenue_no_vat_rub / 1e6).toFixed(1)} млн ₽ (без НДС)\n` +
      `Потери (выявлено ядром): ${(DATA.roi.total_addressable_ops_loss_rub / 1e6).toFixed(2)} млн ₽\n` +
      `Потенциал возврата: +${(sc.annual_run_rate_rub / 1e6).toFixed(2)} млн ₽/год (окупаемость ${sc.payback_months} мес)\n\n` +
      `Требуют внимания сегодня:\n` +
      `• Неразнесено платежей: ${acc.unmatched_total} (автомат подобрал ${acc.auto_matched_cnt})\n` +
      `• Перевес УПД (весовые): ${acc.weight_underbill_cnt} отгрузок на ${(acc.weight_underbill_rub / 1e6).toFixed(2)} млн ₽\n` +
      `• Аномалия брака: Бригада BR-3 (Громов) — ${exe.brigade_summary["BR-3"].avg_scrap_pct}% при норме 3,4%`;
  }

  /* ---------- HUMAN-READABLE DOCUMENT DRAWER ---------- */
  async function openDrawer(kind, id) {
    $("drawerMask").classList.add("open");
    $("drawer").classList.add("open");
    $("drawerTitle").textContent = "Загрузка документа...";
    $("drawerBody").innerHTML = `<div style="color:var(--muted)">Чтение связанных записей из базы...</div>`;
    try {
      const data = await api(`/api/record/${kind}/${id}`);
      const r = data.record;
      const cl = data.client;
      let html = "";

      if (kind === "order") {
        $("drawerEyebrow").textContent = "Карточка заказа клиента";
        $("drawerTitle").textContent = `${r.order_code} от ${r.order_date}`;
        const disc = (((r.list_price_rub_kg - r.unit_price_rub_kg) / Math.max(r.list_price_rub_kg, 1)) * 100).toFixed(1);
        html = `
          <div class="drawer-section">
            <h4>Основные реквизиты</h4>
            <div class="doc-card"><div class="kv-grid">
              <div class="kv-item"><div class="k">Контрагент</div><div class="v">${cl ? esc(cl.name) : `ID ${r.client_id}`}</div><div class="cell-sub">${cl ? `ИНН ${esc(cl.inn || "не указан")} · ${esc(cl.tax_regime)}` : ""}</div></div>
              <div class="kv-item"><div class="k">Администратор / Канал</div><div class="v">${esc(r.admin_id)} · ${esc(r.channel)}</div><div class="cell-sub">${esc(r.payment_type)}</div></div>
              <div class="kv-item"><div class="k">Спецификация</div><div class="v mono">${esc(r.sku_code)}</div><div class="cell-sub">${r.width_mm ?? "—"} мм × ${r.micron ?? "—"} мкм · втулка Ø${r.core_mm} мм · коронация: ${r.corona_required ? "да" : "нет"}</div></div>
              <div class="kv-item"><div class="k">Объём и цена</div><div class="v mono">${r.planned_kg} кг (${r.planned_rolls} рул.)</div><div class="cell-sub">Цена ${r.unit_price_rub_kg} ₽ vs прайс ${r.list_price_rub_kg} ₽ (${disc > 0 ? "-" + disc + "%" : "в норме"})</div></div>
            </div></div>
          </div>
          ${
            data.intake_messages && data.intake_messages.length
              ? `<div class="drawer-section"><h4>Исходное сообщение клиента (${esc(data.intake_messages[0].channel)})</h4><div class="quote-box">${esc(data.intake_messages[0].raw_text)}</div></div>`
              : ""
          }
          ${
            data.shipments && data.shipments.length
              ? `<div class="drawer-section"><h4>Связанные отгрузки / УПД</h4>
                 <div class="table-wrap" style="border:1px solid var(--border);border-radius:8px"><table>
                   <thead><tr><th>УПД</th><th>Дата</th><th class="num">Счёт, кг</th><th class="num">Весы, кг</th><th class="num">Сумма с НДС</th></tr></thead>
                   <tbody>${data.shipments.map((u) => `<tr><td class="mono">${esc(u.upd_code)}</td><td class="mono">${esc(u.ship_date)}</td><td class="num mono">${u.invoiced_kg}</td><td class="num mono">${u.actual_weighed_kg}</td><td class="num mono">${fmtRub(u.amount_with_vat_rub)}</td></tr>`).join("")}</tbody>
                 </table></div></div>`
              : ""
          }`;
      } else if (kind === "upd") {
        $("drawerEyebrow").textContent = "Карточка отгрузки (УПД)";
        $("drawerTitle").textContent = `${r.upd_code} от ${r.ship_date}`;
        const diffKg = +(r.actual_weighed_kg - r.invoiced_kg).toFixed(1);
        html = `
          <div class="drawer-section">
            <h4>Параметры документа и сверка весов</h4>
            <div class="doc-card"><div class="kv-grid">
              <div class="kv-item"><div class="k">Контрагент</div><div class="v">${cl ? esc(cl.name) : `ID ${r.client_id}`}</div><div class="cell-sub">${cl ? `Лимит: ${cl.credit_limit_rub === 0 ? "0 ₽ (предоплата)" : fmtRub(cl.credit_limit_rub)} · ${esc(cl.tax_regime)}` : ""}</div></div>
              <div class="kv-item"><div class="k">Бухгалтер / Канал ЭДО</div><div class="v">${esc(r.accountant_id)} · ${esc(r.doc_channel)}</div><div class="cell-sub">Кладовщик: ${esc(r.warehouse_clerk)}</div></div>
              <div class="kv-item"><div class="k">Вес в УПД vs Весы</div><div class="v mono">${r.invoiced_kg} кг / ${r.actual_weighed_kg} кг</div><div class="cell-sub" style="color:${diffKg > 1 ? "var(--red)" : "var(--muted)"}">Расхождение: ${diffKg > 0 ? "+" : ""}${diffKg} кг</div></div>
              <div class="kv-item"><div class="k">Сумма и НДС</div><div class="v mono">${fmtRub(r.amount_with_vat_rub)}</div><div class="cell-sub">Ставка НДС: ${Math.round(r.vat_rate * 100)}% · Оплачено: ${fmtRub(r.paid_rub)}</div></div>
              <div class="kv-item"><div class="k">Долг при отгрузке</div><div class="v mono">${fmtRub(r.client_debt_at_ship_rub)}</div><div class="cell-sub">Просрочка на дату: ${r.client_overdue_days_at_ship} дн.</div></div>
              <div class="kv-item"><div class="k">Статус документа</div><div class="v">${r.doc_reissued ? `Перевыставлялся (+${r.doc_delay_days} дн.)` : "Без перевыпуска"}</div><div class="cell-sub">${r.written_off_bad_debt ? "Списано в безнадёжный долг" : "Активен"}</div></div>
            </div></div>
          </div>
          ${
            data.claims && data.claims.length
              ? `<div class="drawer-section"><h4>Связанные претензии ТОРГ-2</h4>${data.claims.map((c) => `<div class="quote-box">${esc(c.claim_type)} — ${fmtRub(c.claim_amount_rub)} (УКД: ${c.ukd_issued ? "проведён" : "НЕ ПРОВЕДЁН"})</div>`).join("")}</div>`
              : ""
          }`;
      } else {
        $("drawerEyebrow").textContent = "Банковский платёж";
        $("drawerTitle").textContent = `Платёж #${r.pay_id} от ${r.pay_date}`;
        html = `
          <div class="drawer-section">
            <h4>Реквизиты выписки</h4>
            <div class="doc-card"><div class="kv-grid">
              <div class="kv-item"><div class="k">Плательщик</div><div class="v">${esc(r.payer_name)}</div><div class="cell-sub">ИНН ${esc(r.payer_inn || "—")}</div></div>
              <div class="kv-item"><div class="k">Сумма и канал</div><div class="v mono" style="color:var(--green)">${fmtRub(r.amount_rub)}</div><div class="cell-sub">${esc(r.payment_channel)} · лаг разноски ${r.posting_lag_days} дн.</div></div>
            </div></div>
          </div>
          <div class="drawer-section"><h4>Назначение платежа из банка</h4><div class="quote-box">${esc(r.purpose_text)}</div></div>`;
      }

      html += `<details class="sql-details"><summary>Показать сырые поля БД (для IT-аудита)</summary><pre>${esc(JSON.stringify(data, null, 2))}</pre></details>`;
      $("drawerBody").innerHTML = html;
    } catch (err) {
      $("drawerBody").innerHTML = `<div style="color:var(--red)">${esc(err.message)}</div>`;
    }
  }

  function closeDrawer() {
    $("drawerMask").classList.remove("open");
    $("drawer").classList.remove("open");
  }

  /* ---------- Event Wiring ---------- */
  function wire() {
    document.querySelectorAll(".nav-btn").forEach((b) => (b.onclick = () => switchView(b.dataset.view)));

    document.querySelectorAll("#overviewScenarioSeg .seg-btn").forEach((b) => {
      b.onclick = () => {
        activeScenario = b.dataset.scen;
        document.querySelectorAll("#overviewScenarioSeg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderOverview();
      };
    });

    document.querySelectorAll("#adminTabs .tab-link").forEach((b) => (b.onclick = () => { activeAdminTab = b.dataset.atab; renderAdminTable(); }));
    document.querySelectorAll("#accTabs .tab-link").forEach((b) => (b.onclick = () => { activeAccTab = b.dataset.btab; renderAccTable(); }));
    document.querySelectorAll("#roleTabs .tab-link").forEach((b) => (b.onclick = () => { activeRole = b.dataset.role; renderRoleSheet(); }));
    document.querySelectorAll("#profileSwitchSeg .seg-btn").forEach((b) => (b.onclick = () => { activeProfileKey = b.dataset.prof; renderProfileHuman(); }));

    $("adminSearch").addEventListener("input", renderAdminTable);
    $("accSearch").addEventListener("input", renderAccTable);

    $("btnParseWa").onclick = runWaParse;
    document.querySelectorAll("[data-wa]").forEach((b) => {
      b.onclick = () => { $("waInput").value = b.dataset.wa; runWaParse(); };
    });

    $("btnAskQuery").onclick = () => runQuery($("queryInput").value);
    $("queryInput").addEventListener("keydown", (e) => { if (e.key === "Enter") runQuery($("queryInput").value); });
    document.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => runQuery(b.dataset.q)));

    ["slRev", "slCapex", "slOpex"].forEach((id) => $(id).addEventListener("input", updateRoiSim));
    $("btnResetRoi").onclick = () => {
      $("slRev").value = 1757;
      $("slCapex").value = 4.8;
      $("slOpex").value = 1.2;
      updateRoiSim();
    };

    $("btnConfirmAllPays").onclick = async () => {
      const list = DATA.full_v2.accounting.sample_auto_matched;
      for (const x of list) {
        if (!confirmedPays.has(x.pay_id)) {
          await api(`/api/accounting/confirm-payment/${x.pay_id}`, { method: "POST" });
          confirmedPays.add(x.pay_id);
        }
      }
      renderAccTable();
      toast(`Подтверждено и разнесено ${list.length} платежей`);
    };

    $("btnSendCurrentRoleTg").onclick = async () => {
      const res = await api("/api/telegram/send-digest", { method: "POST", body: JSON.stringify({ role: activeRole }) });
      toast(res.message);
    };

    $("btnSaveTg").onclick = async () => {
      await api("/api/telegram/config", {
        method: "POST",
        body: JSON.stringify({
          bot_token: $("tgBotToken").value,
          chat_id: $("tgChatId").value,
          enabled: true,
          schedule_hour: Number($("tgScheduleHour").value || 8),
        }),
      });
      $("tgStatusLine").textContent = "Настройки Telegram сохранены.";
      toast("Настройки Telegram сохранены");
    };

    $("btnSendTgTest").onclick = async () => {
      $("tgStatusLine").textContent = "Отправка тестовой сводки...";
      const res = await api("/api/telegram/send-digest", {
        method: "POST",
        body: JSON.stringify({ role: "director", bot_token: $("tgBotToken").value, chat_id: $("tgChatId").value }),
      });
      $("tgStatusLine").textContent = res.message;
      toast(res.message);
    };

    $("btnCloseDrawer").onclick = closeDrawer;
    $("drawerMask").onclick = closeDrawer;

    document.body.addEventListener("click", async (e) => {
      const confirmBtn = e.target.closest("[data-confirm-pay]");
      if (confirmBtn) {
        e.stopPropagation();
        const pid = Number(confirmBtn.dataset.confirmPay);
        await api(`/api/accounting/confirm-payment/${pid}`, { method: "POST" });
        confirmedPays.add(pid);
        renderAccTable();
        toast(`Платёж #${pid} подтверждён и разнесён`);
        return;
      }
      const jump = e.target.closest("[data-jump-view]");
      if (jump) {
        const v = jump.dataset.jumpView;
        const sub = jump.dataset.jumpSub;
        if (v === "admin" && sub) activeAdminTab = sub;
        if (v === "accounting" && sub) activeAccTab = sub;
        if (v === "roles" && sub) activeRole = sub;
        switchView(v);
        if (v === "admin") renderAdminTable();
        if (v === "accounting") renderAccTable();
        if (v === "roles") renderRoleSheet();
        return;
      }
      const aCard = e.target.closest("[data-select-atab]");
      if (aCard) { activeAdminTab = aCard.dataset.selectAtab; renderAdminTable(); return; }
      const bCard = e.target.closest("[data-select-btab]");
      if (bCard) { activeAccTab = bCard.dataset.selectBtab; renderAccTable(); return; }
      const row = e.target.closest("[data-open-kind]");
      if (row) openDrawer(row.dataset.openKind, Number(row.dataset.openId));
    });
  }

  /* ---------- Init ---------- */
  async function boot() {
    wire();
    DATA = await api("/api/overview");
    PROFILES = await api("/api/profiles");
    confirmedPays = new Set(DATA.confirmed_payments || []);
    $("sidebarRows").textContent = `${fmtInt(DATA.meta.total_rows_db)} записей · Read-Only`;
    if (DATA.telegram && DATA.telegram.chat_id) $("tgChatId").value = DATA.telegram.chat_id;

    appendChat("bot", "Выберите готовый вопрос слева или введите свой. Каждый ответ рассчитывается по 342 761 записям через READ-ONLY SQL без выдумывания цифр.");

    renderOverview();
    renderAdmin();
    renderAccounting();
    renderRoleSheet();
    renderAudit();
    renderProfileHuman();
    runWaParse();
  }

  window.addEventListener("DOMContentLoaded", boot);
})();
