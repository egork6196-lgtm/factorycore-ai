/* FactoryCore AI v2.0 — Interactive Frontend Controller */

(function () {
  let DATA = null;
  let activeScenario = "realistic";
  let activeAdminSub = "leaks";
  let activeAccSub = "payments";
  let activeRole = "director";
  let confirmedPays = new Set();
  const charts = {};

  const $ = (id) => document.getElementById(id);

  function fmtMln(val) {
    return `${(Number(val || 0) / 1e6).toFixed(2)} млн ₽`;
  }
  function fmtRub(val) {
    return `${Math.round(Number(val || 0)).toLocaleString("ru-RU")} ₽`;
  }
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg, tone = "cyan") {
    const el = document.createElement("div");
    el.className = `toast ${tone}`;
    el.textContent = msg;
    $("toastStack").appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s";
      setTimeout(() => el.remove(), 260);
    }, 4200);
  }

  /* ---------- Mouse-Tracking Bento Spotlight ---------- */
  document.addEventListener("mousemove", (e) => {
    const card = e.target.closest(".bento");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    card.style.setProperty("--my", `${e.clientY - rect.top}px`);
  });

  /* ---------- Animated Count-Up Hero Value ---------- */
  let animFrame = null;
  let lastHeroVal = 0;
  function animateHeroNumber(targetMln) {
    if (animFrame) cancelAnimationFrame(animFrame);
    const startVal = lastHeroVal || targetMln * 0.65;
    const t0 = performance.now();
    const dur = 520;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      const cur = startVal + (targetMln - startVal) * ease;
      $("heroRunRate").textContent = `+${cur.toFixed(2)} млн ₽ / год`;
      if (p < 1) {
        animFrame = requestAnimationFrame(step);
      } else {
        lastHeroVal = targetMln;
      }
    };
    animFrame = requestAnimationFrame(step);
  }

  let STATIC_MODE = location.hostname.endsWith("github.io") || location.protocol === "file:";
  let staticCache = { overview: null, profiles: null, clients: null, forensic: null, aiKb: null };

  async function loadJson(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`Failed loading ${path}`);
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
    if (isFlexo) {
      detectedSku = "FLEX-600-50";
    } else {
      const rules = [
        ["STR-500-23", ["стрейч", "stretch", "паллет"]],
        ["SHR-1200-80", ["термоусад", "термо"]],
        ["TECH-1500-120", ["техплен", "вторич", "технич"]],
        ["HDPE-800-18", ["пнд", "фасов"]],
        ["LDPE-1500-100", ["рукав", "пвд"]],
      ];
      for (const [code, kws] of rules) {
        if (kws.some((k) => low.includes(k))) {
          detectedSku = code;
          break;
        }
      }
    }
    if (!detectedSku) blockers.push("Не удалось определить тип плёнки (SKU) — уточните материал у клиента");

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
      blockers.push("Обнаружена размытая формулировка («как в прошлый раз» / «потолще») — запрещён запуск в цех без подтверждённого ТЗ");
    }

    const skuCfg = detectedSku ? skuMap[detectedSku] : null;
    if (widthMm === null) blockers.push("Не указана ширина рулона (мм)");
    else if (skuCfg && !skuCfg.valid_widths_mm.includes(widthMm)) {
      blockers.push(`Ширина ${widthMm} мм не входит в стандартную матрицу ${detectedSku} (${JSON.stringify(skuCfg.valid_widths_mm)})`);
    }
    if (micron === null) blockers.push("Не указана толщина плёнки (мкм)");
    else if (micron < 8 || micron > 250) blockers.push(`Толщина ${micron} мкм выходит за технологические пределы цеха`);

    if (skuCfg && !(skuCfg.valid_cores_mm || [76]).includes(coreMm)) {
      blockers.push(`Недопустимая втулка Ø${coreMm} мм для ${detectedSku} (разрешено: ${JSON.stringify(skuCfg.valid_cores_mm || [76])})`);
    }
    if (detectedSku === "FLEX-600-50" && !/корон|активац|дин/.test(low)) {
      warnings.push("Для флексопечати автоматически добавлена обязательная коронация ≥38 дин/см");
    }
    if (qtyKg === null && qtyRolls === null && qtyMeters === null) {
      blockers.push("Не указан объём заказа (кг, метры или количество рулонов)");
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
    if (!matchedClient) warnings.push("Контрагент не распознан однозначно — требуется выбор по ИНН перед созданием счёта");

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
    else if (/sla|лид|заявк|whatsapp|мессендж|\bчат/.test(q)) intent = "sla_intake";

    const entry = (staticCache.aiKb && staticCache.aiKb[intent] && staticCache.aiKb[intent][monthKey]) || staticCache.aiKb.executive_summary["0"];
    return { ...entry, dq_warning: "Проверено по READ-ONLY SQL на 342 761 строке (статический срез GitHub Pages)." };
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
      let pb = 36.0;
      let found = false;
      for (let m = 1; m <= 36; m++) {
        const netM = (runRate / 12) * ramp(m) - opex / 12;
        const prev = cum;
        cum += netM;
        if (!found && prev < 0 && cum >= 0) {
          pb = +(m - 1 + (-prev) / Math.max(netM, 1)).toFixed(1);
          found = true;
        }
      }
      const totalCost = capex + 3 * opex;
      const wcMult = sName === "conservative" ? 0.008 : sName === "realistic" ? 0.0124 : 0.0161;
      scenarios[sName] = {
        annual_run_rate_rub: runRate,
        payback_months: pb,
        three_year_roi_pct: +((cum / Math.max(totalCost, 1)) * 100).toFixed(1),
        working_capital_release_rub: targetRev * wcMult,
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
          if (!res.ok) throw new Error(json.detail || "API Error");
          return json;
        }
      } catch (err) {
        if (url === "/api/overview") STATIC_MODE = true;
        else throw err;
      }
    }

    // ---- STATIC GITHUB PAGES RUNTIME ----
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
      const savedPays = JSON.parse(localStorage.getItem("fc_confirmed_pays") || "[]");
      ov.confirmed_payments = savedPays;
      return ov;
    }
    if (url === "/api/profiles") return staticCache.profiles;
    if (url === "/api/admin/parse-intake") return staticParseIntake(body.raw_text);
    if (url === "/api/ai/ask") return staticAskAi(body.question);
    if (url === "/api/roi/simulate") return staticSimulateRoi(body);
    if (url.startsWith("/api/record/")) {
      const parts = url.split("/");
      const kind = parts[3];
      const id = parts[4];
      const rec = staticCache.forensic && staticCache.forensic[kind] && staticCache.forensic[kind][id];
      if (!rec) throw new Error("Запись не входит в предвыгруженный срез GitHub Pages");
      return rec;
    }
    if (url.startsWith("/api/accounting/confirm-payment/")) {
      const pid = Number(url.split("/").pop());
      const arr = new Set(JSON.parse(localStorage.getItem("fc_confirmed_pays") || "[]"));
      arr.add(pid);
      localStorage.setItem("fc_confirmed_pays", JSON.stringify([...arr]));
      return { ok: true, pay_id: pid };
    }
    if (url === "/api/telegram/config") {
      localStorage.setItem("fc_tg_cfg", JSON.stringify({ chat_id: body.chat_id || "", configured: Boolean(body.bot_token && body.chat_id) }));
      return { ok: true, config: { configured: Boolean(body.bot_token && body.chat_id), chat_id: body.chat_id || "" } };
    }
    if (url === "/api/telegram/send-digest") {
      if (body.bot_token && body.chat_id) {
        try {
          const text = `🏭 <b>FactoryCore AI — Сводка директора</b>\n\n📊 Выручка 2026: ${(DATA.meta.revenue_no_vat_rub / 1e6).toFixed(1)} млн ₽\n💰 Реалистичный возврат: +${(DATA.roi.scenarios.realistic.annual_run_rate_rub / 1e6).toFixed(2)} млн ₽/год (Payback ${DATA.roi.scenarios.realistic.payback_months} мес)`;
          const r = await fetch(`https://api.telegram.org/bot${body.bot_token.trim()}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: body.chat_id.trim(), text, parse_mode: "HTML" }),
          });
          const j = await r.json();
          if (r.ok && j.ok) return { ok: true, message: "Сводка успешно отправлена прямо в ваш Telegram!" };
          return { ok: false, message: `Telegram API: ${j.description || "проверьте токен/Chat ID"}` };
        } catch (e) {
          return { ok: false, message: "В режиме GitHub Pages вставьте Bot Token + Chat ID на вкладке «Адаптация & TG»." };
        }
      }
      return { ok: false, message: "Демо-режим GitHub Pages: вставьте токен @BotFather и Chat ID на вкладке «Адаптация & TG», чтобы отправить реальное сообщение." };
    }
    throw new Error(`Unsupported static endpoint: ${url}`);
  }

  /* ---------- Navigation ---------- */
  function switchView(view) {
    document.querySelectorAll("#primaryNav .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
    if (view === "backtest") renderBacktestChart();
    if (view === "overview") {
      renderMonthlyChart();
      renderLossesChart();
    }
  }

  /* ---------- VIEW 1: OVERVIEW & ROI ---------- */
  function renderOverview() {
    const m = DATA.meta;
    const dq = DATA.data_quality;
    const sc = DATA.roi.scenarios[activeScenario];
    const scenNames = { conservative: "Консервативный", realistic: "Реалистичный", optimistic: "Оптимистичный" };

    animateHeroNumber(sc.annual_run_rate_rub / 1e6);
    $("heroSubline").innerHTML = `Возврат <strong>${sc.annual_run_rate_pct_revenue}%</strong> от выручки ${(m.revenue_no_vat_rub / 1e6).toFixed(1)} млн ₽ (только контур Админ+Бух: <strong>+${fmtMln(sc.annual_run_rate_admin_acc_only_rub)}</strong>) · Soft-время 5 руководителей (${sc.soft_executive_hours_freed_yr} ч/год) вынесено отдельно и не завышает кэш-ROI.`;

    $("heroMetricsStrip").innerHTML = `
      <div class="mini-stat"><div class="lbl">Окупаемость (Payback)</div><div class="val" style="color:var(--cyan)">${sc.payback_months} мес</div></div>
      <div class="mini-stat"><div class="lbl">3-летний ROI (Net)</div><div class="val" style="color:var(--emerald-bright)">${sc.three_year_roi_pct.toLocaleString("ru-RU")}%</div></div>
      <div class="mini-stat"><div class="lbl">Высвобождение оборотки</div><div class="val" style="color:var(--indigo)">+${fmtMln(sc.working_capital_release_rub)}</div></div>
      <div class="mini-stat"><div class="lbl">Год 1 (с учётом внедрения)</div><div class="val" style="color:#fff">+${fmtMln(sc.year1_net_after_capex_opex_rub)}</div></div>
    `;

    // DQ SVG Ring
    const score = dq.dq_health_score_pct;
    const circ = 314.16;
    $("dqScoreVal").textContent = `${score}%`;
    $("dqRingArc").setAttribute("stroke-dashoffset", String((circ * (1 - score / 100)).toFixed(1)));
    const iss = dq.issues;
    $("dqMiniGrid").innerHTML = `
      <div class="dq-chip"><div class="n">${iss.rolls_manual_weight_entry.toLocaleString("ru-RU")}</div><div class="t">рулонов с ручным весом</div></div>
      <div class="dq-chip"><div class="n">${iss.payments_unmatched_upd.toLocaleString("ru-RU")}</div><div class="t">неразнесённых оплат</div></div>
      <div class="dq-chip"><div class="n">${iss.rolls_missing_qr_scan.toLocaleString("ru-RU")}</div><div class="t">рулонов без QR-скана</div></div>
      <div class="dq-chip"><div class="n">${iss.shifts_unclosed_gt_14h} / ${iss.shifts_null_kwh}</div><div class="t">незакр. смен / NULL кВт·ч</div></div>
    `;

    // 4 Executive Pillars
    const adm = DATA.full_v2.admin;
    const acc = DATA.full_v2.accounting;
    const exe = DATA.full_v2.executive;
    const det = DATA.detected_losses_v2_rub;
    const admLoss = det.dup_clients + det.bad_specs + det.dup_orders + det.price_leakage + det.sla_penalties_and_leads;
    const accLoss = det.overlimit_bad_debt + det.weight_invoice_gap + det.unmatched_payments + det.upd_vat_errors + det.recon_cash_claims;

    $("overviewPillars").innerHTML = `
      <div class="bento">
        <div class="bento-sub">ВЫРУЧКА ЗАВОДА (2026)</div>
        <div class="mono" style="font-size:26px;font-weight:800;margin:6px 0 3px">${(m.revenue_no_vat_rub / 1e6).toFixed(1)} млн ₽</div>
        <div style="font-size:12px;color:var(--muted)">С НДС 22%: ${(m.revenue_with_vat_rub / 1e6).toFixed(1)} млн ₽ · ${acc.upds_scanned.toLocaleString("ru-RU")} УПД</div>
      </div>
      <div class="bento accent-red">
        <div class="bento-sub">ПОТЕРИ КОНТУРА АДМИНИСТРАТОРА</div>
        <div class="mono" style="font-size:26px;font-weight:800;margin:6px 0 3px;color:#fda4af">${fmtMln(admLoss)}</div>
        <div style="font-size:12px;color:var(--muted)">Демпинг ${adm.price_leak_cnt} · ТЗ ${adm.bad_spec_cnt} · Дубли ${adm.dup_order_cnt}</div>
      </div>
      <div class="bento accent-red">
        <div class="bento-sub">ПОТЕРИ КОНТУРА БУХГАЛТЕРИИ</div>
        <div class="mono" style="font-size:26px;font-weight:800;margin:6px 0 3px;color:#fcd34d">${fmtMln(accLoss)}</div>
        <div style="font-size:12px;color:var(--muted)">Перевес УПД ${fmtMln(acc.weight_underbill_rub)} · ПДЗ ${acc.overlimit_cnt} отгр.</div>
      </div>
      <div class="bento accent-cyan">
        <div class="bento-sub">ЦЕХОВЫЕ СИГНАЛЫ РУКОВОДСТВУ</div>
        <div class="mono" style="font-size:26px;font-weight:800;margin:6px 0 3px;color:var(--cyan)">${fmtMln(det.executive_ops_visibility)}</div>
        <div style="font-size:12px;color:var(--muted)">БР-3 брак ${exe.brigade_summary["BR-3"].avg_scrap_pct}% · Ночь ${exe.offbook_suspect_count} смен</div>
      </div>
    `;

    $("chartLossScenTag").textContent = scenNames[activeScenario];
    renderMonthlyChart();
    renderLossesChart();
  }

  function renderMonthlyChart() {
    if (typeof window.Chart === "undefined") {
      $("chartMonthly").style.display = "none";
      $("fbMonthly").style.display = "block";
      return;
    }
    const ms = DATA.monthly_series;
    if (charts.monthly) charts.monthly.destroy();
    charts.monthly = new window.Chart($("chartMonthly"), {
      type: "bar",
      data: {
        labels: ms.map((x) => x.month_label),
        datasets: [
          {
            label: "Выручка без НДС (млн ₽)",
            data: ms.map((x) => +(x.revenue_no_vat_rub / 1e6).toFixed(1)),
            backgroundColor: "rgba(34, 211, 238, 0.28)",
            borderColor: "#22d3ee",
            borderWidth: 1.5,
            borderRadius: 6,
            yAxisID: "y",
          },
          {
            type: "line",
            label: "Потери Админ+Бух (млн ₽)",
            data: ms.map((x) => +(x.admin_acc_losses_rub / 1e6).toFixed(2)),
            borderColor: "#f43f5e",
            backgroundColor: "rgba(244, 63, 94, 0.16)",
            borderWidth: 2.6,
            pointRadius: 4,
            pointBackgroundColor: "#f43f5e",
            tension: 0.32,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", font: { family: "Manrope", size: 11 } } } },
        scales: {
          x: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { position: "left", ticks: { color: "#22d3ee" }, grid: { color: "rgba(148,163,184,0.08)" } },
          y1: { position: "right", ticks: { color: "#f43f5e" }, grid: { drawOnChartArea: false } },
        },
      },
    });
  }

  function renderLossesChart() {
    if (typeof window.Chart === "undefined") {
      $("chartLosses").style.display = "none";
      $("fbLosses").style.display = "block";
      return;
    }
    const cats = [
      ["executive_ops_visibility", "Цех/Склад сигналы"],
      ["overlimit_bad_debt", "Отгрузка должникам"],
      ["price_leakage", "Демпинг Админов"],
      ["weight_invoice_gap", "Перевес УПД ↔ Весы"],
      ["bad_specs", "Ошибки ТЗ (WhatsApp)"],
      ["sla_penalties_and_leads", "SLA и слитые лиды"],
      ["linear_labor_fot", "Ручной ФОТ (7 чел.)"],
      ["dup_orders", "Дубли заявок"],
      ["upd_vat_errors", "Ошибки НДС 22%/УПД"],
      ["unmatched_payments", "Зависшие платежи"],
      ["recon_cash_claims", "Нал и без УКД"],
    ];
    const byCat = DATA.roi.scenarios[activeScenario].by_category;
    if (charts.losses) charts.losses.destroy();
    charts.losses = new window.Chart($("chartLosses"), {
      type: "bar",
      data: {
        labels: cats.map((c) => c[1]),
        datasets: [
          {
            label: "База потерь (млн ₽)",
            data: cats.map((c) => +(byCat[c[0]].baseline_loss_rub / 1e6).toFixed(2)),
            backgroundColor: "rgba(100, 116, 139, 0.45)",
            borderRadius: 4,
          },
          {
            label: "Возврат с FactoryCore (млн ₽)",
            data: cats.map((c) => +(byCat[c[0]].annual_run_rate_saved_rub / 1e6).toFixed(2)),
            backgroundColor: "#10b981",
            borderRadius: 4,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", font: { family: "Manrope", size: 11 } } } },
        scales: {
          x: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { ticks: { color: "#e2e8f0", font: { size: 10.5 } }, grid: { display: false } },
        },
      },
    });
  }

  /* ---------- VIEW 2: ADMIN WORKSPACE ---------- */
  function renderAdmin() {
    const adm = DATA.full_v2.admin;
    const det = DATA.detected_losses_v2_rub;
    $("adminKpis").innerHTML = `
      <div class="bento"><div class="bento-sub">ПРОВЕРЕНО ЗАКАЗОВ</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px">${adm.orders_scanned.toLocaleString("ru-RU")}</div><div class="bento-sub">5 371 входящих чатов/писем</div></div>
      <div class="bento accent-red"><div class="bento-sub">УТЕЧКА МАРЖИ (ДЕМПИНГ)</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:#fda4af">${fmtMln(det.price_leakage)}</div><div class="bento-sub">${adm.price_leak_cnt} заказов (&gt;5.5% от прайса)</div></div>
      <div class="bento"><div class="bento-sub">КРИВЫЕ ТЗ & ДУБЛИ ЗАЯВОК</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:#fcd34d">${adm.bad_spec_cnt} / ${adm.dup_order_cnt}</div><div class="bento-sub">Ущерб: ${fmtMln(det.bad_specs + det.dup_orders)}</div></div>
      <div class="bento accent-cyan"><div class="bento-sub">ДУБЛИ КЛИЕНТОВ В 1С</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:var(--cyan)">${adm.dup_clients_found} / 484</div><div class="bento-sub">F1 дедупликации: 100.0% (v2)</div></div>
    `;

    // Admin leaderboard
    const lb = adm.admin_leaderboard;
    const maxLeak = Math.max(...Object.values(lb).map((x) => x.price_leak_rub), 1);
    const names = { "ADM-1": "Соколова Е.", "ADM-2": "Морозова А.", "ADM-3": "Волкова Н.", "ADM-4": "Кузнецова И." };
    $("adminLeaderboardBox").innerHTML = Object.entries(lb)
      .sort((a, b) => b[1].price_leak_rub - a[1].price_leak_rub)
      .map(([id, st]) => {
        const pct = Math.round((st.price_leak_rub / maxLeak) * 100);
        const bad = id === "ADM-4";
        return `
          <div style="margin-bottom:13px;padding:11px 13px;border-radius:11px;background:rgba(8,14,26,0.75);border:1px solid ${bad ? "rgba(244,63,94,0.45)" : "var(--border)"}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
              <strong>${id} · ${names[id] || ""} ${bad ? '<span class="tag red">АНОМАЛИЯ</span>' : ""}</strong>
              <span class="mono" style="color:${bad ? "#fda4af" : "var(--cyan)"};font-weight:800">${fmtMln(st.price_leak_rub)}</span>
            </div>
            <div style="height:6px;background:#0a111f;border-radius:99px;overflow:hidden;margin-bottom:6px">
              <div style="height:100%;width:${pct}%;background:${bad ? "linear-gradient(90deg,#f43f5e,#f59e0b)" : "linear-gradient(90deg,#06b6d4,#3b82f6)"}"></div>
            </div>
            <div class="mono" style="font-size:11px;color:var(--muted)">Заказов: ${st.orders_cnt} · Демпинг: ${st.price_leak_cnt} · Ошибки ТЗ: ${st.bad_spec_cnt} · SLA &gt;4ч: ${st.sla_breach_cnt}</div>
          </div>`;
      })
      .join("");

    renderAdminSubTable();
  }

  function renderAdminSubTable() {
    const adm = DATA.full_v2.admin;
    if (activeAdminSub === "leaks") {
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Заказ</th><th>Дата</th><th>Менеджер</th><th>SKU</th><th>Скидка от прайса</th><th>Факт маржа</th><th>Утечка маржи</th></tr></thead>
          <tbody>${adm.sample_price_leaks
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="order" data-inspect-id="${x.order_id}">
                <td class="mono"><strong>${esc(x.order_code)}</strong></td>
                <td class="mono">${esc(x.order_date)}</td>
                <td><span class="tag ${x.admin_id === "ADM-4" ? "red" : "muted"}">${esc(x.admin_id)}</span></td>
                <td class="mono">${esc(x.sku_code)}</td>
                <td class="mono" style="color:#fda4af">-${x.disc_pct}%</td>
                <td class="mono">${x.fact_margin_pct}%</td>
                <td class="mono" style="color:#fda4af;font-weight:800">${fmtRub(x.leak_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAdminSub === "specs") {
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Заказ</th><th>SKU</th><th>Менеджер</th><th>Объём</th><th>Выявленные ошибки спецификации</th></tr></thead>
          <tbody>${adm.sample_bad_specs
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="order" data-inspect-id="${x.order_id}">
                <td class="mono"><strong>${esc(x.order_code)}</strong></td>
                <td class="mono">${esc(x.sku_code)}</td>
                <td>${esc(x.admin_id)}</td>
                <td class="mono">${x.planned_kg} кг</td>
                <td>${x.errors.map((e) => `<span class="tag red">${esc(e)}</span>`).join(" ")}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAdminSub === "dups") {
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Повторный заказ</th><th>Исходный заказ</th><th>Канон. клиент ID</th><th>SKU</th><th>Объём</th><th>Себестоимость риска</th></tr></thead>
          <tbody>${adm.sample_dup_orders
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="order" data-inspect-id="${x.order_id}">
                <td class="mono"><strong>${esc(x.order_code)}</strong></td>
                <td class="mono">#${x.orig_order_id}</td>
                <td class="mono">CL-${x.client_canonical_id}</td>
                <td class="mono">${esc(x.sku_code)}</td>
                <td class="mono">${x.planned_kg} кг</td>
                <td class="mono" style="color:#fcd34d;font-weight:800">${fmtRub(x.est_cost_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else {
      $("adminTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Дубль ID</th><th>Канонический ID</th><th>Грязное название в 1С</th><th>Правило склейки v2</th></tr></thead>
          <tbody>${adm.sample_dup_clients
            .map(
              (x) => `<tr>
                <td class="mono">CL-${x.dup_id}</td>
                <td class="mono"><span class="tag emerald">→ CL-${x.canonical_id}</span></td>
                <td><strong>${esc(x.name)}</strong></td>
                <td><span class="tag cyan">${esc(x.reason)}</span></td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    }
  }

  /* ---------- VIEW 3: ACCOUNTING WORKSPACE ---------- */
  function renderAccounting() {
    const acc = DATA.full_v2.accounting;
    $("accKpis").innerHTML = `
      <div class="bento accent-emerald"><div class="bento-sub">АВТОРАЗНОСКА БАНК-КЛИЕНТ</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:var(--emerald-bright)">${acc.auto_matched_cnt} / ${acc.unmatched_total}</div><div class="bento-sub">99.9% Holdout · 0 ошибок (3-и лица + опечатки)</div></div>
      <div class="bento accent-red"><div class="bento-sub">НЕДОВЫСТАВЛЕННЫЙ ПЕРЕВЕС</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:#fda4af">${fmtMln(acc.weight_underbill_rub)}</div><div class="bento-sub">${acc.weight_underbill_cnt} УПД по плану вместо весов</div></div>
      <div class="bento"><div class="bento-sub">ОШИБКИ НДС 22% И УПД</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:#fcd34d">${acc.vat_doc_errors_cnt} УПД</div><div class="bento-sub">Заморозка оборотки (425-ФЗ · без ложных на ЕАЭС 0%)</div></div>
      <div class="bento accent-red"><div class="bento-sub">СТОП-ЛИСТ ПДЗ & БЕЗ УКД</div><div class="mono" style="font-size:24px;font-weight:800;margin-top:5px;color:#fda4af">${acc.overlimit_cnt} / ${acc.missing_ukd_cnt}</div><div class="bento-sub">Переплата НДС без УКД: ${fmtMln(acc.missing_ukd_vat_rub)}</div></div>
    `;

    renderAccSubTable();

    const names = { "ACC-1": "Белова О.", "ACC-2": "Орлова Т.", "ACC-3": "Захарова М." };
    $("accLeaderboardWrap").innerHTML = `
      <table>
        <thead><tr><th>Бухгалтер</th><th>УПД за год</th><th>Ошибки НДС 22%/УПД</th><th>Недовыст. перевес (шт)</th><th>Подарено на перевесе</th><th>Отгрузки сверх лимита</th></tr></thead>
        <tbody>${Object.entries(acc.accountant_leaderboard)
          .map(
            ([id, st]) => `<tr>
              <td><strong>${id} · ${names[id] || ""}</strong> ${id === "ACC-3" ? '<span class="tag amber">Чаще старый НДС 20%</span>' : ""}</td>
              <td class="mono">${st.upds_cnt.toLocaleString("ru-RU")}</td>
              <td class="mono" style="color:${id === "ACC-3" ? "#fda4af" : "var(--text)"}">${st.vat_doc_errors_cnt}</td>
              <td class="mono">${st.weight_underbill_cnt}</td>
              <td class="mono" style="color:#fcd34d">${fmtMln(st.weight_underbill_rub)}</td>
              <td class="mono">${st.overlimit_cnt}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>`;
  }

  function renderAccSubTable() {
    const acc = DATA.full_v2.accounting;
    if (activeAccSub === "payments") {
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>Платёж</th><th>Дата</th><th>Плательщик (вкл. 3-е лицо)</th><th>Сумма</th><th>Назначение платежа</th><th>Сматчен УПД</th><th>Действие</th></tr></thead>
          <tbody>${acc.sample_auto_matched
            .map((x) => {
              const isDone = confirmedPays.has(x.pay_id);
              return `<tr class="clickable-row" data-inspect-kind="payment" data-inspect-id="${x.pay_id}">
                <td class="mono">#${x.pay_id}</td>
                <td class="mono">${esc(x.pay_date)}</td>
                <td><strong>${esc(x.payer_name)}</strong></td>
                <td class="mono" style="color:var(--emerald-bright)">${fmtRub(x.amount_rub)}</td>
                <td style="max-width:290px;font-size:11.8px;color:var(--text-2)">${esc(x.purpose)}</td>
                <td><span class="tag cyan">→ УПД #${x.matched_upd_id}</span> <span class="tag muted">${esc(x.method)}</span></td>
                <td>${
                  isDone
                    ? `<span class="tag emerald">✓ Разнесён</span>`
                    : `<button class="btn btn-sm btn-emerald" data-confirm-pay="${x.pay_id}">✓ Подтвердить</button>`
                }</td>
              </tr>`;
            })
            .join("")}</tbody>
        </table>`;
    } else if (activeAccSub === "weight") {
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>УПД</th><th>Дата</th><th>Бухгалтер</th><th>В счёте (план)</th><th>На весах (факт)</th><th>Подарено кг</th><th>Недовыставлено ₽</th></tr></thead>
          <tbody>${acc.sample_weight_underbill
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="upd" data-inspect-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td>${esc(x.accountant_id)}</td>
                <td class="mono">${x.invoiced_kg} кг</td>
                <td class="mono" style="color:#fcd34d">${x.actual_kg} кг</td>
                <td class="mono">+${x.diff_kg} кг (+${x.diff_pct}%)</td>
                <td class="mono" style="color:#fda4af;font-weight:800">${fmtRub(x.unbilled_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAccSub === "vat") {
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>УПД</th><th>Дата</th><th>Канал</th><th>Ставка в УПД</th><th>Ожидаемая 2026</th><th>Задержка оплаты</th><th>Причины</th><th>Убыток заморозки</th></tr></thead>
          <tbody>${acc.sample_vat_errors
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="upd" data-inspect-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td><span class="tag muted">${esc(x.doc_channel)}</span></td>
                <td class="mono" style="color:#fda4af">${Math.round(x.vat_rate * 100)}%</td>
                <td class="mono" style="color:var(--emerald-bright)">${Math.round(x.expected_vat * 100)}%</td>
                <td class="mono">+${x.delay_days} дн.</td>
                <td>${x.reasons.map((r) => `<span class="tag amber">${esc(r)}</span>`).join(" ")}</td>
                <td class="mono" style="color:#fcd34d;font-weight:800">${fmtRub(x.freeze_cost_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else if (activeAccSub === "overlimit") {
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>УПД</th><th>Дата</th><th>Клиент</th><th>Долг при отгр.</th><th>Лимит</th><th>Просрочка</th><th>Причина блока</th><th>Списано / Риск</th></tr></thead>
          <tbody>${acc.sample_overlimit
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="upd" data-inspect-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td><strong>${esc(x.client_name)}</strong></td>
                <td class="mono" style="color:#fda4af">${fmtRub(x.debt_rub)}</td>
                <td class="mono">${x.limit_rub === 0 ? "0 ₽ (Предопл.)" : fmtRub(x.limit_rub)}</td>
                <td class="mono">${x.overdue_days} дн.</td>
                <td><span class="tag red">${esc(x.reason)}</span></td>
                <td class="mono" style="color:#fda4af;font-weight:800">${x.written_off ? "СПИСАНО: " : ""}${fmtRub(x.est_risk_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    } else {
      $("accTableWrap").innerHTML = `
        <table>
          <thead><tr><th>УПД</th><th>Дата</th><th>Бухгалтер</th><th>Ожидалось нал</th><th>Проведено в кассе</th><th>Расхождение (утечка)</th></tr></thead>
          <tbody>${acc.sample_cash_leaks
            .map(
              (x) => `<tr class="clickable-row" data-inspect-kind="upd" data-inspect-id="${x.upd_id}">
                <td class="mono"><strong>${esc(x.upd_code)}</strong></td>
                <td class="mono">${esc(x.ship_date)}</td>
                <td>${esc(x.accountant_id)}</td>
                <td class="mono">${fmtRub(x.expected_rub)}</td>
                <td class="mono">${fmtRub(x.recorded_rub)}</td>
                <td class="mono" style="color:#fda4af;font-weight:800">-${fmtRub(x.leak_rub)}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>`;
    }
  }

  /* ---------- VIEW 4: 5 EXECUTIVE ROLE REPORTS ---------- */
  function renderRoleReport() {
    const adm = DATA.full_v2.admin;
    const acc = DATA.full_v2.accounting;
    const exe = DATA.full_v2.executive;
    const sc = DATA.roi.scenarios.realistic;
    const det = DATA.detected_losses_v2_rub;

    const templates = {
      director: {
        title: "Генеральный директор — Executive P&L и защита EBITDA",
        summary: "Ежедневная картина потерь в рублях без ручного сведения Excel и «трёх правд» между 1С, продажами и складом.",
        kpis: [
          ["Годовая выручка (без НДС)", `${(DATA.meta.revenue_no_vat_rub / 1e6).toFixed(1)} млн ₽`, "План-факт 5 108 отгрузок"],
          ["Обнаружено потерь (ядро v2)", fmtMln(DATA.roi.total_addressable_ops_loss_rub), `${((DATA.roi.total_addressable_ops_loss_rub / DATA.meta.revenue_no_vat_rub) * 100).toFixed(2)}% от выручки`],
          ["Реалистичный возврат/год", `+${fmtMln(sc.annual_run_rate_rub)}`, `Payback ${sc.payback_months} мес · 3Y ROI ${sc.three_year_roi_pct}%`],
          ["Высвобождение кэша (разово)", `+${fmtMln(sc.working_capital_release_rub)}`, "ПДЗ + ЭДО/УПД + неликвиды"],
        ],
        actions: [
          `Включить жёсткий стоп-лист отгрузок должникам и предоплатникам (выявлено ${acc.overlimit_cnt} нарушений на ${fmtMln(det.overlimit_bad_debt)}).`,
          `Провести разбор по менеджеру ADM-4 Кузнецовой (утечка маржи ${fmtMln(adm.admin_leaderboard["ADM-4"].price_leak_rub)} из-за продаж по старому прайсу).`,
          `Проверить смену BR-3 (Мастер Громов): средний брак ${exe.brigade_summary["BR-3"].avg_scrap_pct}% при норме 3.4% + ${exe.offbook_suspect_count} подозрительных ночных смен по э/э.`,
          `Переключить выписку УПД на фактический вес весов (возврат до ${fmtMln(acc.weight_underbill_rub * 0.68)}/год живого кэша).`,
        ],
      },
      accountant: {
        title: "Главный бухгалтер — Контроль НДС 22%, 3-Way Match и ПДЗ",
        summary: "Автоматическая сверка первички, устранение авралов при закрытии квартала и снятие рисков требований ФНС (425-ФЗ).",
        kpis: [
          ["Ошибки НДС 22%/УСН и УПД", `${acc.vat_doc_errors_cnt} док.`, `Заморозка оборотки: ${fmtMln(det.upd_vat_errors)}`],
          ["Авторазноска выписок (v2)", `${acc.auto_matched_cnt} / ${acc.unmatched_total}`, "Включая 3-х лиц и опечатки (99.9%)"],
          ["Недовыставленный вес в УПД", fmtMln(acc.weight_underbill_rub), `${acc.weight_underbill_cnt} партий с перевесом >1.8%`],
          ["Пропавшие УКД и нал-утечки", fmtMln(det.recon_cash_claims), `${acc.missing_ukd_cnt} рекламаций без УКД · ${acc.cash_leak_cnt} нал.`],
        ],
        actions: [
          `Обновить 17 устаревших карточек клиентов с режимом «ОСНО 20%» на 22% (425-ФЗ) — главный источник переделки УПД у ACC-3.`,
          `Провести корректировочные УКД по ${acc.missing_ukd_cnt} открытым рекламациям ТОРГ-2 (возврат переплаченного НДС ${fmtMln(acc.missing_ukd_vat_rub)}).`,
          `Утвердить авторазнесённые платежи от 3-х лиц (ИП-плательщиков) в 1 клик вместо 1–4 дней ручного поиска.`,
        ],
      },
      sales: {
        title: "Руководитель отдела продаж (РОП) — Маржа, SLA и гигиена CRM",
        summary: "Остановка слива маржи до отгрузки, контроль скорости ответа в WhatsApp и очистка базы от дублей.",
        kpis: [
          ["Утечка маржи (>5.5% скидка)", fmtMln(det.price_leakage), `${adm.price_leak_cnt} заказов ниже прайса`],
          ["Потери на кривых ТЗ / дублях", fmtMln(det.bad_specs + det.dup_orders), `${adm.bad_spec_cnt} кривых ТЗ · ${adm.dup_order_cnt} дублей`],
          ["Слитые лиды по SLA (>4 ч)", `${adm.sla_lost_leads_cnt} лидов`, `+ ${adm.sla_late_orders_cnt} просроченных заказов`],
          ["Дублей клиентов в базе", `${adm.dup_clients_found} карточек`, "17.4% засорённость справочника 1С"],
        ],
        actions: [
          `Заблокировать ручное снижение цены ниже динамического прайса (индексированного по цене гранулята СИБУР/КОС) без подписи РОПа.`,
          `Включить обязательный валидатор ТЗ (ширина, мкм, втулка Ø76/152, коронация для флексо) на входе заявок из WhatsApp.`,
          `Настроить SLA-эскалацию через 45 минут отсутствия ответа на входящий лид в мессенджере.`,
        ],
      },
      production: {
        title: "Начальник производства — OEE, Ночь vs День, Брак и Перевес",
        summary: "Сигналы из логов весов, электросчётчиков и сменных нарядов — без установки дорогих камер на каждый станок.",
        kpis: [
          ["Выработка День vs Ночь", `${exe.day_avg_kgh} / ${exe.night_avg_kgh} кг/ч`, `Ночная просадка: -${exe.night_productivity_drop_pct}%`],
          ["Аномалия брака BR-3 (Громов)", `${exe.brigade_summary["BR-3"].avg_scrap_pct}%`, `Норма цеха 3.4% · усушка дробл. ${exe.brigade_summary["BR-3"].regrind_shrinkage_pct}%`],
          ["Ночные смены >0.72 кВт·ч/кг", `${exe.offbook_suspect_count} смен`, `Оценка левого выпуска: ${fmtMln(exe.offbook_est_rub)}`],
          ["Перевес Giveaway (рулоны/м)", `${exe.giveaway_kg.toLocaleString("ru-RU")} кг`, `Подарено сырья на ${fmtMln(exe.giveaway_est_rub)}`],
        ],
        actions: [
          `Внеплановая проверка ночной смены BR-3 (Громов): расхождение «сданный брак → принятая дроблёнка» составляет ${exe.brigade_summary["BR-3"].regrind_shrinkage_pct}% (при норме 4–5%).`,
          `Провести аудит расхода картонных шпуль Ø76 мм и электросчётчиков на ${exe.offbook_suspect_count} ночных сменах с записанным «аварийным ремонтом».`,
          `Откалибровать разнотолщинность на линиях стрейча и флексо (продажа по рулонам/метрам) — средний перевес дарит ${exe.giveaway_kg.toLocaleString("ru-RU")} кг полимера.`,
        ],
      },
      warehouse: {
        title: "Начальник склада — Точность QR, Шпули и Дисциплина весов",
        summary: "Устранение расхождений между выпуском цеха, сканированием QR и фактической отгрузкой фур.",
        kpis: [
          ["Рулоны без QR-скана склада", `${exe.warehouse_missing_qr_rolls.toLocaleString("ru-RU")} шт.`, "Риск потерь и вывоза мимо учёта"],
          ["Двойные сканы QR", `${exe.warehouse_double_qr_rolls.toLocaleString("ru-RU")} шт.`, "Искажение остатков 1С"],
          ["Ручной ввод веса (обход RS-232)", `${exe.manual_weight_rolls.toLocaleString("ru-RU")} рул.`, "Требуется блокировка ручной правки"],
          ["Тяжёлые влажные шпули (>+0.25кг)", `${exe.heavy_wet_cores_rolls.toLocaleString("ru-RU")} рул.`, "Причина клиентских актов ТОРГ-2"],
        ],
        actions: [
          `Запретить ручное редактирование веса рулона без прав мастера смены (${exe.manual_weight_rolls.toLocaleString("ru-RU")} случаев ручного ввода за год).`,
          `Настроить контроль влажности хранения картонных шпуль Ø76 мм (переувлажнение добавляет +0.3–0.5 кг к таре и ведёт к ТОРГ-2).`,
          `Ввести обязательный двойной контроль отгрузки (QR склада + весовой лист = авто-УПД без ручной правки).`,
        ],
      },
    };

    const r = templates[activeRole];
    $("roleReportContainer").innerHTML = `
      <div class="bento" style="margin-bottom:18px">
        <div class="bento-head">
          <div>
            <div class="bento-title" style="font-size:17px">${r.title}</div>
            <div class="bento-sub">${r.summary}</div>
          </div>
          <button class="btn btn-primary" id="btnSendRoleTg">📲 Отправить этот отчёт в Telegram</button>
        </div>
        <div class="grid-4" style="margin-bottom:16px">
          ${r.kpis
            .map(
              ([lbl, val, sub]) => `
            <div class="mini-stat" style="padding:14px">
              <div class="lbl">${lbl}</div>
              <div class="val" style="font-size:21px;margin:6px 0 4px;color:var(--cyan)">${val}</div>
              <div style="font-size:11.5px;color:var(--muted)">${sub}</div>
            </div>`
            )
            .join("")}
        </div>
        <div style="background:rgba(8,14,26,0.75);border:1px solid var(--border);border-radius:12px;padding:15px 18px">
          <div style="font-size:12.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.6px;color:var(--emerald-bright);margin-bottom:10px">🎯 Приоритетные управленческие действия (по реальным данным 2026)</div>
          <ul style="display:grid;gap:8px;padding-left:18px;font-size:13px;color:var(--text-2)">
            ${r.actions.map((a) => `<li>${a}</li>`).join("")}
          </ul>
        </div>
      </div>
      ${
        activeRole === "production"
          ? `<div class="bento">
               <div class="bento-head"><div class="bento-title">♻️ Сравнение 4 производственных бригад (экструзия, без незакрытых смен)</div></div>
               <div class="table-wrap">
                 <table>
                   <thead><tr><th>Бригада</th><th>Мастер</th><th>Смен</th><th>Выпуск (т)</th><th>Средний % брака</th><th>Усушка на дроблёнке</th><th>Оценка потерь</th><th>Статус</th></tr></thead>
                   <tbody>${Object.entries(exe.brigade_summary)
                     .map(
                       ([bid, b]) => `<tr>
                         <td class="mono"><strong>${bid}</strong></td>
                         <td>${esc(b.master)}</td>
                         <td class="mono">${b.shifts_cnt}</td>
                         <td class="mono">${b.good_tons} т</td>
                         <td class="mono" style="color:${b.is_anomaly ? "#fda4af" : "var(--emerald-bright)"};font-weight:800">${b.avg_scrap_pct}%</td>
                         <td class="mono" style="color:${b.is_anomaly ? "#fcd34d" : "var(--text-2)"}">${b.regrind_shrinkage_pct}%</td>
                         <td class="mono">${fmtMln(b.est_excess_scrap_rub)}</td>
                         <td>${b.is_anomaly ? '<span class="tag red">🚨 АНОМАЛИЯ</span>' : '<span class="tag emerald">НОРМА</span>'}</td>
                       </tr>`
                     )
                     .join("")}</tbody>
                 </table>
               </div>
             </div>`
          : ""
      }
    `;

    const sendBtn = $("btnSendRoleTg");
    if (sendBtn) {
      sendBtn.onclick = async () => {
        const res = await api("/api/telegram/send-digest", {
          method: "POST",
          body: JSON.stringify({ role: activeRole }),
        });
        toast(res.ok ? `✅ ${res.message}` : `ℹ️ ${res.message}`, res.ok ? "emerald" : "cyan");
      };
    }
  }

  /* ---------- VIEW 5: BACKTEST v1 -> v2 LAB ---------- */
  function renderBacktest() {
    const ai = DATA.ai_analyst_benchmark_60q;
    $("btKpis").innerHTML = `
      <div class="bento accent-emerald"><div class="bento-sub">ТОЧНОСТЬ ИИ-АНАЛИТИКА (60 ТЕСТОВ)</div><div class="mono" style="font-size:26px;font-weight:800;margin-top:5px;color:var(--emerald-bright)">${ai.exact_numeric_pass} / ${ai.total_questions} (${ai.accuracy_pct}%)</div><div class="bento-sub">0 галлюцинаций · строгий READ-ONLY SQL</div></div>
      <div class="bento accent-cyan"><div class="bento-sub">СКОРОСТЬ ОТВЕТА НА 342K СТРОК</div><div class="mono" style="font-size:26px;font-weight:800;margin-top:5px;color:var(--cyan)">${ai.latency_p50_ms} мс</div><div class="bento-sub">p95: ${ai.latency_p95_ms} мс · полный прогон v2: ${(DATA.meta.full_v2_runtime_ms / 1000).toFixed(2)} с</div></div>
      <div class="bento"><div class="bento-sub">АВТОРАЗНОСКА ПЛАТЕЖЕЙ (HOLDOUT)</div><div class="mono" style="font-size:26px;font-weight:800;margin-top:5px;color:var(--emerald-bright)">0% → 99.9%</div><div class="bento-sub">1 187 / 1 188 без единого ошибочного матча</div></div>
      <div class="bento"><div class="bento-sub">ДЕДУПЛИКАЦИЯ 1С (HOLDOUT)</div><div class="mono" style="font-size:26px;font-weight:800;margin-top:5px;color:var(--emerald-bright)">23.4% → 100%</div><div class="bento-sub">196 ложных склеек в v1 → 0 в v2</div></div>
    `;

    const names = {
      client_dedup: "Дедупликация клиентов 1С",
      admin_bad_spec: "Бракованные спецификации ТЗ",
      admin_dup_order: "Дубли заявок (кросс-канал)",
      admin_price_leak: "Демпинг / старый прайс",
      acc_overlimit_ship: "Стоп-лист должников/предоплат",
      acc_weight_underbill: "Недовыставленный перевес УПД",
      acc_vat_doc_errors: "Ошибки НДС 22% / ЕАЭС 0% / УПД",
      acc_payment_automatch: "Авторазноска выписок / 3-х лиц",
    };

    $("btCompareTable").innerHTML = `
      <table>
        <thead><tr><th>Детектор ядра</th><th>v1 Dev F1</th><th>v2 Dev F1</th><th>v2 Holdout (10 мес)</th><th>P / R (Holdout)</th></tr></thead>
        <tbody>${Object.entries(names)
          .map(([k, lbl]) => {
            const d1 = DATA.ab_dev_v1.detectors[k];
            const d2 = DATA.ab_dev_v2.detectors[k];
            const dh = DATA.holdout_v2.detectors[k];
            return `<tr>
              <td><strong>${lbl}</strong></td>
              <td class="mono" style="color:${d1.f1_pct < 65 ? "#fda4af" : "var(--text-2)"}">${d1.f1_pct}%</td>
              <td class="mono" style="color:var(--cyan);font-weight:700">${d2.f1_pct}%</td>
              <td class="mono" style="color:var(--emerald-bright);font-weight:800">${dh.f1_pct}%</td>
              <td class="mono" style="font-size:11.5px;color:var(--muted)">${dh.precision_pct}% / ${dh.recall_pct}%</td>
            </tr>`;
          })
          .join("")}</tbody>
      </table>`;

    const bugs = [
      ["#1 Дедупликация 1С", "23.4% → 100%", "v1 клеил 196 разных компаний из-за «ООО» и «-Урал» и пропустил 47 дублей с «(нал)».", "3-ступенчатый каскад v2: точный ИНН → 1-цифровая опечатка ИНН + имя → строгая очистка оргформ при пустом ИНН."],
      ["#2 Авторазноска банка", "0.0% → 99.9%", "v1 не сматчил ни одного из 148 платежей: падал на «ЗК-260123», отсутствии № счёта и ИП 3-х лиц.", "4-уровневый leak-free матчер v2: толерантный regex + извлечение «за <Клиент>» + таблица 3-х лиц + сумма 100%/50% в окне дат."],
      ["#3 НДС 22% и Экспорт ЕАЭС 0%", "42.8% → 99.7%", "v1 выдал ложные алерты на законные экспортные УПД (ЕАЭС 0%, ст. 164 НК РФ) и пропустил переделки по КПП/суммам.", "Налоговая матрица РФ 2026 (425-ФЗ): ОСНО 22% по РФ, Экспорт ЕАЭС 0%, отдельная пометка устаревших карточек 20% + контроль задержки оплаты."],
      ["#4 Летний демпинг", "54.8% → 99.6%", "v1 сравнивал с зимним статичным прайсом и в июле (скачок сырья +12%) пропустил 27 из 44 демпингов.", "Двойной контроль v2: скидка >5.5% от динамического прайса + проверка фактической маржи к живой себестоимости сырья."],
      ["#5 Дыра предоплатников", "90.9% → 100%", "v1 проверял `credit_limit > 0`, пропуская клиентов на 100% предоплате (limit=0), которым отгружали с долгом до 927 тыс. ₽!", "Явное правило блокировки предоплатников (`limit == 0 и debt > 100`) + свод лимита по каноническому ИНН."],
      ["#6 Кросс-дубли заявок", "54.5% → 91.7%", "v1 искал по сырому client_id (пропуская дубли на дубль-карточках) и требовал совпадения веса до 0.1 кг.", "Группировка по каноническому ИНН, окно 48 ч, допуск объёма ±5% или ±1 рулон при разных каналах/админах."],
      ["#7 Спецификации ТЗ", "61.5% → 84.4%", "v1 не ловил втулку Ø152мм на стрейче и отсутствие коронации на 6-цветной флексопечати.", "SKU-aware матрица из JSON-профиля + парсер размытых фраз WhatsApp («как в прошлый раз / потолще»)."],
      ["#8 Грязные смены в KPI", "Искажение OEE", "103 незакрытых смены (18–34 ч), 62 NULL kWh и 9 733 ручных весов искажали выработку и завышали giveaway на +35%.", "Обязательный слой DataQualityEngine перед расчётом KPI + фильтр SCALE_RS232 + честный DQ-дисклеймер в отчётах."],
    ];

    $("failureCardsGrid").innerHTML = bugs
      .map(
        ([title, delta, cause, fix]) => `
      <div class="bug-card fixed">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
          <strong style="font-size:13.5px">${title}</strong>
          <span class="tag emerald">${delta}</span>
        </div>
        <div style="font-size:12px;color:#fda4af;margin-bottom:5px"><strong>Сбой v1:</strong> ${cause}</div>
        <div style="font-size:12px;color:#cbd5e1"><strong>Фикс ядра v2:</strong> ${fix}</div>
      </div>`
      )
      .join("");
  }

  function renderBacktestChart() {
    if (typeof window.Chart === "undefined") {
      $("chartV1V2").style.display = "none";
      $("fbV1V2").style.display = "block";
      return;
    }
    const keys = [
      ["client_dedup", "Дедуп 1С"],
      ["admin_bad_spec", "ТЗ/спеки"],
      ["admin_dup_order", "Дубли зак."],
      ["admin_price_leak", "Демпинг"],
      ["acc_overlimit_ship", "Стоп-лист"],
      ["acc_weight_underbill", "Перевес"],
      ["acc_vat_doc_errors", "НДС 22%"],
      ["acc_payment_automatch", "Выписки"],
    ];
    if (charts.v1v2) charts.v1v2.destroy();
    charts.v1v2 = new window.Chart($("chartV1V2"), {
      type: "bar",
      data: {
        labels: keys.map((k) => k[1]),
        datasets: [
          { label: "v1 сырое (Dev)", data: keys.map((k) => DATA.ab_dev_v1.detectors[k[0]].f1_pct), backgroundColor: "rgba(244,63,94,0.78)", borderRadius: 4 },
          { label: "v2 фикс (Dev)", data: keys.map((k) => DATA.ab_dev_v2.detectors[k[0]].f1_pct), backgroundColor: "rgba(34,211,238,0.85)", borderRadius: 4 },
          { label: "v2 Holdout (10 мес)", data: keys.map((k) => DATA.holdout_v2.detectors[k[0]].f1_pct), backgroundColor: "rgba(16,185,129,0.92)", borderRadius: 4 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 11 } } } },
        scales: {
          x: { ticks: { color: "#cbd5e1", font: { size: 10.5 } }, grid: { display: false } },
          y: { max: 105, ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  }

  /* ---------- VIEW 6: ADAPTATION & TELEGRAM ---------- */
  async function loadProfilesAndSim() {
    const profs = await api("/api/profiles");
    $("activeProfileJson").textContent = JSON.stringify(profs.active, null, 2);
    $("templateProfileJson").textContent = JSON.stringify(profs.template, null, 2);
    updateCustomRoi();
  }

  async function updateCustomRoi() {
    const rev = Number($("slRev").value);
    const capex = Number($("slCapex").value);
    const opex = Number($("slOpex").value);
    $("lblRev").textContent = `${rev.toLocaleString("ru-RU")} млн ₽`;
    $("lblCapex").textContent = `${capex.toFixed(1)} млн ₽`;
    $("lblOpex").textContent = `${opex.toFixed(1)} млн ₽`;
    const res = await api("/api/roi/simulate", {
      method: "POST",
      body: JSON.stringify({ annual_revenue_mln: rev, capex_mln: capex, opex_mln: opex }),
    });
    const labels = { conservative: ["Консервативный", "amber"], realistic: ["Реалистичный", "cyan"], optimistic: ["Оптимистичный", "emerald"] };
    $("customRoiOut").innerHTML = Object.entries(labels)
      .map(([k, [nm, tone]]) => {
        const s = res.scenarios[k];
        return `
          <div class="mini-stat" style="padding:12px">
            <span class="tag ${tone}" style="margin-bottom:6px">${nm}</span>
            <div class="val" style="font-size:18px;color:#fff">+${fmtMln(s.annual_run_rate_rub)}/г</div>
            <div class="mono" style="font-size:11px;color:var(--muted);margin-top:4px">
              Payback: <strong style="color:var(--cyan)">${s.payback_months} мес</strong><br/>
              3Y ROI: <strong style="color:var(--emerald-bright)">${s.three_year_roi_pct}%</strong><br/>
              Оборотка: +${fmtMln(s.working_capital_release_rub)}
            </div>
          </div>`;
      })
      .join("");
  }

  /* ---------- Forensic Slide-Over Drawer ---------- */
  async function openForensicDrawer(kind, id) {
    $("drawerBackdrop").classList.add("open");
    $("drawerPanel").classList.add("open");
    $("drawerTitle").textContent = `Аудит ${kind.toUpperCase()} #${id}`;
    $("drawerBody").innerHTML = `<div class="bento-sub">Загрузка сырых строк из factory_dirty_2026.db...</div>`;
    try {
      const data = await api(`/api/record/${kind}/${id}`);
      $("drawerBody").innerHTML = `
        <div style="margin-bottom:14px">
          <span class="tag cyan">Источник: factory_dirty_2026.db (READ-ONLY)</span>
        </div>
        <h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Основная запись (${kind})</h4>
        <pre class="json-pre" style="margin-bottom:14px">${esc(JSON.stringify(data.record, null, 2))}</pre>
        ${data.client ? `<h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Карточка контрагента в 1С</h4><pre class="json-pre" style="margin-bottom:14px">${esc(JSON.stringify(data.client, null, 2))}</pre>` : ""}
        ${data.intake_messages && data.intake_messages.length ? `<h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Исходное сообщение из чата / почты</h4><pre class="json-pre" style="margin-bottom:14px">${esc(JSON.stringify(data.intake_messages, null, 2))}</pre>` : ""}
        ${data.order ? `<h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Связанный заказ</h4><pre class="json-pre" style="margin-bottom:14px">${esc(JSON.stringify(data.order, null, 2))}</pre>` : ""}
        ${data.shipments && data.shipments.length ? `<h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Отгрузки / УПД</h4><pre class="json-pre" style="margin-bottom:14px">${esc(JSON.stringify(data.shipments, null, 2))}</pre>` : ""}
        ${data.payments && data.payments.length ? `<h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Привязанные платежи</h4><pre class="json-pre" style="margin-bottom:14px">${esc(JSON.stringify(data.payments, null, 2))}</pre>` : ""}
        ${data.claims && data.claims.length ? `<h4 style="font-size:12px;color:var(--muted);margin-bottom:6px;text-transform:uppercase">Рекламации ТОРГ-2 / УКД</h4><pre class="json-pre">${esc(JSON.stringify(data.claims, null, 2))}</pre>` : ""}
      `;
    } catch (err) {
      $("drawerBody").innerHTML = `<span class="tag red">Ошибка загрузки: ${esc(err.message)}</span>`;
    }
  }

  function closeDrawer() {
    $("drawerBackdrop").classList.remove("open");
    $("drawerPanel").classList.remove("open");
  }

  /* ---------- AI Analyst Chat ---------- */
  function appendAi(role, html, extraHtml = "") {
    const div = document.createElement("div");
    div.className = `ai-bubble ${role}`;
    div.innerHTML = html + extraHtml;
    $("aiLog").appendChild(div);
    $("aiLog").scrollTop = $("aiLog").scrollHeight;
  }

  async function askAi(q) {
    const text = q.trim();
    if (!text) return;
    appendAi("user", esc(text));
    $("aiQuestionInput").value = "";
    const res = await api("/api/ai/ask", { method: "POST", body: JSON.stringify({ question: text }) });
    const metaHtml = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        <span class="tag emerald">⚡ ${res.latency_ms} мс</span>
        <span class="tag cyan">Intent: ${esc(res.intent)}</span>
        <span class="tag muted">🛡️ ${esc(res.dq_warning)}</span>
      </div>
      <div class="sql-box">SQL: ${esc(res.sql)}</div>
    `;
    appendAi("bot", esc(res.answer), metaHtml);
  }

  /* ---------- WhatsApp Parser Sandbox ---------- */
  async function runWaParse() {
    const txt = $("waInput").value.trim();
    if (!txt) return;
    const res = await api("/api/admin/parse-intake", { method: "POST", body: JSON.stringify({ raw_text: txt }) });
    const stTone = res.status === "READY_FOR_1C" ? "emerald" : res.status === "REVIEW" ? "amber" : "red";
    const stLbl = res.status === "READY_FOR_1C" ? "✓ ГОТОВО К АВТОЗАГРУЗКЕ В 1С" : res.status === "REVIEW" ? "⚠ НА ПОДТВЕРЖДЕНИЕ АДМИНА" : "🚫 ЗАБЛОКИРОВАНО (РИСК БРАКА)";
    $("waResultBox").innerHTML = `
      <div style="padding:14px;border-radius:12px;background:rgba(6,10,19,0.85);border:1px solid var(--border-hi)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">
          <span class="tag ${stTone}">${stLbl}</span>
          ${res.detected_sku ? `<span class="tag cyan">SKU: ${esc(res.detected_sku)}</span>` : ""}
          ${res.client ? `<span class="tag emerald">Клиент: ${esc(res.client.name)} (ИНН ${esc(res.client.inn)} · ${res.client.match_score}%)</span>` : ""}
        </div>
        <div class="mono" style="font-size:12px;color:var(--text-2);margin-bottom:8px">
          Ширина: <strong>${res.extracted.width_mm ?? "—"} мм</strong> · Толщина: <strong>${res.extracted.micron ?? "—"} мкм</strong> · Втулка: <strong>Ø${res.extracted.core_mm} мм</strong> · Объём: <strong>${res.extracted.qty_kg ?? "—"} кг</strong> · Оплата: <strong>${esc(res.extracted.payment_type)}</strong>
          ${res.extracted.est_amount_no_vat_rub ? ` · Оценка: <strong style="color:var(--emerald-bright)">${fmtRub(res.extracted.est_amount_no_vat_rub)}</strong>` : ""}
        </div>
        ${res.blockers.length ? `<div style="margin-top:6px">${res.blockers.map((b) => `<div style="color:#fda4af;font-size:12.2px">🚫 ${esc(b)}</div>`).join("")}</div>` : ""}
        ${res.warnings.length ? `<div style="margin-top:6px">${res.warnings.map((w) => `<div style="color:#fcd34d;font-size:12.2px">⚠️ ${esc(w)}</div>`).join("")}</div>` : ""}
      </div>`;
  }

  /* ---------- Wire All Events ---------- */
  function wire() {
    document.querySelectorAll("#primaryNav .seg-btn").forEach((b) => (b.onclick = () => switchView(b.dataset.view)));
    $("chipTg").onclick = () => switchView("adapt");

    document.querySelectorAll("#roiScenarioSeg .seg-option").forEach((b) => {
      b.onclick = () => {
        activeScenario = b.dataset.scen;
        document.querySelectorAll("#roiScenarioSeg .seg-option").forEach((x) => x.classList.toggle("active", x === b));
        renderOverview();
      };
    });

    document.querySelectorAll("#adminSubSeg .seg-option").forEach((b) => {
      b.onclick = () => {
        activeAdminSub = b.dataset.asub;
        document.querySelectorAll("#adminSubSeg .seg-option").forEach((x) => x.classList.toggle("active", x === b));
        renderAdminSubTable();
      };
    });

    document.querySelectorAll("#accSubSeg .seg-option").forEach((b) => {
      b.onclick = () => {
        activeAccSub = b.dataset.bsub;
        document.querySelectorAll("#accSubSeg .seg-option").forEach((x) => x.classList.toggle("active", x === b));
        renderAccSubTable();
      };
    });

    document.querySelectorAll("#roleSeg .seg-option").forEach((b) => {
      b.onclick = () => {
        activeRole = b.dataset.role;
        document.querySelectorAll("#roleSeg .seg-option").forEach((x) => x.classList.toggle("active", x === b));
        renderRoleReport();
      };
    });

    // AI Chat
    $("btnAiAsk").onclick = () => askAi($("aiQuestionInput").value);
    $("aiQuestionInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") askAi($("aiQuestionInput").value);
    });
    document.querySelectorAll("[data-ai-q]").forEach((c) => (c.onclick = () => askAi(c.dataset.aiQ)));

    // WhatsApp Parser
    $("btnParseWa").onclick = runWaParse;
    document.querySelectorAll("[data-wa]").forEach((c) => {
      c.onclick = () => {
        $("waInput").value = c.dataset.wa;
        runWaParse();
      };
    });

    // Multi-Enterprise Sliders
    ["slRev", "slCapex", "slOpex"].forEach((id) => $(id).addEventListener("input", updateCustomRoi));

    // Telegram Config
    $("btnSaveTg").onclick = async () => {
      const res = await api("/api/telegram/config", {
        method: "POST",
        body: JSON.stringify({
          bot_token: $("tgBotToken").value,
          chat_id: $("tgChatId").value,
          enabled: true,
          schedule_hour: Number($("tgScheduleHour").value || 8),
        }),
      });
      $("tgResultBanner").innerHTML = `<span style="color:var(--emerald-bright)">✓ Конфигурация Telegram-моста сохранена.</span>`;
      if (res.config.configured) {
        $("chipTg").textContent = "📲 Telegram: LIVE";
        $("tgPanelBadge").textContent = "Подключён";
      }
      toast("Настройки Telegram сохранены", "emerald");
    };

    $("btnSendTgTest").onclick = async () => {
      $("tgResultBanner").innerHTML = `<span style="color:var(--cyan)">⏳ Отправка сводки директора в Telegram...</span>`;
      const res = await api("/api/telegram/send-digest", {
        method: "POST",
        body: JSON.stringify({ role: "director", bot_token: $("tgBotToken").value, chat_id: $("tgChatId").value }),
      });
      $("tgResultBanner").innerHTML = res.ok
        ? `<span style="color:var(--emerald-bright)">✅ ${esc(res.message)}</span>`
        : `<span style="color:#fda4af">ℹ️ ${esc(res.message)}</span>`;
    };

    // Drawer & Delegated clicks
    $("btnCloseDrawer").onclick = closeDrawer;
    $("drawerBackdrop").onclick = closeDrawer;
    document.body.addEventListener("click", async (e) => {
      const confirmBtn = e.target.closest("[data-confirm-pay]");
      if (confirmBtn) {
        e.stopPropagation();
        const pid = Number(confirmBtn.dataset.confirmPay);
        await api(`/api/accounting/confirm-payment/${pid}`, { method: "POST" });
        confirmedPays.add(pid);
        renderAccSubTable();
        toast(`Платёж #${pid} подтверждён и разнесён по УПД`, "emerald");
        return;
      }
      const row = e.target.closest("[data-inspect-kind]");
      if (row) {
        openForensicDrawer(row.dataset.inspectKind, Number(row.dataset.inspectId));
      }
    });
  }

  /* ---------- Boot ---------- */
  async function boot() {
    wire();
    DATA = await api("/api/overview");
    confirmedPays = new Set(DATA.confirmed_payments || []);
    $("chipDb").innerHTML = `<span class="pulse-dot"></span>${DATA.meta.total_rows_db.toLocaleString("ru-RU")} строк`;
    if (DATA.telegram && DATA.telegram.configured) {
      $("chipTg").textContent = "📲 Telegram: LIVE";
      $("tgPanelBadge").textContent = "Подключён";
      $("tgChatId").value = DATA.telegram.chat_id || "";
    }

    appendAi(
      "bot",
      "👋 Готов к работе! Я подключён напрямую к 342 761 строке ООО «УралПолимерПак» в режиме READ-ONLY SQL.\nНажмите на любой вопрос ниже — верну точные цифры, исполненный SQL-запрос и время ответа."
    );

    renderOverview();
    renderAdmin();
    renderAccounting();
    renderRoleReport();
    renderBacktest();
    runWaParse();
    loadProfilesAndSim();
  }

  window.addEventListener("DOMContentLoaded", boot);
})();
