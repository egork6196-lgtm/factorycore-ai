from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from core.adapters import EnterpriseDataAdapter
from core.admin_engine import AdminAutomationEngine
from core.ai_analyst import ZeroHallucinationAIAnalyst
from core.config import EnterpriseProfile
from core.roi_calculator import ROICalculator
from simulator.today_feed import generate_today_and_entities, get_client_detail
from web.telegram_bridge import public_tg_config, save_tg_config, send_telegram_digest

STATIC_DIR = Path(__file__).resolve().parent / "static"
CHARTS_DIR = BASE_DIR / "output" / "charts"
REPORT_PATH = BASE_DIR / "output" / "full_backtest_report.json"
FAILURE_NOTES_PATH = BASE_DIR / "output" / "CORE_FAILURE_NOTES.md"
PROFILE_PATH = BASE_DIR / "profiles" / "ural_polimer_pak.json"
TEMPLATE_PROFILE_PATH = BASE_DIR / "profiles" / "template_custom_plant.json"
DB_PATH = BASE_DIR / "factory_dirty_2026.db"

app = FastAPI(title="FactoryCore AI — Платформа автоматизации производства")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.mount("/css", StaticFiles(directory=STATIC_DIR / "css", check_dir=False), name="css")
app.mount("/js", StaticFiles(directory=STATIC_DIR / "js", check_dir=False), name="js")
app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets", check_dir=False), name="assets")
app.mount("/charts", StaticFiles(directory=CHARTS_DIR), name="charts")

profile = EnterpriseProfile.load(PROFILE_PATH)
adapter = EnterpriseDataAdapter(DB_PATH)
admin_engine = AdminAutomationEngine(profile, adapter, version="v2")
ai_analyst = ZeroHallucinationAIAnalyst(profile, adapter)
clients_cache_df = adapter.load_table("clients")
confirmed_payments: set[int] = set()
approved_blocks: set[int] = set()
_today_cache: Optional[dict[str, Any]] = None
_entities_cache: Optional[dict[str, Any]] = None


def _get_today_and_entities() -> tuple[dict[str, Any], dict[str, Any]]:
    global _today_cache, _entities_cache
    if _today_cache is None or _entities_cache is None:
        _today_cache, _entities_cache = generate_today_and_entities(
            db_path=DB_PATH,
            report_path=REPORT_PATH,
            profile_path=PROFILE_PATH,
        )
    return _today_cache, _entities_cache


def _load_report() -> dict[str, Any]:
    return json.loads(REPORT_PATH.read_text(encoding="utf-8"))


class ParseIntakeReq(BaseModel):
    raw_text: str


class AskAIReq(BaseModel):
    question: str


class ROISimReq(BaseModel):
    annual_revenue_mln: float = 1755.4
    capex_mln: float = 4.8
    opex_mln: float = 1.2


class TelegramSaveReq(BaseModel):
    bot_token: str = ""
    chat_id: str = ""
    enabled: bool = True
    schedule_hour: int = 8


class TelegramDigestReq(BaseModel):
    role: str = "director"
    bot_token: str = ""
    chat_id: str = ""


@app.get("/")
@app.get("/index.html")
async def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/twin")
@app.get("/twin.html")
async def twin_page():
    return FileResponse(STATIC_DIR / "twin.html")


@app.get("/api/overview")
async def api_overview():
    rep = _load_report()
    failure_notes_md = FAILURE_NOTES_PATH.read_text(encoding="utf-8") if FAILURE_NOTES_PATH.exists() else ""
    return {
        "meta": rep["meta"],
        "data_quality": rep["data_quality"],
        "detected_losses_v2_rub": rep["detected_losses_v2_rub"],
        "ground_truth_losses_rub": rep["ground_truth_losses_rub"],
        "ground_truth_total_losses_rub": rep["ground_truth_total_losses_rub"],
        "roi": rep["roi"],
        "monthly_series": rep["monthly_series"],
        "full_v2": rep["full_v2"],
        "ab_dev_v1": rep["ab_dev_v1"],
        "ab_dev_v2": rep["ab_dev_v2"],
        "holdout_v2": rep["holdout_v2"],
        "full_eval_v2": rep["full_eval_v2"],
        "ai_analyst_benchmark_60q": rep["ai_analyst_benchmark_60q"],
        "failure_notes_md": failure_notes_md,
        "confirmed_payments": sorted(list(confirmed_payments)),
        "approved_blocks": sorted(list(approved_blocks)),
        "telegram": public_tg_config(),
    }


@app.get("/api/today")
async def api_today():
    """Оперативный срез «сегодняшнего дня» с относительными датами (day_offset)."""
    today_feed, _ = _get_today_and_entities()
    return today_feed


@app.get("/api/entities")
async def api_entities():
    """Каталог сущностей (484 клиента, заказы, УПД, платежи, претензии, сотрудники, SKU)."""
    _, entities_bundle = _get_today_and_entities()
    return entities_bundle


@app.get("/api/client/{client_id}")
async def api_client_detail(client_id: int):
    """Полная карточка клиента: реквизиты, заказы, УПД, платежи, претензии, переписка, дубли."""
    today_feed, entities_bundle = _get_today_and_entities()
    detail = get_client_detail(client_id, today_feed, entities_bundle, db_path=DB_PATH)
    if detail is None:
        raise HTTPException(404, "Клиент не найден")
    return detail


@app.post("/api/admin/parse-intake")
async def api_parse_intake(req: ParseIntakeReq):
    return admin_engine.parse_single_intake_text(req.raw_text, clients_df=clients_cache_df)


@app.post("/api/accounting/confirm-payment/{pay_id}")
async def api_confirm_payment(pay_id: int):
    confirmed_payments.add(pay_id)
    return {"ok": True, "pay_id": pay_id, "confirmed_count": len(confirmed_payments)}


@app.post("/api/admin/approve-flag/{order_id}")
async def api_approve_flag(order_id: int):
    approved_blocks.add(order_id)
    return {"ok": True, "order_id": order_id}


@app.get("/api/record/{kind}/{record_id}")
async def api_forensic_record(kind: str, record_id: int):
    """Forensic Slide-Over Drawer: вытягивает сырые строки БД + связанные сущности для аудита."""
    if kind == "order":
        rows = adapter.execute_readonly_sql("SELECT * FROM sales_orders WHERE order_id = ?", (record_id,))
        if not rows:
            raise HTTPException(404, "Заказ не найден")
        order = rows[0]
        client = adapter.execute_readonly_sql("SELECT * FROM clients WHERE client_id = ?", (order["client_id"],))
        msgs = adapter.execute_readonly_sql("SELECT * FROM raw_intake_messages WHERE linked_order_id = ?", (record_id,))
        upds = adapter.execute_readonly_sql("SELECT upd_id, upd_code, ship_date, planned_kg, actual_weighed_kg, invoiced_kg, vat_rate, amount_with_vat_rub, paid_rub FROM shipments_upd WHERE order_id = ?", (record_id,))
        return {"kind": "order", "record": order, "client": client[0] if client else None, "intake_messages": msgs, "shipments": upds}

    if kind == "upd":
        rows = adapter.execute_readonly_sql("SELECT * FROM shipments_upd WHERE upd_id = ?", (record_id,))
        if not rows:
            raise HTTPException(404, "УПД не найден")
        upd = rows[0]
        client = adapter.execute_readonly_sql("SELECT * FROM clients WHERE client_id = ?", (upd["client_id"],))
        order = adapter.execute_readonly_sql("SELECT * FROM sales_orders WHERE order_id = ?", (upd["order_id"],))
        pays = adapter.execute_readonly_sql("SELECT * FROM bank_payments WHERE matched_upd_id = ?", (record_id,))
        claims = adapter.execute_readonly_sql("SELECT * FROM claims_and_returns WHERE upd_id = ?", (record_id,))
        return {"kind": "upd", "record": upd, "client": client[0] if client else None, "order": order[0] if order else None, "payments": pays, "claims": claims}

    if kind == "payment":
        rows = adapter.execute_readonly_sql("SELECT * FROM bank_payments WHERE pay_id = ?", (record_id,))
        if not rows:
            raise HTTPException(404, "Платёж не найден")
        pay = rows[0]
        client = adapter.execute_readonly_sql("SELECT * FROM clients WHERE client_id = ?", (pay["client_id"],)) if pay.get("client_id") else []
        return {"kind": "payment", "record": pay, "client": client[0] if client else None}

    raise HTTPException(400, "Неизвестный тип записи")


@app.post("/api/ai/ask")
async def api_ai_ask(req: AskAIReq):
    return ai_analyst.answer(req.question)


@app.get("/api/backtest/notes")
async def api_failure_notes():
    text = FAILURE_NOTES_PATH.read_text(encoding="utf-8") if FAILURE_NOTES_PATH.exists() else ""
    return {"markdown": text}


@app.get("/api/profiles")
async def api_profiles():
    return {
        "active": json.loads(PROFILE_PATH.read_text(encoding="utf-8")),
        "template": json.loads(TEMPLATE_PROFILE_PATH.read_text(encoding="utf-8")),
    }


@app.post("/api/roi/simulate")
async def api_roi_simulate(req: ROISimReq):
    """Пересчитывает ROI ядра для произвольного предприятия с другой выручкой, CAPEX и OPEX."""
    rep = _load_report()
    base_rev = rep["meta"]["revenue_no_vat_rub"]
    target_rev = max(100.0, req.annual_revenue_mln) * 1e6
    scale = target_rev / max(base_rev, 1.0)
    scaled_losses = {k: round(v * scale, 2) for k, v in rep["detected_losses_v2_rub"].items()}

    custom_raw = json.loads(json.dumps(profile.raw))
    custom_raw["roi_model"]["implementation_capex_rub"] = max(0.5, req.capex_mln) * 1e6
    custom_raw["roi_model"]["annual_opex_rub"] = max(0.2, req.opex_mln) * 1e6
    custom_profile = EnterpriseProfile(
        raw=custom_raw,
        enterprise=custom_raw["enterprise"],
        skus=profile.skus,
        admin_rules=custom_raw["admin_rules"],
        accounting_rules=custom_raw["accounting_rules"],
        executive_rules=custom_raw["executive_rules"],
        roi_model=custom_raw["roi_model"],
    )
    return ROICalculator(custom_profile).compute(target_rev, scaled_losses)


@app.get("/api/telegram/config")
async def api_tg_get():
    return public_tg_config()


@app.post("/api/telegram/config")
async def api_tg_save(req: TelegramSaveReq):
    save_tg_config(req.bot_token, req.chat_id, req.enabled, req.schedule_hour)
    return {"ok": True, "config": public_tg_config()}


@app.post("/api/telegram/send-digest")
async def api_tg_digest(req: TelegramDigestReq):
    rep = _load_report()
    scen = rep["roi"]["scenarios"]["realistic"]
    adm = rep["full_v2"]["admin"]
    acc = rep["full_v2"]["accounting"]
    exe = rep["full_v2"]["executive"]

    role_templates = {
        "director": (
            "Сводка Генерального директора",
            f"📊 <b>Выручка (2026):</b> {rep['meta']['revenue_no_vat_rub']/1e6:,.1f} млн ₽ (без НДС)\n"
            f"⚠️ <b>Выявлено потерь (ядро v2):</b> {rep['roi']['total_addressable_ops_loss_rub']/1e6:,.1f} млн ₽\n"
            f"💰 <b>Реалистичный возврат/год:</b> +{scen['annual_run_rate_rub']/1e6:,.2f} млн ₽ (Payback {scen['payback_months']} мес)\n"
            f"🚨 <b>Топ-риски:</b> ПДЗ ({acc['overlimit_cnt']} отгрузок), демпинг ADM-4 ({adm['price_leak_cnt']} зак.), перевес УПД ({acc['weight_underbill_rub']/1e6:,.2f} млн ₽), бригада БР-3 (брак {exe['brigade_summary']['BR-3']['avg_scrap_pct']}%).",
        ),
        "accountant": (
            "Отчёт Главного бухгалтера",
            f"⚖️ <b>Недовыставленный перевес УПД:</b> {acc['weight_underbill_cnt']} отгрузок на {acc['weight_underbill_rub']/1e6:,.2f} млн ₽\n"
            f"🧾 <b>Ошибки НДС 22%/УПД:</b> {acc['vat_doc_errors_cnt']} документов\n"
            f"🏦 <b>Авторазноска выписок:</b> сматчено {acc['auto_matched_cnt']}/{acc['unmatched_total']} платежей (вкл. 3-х лиц)\n"
            f"💳 <b>Отгрузки сверх лимита:</b> {acc['overlimit_cnt']} | Пропавшие УКД: {acc['missing_ukd_cnt']} (переплата НДС {acc['missing_ukd_vat_rub']/1e6:,.2f} млн ₽).",
        ),
        "sales": (
            "Отчёт Руководителя отдела продаж (РОП)",
            f"📉 <b>Утечка маржи (>5.5% скидки):</b> {adm['price_leak_cnt']} заказов (антилидер: ADM-4 Кузнецова)\n"
            f"📋 <b>Ошибки спецификаций:</b> {adm['bad_spec_cnt']} | <b>Дубли заявок:</b> {adm['dup_order_cnt']}\n"
            f"⏱️ <b>SLA >4ч:</b> потеряно {adm['sla_lost_leads_cnt']} лидов, просрочено {adm['sla_late_orders_cnt']} заказов\n"
            f"🧹 <b>Дублей карточек в 1С:</b> {adm['dup_clients_found']} шт.",
        ),
        "production": (
            "Отчёт Начальника производства",
            f"♻️ <b>Аномалия брака:</b> BR-3 (Громов) — {exe['brigade_summary']['BR-3']['avg_scrap_pct']}% при норме цеха 3.4%\n"
            f"🌙 <b>Ночной дисбаланс:</b> День {exe['day_avg_kgh']} vs Ночь {exe['night_avg_kgh']} кг/ч (-{exe['night_productivity_drop_pct']}%)\n"
            f"⚡ <b>Подозрительные ночные смены (кВт·ч/кг >0.72):</b> {exe['offbook_suspect_count']} смен\n"
            f"⚖️ <b>Перевес Giveaway (рулоны/метры):</b> {exe['giveaway_kg']:,.0f} кг (~{exe['giveaway_est_rub']/1e6:,.2f} млн ₽).",
        ),
        "warehouse": (
            "Отчёт Начальника склада",
            f"📦 <b>Проанализировано рулонов:</b> {exe['rolls_analyzed']:,} шт.\n"
            f"🏷️ <b>Скан-проблемы QR:</b> {exe['warehouse_double_qr_rolls']} двойных сканов, {exe['warehouse_missing_qr_rolls']} пропусков QR\n"
            f"⚖️ <b>Ручной ввод веса (без автовесов):</b> {exe['manual_weight_rolls']} рул. | Тяжёлые/сырые втулки: {exe['heavy_wet_cores_rolls']} рул.\n"
            f"🧹 <b>Индекс чистоты данных (DQ):</b> {rep['data_quality']['dq_health_score_pct']}%.",
        ),
    }
    title, body = role_templates.get(req.role, role_templates["director"])
    ok, msg = await send_telegram_digest(title, body, bot_token=req.bot_token, chat_id=req.chat_id)
    return {"ok": ok, "message": msg, "preview_title": title, "preview_body": body}
