"""
Собирает 100% автономную статическую версию FactoryCore v3 в папку `docs/`
для публикации на GitHub Pages:
- рекурсивно копирует `web/static/` (`index.html`, `css/`, `js/`, `js/components/`, `js/screens/`)
  в корень `docs/` (а также в `docs/static/` для полной совместимости путей);
- генерирует `docs/data/today.json` и `docs/data/entities.json` через `simulator/today_feed.py`;
- сохраняет `overview.json` (включая `failure_notes_md`), `profiles.json`, `clients_slim.json`,
  `forensic_records.json`, `ai_knowledge.json` и `charts/`.
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from core.adapters import EnterpriseDataAdapter
from core.ai_analyst import ZeroHallucinationAIAnalyst
from core.config import EnterpriseProfile
from simulator.today_feed import write_today_and_entities

DOCS_DIR = BASE_DIR / "docs"
DATA_DIR = DOCS_DIR / "data"
WEB_STATIC_DIR = BASE_DIR / "web" / "static"
DB_PATH = BASE_DIR / "factory_dirty_2026.db"
REPORT_PATH = BASE_DIR / "output" / "full_backtest_report.json"
FAILURE_NOTES_PATH = BASE_DIR / "output" / "CORE_FAILURE_NOTES.md"
PROFILE_PATH = BASE_DIR / "profiles" / "ural_polimer_pak.json"
TEMPLATE_PATH = BASE_DIR / "profiles" / "template_custom_plant.json"


def _copy_web_static() -> None:
    """Рекурсивно копирует web/static/ в docs/ (и зеркалирует ассеты в docs/static/)."""
    # 1. HTML entrypoints (index.html, twin.html) -> docs/*.html with static mode meta
    for html_name in ("index.html", "twin.html"):
        html_src = WEB_STATIC_DIR / html_name
        if html_src.exists():
            html = html_src.read_text(encoding="utf-8")
            if 'name="fc-mode"' not in html and "name='fc-mode'" not in html:
                meta_tag = '  <meta name="fc-mode" content="static" />\n'
                html, n_sub = re.subn(
                    r"(<head\b[^>]*>\r?\n?)",
                    lambda m: m.group(1) + meta_tag,
                    html,
                    count=1,
                    flags=re.IGNORECASE,
                )
                if n_sub == 0 and "</head>" in html:
                    html = html.replace("</head>", f"{meta_tag}</head>", 1)
            (DOCS_DIR / html_name).write_text(html, encoding="utf-8")
            (DOCS_DIR / "static" / html_name).write_text(html, encoding="utf-8")

    # 2. Recursively copy subdirectories (css/, js/, assets/, etc.) into docs/ (and lightweight code into docs/static/)
    for item in WEB_STATIC_DIR.iterdir():
        if item.name in ("index.html", "twin.html"):
            continue
        if item.is_dir():
            shutil.copytree(item, DOCS_DIR / item.name, dirs_exist_ok=True)
            if item.name != "assets":
                shutil.copytree(item, DOCS_DIR / "static" / item.name, dirs_exist_ok=True)
        elif item.is_file():
            shutil.copy2(item, DOCS_DIR / item.name)
            shutil.copy2(item, DOCS_DIR / "static" / item.name)


def build_static() -> None:
    if DOCS_DIR.exists():
        shutil.rmtree(DOCS_DIR)
    (DOCS_DIR / "static").mkdir(parents=True, exist_ok=True)
    (DOCS_DIR / "charts").mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # .nojekyll so GitHub Pages serves static assets verbatim
    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")

    # Copy web static files (recursive css/, js/, components/, screens/) & charts
    _copy_web_static()
    for p in (BASE_DIR / "output" / "charts").glob("*.png"):
        shutil.copy2(p, DOCS_DIR / "charts" / p.name)

    rep = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    failure_notes_md = FAILURE_NOTES_PATH.read_text(encoding="utf-8") if FAILURE_NOTES_PATH.exists() else ""
    profile = EnterpriseProfile.load(PROFILE_PATH)
    adapter = EnterpriseDataAdapter(DB_PATH)
    ai = ZeroHallucinationAIAnalyst(profile, adapter)

    # 1. overview.json (same shape as /api/overview, includes failure_notes_md for #/demo)
    dq_slim = dict(rep["data_quality"])
    dq_slim["unclosed_shift_ids"] = dq_slim.get("unclosed_shift_ids", [])[:15]
    overview = {
        "meta": rep["meta"],
        "data_quality": dq_slim,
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
        "confirmed_payments": [],
        "approved_blocks": [],
        "telegram": {"configured": False, "token_masked": "", "chat_id": "", "enabled": False, "schedule_hour": 8},
    }
    (DATA_DIR / "overview.json").write_text(
        json.dumps(overview, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 2. profiles.json
    profiles_bundle = {
        "active": json.loads(PROFILE_PATH.read_text(encoding="utf-8")),
        "template": json.loads(TEMPLATE_PATH.read_text(encoding="utf-8")),
    }
    (DATA_DIR / "profiles.json").write_text(
        json.dumps(profiles_bundle, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 3. clients_slim.json (canonical clients for live WhatsApp parser in browser)
    clients_rows = adapter.execute_readonly_sql(
        "SELECT client_id, name, inn, tax_regime, credit_limit_rub FROM clients ORDER BY client_id"
    )
    (DATA_DIR / "clients_slim.json").write_text(
        json.dumps(clients_rows, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 4. forensic_records.json (ALL clickable orders, UPDs & payments rendered in Admin + Accounting tables!)
    adm = rep["full_v2"]["admin"]
    acc = rep["full_v2"]["accounting"]
    order_ids = sorted(
        {int(x["order_id"]) for x in adm["sample_price_leaks"]}
        | {int(x["order_id"]) for x in adm["sample_bad_specs"]}
        | {int(x["order_id"]) for x in adm["sample_dup_orders"]}
    )
    upd_ids = sorted(
        {int(x["upd_id"]) for x in acc["sample_weight_underbill"]}
        | {int(x["upd_id"]) for x in acc["sample_vat_errors"]}
        | {int(x["upd_id"]) for x in acc["sample_overlimit"]}
        | {int(x["upd_id"]) for x in acc["sample_cash_leaks"]}
    )
    pay_ids = sorted({int(x["pay_id"]) for x in acc["sample_auto_matched"]})

    forensic: dict[str, dict[str, Any]] = {"order": {}, "upd": {}, "payment": {}}
    for oid in order_ids:
        rec = adapter.execute_readonly_sql("SELECT * FROM sales_orders WHERE order_id = ?", (oid,))[0]
        cl = adapter.execute_readonly_sql("SELECT * FROM clients WHERE client_id = ?", (rec["client_id"],))
        msgs = adapter.execute_readonly_sql("SELECT * FROM raw_intake_messages WHERE linked_order_id = ?", (oid,))
        upds = adapter.execute_readonly_sql(
            "SELECT upd_id, upd_code, ship_date, planned_kg, actual_weighed_kg, invoiced_kg, vat_rate, amount_with_vat_rub, paid_rub FROM shipments_upd WHERE order_id = ?",
            (oid,),
        )
        forensic["order"][str(oid)] = {
            "kind": "order", "record": rec, "client": cl[0] if cl else None, "intake_messages": msgs, "shipments": upds
        }

    for uid in upd_ids:
        rec = adapter.execute_readonly_sql("SELECT * FROM shipments_upd WHERE upd_id = ?", (uid,))[0]
        cl = adapter.execute_readonly_sql("SELECT * FROM clients WHERE client_id = ?", (rec["client_id"],))
        ord_r = adapter.execute_readonly_sql("SELECT * FROM sales_orders WHERE order_id = ?", (rec["order_id"],))
        pays = adapter.execute_readonly_sql("SELECT * FROM bank_payments WHERE matched_upd_id = ?", (uid,))
        claims = adapter.execute_readonly_sql("SELECT * FROM claims_and_returns WHERE upd_id = ?", (uid,))
        forensic["upd"][str(uid)] = {
            "kind": "upd", "record": rec, "client": cl[0] if cl else None,
            "order": ord_r[0] if ord_r else None, "payments": pays, "claims": claims,
        }

    for pid in pay_ids:
        rec = adapter.execute_readonly_sql("SELECT * FROM bank_payments WHERE pay_id = ?", (pid,))[0]
        cl = adapter.execute_readonly_sql("SELECT * FROM clients WHERE client_id = ?", (rec["client_id"],)) if rec.get("client_id") else []
        forensic["payment"][str(pid)] = {"kind": "payment", "record": rec, "client": cl[0] if cl else None}

    (DATA_DIR / "forensic_records.json").write_text(
        json.dumps(forensic, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 5. ai_knowledge.json (pre-verified real SQL answers for ALL 14 intents × full year + all 12 months!)
    intent_prompts = {
        "revenue": "выручка",
        "weight_underbilling": "перевес",
        "bad_debt": "дебиторка",
        "vat_errors": "ндс",
        "bank_payments": "платежи",
        "admin_dumping": "демпинг",
        "brigade_scrap": "бригада",
        "night_anomalies": "ночные смены",
        "warehouse_rolls": "склад qr",
        "claims_ukd": "рекламации укд",
        "cash_leakage": "наличные",
        "data_quality_clients": "дубли контрагентов",
        "sla_intake": "sla лиды",
        "executive_summary": "общая сводка",
    }
    months_ru = [
        (0, ""), (1, "в январе"), (2, "в феврале"), (3, "в марте"), (4, "в апреле"),
        (5, "в мае"), (6, "в июне"), (7, "в июле"), (8, "в августе"),
        (9, "в сентябре"), (10, "в октябре"), (11, "в ноябре"), (12, "в декабре"),
    ]
    ai_kb: dict[str, dict[str, Any]] = {}
    for intent, seed_q in intent_prompts.items():
        ai_kb[intent] = {}
        for m_num, m_txt in months_ru:
            q = f"{seed_q} {m_txt}".strip()
            ai_kb[intent][str(m_num)] = ai.answer(q)

    (DATA_DIR / "ai_knowledge.json").write_text(
        json.dumps(ai_kb, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 6. today.json & entities.json (FactoryCore v3 live day + linked entities catalog)
    today_path, entities_path, today_data, entities_data = write_today_and_entities(DATA_DIR)

    total_kb = sum(f.stat().st_size for f in DOCS_DIR.rglob("*") if f.is_file()) / 1024.0
    print(f"STATIC GITHUB PAGES SITE BUILT: {DOCS_DIR} ({total_kb:.1f} KB total)")
    print(f"  today.json:    {today_path.stat().st_size / 1024:.1f} KB ({len(today_data['orders_pipeline'])} pipeline orders, {len(today_data['decisions'])} decisions)")
    print(f"  entities.json: {entities_path.stat().st_size / 1024:.1f} KB ({len(entities_data['clients'])} clients, {len(entities_data['orders'])} orders, {len(entities_data['upds'])} UPDs, {len(entities_data['payments'])} payments, {len(entities_data['claims'])} claims)")
    print(f"  Forensic records bundled: {len(order_ids)} orders, {len(upd_ids)} UPDs, {len(pay_ids)} payments")
    print(f"  Pre-verified SQL AI answers: {len(intent_prompts) * len(months_ru)} combinations")


if __name__ == "__main__":
    build_static()
