"""
Генератор оперативных данных «сегодняшнего дня» и каталога сущностей FactoryCore v3.

Создаёт детерминированный (seed=20261229) срез живого рабочего дня ООО «УралПолимерПак»
поверх реальных клиентов, SKU, сотрудников, заказов, УПД и платежей из `factory_dirty_2026.db`
и `output/full_backtest_report.json`.

Все даты «сегодняшнего дня» и 60-дневных рядов хранятся относительно (`day_offset`: 0 = сегодня,
-1 = вчера, ..., -59) + `time` ("09:02"), чтобы на GitHub Pages «сегодня» всегда совпадало
с текущей датой браузера.
"""

from __future__ import annotations

import json
import math
import random
import re
import sqlite3
import sys
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from typing import Any, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from core.adapters import EnterpriseDataAdapter
from core.admin_engine import AdminAutomationEngine
from core.config import EnterpriseProfile

DB_PATH = BASE_DIR / "factory_dirty_2026.db"
REPORT_PATH = BASE_DIR / "output" / "full_backtest_report.json"
PROFILE_PATH = BASE_DIR / "profiles" / "ural_polimer_pak.json"

SEED = 20261229
AS_OF_TIME = "09:14"

ADMIN_DIR = {
    "ADM-1": "Соколова Е.",
    "ADM-2": "Морозова А.",
    "ADM-3": "Волкова Н.",
    "ADM-4": "Кузнецова И.",
}

ACCOUNTANT_DIR = {
    "ACC-1": "Белова О.",
    "ACC-2": "Орлова Т.",
    "ACC-3": "Захарова М.",
}

BRIGADE_DIR = {
    "BR-1": ("Мастер Алексеев", "Бригада 1 (Алексеев)"),
    "BR-2": ("Мастер Дмитриев", "Бригада 2 (Дмитриев)"),
    "BR-3": ("Мастер Громов", "Бригада 3 (Громов)"),
    "BR-4": ("Мастер Егоров", "Бригада 4 (Егоров)"),
}

SKU_SHORT_NAMES = {
    "STR-500-23": "Стрейч-плёнка ПВД 500 мм",
    "SHR-1200-80": "Термоусадка ПВД 1200 мм",
    "LDPE-1500-100": "Рукав ПВД 1500 мм",
    "HDPE-800-18": "Плёнка ПНД фасовочная 800 мм",
    "TECH-1500-120": "Техплёнка вторичная 1500 мм",
    "FLEX-600-50": "Плёнка с флексопечатью 6 цв.",
}

STAGE_META = [
    ("new", "Новые"),
    ("awaiting_payment", "Ждут оплаты"),
    ("in_production", "В производстве"),
    ("warehouse", "На складе, готовы"),
    ("shipped_today", "Отгружены сегодня"),
]

PRIMARY_MACHINES = [
    ("EXT-01", "Экструдер Cast-1 (Стрейч 1500 мм)", "extruder", "STR-500-23", 5.2),
    ("EXT-02", "Экструдер ABA-2 (Термоусадка 1800 мм)", "extruder", "SHR-1200-80", 3.9),
    ("EXT-03", "Экструдер ПВД-3 (Рукав 1500 мм)", "extruder", "LDPE-1500-100", 3.1),
    ("EXT-04", "Экструдер ПВД-4 (Техплёнка 1500 мм)", "extruder", "TECH-1500-120", 3.4),
    ("EXT-05", "Экструдер ПНД-5 (Фасовка 800 мм)", "extruder", "HDPE-800-18", 1.8),
    ("FLEX-01", "Флексомашина CI-6 (6 цв.)", "flexo", "FLEX-600-50", 2.9),
]


def _humanize_dup_reason(reason: str) -> str:
    if not reason:
        return ""
    if reason.startswith("exact_inn="):
        inn = reason.split("=", 1)[1]
        return f"Совпадает ИНН {inn}"
    if reason.startswith("inn_1digit_typo"):
        return "Опечатка в одной цифре ИНН, название совпадает"
    if reason.startswith("null_inn+norm_name"):
        return "Не указан ИНН, совпадает название контрагента"
    return "Высокое совпадение реквизитов контрагента"


def _humanize_bad_spec_error(code: str) -> str:
    if code == "invalid_or_missing_width":
        return "Не указана или некорректна ширина плёнки"
    if code == "invalid_or_missing_micron":
        return "Не указана или некорректна толщина (мкм)"
    if code.startswith("invalid_core_"):
        mm = code.replace("invalid_core_", "").replace("mm", "")
        return f"Неподходящая втулка {mm} мм для выбранного типа плёнки"
    if code.startswith("nonstandard_sku_width_"):
        mm = code.replace("nonstandard_sku_width_", "").replace("mm", "")
        return f"Нестандартная ширина {mm} мм для этого артикула"
    if "corona" in code:
        return "Не указана обязательная коронация для флексопечати"
    return "Ошибка технологической спецификации"


def _humanize_vat_reason(code: str) -> str:
    if code == "vat_20pct_vs_expected_22pct":
        return "Применена устаревшая ставка НДС 20 % вместо 22 %"
    if code == "vat_22pct_vs_expected_0pct":
        return "Начислен НДС 22 % для экспортной отгрузки (ставка 0 %)"
    m = re.match(r"doc_reissued_delay_(\d+)d", code)
    if m:
        return f"Документ перевыставлен с задержкой {m.group(1)} дн."
    return "Расхождение в реквизитах или ставке НДС"


def _humanize_pay_match_method(method: str, payer_name: str) -> tuple[int, str, bool]:
    if method == "typo_order_code+amount":
        return (98, "Опечатка в номере счёта в назначении платежа, сумма совпала точно", False)
    if method == "client_inn+amount_window":
        return (96, "Совпали ИНН плательщика и точная сумма УПД без номера счёта", False)
    if method == "3rd_party_payer+amount_window":
        return (88, f"Платит третье лицо — {payer_name}, связан с клиентом", True)
    return (92, "Сопоставлен по реквизитам клиента и сумме отгрузки", False)


def _format_spec_short(width_mm: Optional[int], micron: Optional[int], core_mm: Optional[int]) -> str:
    parts = []
    if width_mm:
        parts.append(f"{int(width_mm)} мм")
    if micron:
        parts.append(f"{int(micron)} мкм")
    if core_mm:
        parts.append(f"втулка {int(core_mm)}")
    return " · ".join(parts) if parts else "Требует уточнения"


def _make_stepper(
    stage: str,
    created_day_offset: int,
    created_time: str,
    admin_name: str,
    acc_name: str,
    brigade_label: str,
    has_block: bool = False,
) -> list[dict[str, Any]]:
    stage_idx = {
        "new": 0,
        "awaiting_payment": 1,
        "in_production": 2,
        "warehouse": 3,
        "shipped_today": 4,
    }[stage]

    step_defs = [
        ("intake", "Заявка", admin_name),
        ("payment", "Оплата", acc_name),
        ("production", "Производство", brigade_label),
        ("warehouse", "Склад", "Участок отгрузки"),
        ("shipment", "Отгрузка", "Логистика"),
    ]
    out = []
    for i, (key, label, owner) in enumerate(step_defs):
        if stage == "shipped_today":
            st = "done"
            d_off = min(0, created_day_offset + i * 2) if i < 4 else 0
            t_str = created_time if i == 0 else ("08:55" if i == 4 else "14:20")
        elif i < stage_idx:
            st = "done"
            d_off = min(0, created_day_offset + i)
            t_str = created_time if i == 0 else "12:30"
        elif i == stage_idx:
            st = "issue" if has_block else "current"
            d_off = 0 if stage == "new" else min(0, created_day_offset + i)
            t_str = created_time if i == 0 else AS_OF_TIME
        else:
            st = "pending"
            d_off = None
            t_str = None
        out.append({
            "key": key,
            "label": label,
            "state": st,
            "day_offset": d_off,
            "time": t_str,
            "owner": owner,
        })
    return out


def _make_history_stepper_done(order_date: str, ship_date: Optional[str], admin_name: str, acc_name: str) -> list[dict[str, Any]]:
    return [
        {"key": "intake", "label": "Заявка", "state": "done", "date_iso": order_date, "day_offset": None, "time": "10:15", "owner": admin_name},
        {"key": "payment", "label": "Оплата", "state": "done", "date_iso": order_date, "day_offset": None, "time": "15:40", "owner": acc_name},
        {"key": "production", "label": "Производство", "state": "done", "date_iso": ship_date or order_date, "day_offset": None, "time": "08:00", "owner": "Цех экструзии"},
        {"key": "warehouse", "label": "Склад", "state": "done", "date_iso": ship_date or order_date, "day_offset": None, "time": "14:10", "owner": "Участок отгрузки"},
        {"key": "shipment", "label": "Отгрузка", "state": "done", "date_iso": ship_date or order_date, "day_offset": None, "time": "16:30", "owner": "Логистика"},
    ]


def _load_db_context(
    db_path: Path = DB_PATH,
    report_path: Path = REPORT_PATH,
    profile_path: Path = PROFILE_PATH,
) -> dict[str, Any]:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    profile = EnterpriseProfile.load(profile_path)
    profile_raw = json.loads(profile_path.read_text(encoding="utf-8"))
    report = json.loads(report_path.read_text(encoding="utf-8"))
    adapter = EnterpriseDataAdapter(db_path)
    admin_engine = AdminAutomationEngine(profile, adapter, version="v2")

    clients_rows = [dict(r) for r in cur.execute("SELECT * FROM clients ORDER BY client_id").fetchall()]
    clients_by_id = {int(c["client_id"]): c for c in clients_rows}

    # Exact duplicate client detection from core v2 engine
    clients_df = adapter.load_table("clients")
    dup_res = admin_engine.detect_duplicate_clients(clients_df)
    dup_map: dict[int, int] = dup_res["dup_to_canonical"]
    dup_reasons: dict[int, str] = {int(d["dup_id"]): _humanize_dup_reason(d["reason"]) for d in dup_res["details"]}
    aliases_by_canonical: dict[int, list[str]] = defaultdict(list)
    for dup_id, can_id in dup_map.items():
        if dup_id in clients_by_id:
            aliases_by_canonical[can_id].append(clients_by_id[dup_id]["name"])

    # Per-client aggregated statistics from DB
    order_stats: dict[int, dict[str, Any]] = {}
    for r in cur.execute(
        """
        SELECT client_id,
               COUNT(*) AS orders_cnt,
               SUM(planned_kg * unit_price_rub_kg) AS rev_orders_rub,
               MAX(order_date) AS last_order_date,
               AVG(CASE WHEN list_price_rub_kg > 0 THEN (1.0 - unit_price_rub_kg / list_price_rub_kg) * 100.0 ELSE 0 END) AS avg_disc_pct
        FROM sales_orders
        GROUP BY client_id
        """
    ).fetchall():
        order_stats[int(r["client_id"])] = dict(r)

    # Primary admin per client (most frequent admin_id)
    primary_admin: dict[int, str] = {}
    for r in cur.execute(
        """
        SELECT client_id, admin_id, COUNT(*) AS cnt
        FROM sales_orders
        GROUP BY client_id, admin_id
        ORDER BY client_id, cnt DESC
        """
    ).fetchall():
        cid = int(r["client_id"])
        if cid not in primary_admin:
            primary_admin[cid] = r["admin_id"]

    # Monthly revenue per client (from shipments_upd, 12 months)
    monthly_rev: dict[int, list[int]] = defaultdict(lambda: [0] * 12)
    annual_rev: dict[int, float] = defaultdict(float)
    avg_pay_days_map: dict[int, float] = {}
    for r in cur.execute(
        """
        SELECT client_id,
               CAST(substr(ship_date, 6, 2) AS INTEGER) AS m,
               SUM(amount_no_vat_rub) AS rev
        FROM shipments_upd
        GROUP BY client_id, m
        """
    ).fetchall():
        cid = int(r["client_id"])
        m = int(r["m"])
        if 1 <= m <= 12:
            val = float(r["rev"] or 0.0)
            monthly_rev[cid][m - 1] = int(round(val))
            annual_rev[cid] += val

    for r in cur.execute(
        """
        SELECT client_id,
               AVG(julianday(paid_date) - julianday(ship_date)) AS avg_days
        FROM shipments_upd
        WHERE paid_date IS NOT NULL AND paid_date != ''
        GROUP BY client_id
        """
    ).fetchall():
        avg_pay_days_map[int(r["client_id"])] = round(max(0.0, float(r["avg_days"] or 0.0)), 1)

    # Annual DB sums for year period
    pay_ann = cur.execute("SELECT COUNT(*), SUM(amount_rub) FROM bank_payments").fetchone()
    ship_ann = cur.execute(
        "SELECT COUNT(*), SUM(actual_weighed_kg)/1000.0, SUM(amount_no_vat_rub), SUM(amount_with_vat_rub) FROM shipments_upd"
    ).fetchone()
    ord_ann = cur.execute(
        "SELECT COUNT(*), SUM(planned_kg)/1000.0, SUM(planned_kg * unit_price_rub_kg) FROM sales_orders"
    ).fetchone()
    shift_ann = cur.execute(
        """
        SELECT SUM(planned_kg)/1000.0, SUM(good_output_kg)/1000.0, SUM(reported_scrap_kg)/1000.0
        FROM production_shifts
        WHERE duration_hours IS NOT NULL AND duration_hours <= 14 AND machine_type IN ('extruder', 'flexo')
        """
    ).fetchone()
    dt_ann = cur.execute(
        """
        SELECT SUM(duration_min)/60.0
        FROM downtimes_log
        WHERE machine_code IN ('EXT-01', 'EXT-02', 'EXT-03', 'EXT-04', 'EXT-05', 'FLEX-01')
        """
    ).fetchone()

    return {
        "conn": conn,
        "cur": cur,
        "profile": profile,
        "profile_raw": profile_raw,
        "report": report,
        "clients_rows": clients_rows,
        "clients_by_id": clients_by_id,
        "dup_map": dup_map,
        "dup_reasons": dup_reasons,
        "aliases_by_canonical": aliases_by_canonical,
        "order_stats": order_stats,
        "primary_admin": primary_admin,
        "monthly_rev": monthly_rev,
        "annual_rev": annual_rev,
        "avg_pay_days_map": avg_pay_days_map,
        "annual_totals": {
            "cash_count": int(pay_ann[0]),
            "cash_rub": round(float(pay_ann[1] or 0.0), 2),
            "ship_count": int(ship_ann[0]),
            "ship_tons": round(float(ship_ann[1] or 0.0), 1),
            "ship_no_vat_rub": round(float(ship_ann[2] or 0.0), 2),
            "ship_with_vat_rub": round(float(ship_ann[3] or 0.0), 2),
            "orders_count": int(ord_ann[0]),
            "orders_tons": round(float(ord_ann[1] or 0.0), 1),
            "orders_rub": round(float(ord_ann[2] or 0.0), 2),
            "prod_plan_tons": round(float(shift_ann[0] or 0.0), 1),
            "prod_output_tons": round(float(shift_ann[1] or 0.0), 1),
            "prod_scrap_tons": round(float(shift_ann[2] or 0.0), 1),
            "prod_downtime_hours": round(float(dt_ann[0] or 0.0), 1),
        },
    }


def generate_today_and_entities(
    seed: int = SEED,
    db_path: Path = DB_PATH,
    report_path: Path = REPORT_PATH,
    profile_path: Path = PROFILE_PATH,
) -> tuple[dict[str, Any], dict[str, Any]]:
    rng = random.Random(seed)
    ctx = _load_db_context(db_path, report_path, profile_path)
    conn: sqlite3.Connection = ctx["conn"]
    cur: sqlite3.Cursor = ctx["cur"]
    clients_by_id: dict[int, dict[str, Any]] = ctx["clients_by_id"]
    report: dict[str, Any] = ctx["report"]
    profile_raw: dict[str, Any] = ctx["profile_raw"]
    sku_map = {s["sku_code"]: s for s in profile_raw["skus"]}

    # Helper to pick reliable canonical client IDs
    canonical_ids = [int(c["client_id"]) for c in ctx["clients_rows"] if int(c["client_id"]) <= 400]
    active_canonical_ids = sorted(
        [cid for cid in canonical_ids if ctx["order_stats"].get(cid, {}).get("orders_cnt", 0) >= 6],
        key=lambda cid: (-ctx["annual_rev"].get(cid, 0.0), cid),
    )

    def _client_name(cid: int) -> str:
        return clients_by_id[cid]["name"]

    def _client_admin(cid: int) -> str:
        return ctx["primary_admin"].get(cid, "ADM-1")

    def _similar_orders_for_client(cid: int, limit: int = 3) -> list[dict[str, Any]]:
        rows = cur.execute(
            """
            SELECT order_id, order_code, order_date, sku_code, width_mm, micron, planned_kg,
                   ROUND(planned_kg * unit_price_rub_kg, 2) AS amount_rub
            FROM sales_orders
            WHERE client_id = ?
            ORDER BY order_date DESC, order_id DESC
            LIMIT ?
            """,
            (cid, limit),
        ).fetchall()
        out = []
        for r in rows:
            out.append({
                "order_id": int(r["order_id"]),
                "order_code": r["order_code"],
                "date_iso": r["order_date"],
                "sku_code": r["sku_code"],
                "sku_name": SKU_SHORT_NAMES.get(r["sku_code"], r["sku_code"]),
                "width_mm": int(r["width_mm"] or 0),
                "micron": int(r["micron"] or 0),
                "qty_kg": round(float(r["planned_kg"]), 1),
                "amount_rub": round(float(r["amount_rub"]), 2),
            })
        return out

    # =========================================================================
    # 1. DEBTORS SNAPSHOT (~42 real clients, mathematically exact buckets)
    # =========================================================================
    # Pull top unpaid clients from DB to seed realistic debtor roster
    unpaid_db_rows = cur.execute(
        """
        SELECT c.client_id,
               SUM(u.amount_with_vat_rub - u.paid_rub) AS raw_debt,
               COUNT(*) AS unpaid_cnt
        FROM shipments_upd u
        JOIN clients c ON c.client_id = u.client_id
        WHERE u.amount_with_vat_rub - u.paid_rub > 1 AND u.written_off_bad_debt = 0 AND c.client_id <= 400
        GROUP BY c.client_id
        ORDER BY raw_debt DESC
        LIMIT 55
        """
    ).fetchall()

    # Ensure key named clients are in debtor list:
    # 44: ООО «СибСнаб-Урал» (Decision #1 debtor, overdue 34d)
    # 162: ГК «УралЛогистик-Челябинск» (Decision #6 bad debt writeoff)
    # 47: ООО «МегаПак-Урал»
    priority_debtor_ids = [44, 162, 47]
    debtor_cids: list[int] = list(priority_debtor_ids)
    for r in unpaid_db_rows:
        cid = int(r["client_id"])
        if cid not in debtor_cids and clients_by_id[cid]["credit_limit_rub"] > 0:
            debtor_cids.append(cid)
        if len(debtor_cids) >= 42:
            break

    # Pre-fetch last DB payment for these clients
    last_pay_db: dict[int, tuple[float, str]] = {}
    for cid in debtor_cids:
        lp = cur.execute(
            "SELECT amount_rub, pay_date FROM bank_payments WHERE client_id = ? ORDER BY pay_date DESC, pay_id DESC LIMIT 1",
            (cid,),
        ).fetchone()
        if lp:
            last_pay_db[cid] = (round(float(lp["amount_rub"]), 2), str(lp["pay_date"]))
        else:
            last_pay_db[cid] = (245000.0, "2026-11-18")

    # Build 42 debtor items with realistic scale (~74M total debt, ~38.2M overdue)
    debtor_items: list[dict[str, Any]] = []
    for idx, cid in enumerate(debtor_cids):
        c = clients_by_id[cid]
        limit_rub = float(c["credit_limit_rub"] or 0.0)
        mgr_id = _client_admin(cid)

        if cid == 44:
            # ООО «СибСнаб-Урал» — exact match for Decision DEC-01 (34 days overdue, limit 350k)
            current_rub = 1184200.0
            d1_30_rub = 1320800.0
            d31_60_rub = 1586400.0
            d60_plus_rub = 0.0
            max_ov_days = 34
            lp_offset = 0  # paid 503 720 today at 09:02!
            lp_amt = 503720.0
            unpaid_cnt = 6
        elif cid == 162:
            # ГК «УралЛогистик-Челябинск» — exact match for Decision DEC-06 (bad debt UPD-26-00678)
            current_rub = 0.0
            d1_30_rub = 0.0
            d31_60_rub = 412500.0
            d60_plus_rub = 1894731.0  # includes 538 731 bad-debt UPD-26-00678
            max_ov_days = 229
            lp_offset = -54
            lp_amt = 185000.0
            unpaid_cnt = 4
        elif cid == 47:
            # ООО «МегаПак-Урал»
            current_rub = 1120000.0
            d1_30_rub = 1285400.0
            d31_60_rub = 490200.0
            d60_plus_rub = 0.0
            max_ov_days = 38
            lp_offset = -9
            lp_amt = 612400.0
            unpaid_cnt = 4
        else:
            tier = idx % 5
            if tier == 0:
                # Heavy overdue debtor (31-60 or 60+ days)
                current_rub = round(rng.uniform(350_000, 1_050_000), -2)
                d1_30_rub = round(rng.uniform(460_000, 1_420_000), -2)
                d31_60_rub = round(rng.uniform(420_000, 1_280_000), -2)
                d60_plus_rub = round(rng.uniform(300_000, 1_020_000), -2) if idx < 22 else 0.0
                max_ov_days = rng.randint(62, 118) if d60_plus_rub > 0 else rng.randint(31, 56)
                lp_offset = -rng.randint(14, 48)
                unpaid_cnt = rng.randint(3, 6)
            elif tier in (1, 2):
                # Moderate overdue (1-30 days)
                current_rub = round(rng.uniform(450_000, 1_350_000), -2)
                d1_30_rub = round(rng.uniform(340_000, 1_260_000), -2)
                d31_60_rub = round(rng.uniform(220_000, 580_000), -2) if idx % 2 == 0 else 0.0
                d60_plus_rub = 0.0
                max_ov_days = rng.randint(31, 47) if d31_60_rub > 0 else rng.randint(4, 28)
                lp_offset = -rng.randint(3, 22)
                unpaid_cnt = rng.randint(2, 5)
            else:
                # Current AR (not overdue yet)
                current_rub = round(rng.uniform(480_000, 1_650_000), -2)
                d1_30_rub = 0.0
                d31_60_rub = 0.0
                d60_plus_rub = 0.0
                max_ov_days = 0
                lp_offset = -rng.randint(1, 12)
                unpaid_cnt = rng.randint(1, 3)
            lp_amt = last_pay_db[cid][0]

        debt_rub = round(current_rub + d1_30_rub + d31_60_rub + d60_plus_rub, 2)
        overdue_rub = round(d1_30_rub + d31_60_rub + d60_plus_rub, 2)
        limit_usage_pct = round(debt_rub / limit_rub * 100.0, 1) if limit_rub > 0 else 100.0

        debtor_items.append({
            "client_id": cid,
            "name": c["name"],
            "inn": c["inn"] or "",
            "segment": c["segment"],
            "manager_id": mgr_id,
            "manager_name": ADMIN_DIR.get(mgr_id, mgr_id),
            "debt_rub": debt_rub,
            "overdue_rub": overdue_rub,
            "current_rub": current_rub,
            "d1_30_rub": d1_30_rub,
            "d31_60_rub": d31_60_rub,
            "d60_plus_rub": d60_plus_rub,
            "max_overdue_days": max_ov_days,
            "credit_limit_rub": round(limit_rub, 2),
            "limit_usage_pct": limit_usage_pct,
            "is_prepay_only": limit_rub == 0.0,
            "last_payment_day_offset": lp_offset,
            "last_payment_amount_rub": round(lp_amt, 2),
            "unpaid_upds_cnt": unpaid_cnt,
        })

    # Sort debtors by overdue_rub desc, then debt_rub desc
    debtor_items.sort(key=lambda x: (-x["overdue_rub"], -x["debt_rub"], x["client_id"]))
    debtors_by_cid = {d["client_id"]: d for d in debtor_items}

    bucket_current = round(sum(d["current_rub"] for d in debtor_items), 2)
    bucket_1_30 = round(sum(d["d1_30_rub"] for d in debtor_items), 2)
    bucket_31_60 = round(sum(d["d31_60_rub"] for d in debtor_items), 2)
    bucket_60_plus = round(sum(d["d60_plus_rub"] for d in debtor_items), 2)
    total_debt_rub = round(bucket_current + bucket_1_30 + bucket_31_60 + bucket_60_plus, 2)
    total_overdue_rub = round(bucket_1_30 + bucket_31_60 + bucket_60_plus, 2)

    debtors_obj = {
        "buckets": {
            "current_rub": bucket_current,
            "d1_30_rub": bucket_1_30,
            "d31_60_rub": bucket_31_60,
            "d60_plus_rub": bucket_60_plus,
            "total_debt_rub": total_debt_rub,
            "total_overdue_rub": total_overdue_rub,
            "overdue_delta_week_rub": 1420000.0,
        },
        "items": debtor_items,
    }

    # =========================================================================
    # 2. ORDERS PIPELINE (82 active orders: ЗК-26-04204 .. ЗК-26-04285)
    # =========================================================================
    # Distribution across 5 stages:
    #   new: 14 (created_day_offset = 0)
    #   awaiting_payment: 11
    #   in_production: 31
    #   warehouse: 17
    #   shipped_today: 9 (with newly issued today UPDs УПД-26-05089..УПД-26-05097)
    # Special pinned decision orders:
    #   4210 (ЗК-26-04210): DEC-01 debtor shipment ООО «СибСнаб-Урал» (client 44), warehouse, 1 240 000 RUB
    #   4211 (ЗК-26-04211): DEC-02 discount 12% below price by ADM-4 Кузнецова И., new, −148 000 RUB margin
    #   4212 (ЗК-26-04212): DEC-03 urgent rush order АО «ПищеПром-Пермь» (client 83), new, 2.2 t FLEX-600-50
    #   4213 (ЗК-26-04213): DEC-04 shipment without prepay ТД «ФлексоТрейд-МСК» (client 200), awaiting_payment

    stage_plan: list[tuple[int, str]] = []
    oid_cursor = 4204

    # First reserve explicit slots for all 82 orders
    # 4204..4217 -> 14 new (includes 4211, 4212)
    # 4218..4228 -> 11 awaiting_payment (includes 4218 = DEC-04? Wait: let's keep exact memorable codes!)
    # Let's assign explicit IDs cleanly:
    #   new (14): 4204..4209, 4211, 4212, 4214..4219
    #   awaiting_payment (11): 4213, 4220..4229
    #   in_production (31): 4230..4260
    #   warehouse (17): 4210, 4261..4276
    #   shipped_today (9): 4277..4285
    pinned_stages: dict[int, str] = {}
    for oid in list(range(4204, 4210)) + [4211, 4212] + list(range(4214, 4220)):
        pinned_stages[oid] = "new"
    for oid in [4213] + list(range(4220, 4230)):
        pinned_stages[oid] = "awaiting_payment"
    for oid in range(4230, 4261):
        pinned_stages[oid] = "in_production"
    for oid in [4210] + list(range(4261, 4277)):
        pinned_stages[oid] = "warehouse"
    for oid in range(4277, 4286):
        pinned_stages[oid] = "shipped_today"

    assert len(pinned_stages) == 82

    sku_codes = list(sku_map.keys())
    channels = ["WhatsApp", "Telegram", "Email", "1С-Портал"]
    admin_ids = list(ADMIN_DIR.keys())
    acc_ids = list(ACCOUNTANT_DIR.keys())
    brigade_ids = list(BRIGADE_DIR.keys())

    orders_pipeline: list[dict[str, Any]] = []
    today_upds: list[dict[str, Any]] = []
    today_upd_cursor = 5089

    # Track clients used for variety
    pool_cids = active_canonical_ids[:140]

    for oid in sorted(pinned_stages.keys()):
        stage = pinned_stages[oid]
        order_code = f"ЗК-26-{oid:05d}"

        # Defaults
        issues: list[dict[str, str]] = []
        linked_upd_codes: list[str] = []
        linked_upd_ids: list[int] = []
        linked_payment_ids: list[int] = []

        if oid == 4210:
            # DEC-01: ООО «СибСнаб-Урал» (client 44), warehouse, exact 1 240 000 RUB
            cid = 44
            sku_code = "SHR-1200-80"
            sku = sku_map[sku_code]
            width_mm, micron, core_mm, corona = 1200, 80, 76, False
            qty_kg = 5849.0
            qty_rolls = 97
            list_price = 212.0
            unit_price = round(1240000.0 / qty_kg, 4)
            amount_rub = 1240000.0
            margin_pct = round((unit_price - (sku["raw_cost_rub_kg"] + sku["conversion_cost_rub_kg"])) / unit_price * 100.0, 1)
            admin_id = "ADM-1"
            created_off = -5
            created_time = "11:20"
            due_off = 0
            channel = "Email"
            pay_type = "Отсрочка (Безнал)"
            intake_text = "Просим срочно подготовить к отгрузке 5,85 т термоусадочной плёнки 1200 мм 80 мкм по спецификации №14, машина приедет сегодня в 13:00."
            issues.append({
                "level": "critical",
                "type": "overlimit",
                "text": "Просрочка 34 дня и долг 4,09 млн ₽ при лимите 350 тыс. ₽ — требуется разрешение директора",
            })
        elif oid == 4211:
            # DEC-02: Discount 12% below price by ADM-4 Кузнецова И., exact −148 000 RUB margin loss
            cid = 251  # ООО «УралРитейл-Казань» (Федеральная сеть)
            sku_code = "FLEX-600-50"
            sku = sku_map[sku_code]
            width_mm, micron, core_mm, corona = 600, 50, 76, True
            list_price = 300.0  # indexed winter flexo list price
            unit_price = 264.0  # exact 12.0% discount -> 36 RUB/kg drop
            # 36 * qty_kg = 148 000 -> qty_kg = 4111.1 kg -> exact margin loss 148 000 RUB
            qty_kg = 4111.1
            qty_rolls = 91
            amount_rub = round(qty_kg * unit_price, 2)
            margin_pct = round((unit_price - (sku["raw_cost_rub_kg"] + sku["conversion_cost_rub_kg"])) / unit_price * 100.0, 1)
            admin_id = "ADM-4"
            created_off = 0
            created_time = "07:12"
            due_off = 5
            channel = "Telegram"
            pay_type = "Отсрочка (Безнал)"
            intake_text = "Добрый день, Ирина! Берём 4,1 т флексо 600 мм 50 мкм с печатью 6 цв., но только по цене 264 ₽/кг как в октябре, иначе уйдём к конкурентам."
            issues.append({
                "level": "critical",
                "type": "price_leak",
                "text": "Скидка 12,0 % ниже актуального прайса (порог 5,5 %), потеря маржи −148 тыс. ₽",
            })
        elif oid == 4212:
            # DEC-03: Urgent rush order АО «ПищеПром-Пермь» (client 83), 2.2 t shifting 3 orders
            cid = 83
            sku_code = "FLEX-600-50"
            sku = sku_map[sku_code]
            width_mm, micron, core_mm, corona = 600, 50, 76, True
            qty_kg = 2200.0
            qty_rolls = 49
            list_price = 286.0
            unit_price = 286.0
            amount_rub = round(qty_kg * unit_price, 2)  # 629 200 RUB
            margin_pct = round((unit_price - (sku["raw_cost_rub_kg"] + sku["conversion_cost_rub_kg"])) / unit_price * 100.0, 1)
            admin_id = "ADM-2"
            created_off = 0
            created_time = "08:05"
            due_off = 1
            channel = "Email"
            pay_type = "Отсрочка (Безнал)"
            intake_text = "Экстренный заказ на завтра: 2,2 т плёнки с флексопечатью 600 мм 50 мкм (втулка 76, коронация). Остановка линии розлива без упаковки."
            issues.append({
                "level": "warning",
                "type": "overdue",
                "text": "Срочный запуск вне очереди сдвигает 3 плановых заказа (ЗК-26-04231, ЗК-26-04234, ЗК-26-04238)",
            })
        elif oid == 4213:
            # DEC-04: Prepay client without payment yet — ТД «ФлексоТрейд-МСК» (client 200, limit=0)
            cid = 200
            sku_code = "LDPE-1500-100"
            sku = sku_map[sku_code]
            width_mm, micron, core_mm, corona = 1500, 100, 76, False
            qty_kg = 3600.0
            qty_rolls = 45
            list_price = 195.0
            unit_price = 190.0
            amount_rub = round(qty_kg * unit_price, 2)  # 684 000 RUB
            margin_pct = round((unit_price - (sku["raw_cost_rub_kg"] + sku["conversion_cost_rub_kg"])) / unit_price * 100.0, 1)
            admin_id = "ADM-3"
            created_off = -2
            created_time = "14:18"
            due_off = 0
            channel = "WhatsApp"
            pay_type = "Предоплата (Безнал)"
            intake_text = "Рукав ПВД 1500 мм 100 мкм, 3,6 т. Платёжку отправили утром, машина уже едет на загрузку, отгрузите по гарантийному письму."
            issues.append({
                "level": "warning",
                "type": "prepay_unpaid",
                "text": "Клиент на 100 % предоплате, деньги ещё не поступили на расчётный счёт",
            })
        else:
            # Realistic generated active order linked to real DB client
            cid = pool_cids[(oid * 7 + rng.randint(0, 19)) % len(pool_cids)]
            c = clients_by_id[cid]
            sku_code = sku_codes[rng.randint(0, len(sku_codes) - 1)]
            sku = sku_map[sku_code]
            width_mm = rng.choice(sku["valid_widths_mm"])
            micron = int(sku["micron"])
            core_mm = int(sku["valid_cores_mm"][0])
            corona = sku_code == "FLEX-600-50"

            # Realistic order size so shipped_today (9 orders) sums to ~36t / ~7.0M RUB
            # and new (14 orders) sums to ~32t / ~6.5M RUB
            if stage == "shipped_today":
                qty_kg = round(rng.uniform(3100.0, 5100.0), -1)
            elif stage == "new":
                qty_kg = round(rng.uniform(1500.0, 2700.0), -1)
            else:
                qty_kg = round(rng.uniform(1600.0, 4800.0), -1)

            qty_rolls = max(12, int(round(qty_kg / sku["std_roll_net_kg"])))
            qty_kg = round(qty_rolls * sku["std_roll_net_kg"], 1)

            list_price = round(sku["list_price_rub_kg"] * 1.05, 2)  # Dec resin index 1.05
            disc = round(rng.uniform(-1.5, 4.2), 1)
            admin_id = _client_admin(cid)

            # Inject rich realistic filterable issues across pipeline orders
            if oid in (4206, 4222, 4235, 4249):
                # Price leak (>5.5% discount), mostly ADM-4
                admin_id = "ADM-4" if oid != 4249 else "ADM-2"
                disc = round(rng.uniform(7.2, 10.8), 1)
                unit_price = round(list_price * (1.0 - disc / 100.0), 2)
                loss_est = round((list_price - unit_price) * qty_kg)
                issues.append({
                    "level": "critical",
                    "type": "price_leak",
                    "text": f"Скидка {disc:.1f} % ниже прайса (порог 5,5 %), недополучено {loss_est:,} ₽".replace(",", "\u202f"),
                })
            elif oid in (4208, 4224, 4242):
                # Spec error
                unit_price = round(list_price * (1.0 - max(0.0, disc) / 100.0), 2)
                if oid == 4208:
                    core_mm = 152
                    issues.append({"level": "critical", "type": "bad_spec", "text": "Втулка 152 мм не подходит для этого типа плёнки (требуется 76 мм)"})
                elif oid == 4224:
                    corona = False
                    sku_code = "FLEX-600-50"
                    sku = sku_map[sku_code]
                    width_mm, micron = 600, 50
                    list_price = round(sku["list_price_rub_kg"] * 1.05, 2)
                    unit_price = round(list_price * 0.98, 2)
                    issues.append({"level": "critical", "type": "bad_spec", "text": "Флексопечать без обязательной коронации (<36 дин)"})
                else:
                    width_mm = 1675
                    issues.append({"level": "warning", "type": "bad_spec", "text": "Нестандартная ширина 1675 мм — требуется переналадка линии"})
            elif oid in (4215, 4239):
                # Duplicate order warning
                unit_price = round(list_price * (1.0 - max(0.0, disc) / 100.0), 2)
                issues.append({
                    "level": "warning",
                    "type": "dup_order",
                    "text": "Возможный дубль заявки в окне 48 ч из другого канала связи",
                })
            else:
                unit_price = round(list_price * (1.0 - disc / 100.0), 2)

            amount_rub = round(qty_kg * unit_price, 2)
            cost_kg = sku["raw_cost_rub_kg"] * 1.05 + sku["conversion_cost_rub_kg"]
            margin_pct = round((unit_price - cost_kg) / unit_price * 100.0, 1)

            channel = rng.choice(channels)
            pay_type = "Предоплата (Безнал)" if c["credit_limit_rub"] == 0 else "Отсрочка (Безнал)"

            if stage == "new":
                created_off = 0
                hh = rng.choice([7, 8, 9])
                mm = rng.randint(0, 58) if hh < 9 else rng.randint(0, 11)
                created_time = f"{hh:02d}:{mm:02d}"
                due_off = rng.randint(2, 7)
            elif stage == "awaiting_payment":
                created_off = -rng.randint(1, 3)
                created_time = f"{rng.randint(9, 17):02d}:{rng.randint(0, 59):02d}"
                due_off = rng.choice([-1, 0, 1, 2, 3, 4])
            elif stage == "in_production":
                created_off = -rng.randint(2, 6)
                created_time = f"{rng.randint(9, 17):02d}:{rng.randint(0, 59):02d}"
                due_off = -rng.randint(1, 3) if oid in (4232, 4237, 4244, 4251, 4258) else rng.randint(0, 5)
            elif stage == "warehouse":
                created_off = -rng.randint(4, 9)
                created_time = f"{rng.randint(9, 17):02d}:{rng.randint(0, 59):02d}"
                due_off = -rng.randint(1, 2) if oid in (4263, 4269, 4274) else rng.randint(0, 2)
            else:  # shipped_today
                created_off = -rng.randint(5, 11)
                created_time = f"{rng.randint(9, 17):02d}:{rng.randint(0, 59):02d}"
                due_off = 0

            if due_off < 0 and not any(i["type"] == "overdue" for i in issues):
                issues.append({
                    "level": "warning",
                    "type": "overdue",
                    "text": f"Срок отгрузки просрочен на {abs(due_off)} дн.",
                })

            intake_text = (
                f"Добрый день! Просим оформить заказ для {c['name']}: "
                f"{SKU_SHORT_NAMES[sku_code]}, {width_mm} мм {micron} мкм, "
                f"объём {int(round(qty_kg))} кг ({qty_rolls} рул.), {pay_type.lower()}."
            )

        c = clients_by_id[cid]
        acc_id = acc_ids[oid % len(acc_ids)]
        br_id = brigade_ids[oid % len(brigade_ids)]
        has_block = any(i["level"] == "critical" for i in issues)

        # If shipped_today, create a linked real UPD for today (УПД-26-05089..УПД-26-05097)
        if stage == "shipped_today":
            uid = today_upd_cursor
            today_upd_cursor += 1
            ucode = f"УПД-26-{uid:05d}"
            linked_upd_codes.append(ucode)
            linked_upd_ids.append(uid)

            vat_rate = 0.0 if "0%" in c["tax_regime"] else 0.22
            actual_kg = round(qty_kg * rng.uniform(0.996, 1.018), 1)
            invoiced_kg = actual_kg
            amt_no_vat = round(invoiced_kg * unit_price, 2)
            amt_with_vat = round(amt_no_vat * (1.0 + vat_rate), 2)
            ship_time = f"{rng.choice([8, 8, 9]):02d}:{rng.randint(10, 55):02d}"
            if ship_time > AS_OF_TIME:
                ship_time = f"08:{rng.randint(15, 58):02d}"

            today_upds.append({
                "upd_id": uid,
                "upd_code": ucode,
                "ship_date": None,
                "day_offset": 0,
                "time": ship_time,
                "order_id": oid,
                "order_code": order_code,
                "client_id": cid,
                "client_name": c["name"],
                "accountant_id": acc_id,
                "accountant_name": ACCOUNTANT_DIR[acc_id],
                "warehouse_clerk": ["WH-1 Денисов", "WH-2 Крылов", "WH-3 Макаров", "WH-4 Фролов"][uid % 4],
                "doc_channel": "ЭДО (Диадок)",
                "planned_kg": qty_kg,
                "actual_weighed_kg": actual_kg,
                "invoiced_kg": invoiced_kg,
                "weight_diff_kg": round(actual_kg - invoiced_kg, 1),
                "weight_diff_pct": 0.0,
                "unbilled_rub": 0.0,
                "unit_price_rub_kg": round(unit_price, 2),
                "vat_rate": vat_rate,
                "expected_vat_rate": vat_rate,
                "vat_issue": "",
                "doc_reissued": False,
                "doc_delay_days": 0,
                "amount_no_vat_rub": amt_no_vat,
                "amount_with_vat_rub": amt_with_vat,
                "payment_due_date": None,
                "payment_due_offset": int(c["payment_terms_days"] or 14),
                "paid_rub": 0.0,
                "paid_date": None,
                "written_off_bad_debt": False,
                "status": "Не оплачен",
                "issues": [],
                "issue_types": [],
                "linked_payment_ids": [],
                "linked_claim_ids": [],
            })

        # Rolls summary (aggregate per Section 3.3)
        if stage in ("new", "awaiting_payment"):
            produced_rolls = 0
            qc_ok = 0
            weighed_kg = 0.0
        elif stage == "in_production":
            produced_rolls = max(4, int(qty_rolls * rng.uniform(0.35, 0.78)))
            qc_ok = max(0, produced_rolls - rng.randint(0, 2))
            weighed_kg = round(produced_rolls * (qty_kg / max(qty_rolls, 1)) * 1.006, 1)
        else:
            produced_rolls = qty_rolls
            qc_ok = qty_rolls
            weighed_kg = round(qty_kg * 1.005, 1)

        history = [
            {
                "day_offset": created_off,
                "time": created_time,
                "actor": ADMIN_DIR[admin_id],
                "text": f"Заявка получена из {channel} и оформлена в систему",
            }
        ]
        if stage in ("awaiting_payment", "in_production", "warehouse", "shipped_today"):
            history.append({
                "day_offset": min(0, created_off + 1),
                "time": "11:40",
                "actor": ACCOUNTANT_DIR[acc_id],
                "text": "Выставлен счёт, проверен кредитный лимит" if pay_type != "Предоплата (Безнал)" else "Выставлен счёт на предоплату",
            })
        if stage in ("in_production", "warehouse", "shipped_today"):
            history.append({
                "day_offset": min(0, created_off + 2),
                "time": "08:15",
                "actor": BRIGADE_DIR[br_id][1],
                "text": f"Заказ запущен в цех ({qty_rolls} рул.)",
            })
        if stage in ("warehouse", "shipped_today"):
            history.append({
                "day_offset": min(0, created_off + 3),
                "time": "16:20",
                "actor": "Склад готовой продукции",
                "text": f"Принято на склад {qty_rolls} рул., вес {weighed_kg:.1f} кг",
            })
        if stage == "shipped_today":
            history.append({
                "day_offset": 0,
                "time": today_upds[-1]["time"],
                "actor": ACCOUNTANT_DIR[acc_id],
                "text": f"Отгружен по {linked_upd_codes[0]}",
            })

        disc_pct = round((1.0 - unit_price / list_price) * 100.0, 1) if list_price > 0 else 0.0

        orders_pipeline.append({
            "order_id": oid,
            "order_code": order_code,
            "client_id": cid,
            "client_name": c["name"],
            "client_inn": c["inn"] or "",
            "stage": stage,
            "sku_code": sku_code,
            "sku_name": SKU_SHORT_NAMES[sku_code],
            "spec_short": _format_spec_short(width_mm, micron, core_mm),
            "width_mm": width_mm,
            "micron": micron,
            "core_mm": core_mm,
            "corona_required": bool(corona),
            "qty_kg": round(qty_kg, 1),
            "qty_rolls": qty_rolls,
            "unit_price_rub_kg": round(unit_price, 2),
            "list_price_rub_kg": round(list_price, 2),
            "discount_pct": disc_pct,
            "amount_rub": round(amount_rub, 2),
            "margin_pct": margin_pct,
            "admin_id": admin_id,
            "admin_name": ADMIN_DIR[admin_id],
            "created_day_offset": created_off,
            "created_time": created_time,
            "due_day_offset": due_off,
            "channel": channel,
            "payment_type": pay_type,
            "issues": issues,
            "has_issues": len(issues) > 0,
            "stepper": _make_stepper(stage, created_off, created_time, ADMIN_DIR[admin_id], ACCOUNTANT_DIR[acc_id], BRIGADE_DIR[br_id][1], has_block=has_block),
            "intake_text": intake_text,
            "linked_upd_codes": linked_upd_codes,
            "linked_upd_ids": linked_upd_ids,
            "linked_payment_ids": linked_payment_ids,
            "rolls_summary": {
                "planned_rolls": qty_rolls,
                "produced_rolls": produced_rolls,
                "qc_ok_rolls": qc_ok,
                "weighed_kg": weighed_kg,
            },
            "history": history,
            "is_pipeline": True,
        })

    pipeline_by_id = {o["order_id"]: o for o in orders_pipeline}

    # Exact pipeline_summary by stage
    pipeline_summary = []
    for st_key, st_label in STAGE_META:
        subset = [o for o in orders_pipeline if o["stage"] == st_key]
        pipeline_summary.append({
            "stage": st_key,
            "label": st_label,
            "count": len(subset),
            "amount_rub": round(sum(o["amount_rub"] for o in subset), 2),
            "tons": round(sum(o["qty_kg"] for o in subset) / 1000.0, 2),
        })

    # =========================================================================
    # 3. PAYMENTS TODAY (11 real-linked payments, exact sum -> cash_daily[0])
    # =========================================================================
    # Pick 10 recent real UPDs from DB (+ exact УПД-26-03498 for СибСнаб-Урал 503 720 RUB!)
    # Filter amounts 610k..1.35M so 11 today payments sum to ~7.8M RUB (+12..14% vs ~6.95M workday avg!)
    recent_upds_db = [
        dict(r)
        for r in cur.execute(
            """
            SELECT u.upd_id, u.upd_code, u.client_id, c.name AS client_name, c.inn AS client_inn,
                   c.linked_payer_name, u.order_id, o.order_code, u.amount_with_vat_rub
            FROM shipments_upd u
            JOIN clients c ON c.client_id = u.client_id
            JOIN sales_orders o ON o.order_id = u.order_id
            WHERE u.upd_id != 3498 AND c.client_id <= 400 AND u.amount_with_vat_rub BETWEEN 610000 AND 1350000
            ORDER BY u.ship_date DESC, u.upd_id DESC
            LIMIT 45
            """
        ).fetchall()
    ]
    # Pick one client with a real linked_payer_name for the 87% 3rd-party unmatched payment
    third_party_upd = next((u for u in recent_upds_db if u["linked_payer_name"]), None)
    if third_party_upd is None:
        r_tp = cur.execute(
            """
            SELECT u.upd_id, u.upd_code, u.client_id, c.name AS client_name, c.inn AS client_inn,
                   c.linked_payer_name, u.order_id, o.order_code, u.amount_with_vat_rub
            FROM shipments_upd u
            JOIN clients c ON c.client_id = u.client_id
            JOIN sales_orders o ON o.order_id = u.order_id
            WHERE c.linked_payer_name IS NOT NULL AND c.linked_payer_name != '' AND c.client_id <= 400
            ORDER BY u.ship_date DESC LIMIT 1
            """
        ).fetchone()
        third_party_upd = dict(r_tp)

    # Select 9 distinct other UPDs
    chosen_upds: list[dict[str, Any]] = []
    used_upd_ids = {3498, int(third_party_upd["upd_id"])}
    used_cids_pay = {44, int(third_party_upd["client_id"])}
    for u in recent_upds_db:
        if int(u["upd_id"]) not in used_upd_ids and int(u["client_id"]) not in used_cids_pay:
            chosen_upds.append(u)
            used_upd_ids.add(int(u["upd_id"]))
            used_cids_pay.add(int(u["client_id"]))
        if len(chosen_upds) == 9:
            break

    # Build 11 payments_today: 7 matched, 4 unmatched (confidences: 99, 96, 87, 62)
    payments_today: list[dict[str, Any]] = []
    # Payment #1 (7061): exact TZ 5.1 & 7 signature payment: 503 720 RUB from ООО «СибСнаб-Урал» -> УПД-26-03498
    payments_today.append({
        "pay_id": 7061,
        "day_offset": 0,
        "time": "09:02",
        "payer_name": "ООО «СибСнаб-Урал»",
        "payer_inn": clients_by_id[44]["inn"] or "",
        "client_id": 44,
        "client_name": "ООО «СибСнаб-Урал»",
        "amount_rub": 503720.0,
        "purpose": "Оплата по УПД-26-03498 (заказ ЗК-26-02894) за полимерную плёнку, в т.ч. НДС 22%",
        "matched_upd_code": "УПД-26-03498",
        "matched_upd_id": 3498,
        "status": "matched",
        "confidence_pct": 100,
        "match_reason_ru": "Точное совпадение номера УПД, ИНН и суммы",
        "is_third_party": False,
        "payment_channel": "Банк-Клиент",
    })

    # Unmatched #1 (7062, confidence 99%)
    u99 = chosen_upds[0]
    payments_today.append({
        "pay_id": 7062,
        "day_offset": 0,
        "time": "09:09",
        "payer_name": u99["client_name"],
        "payer_inn": u99["client_inn"] or "",
        "client_id": int(u99["client_id"]),
        "client_name": u99["client_name"],
        "amount_rub": round(float(u99["amount_with_vat_rub"]), 2),
        "purpose": "Оплата за полимерную продукцию по договору поставки, без указания номера счёта, в т.ч. НДС 22%",
        "matched_upd_code": u99["upd_code"],
        "matched_upd_id": int(u99["upd_id"]),
        "status": "unmatched",
        "confidence_pct": 99,
        "match_reason_ru": "Совпали ИНН плательщика и точная сумма единственного открытого УПД",
        "is_third_party": False,
        "payment_channel": "Банк-Клиент",
    })

    # Unmatched #2 (7063, confidence 96%)
    u96 = chosen_upds[1]
    typo_order = u96["order_code"].replace("-0", "")
    payments_today.append({
        "pay_id": 7063,
        "day_offset": 0,
        "time": "08:56",
        "payer_name": u96["client_name"],
        "payer_inn": u96["client_inn"] or "",
        "client_id": int(u96["client_id"]),
        "client_name": u96["client_name"],
        "amount_rub": round(float(u96["amount_with_vat_rub"]), 2),
        "purpose": f"Оплата по сч. {typo_order} за упаковочную плёнку, в т.ч. НДС 22%",
        "matched_upd_code": u96["upd_code"],
        "matched_upd_id": int(u96["upd_id"]),
        "status": "unmatched",
        "confidence_pct": 96,
        "match_reason_ru": f"Опечатка в номере счёта ({typo_order} → {u96['order_code']}), сумма совпала до копейки",
        "is_third_party": False,
        "payment_channel": "Банк-Клиент",
    })

    # Unmatched #3 (7064, confidence 87%, third-party payer!)
    tp_name = third_party_upd["linked_payer_name"] or "ИП Волков В."
    payments_today.append({
        "pay_id": 7064,
        "day_offset": 0,
        "time": "08:44",
        "payer_name": tp_name,
        "payer_inn": "667154902318",
        "client_id": int(third_party_upd["client_id"]),
        "client_name": third_party_upd["client_name"],
        "amount_rub": round(float(third_party_upd["amount_with_vat_rub"]), 2),
        "purpose": f"Оплата за упаковочную плёнку по договору за {third_party_upd['client_name']}, в т.ч. НДС 22%",
        "matched_upd_code": third_party_upd["upd_code"],
        "matched_upd_id": int(third_party_upd["upd_id"]),
        "status": "unmatched",
        "confidence_pct": 87,
        "match_reason_ru": f"Платит третье лицо — {tp_name}, связан с клиентом по прошлым оплатам",
        "is_third_party": True,
        "payment_channel": "Банк-Клиент",
    })

    # Unmatched #4 (7065, confidence 62%, partial tranche manual check)
    u62 = chosen_upds[2]
    tranche_amt = round(float(u62["amount_with_vat_rub"]) * 0.5, 2)
    payments_today.append({
        "pay_id": 7065,
        "day_offset": 0,
        "time": "08:31",
        "payer_name": u62["client_name"],
        "payer_inn": u62["client_inn"] or "",
        "client_id": int(u62["client_id"]),
        "client_name": u62["client_name"],
        "amount_rub": tranche_amt,
        "purpose": "Частичная оплата по договору поставки без номера счёта, в т.ч. НДС 22%",
        "matched_upd_code": u62["upd_code"],
        "matched_upd_id": int(u62["upd_id"]),
        "status": "unmatched",
        "confidence_pct": 62,
        "match_reason_ru": "Похоже на 50 % транш по открытому УПД, номер счёта не указан — нужна ручная проверка",
        "is_third_party": False,
        "payment_channel": "Банк-Клиент",
    })

    # Remaining 6 matched payments (7066..7071)
    matched_times = ["09:11", "08:50", "08:38", "08:22", "08:14", "08:04"]
    for i, u in enumerate(chosen_upds[3:9]):
        pid = 7066 + i
        payments_today.append({
            "pay_id": pid,
            "day_offset": 0,
            "time": matched_times[i],
            "payer_name": u["client_name"],
            "payer_inn": u["client_inn"] or "",
            "client_id": int(u["client_id"]),
            "client_name": u["client_name"],
            "amount_rub": round(float(u["amount_with_vat_rub"]), 2),
            "purpose": f"Оплата по {u['upd_code']} ({u['order_code']}) за полимерную плёнку, в т.ч. НДС 22%",
            "matched_upd_code": u["upd_code"],
            "matched_upd_id": int(u["upd_id"]),
            "status": "matched",
            "confidence_pct": 100,
            "match_reason_ru": "Точное совпадение номера УПД, ИНН и суммы",
            "is_third_party": False,
            "payment_channel": "Банк-Клиент",
        })

    # Sort payments_today newest first by time
    payments_today.sort(key=lambda p: p["time"], reverse=True)
    today_cash_total = round(sum(p["amount_rub"] for p in payments_today), 2)
    today_cash_count = len(payments_today)

    # =========================================================================
    # 4. 60-DAY TIME SERIES (cash_daily, shipments_daily, orders_daily)
    # =========================================================================
    shipped_today_orders = [o for o in orders_pipeline if o["stage"] == "shipped_today"]
    new_today_orders = [o for o in orders_pipeline if o["stage"] == "new"]

    today_ship_count = len(shipped_today_orders)
    today_ship_rub = round(sum(o["amount_rub"] for o in shipped_today_orders), 2)
    today_ship_tons = round(sum(o["qty_kg"] for o in shipped_today_orders) / 1000.0, 2)

    today_ord_count = len(new_today_orders)
    today_ord_rub = round(sum(o["amount_rub"] for o in new_today_orders), 2)
    today_ord_tons = round(sum(o["qty_kg"] for o in new_today_orders) / 1000.0, 2)

    cash_daily: list[dict[str, Any]] = []
    shipments_daily: list[dict[str, Any]] = []
    orders_daily: list[dict[str, Any]] = []

    # Pattern: day_offset == 0 is workday (Tue-like), so offsets -2, -3 (Sun, Sat), -9, -10, etc. are weekends
    for offset in range(-59, 1):
        mod7 = (-offset) % 7
        is_workday = mod7 not in (2, 3)

        if offset == 0:
            cash_daily.append({
                "day_offset": 0,
                "amount_rub": today_cash_total,
                "count": today_cash_count,
                "is_workday": True,
            })
            shipments_daily.append({
                "day_offset": 0,
                "tons": today_ship_tons,
                "amount_rub": today_ship_rub,
                "count": today_ship_count,
                "is_workday": True,
            })
            orders_daily.append({
                "day_offset": 0,
                "count": today_ord_count,
                "amount_rub": today_ord_rub,
                "tons": today_ord_tons,
                "is_workday": True,
            })
        elif is_workday:
            # Target workday cash average ~6.95M RUB (strictly in 6.8-7.2M range for ~1.76B-1.90B/yr)
            trend_mult = 1.02 if offset >= -29 else 0.97
            c_amt = round(rng.gauss(7_180_000 * trend_mult, 880_000), 2)
            c_amt = max(4_650_000.0, min(9_600_000.0, c_amt))
            c_cnt = max(6, int(round(c_amt / rng.uniform(540_000, 690_000))))

            s_tons = round(max(24.0, min(48.0, rng.gauss(35.8 * trend_mult, 4.8))), 2)
            s_amt = round(s_tons * rng.uniform(194_000, 205_000), 2)
            s_cnt = max(6, int(round(s_tons / rng.uniform(3.4, 4.3))))

            o_cnt = rng.randint(10, 17)
            o_tons = round(o_cnt * rng.uniform(1.9, 2.5), 2)
            o_amt = round(o_tons * rng.uniform(194_000, 208_000), 2)

            cash_daily.append({"day_offset": offset, "amount_rub": c_amt, "count": c_cnt, "is_workday": True})
            shipments_daily.append({"day_offset": offset, "tons": s_tons, "amount_rub": s_amt, "count": s_cnt, "is_workday": True})
            orders_daily.append({"day_offset": offset, "count": o_cnt, "amount_rub": o_amt, "tons": o_tons, "is_workday": True})
        else:
            # Weekend: bank payments 0, light continuous-plant dispatch & weekend portal orders
            s_tons = round(rng.uniform(4.5, 9.8), 2)
            s_amt = round(s_tons * 198_000, 2)
            s_cnt = rng.randint(2, 4)
            o_cnt = rng.randint(1, 3)
            o_tons = round(o_cnt * rng.uniform(1.6, 2.4), 2)
            o_amt = round(o_tons * 199_000, 2)
            cash_daily.append({"day_offset": offset, "amount_rub": 0.0, "count": 0, "is_workday": False})
            shipments_daily.append({"day_offset": offset, "tons": s_tons, "amount_rub": s_amt, "count": s_cnt, "is_workday": False})
            orders_daily.append({"day_offset": offset, "count": o_cnt, "amount_rub": o_amt, "tons": o_tons, "is_workday": False})

    # Compute 4-week workday baselines strictly from offsets -28..-1
    wd_cash_4w = [d["amount_rub"] for d in cash_daily if -28 <= d["day_offset"] <= -1 and d["is_workday"]]
    wd_ship_rub_4w = [d["amount_rub"] for d in shipments_daily if -28 <= d["day_offset"] <= -1 and d["is_workday"]]
    wd_ship_tons_4w = [d["tons"] for d in shipments_daily if -28 <= d["day_offset"] <= -1 and d["is_workday"]]
    wd_ord_rub_4w = [d["amount_rub"] for d in orders_daily if -28 <= d["day_offset"] <= -1 and d["is_workday"]]
    wd_ord_cnt_4w = [d["count"] for d in orders_daily if -28 <= d["day_offset"] <= -1 and d["is_workday"]]

    avg_workday_cash_rub = round(sum(wd_cash_4w) / len(wd_cash_4w), 2)
    avg_workday_ship_rub = round(sum(wd_ship_rub_4w) / len(wd_ship_rub_4w), 2)
    avg_workday_ship_tons = round(sum(wd_ship_tons_4w) / len(wd_ship_tons_4w), 2)
    avg_workday_ord_rub = round(sum(wd_ord_rub_4w) / len(wd_ord_rub_4w), 2)
    avg_workday_ord_cnt = round(sum(wd_ord_cnt_4w) / len(wd_ord_cnt_4w), 1)

    # =========================================================================
    # 5. INTAKE TODAY (18 messages: 5 dirty, 3 wait_minutes > 45)
    # =========================================================================
    dirty_specs = [
        (
            47,
            "08:12",
            "WhatsApp",
            "ООО «МегаПак-Урал» (отдел закупок)",
            "Доброе утро! Нам термоусадку 1200 мм, как в прошлый раз, примерно 4,8 т, срочно на этой неделе.",
            "ADM-1",
            "needs_reply",
            62,
            "Не указана толщина (мкм) и фраза «как в прошлый раз»",
            "Добрый день! Уточните, пожалуйста, толщину термоусадочной плёнки (в прошлый раз было 80 мкм, 1200 мм) и точный вес заказа в кг — сразу выставим счёт.",
        ),
        (
            86,
            "08:20",
            "Email",
            "ООО «СтройИзол-Пермь»",
            "Просим рассчитать и поставить Рукав ПВД 1500мм 3200 кг, безнал с отсрочкой 14 дней, пришлите счёт.",
            "ADM-2",
            "needs_reply",
            54,
            "Не указана толщина плёнки (мкм)",
            "Здравствуйте! Для расчёта заказа на рукав ПВД 1500 мм уточните, пожалуйста, толщину в микронах (обычно вы берёте 100 мкм).",
        ),
        (
            42,
            "08:25",
            "WhatsApp",
            "ООО «УралЛогистик-Урал»",
            "Стрейч-плёнка 500мм 23мкм, втулка 152мм, 120 рулонов на склад Екб, отгрузка завтра.",
            "ADM-3",
            "needs_reply",
            49,
            "Нестандартная втулка 152 мм для стрейч-плёнки (допустима только 76 мм)",
            "Добрый день! Для стрейч-плёнки 500 мм 23 мкм стандартная втулка — 76 мм (152 мм технически не наматывается на эту линию). Подтвердите, пожалуйста, втулку 76 мм.",
        ),
        (
            53,
            "08:46",
            "Telegram",
            "ООО «ХлебКомбинат-Урал»",
            "Флексопечать 6 цв. 600мм 50мкм, 1 800 кг, без коронации чтобы дешевле вышло, макет тот же.",
            "ADM-4",
            "new",
            28,
            "Флексопечать без коронации — краска не закрепится (<36 дин)",
            "Добрый день! Для флексопечати 6 цветов коронация обязательна, иначе краска осыплется при упаковке. Оставляем стандартную коронацию в спецификации?",
        ),
        (
            241,
            "08:55",
            "WhatsApp",
            "ТД «АгроПак-Казань»",
            "Привет! Нужна плёнка ПНД фасовочная 800мм 18мкм, надо пару паллет или чуть больше, скажите цену.",
            "ADM-1",
            "new",
            19,
            "Неточный объём («пару паллет») — нельзя рассчитать вес и сумму",
            "Здравствуйте! Уточните, пожалуйста, точное количество рулонов или вес в кг (1 паллета ПНД 800 мм 18 мкм — это ~700 кг / 20 рулонов).",
        ),
    ]

    intake_today: list[dict[str, Any]] = []
    for idx, (cid, t_str, ch, sender, text, adm_id, st, wait_m, dirty_r, reply_txt) in enumerate(dirty_specs, start=1):
        intake_today.append({
            "id": f"INT-{idx:02d}",
            "msg_id": 5366 + idx,
            "day_offset": 0,
            "time": t_str,
            "channel": ch,
            "sender_name": sender,
            "client_id": cid,
            "client_name": _client_name(cid),
            "raw_text": text,
            "assigned_admin": adm_id,
            "assigned_admin_name": ADMIN_DIR[adm_id],
            "status": st,
            "wait_minutes": wait_m,
            "is_dirty": True,
            "dirty_reason": dirty_r,
            "linked_order_code": None,
            "suggested_reply": reply_txt,
            "similar_orders": _similar_orders_for_client(cid, limit=3),
        })

    # 13 clean incoming messages linked directly to today's `new` pipeline orders!
    clean_times = [
        "09:11", "09:08", "09:04", "08:59", "08:52", "08:43", "08:37",
        "08:32", "08:26", "08:18", "08:05", "07:54", "07:42",
    ]
    for i, ord_item in enumerate(new_today_orders[:13]):
        idx = 6 + i
        wait_m = max(3, min(41, (9 * 60 + 14) - (int(clean_times[i][:2]) * 60 + int(clean_times[i][3:]))))
        if wait_m > 42:
            wait_m = rng.randint(12, 38)
        status_val = "draft" if i < 9 else "new"
        cid = ord_item["client_id"]
        intake_today.append({
            "id": f"INT-{idx:02d}",
            "msg_id": 5366 + idx,
            "day_offset": 0,
            "time": clean_times[i],
            "channel": ord_item["channel"],
            "sender_name": ord_item["client_name"],
            "client_id": cid,
            "client_name": ord_item["client_name"],
            "raw_text": ord_item["intake_text"],
            "assigned_admin": ord_item["admin_id"],
            "assigned_admin_name": ord_item["admin_name"],
            "status": status_val,
            "wait_minutes": wait_m,
            "is_dirty": False,
            "dirty_reason": "",
            "linked_order_code": ord_item["order_code"],
            "suggested_reply": f"Заявка принята в работу под номером {ord_item['order_code']}, счёт направлен на почту.",
            "similar_orders": _similar_orders_for_client(cid, limit=3),
        })

    # Sort intake_today: needs_reply & dirty prioritized or newest first by time
    intake_today.sort(key=lambda m: (0 if m["wait_minutes"] > 45 else (1 if m["is_dirty"] else 2), -int(m["time"].replace(":", ""))))

    # =========================================================================
    # 6. PRODUCTION 24H (6 primary lines + 4 brigades BR-1..BR-4)
    # =========================================================================
    lines_24h: list[dict[str, Any]] = []
    line_specs = [
        ("EXT-01", 5.2, 4.4, 9.8, 2.4, "Переналадка и обрыв полотна (ночь)", "critical", "Отклонение", "BR-3"),
        ("EXT-02", 3.9, 3.8, 3.3, 0.8, "Замена сетки фильтра", "ok", "В норме", "BR-1"),
        ("EXT-03", 3.1, 3.2, 3.2, 0.5, "Плановая чистка головы", "ok", "В норме", "BR-2"),
        ("EXT-04", 3.4, 3.3, 3.6, 1.1, "Задержка подачи вторички", "ok", "В норме", "BR-4"),
        ("EXT-05", 1.8, 1.6, 4.7, 1.4, "Регулировка разнотолщинности", "warning", "Внимание", "BR-3"),
        ("FLEX-01", 2.9, 2.8, 2.3, 0.6, "Смена клише", "ok", "В норме", "BR-1"),
    ]
    mach_name_map = {m[0]: (m[1], m[2], m[3]) for m in PRIMARY_MACHINES}
    for mcode, plan_t, out_t, sc_pct, dt_h, dt_reason, st, st_lbl, br_id in line_specs:
        m_name, m_type, sku_c = mach_name_map[mcode]
        lines_24h.append({
            "machine_code": mcode,
            "name": m_name,
            "machine_type": m_type,
            "sku_code": sku_c,
            "sku_name": SKU_SHORT_NAMES[sku_c],
            "plan_tons": plan_t,
            "output_tons": out_t,
            "plan_pct": round(out_t / plan_t * 100.0, 1),
            "scrap_pct": sc_pct,
            "scrap_norm_pct": 3.4,
            "downtime_hours": dt_h,
            "downtime_reason": dt_reason,
            "status": st,
            "status_label": st_lbl,
            "active_brigade_id": br_id,
            "active_brigade_name": BRIGADE_DIR[br_id][1],
        })

    prod_plan_24h = round(sum(l["plan_tons"] for l in lines_24h), 1)  # 20.3
    prod_out_24h = round(sum(l["output_tons"] for l in lines_24h), 1)  # 19.1
    prod_plan_pct_24h = round(prod_out_24h / prod_plan_24h * 100.0, 1)
    # Weighted scrap % across lines
    prod_scrap_24h = round(
        sum(l["output_tons"] * l["scrap_pct"] for l in lines_24h) / max(prod_out_24h, 0.01),
        1,
    )
    prod_dt_24h = round(sum(l["downtime_hours"] for l in lines_24h), 1)  # 6.8

    # 4 brigades summing EXACTLY to prod_out_24h (19.1), prod_plan_24h (20.3), prod_dt_24h (6.8)
    brigades_24h = [
        {
            "brigade_id": "BR-1",
            "master_name": "Мастер Алексеев",
            "display_name": "Бригада 1 (Алексеев)",
            "plan_tons": 5.2,
            "output_tons": 5.2,
            "plan_pct": 100.0,
            "scrap_pct": 3.3,
            "scrap_norm_pct": 3.4,
            "regrind_shrinkage_pct": 4.9,
            "kwh_per_kg": 0.52,
            "downtime_hours": 1.2,
            "status": "ok",
            "status_label": "В норме",
            "anomaly_note": "",
        },
        {
            "brigade_id": "BR-2",
            "master_name": "Мастер Дмитриев",
            "display_name": "Бригада 2 (Дмитриев)",
            "plan_tons": 5.0,
            "output_tons": 5.0,
            "plan_pct": 100.0,
            "scrap_pct": 3.4,
            "scrap_norm_pct": 3.4,
            "regrind_shrinkage_pct": 5.0,
            "kwh_per_kg": 0.53,
            "downtime_hours": 1.1,
            "status": "ok",
            "status_label": "В норме",
            "anomaly_note": "",
        },
        {
            "brigade_id": "BR-3",
            "master_name": "Мастер Громов",
            "display_name": "Бригада 3 (Громов)",
            "plan_tons": 5.1,
            "output_tons": 4.0,
            "plan_pct": 78.4,
            "scrap_pct": 10.4,
            "scrap_norm_pct": 3.4,
            "regrind_shrinkage_pct": 24.8,
            "kwh_per_kg": 0.84,
            "downtime_hours": 3.2,
            "status": "critical",
            "status_label": "Требует проверки",
            "anomaly_note": "Брак 10,4 % при норме 3,4 %, перерасход энергии 0,84 кВт·ч/кг и усушка дроблёнки 24,8 %",
        },
        {
            "brigade_id": "BR-4",
            "master_name": "Мастер Егоров",
            "display_name": "Бригада 4 (Егоров)",
            "plan_tons": 5.0,
            "output_tons": 4.9,
            "plan_pct": 98.0,
            "scrap_pct": 3.5,
            "scrap_norm_pct": 3.4,
            "regrind_shrinkage_pct": 5.1,
            "kwh_per_kg": 0.51,
            "downtime_hours": 1.3,
            "status": "ok",
            "status_label": "В норме",
            "anomaly_note": "",
        },
    ]

    warehouse_orders = [o for o in orders_pipeline if o["stage"] == "warehouse"]
    wh_ready_tons = round(sum(o["qty_kg"] for o in warehouse_orders) / 1000.0, 1)
    wh_ready_rolls = int(sum(o["qty_rolls"] for o in warehouse_orders))

    wh_issue_templates = [
        ("missing_qr", "Нет скана приёмки QR", 0.0),
        ("double_qr", "Двойной скан этикетки", 0.0),
        ("manual_weight", "Ручной ввод веса вместо автовесов", 1.8),
        ("heavy_core", "Тяжёлая втулка (+0,4 кг сверх нормы)", 0.4),
    ]
    warehouse_issues = []
    for i in range(12):
        wo = warehouse_orders[i % len(warehouse_orders)]
        itype, ilabel, delta = wh_issue_templates[i % len(wh_issue_templates)]
        warehouse_issues.append({
            "roll_code": f"RL-26-{273745 + i:06d}",
            "order_id": wo["order_id"],
            "order_code": wo["order_code"],
            "sku_code": wo["sku_code"],
            "sku_name": wo["sku_name"],
            "issue_type": itype,
            "issue_label": ilabel,
            "delta_kg": delta,
            "warehouse_clerk": ["Денисов", "Крылов", "Макаров", "Фролов"][i % 4],
            "day_offset": 0 if i < 8 else -1,
            "time": f"0{7 + (i % 2)}:{12 + i * 3:02d}" if i < 8 else f"18:{10 + i * 2:02d}",
        })

    production_24h = {
        "summary": {
            "output_tons": prod_out_24h,
            "plan_tons": prod_plan_24h,
            "plan_pct": prod_plan_pct_24h,
            "scrap_pct": prod_scrap_24h,
            "scrap_norm_pct": 3.4,
            "downtime_hours": prod_dt_24h,
            "warehouse_ready_tons": wh_ready_tons,
            "warehouse_ready_rolls": wh_ready_rolls,
            "missing_qr_today": 6,
            "double_qr_today": 9,
            "manual_weight_today": 28,
            "heavy_cores_today": 14,
        },
        "lines": lines_24h,
        "brigades": brigades_24h,
        "warehouse_issues": warehouse_issues,
    }

    # =========================================================================
    # 7. DECISIONS (6 items covering ALL 6 types: 2 urgent, 3 today, 1 later)
    # =========================================================================
    def _client_recent_payments_short(cid: int) -> list[dict[str, Any]]:
        out = []
        for p in payments_today:
            if p["client_id"] == cid:
                out.append({"pay_id": p["pay_id"], "day_offset": 0, "date_iso": None, "amount_rub": p["amount_rub"], "upd_code": p["matched_upd_code"]})
        rows = cur.execute(
            """
            SELECT p.pay_id, p.pay_date, p.amount_rub, COALESCE(u.upd_code, '') AS upd_code
            FROM bank_payments p
            LEFT JOIN shipments_upd u ON u.upd_id = p.matched_upd_id
            WHERE p.client_id = ?
            ORDER BY p.pay_date DESC, p.pay_id DESC
            LIMIT 4
            """,
            (cid,),
        ).fetchall()
        for r in rows:
            out.append({
                "pay_id": int(r["pay_id"]),
                "day_offset": None,
                "date_iso": r["pay_date"],
                "amount_rub": round(float(r["amount_rub"]), 2),
                "upd_code": r["upd_code"],
            })
        return out[:4]

    deb_44 = debtors_by_cid[44]
    ord_4210 = pipeline_by_id[4210]
    ord_4211 = pipeline_by_id[4211]
    ord_4212 = pipeline_by_id[4212]
    ord_4213 = pipeline_by_id[4213]
    deb_162 = debtors_by_cid[162]
    deb_251 = debtors_by_cid.get(251)
    deb_83 = debtors_by_cid.get(83)

    decisions = [
        {
            "id": "DEC-01",
            "type": "debtor_shipment",
            "title": "Отгрузка должнику",
            "severity": "critical",
            "urgency": "urgent",
            "deadline_text": "до 12:00",
            "entity_kind": "order",
            "entity_id": 4210,
            "entity_code": "ЗК-26-04210",
            "entity_name": "ООО «СибСнаб-Урал»",
            "client_id": 44,
            "client_name": "ООО «СибСнаб-Урал»",
            "amount_rub": 1240000.0,
            "amount_prefix": "",
            "metric_sub": "просрочка 34 дня",
            "context_line": "просрочка 34 дня · до 12:00",
            "initiator_id": "ADM-1",
            "initiator_name": "Соколова Е.",
            "reason_short": "Просрочка 34 дня и долг выше лимита 350 тыс. ₽",
            "approve_label": "Разрешить",
            "reject_label": "Отказать",
            "approve_toast": "Отгрузка по ЗК-26-04210 разрешена",
            "reject_toast": "Отгрузка по ЗК-26-04210 заблокирована",
            "details": {
                "client_debt_rub": deb_44["debt_rub"],
                "client_overdue_rub": deb_44["overdue_rub"],
                "overdue_days": deb_44["max_overdue_days"],
                "credit_limit_rub": deb_44["credit_limit_rub"],
                "limit_usage_pct": deb_44["limit_usage_pct"],
                "order_code": ord_4210["order_code"],
                "order_amount_rub": ord_4210["amount_rub"],
                "last_payments": _client_recent_payments_short(44),
                "explanation": (
                    "Заказ ЗК-26-04210 (термоусадка 5,85 т на 1,24 млн ₽) готов на складе, машина ожидает погрузку в 13:00. "
                    "У клиента открытый долг 4,09 млн ₽ при лимите 350 тыс. ₽, максимальная просрочка 34 дня. "
                    "Сегодня утром поступила частичная оплата 503 720 ₽ по УПД-26-03498, но просрочка по остальным отгрузкам не закрыта."
                ),
            },
        },
        {
            "id": "DEC-02",
            "type": "discount_below_price",
            "title": "Скидка 12 % ниже прайса",
            "severity": "critical",
            "urgency": "urgent",
            "deadline_text": "до 12:00",
            "entity_kind": "order",
            "entity_id": 4211,
            "entity_code": "ЗК-26-04211",
            "entity_name": "ЗК-26-04211",
            "client_id": 251,
            "client_name": clients_by_id[251]["name"],
            "amount_rub": -148000.0,
            "amount_prefix": "",
            "amount_text": "\u2212148\u00a0тыс.\u00a0₽ маржи",
            "metric_sub": "\u2212148\u00a0тыс.\u00a0₽ маржи",
            "context_line": "клиент ждёт ответа 2 ч · до 12:00",
            "initiator_id": "ADM-4",
            "initiator_name": "Кузнецова И.",
            "reason_short": "Скидка 12 % при пороге 5,5 % без согласования",
            "approve_label": "Согласовать",
            "reject_label": "Отклонить",
            "approve_toast": "Скидка по ЗК-26-04211 согласована",
            "reject_toast": "Скидка по ЗК-26-04211 отклонена, возвращён прайс",
            "details": {
                "client_debt_rub": deb_251["debt_rub"] if deb_251 else 0.0,
                "client_overdue_rub": deb_251["overdue_rub"] if deb_251 else 0.0,
                "overdue_days": deb_251["max_overdue_days"] if deb_251 else 0,
                "credit_limit_rub": float(clients_by_id[251]["credit_limit_rub"]),
                "order_code": ord_4211["order_code"],
                "order_amount_rub": ord_4211["amount_rub"],
                "list_price_rub_kg": ord_4211["list_price_rub_kg"],
                "unit_price_rub_kg": ord_4211["unit_price_rub_kg"],
                "discount_pct": 12.0,
                "margin_loss_rub": 148000.0,
                "last_payments": _client_recent_payments_short(251),
                "explanation": (
                    "Менеджер Кузнецова И. оформила заказ ЗК-26-04211 для ООО «УралРитейл-Казань» (4,1 т флексопечати) "
                    "по цене 264 ₽/кг вместо актуального прайса 300 ₽/кг. Скидка 12 % превышает лимит менеджера (5,5 %) "
                    "и снижает маржу сделки на 148 тыс. ₽."
                ),
            },
        },
        {
            "id": "DEC-03",
            "type": "rush_order",
            "title": "Срочный заказ вне очереди",
            "severity": "warning",
            "urgency": "today",
            "deadline_text": "до 15:00",
            "entity_kind": "order",
            "entity_id": 4212,
            "entity_code": "ЗК-26-04212",
            "entity_name": "АО «ПищеПром-Пермь» · 2,2 т",
            "client_id": 83,
            "client_name": clients_by_id[83]["name"],
            "amount_rub": ord_4212["amount_rub"],
            "amount_prefix": "",
            "metric_sub": "сдвигает 3 заказа",
            "context_line": "сдвигает 3 заказа · решить до 15:00",
            "initiator_id": "ADM-2",
            "initiator_name": "Морозова А.",
            "reason_short": "Переналадка флексомашины сдвигает 3 плановых заказа",
            "approve_label": "Принять",
            "reject_label": "Отклонить",
            "approve_toast": "Срочный заказ ЗК-26-04212 поставлен в приоритет",
            "reject_toast": "Заказ ЗК-26-04212 оставлен в плановой очереди",
            "details": {
                "client_debt_rub": deb_83["debt_rub"] if deb_83 else 0.0,
                "client_overdue_rub": deb_83["overdue_rub"] if deb_83 else 0.0,
                "overdue_days": deb_83["max_overdue_days"] if deb_83 else 0,
                "credit_limit_rub": float(clients_by_id[83]["credit_limit_rub"]),
                "order_code": ord_4212["order_code"],
                "order_amount_rub": ord_4212["amount_rub"],
                "shifted_orders": ["ЗК-26-04231", "ЗК-26-04234", "ЗК-26-04238"],
                "last_payments": _client_recent_payments_short(83),
                "explanation": (
                    "Ключевой клиент федеральной сети АО «ПищеПром-Пермь» запросил экстренный выпуск 2,2 т флексоупаковки "
                    "на завтра (полный прайс 286 ₽/кг, высокая маржа 30,1 %). Постановка вне очереди сдвинет отгрузку "
                    "трёх текущих заказов (ЗК-26-04231, ЗК-26-04234, ЗК-26-04238) на 1 рабочий день."
                ),
            },
        },
        {
            "id": "DEC-04",
            "type": "shipment_no_prepayment",
            "title": "Отгрузка без предоплаты",
            "severity": "warning",
            "urgency": "today",
            "deadline_text": "до 16:00",
            "entity_kind": "order",
            "entity_id": 4213,
            "entity_code": "ЗК-26-04213",
            "entity_name": clients_by_id[200]["name"],
            "client_id": 200,
            "client_name": clients_by_id[200]["name"],
            "amount_rub": ord_4213["amount_rub"],
            "amount_prefix": "",
            "metric_sub": "клиент на предоплате",
            "context_line": "машина на погрузке · до 16:00",
            "initiator_id": "ADM-3",
            "initiator_name": "Волкова Н.",
            "reason_short": "У клиента 100 % предоплата, платёж ещё не зачислен",
            "approve_label": "Разрешить",
            "reject_label": "Задержать",
            "approve_toast": "Отгрузка по ЗК-26-04213 разрешена под гарантийное письмо",
            "reject_toast": "Отгрузка по ЗК-26-04213 задержана до поступления оплаты",
            "details": {
                "client_debt_rub": 0.0,
                "client_overdue_rub": 0.0,
                "overdue_days": 0,
                "credit_limit_rub": 0.0,
                "order_code": ord_4213["order_code"],
                "order_amount_rub": ord_4213["amount_rub"],
                "last_payments": _client_recent_payments_short(200),
                "explanation": (
                    "ТД «ФлексоТрейд-МСК» работает строго на условиях 100 % предоплаты (кредитный лимит 0 ₽). "
                    "Заказ ЗК-26-04213 на 684 тыс. ₽ готов, клиент прислал платёжное поручение без отметки банка "
                    "и просит отпустить машину до вечернего зачисления."
                ),
            },
        },
        {
            "id": "DEC-05",
            "type": "anomalous_shift",
            "title": "Аномальная ночная смена",
            "severity": "warning",
            "urgency": "today",
            "deadline_text": "до 18:00",
            "entity_kind": "production",
            "entity_id": "BR-3",
            "entity_code": "BR-3",
            "entity_name": "Бригада 3 (Громов) · Экструдер Cast-1",
            "client_id": None,
            "client_name": "",
            "amount_rub": 92400.0,
            "amount_prefix": "",
            "amount_text": "92\u00a0тыс.\u00a0₽ потерь",
            "metric_sub": "брак 10,4 % при норме 3,4 %",
            "context_line": "расход энергии +28 % к норме · сегодня",
            "initiator_id": "PROD-1",
            "initiator_name": "Степанов В. И.",
            "reason_short": "Расход 0,84 кВт·ч/кг и брак 10,4 % в ночную смену",
            "approve_label": "Взять на проверку",
            "reject_label": "Закрыть",
            "approve_toast": "Ночная смена Бригады 3 направлена на разбор",
            "reject_toast": "Замечание по ночной смене закрыто",
            "details": {
                "client_debt_rub": 0.0,
                "client_overdue_rub": 0.0,
                "overdue_days": 0,
                "credit_limit_rub": 0.0,
                "brigade_id": "BR-3",
                "machine_code": "EXT-01",
                "scrap_pct": 10.4,
                "scrap_norm_pct": 3.4,
                "kwh_per_kg": 0.84,
                "kwh_norm": 0.72,
                "regrind_shrinkage_pct": 24.8,
                "last_payments": [],
                "explanation": (
                    "В ночной смене Бригады 3 (мастер Громов) на линии Экструдер Cast-1 зафиксирован выпуск 4,4 т "
                    "при плане 5,2 т, удельный расход энергии составил 0,84 кВт·ч/кг (при норме до 0,72), а доля брака — "
                    "10,4 % с недостачей дроблёнки 24,8 %. Расчётные прямые потери за смену — 92,4 тыс. ₽."
                ),
            },
        },
        {
            "id": "DEC-06",
            "type": "bad_debt_writeoff",
            "title": "Списание безнадёжного долга",
            "severity": "info",
            "urgency": "later",
            "deadline_text": "до конца недели",
            "entity_kind": "upd",
            "entity_id": 678,
            "entity_code": "УПД-26-00678",
            "entity_name": "ГК «УралЛогистик-Челябинск»",
            "client_id": 162,
            "client_name": clients_by_id[162]["name"],
            "amount_rub": 538731.0,
            "amount_prefix": "",
            "metric_sub": "просрочка 229 дней",
            "context_line": "без оплат 7 месяцев · можно позже",
            "initiator_id": "ACC-1",
            "initiator_name": "Белова О.",
            "reason_short": "Долг по УПД-26-00678 не погашен 229 дней",
            "approve_label": "Списать в резерв",
            "reject_label": "В юротдел",
            "approve_toast": "Долг по УПД-26-00678 переведён в резерв",
            "reject_toast": "Документы по УПД-26-00678 переданы юристам",
            "details": {
                "client_debt_rub": deb_162["debt_rub"],
                "client_overdue_rub": deb_162["overdue_rub"],
                "overdue_days": deb_162["max_overdue_days"],
                "credit_limit_rub": deb_162["credit_limit_rub"],
                "upd_code": "УПД-26-00678",
                "last_payments": _client_recent_payments_short(162),
                "explanation": (
                    "Остаток задолженности по отгрузке УПД-26-00678 (538 731 ₽) не погашается с мая, "
                    "контрагент не подписывает акт сверки. Бухгалтерия предлагает создать резерв по сомнительным долгам "
                    "либо передать пакет в арбитражный суд."
                ),
            },
        },
    ]

    # =========================================================================
    # 8. PERIOD AGGREGATES (today / week / month / year)
    # =========================================================================
    def _delta_pct(curr: float, prev: float) -> float:
        if prev <= 0:
            return 0.0
        return round((curr - prev) / prev * 100.0, 1)

    week_cash = round(sum(d["amount_rub"] for d in cash_daily[-7:]), 2)
    prev_week_cash = round(sum(d["amount_rub"] for d in cash_daily[-14:-7]), 2)
    week_cash_cnt = sum(d["count"] for d in cash_daily[-7:])

    week_ship_rub = round(sum(d["amount_rub"] for d in shipments_daily[-7:]), 2)
    prev_week_ship_rub = round(sum(d["amount_rub"] for d in shipments_daily[-14:-7]), 2)
    week_ship_tons = round(sum(d["tons"] for d in shipments_daily[-7:]), 1)
    week_ship_cnt = sum(d["count"] for d in shipments_daily[-7:])

    week_ord_rub = round(sum(d["amount_rub"] for d in orders_daily[-7:]), 2)
    prev_week_ord_rub = round(sum(d["amount_rub"] for d in orders_daily[-14:-7]), 2)
    week_ord_tons = round(sum(d["tons"] for d in orders_daily[-7:]), 1)
    week_ord_cnt = sum(d["count"] for d in orders_daily[-7:])

    month_cash = round(sum(d["amount_rub"] for d in cash_daily[-30:]), 2)
    prev_month_cash = round(sum(d["amount_rub"] for d in cash_daily[-60:-30]), 2)
    month_cash_cnt = sum(d["count"] for d in cash_daily[-30:])

    month_ship_rub = round(sum(d["amount_rub"] for d in shipments_daily[-30:]), 2)
    prev_month_ship_rub = round(sum(d["amount_rub"] for d in shipments_daily[-60:-30]), 2)
    month_ship_tons = round(sum(d["tons"] for d in shipments_daily[-30:]), 1)
    month_ship_cnt = sum(d["count"] for d in shipments_daily[-30:])

    month_ord_rub = round(sum(d["amount_rub"] for d in orders_daily[-30:]), 2)
    prev_month_ord_rub = round(sum(d["amount_rub"] for d in orders_daily[-60:-30]), 2)
    month_ord_tons = round(sum(d["tons"] for d in orders_daily[-30:]), 1)
    month_ord_cnt = sum(d["count"] for d in orders_daily[-30:])

    ann = ctx["annual_totals"]
    unanswered_45m = sum(1 for m in intake_today if m["wait_minutes"] > 45)
    ann_prod_scrap_pct = round(
        ann["prod_scrap_tons"] / max(ann["prod_output_tons"] + ann["prod_scrap_tons"], 1.0) * 100.0,
        1,
    )

    periods = {
        "today": {
            "key": "today",
            "label": "Сегодня",
            "compare_label": "к среднему за 4 недели",
            "cash_rub": today_cash_total,
            "cash_count": today_cash_count,
            "cash_baseline_rub": avg_workday_cash_rub,
            "cash_delta_pct": _delta_pct(today_cash_total, avg_workday_cash_rub),
            "shipments_tons": today_ship_tons,
            "shipments_rub": today_ship_rub,
            "shipments_count": today_ship_count,
            "shipments_baseline_rub": avg_workday_ship_rub,
            "shipments_delta_pct": _delta_pct(today_ship_rub, avg_workday_ship_rub),
            "orders_count": today_ord_count,
            "orders_rub": today_ord_rub,
            "orders_tons": today_ord_tons,
            "orders_baseline_rub": avg_workday_ord_rub,
            "orders_delta_pct": _delta_pct(today_ord_rub, avg_workday_ord_rub),
            "intake_unanswered_45m": unanswered_45m,
            "overdue_debt_rub": total_overdue_rub,
            "total_debt_rub": total_debt_rub,
            "overdue_delta_rub": debtors_obj["buckets"]["overdue_delta_week_rub"],
            "overdue_delta_label": "за неделю",
            "production": {
                "output_tons": prod_out_24h,
                "plan_tons": prod_plan_24h,
                "plan_pct": prod_plan_pct_24h,
                "scrap_pct": prod_scrap_24h,
                "scrap_norm_pct": 3.4,
                "downtime_hours": prod_dt_24h,
            },
        },
        "week": {
            "key": "week",
            "label": "Неделя",
            "compare_label": "к прошлой неделе",
            "cash_rub": week_cash,
            "cash_count": week_cash_cnt,
            "cash_baseline_rub": prev_week_cash,
            "cash_delta_pct": _delta_pct(week_cash, prev_week_cash),
            "shipments_tons": week_ship_tons,
            "shipments_rub": week_ship_rub,
            "shipments_count": week_ship_cnt,
            "shipments_baseline_rub": prev_week_ship_rub,
            "shipments_delta_pct": _delta_pct(week_ship_rub, prev_week_ship_rub),
            "orders_count": week_ord_cnt,
            "orders_rub": week_ord_rub,
            "orders_tons": week_ord_tons,
            "orders_baseline_rub": prev_week_ord_rub,
            "orders_delta_pct": _delta_pct(week_ord_rub, prev_week_ord_rub),
            "intake_unanswered_45m": unanswered_45m,
            "overdue_debt_rub": total_overdue_rub,
            "total_debt_rub": total_debt_rub,
            "overdue_delta_rub": debtors_obj["buckets"]["overdue_delta_week_rub"],
            "overdue_delta_label": "за неделю",
            "production": {
                "output_tons": round(prod_out_24h * 6.8, 1),
                "plan_tons": round(prod_plan_24h * 6.8, 1),
                "plan_pct": round((prod_out_24h * 6.8) / (prod_plan_24h * 6.8) * 100.0, 1),
                "scrap_pct": 4.9,
                "scrap_norm_pct": 3.4,
                "downtime_hours": round(prod_dt_24h * 6.5, 1),
            },
        },
        "month": {
            "key": "month",
            "label": "Месяц",
            "compare_label": "к прошлому месяцу",
            "cash_rub": month_cash,
            "cash_count": month_cash_cnt,
            "cash_baseline_rub": prev_month_cash,
            "cash_delta_pct": _delta_pct(month_cash, prev_month_cash),
            "shipments_tons": month_ship_tons,
            "shipments_rub": month_ship_rub,
            "shipments_count": month_ship_cnt,
            "shipments_baseline_rub": prev_month_ship_rub,
            "shipments_delta_pct": _delta_pct(month_ship_rub, prev_month_ship_rub),
            "orders_count": month_ord_cnt,
            "orders_rub": month_ord_rub,
            "orders_tons": month_ord_tons,
            "orders_baseline_rub": prev_month_ord_rub,
            "orders_delta_pct": _delta_pct(month_ord_rub, prev_month_ord_rub),
            "intake_unanswered_45m": unanswered_45m,
            "overdue_debt_rub": total_overdue_rub,
            "total_debt_rub": total_debt_rub,
            "overdue_delta_rub": 3850000.0,
            "overdue_delta_label": "за месяц",
            "production": {
                "output_tons": round(prod_out_24h * 28.4, 1),
                "plan_tons": round(prod_plan_24h * 28.4, 1),
                "plan_pct": round((prod_out_24h * 28.4) / (prod_plan_24h * 28.4) * 100.0, 1),
                "scrap_pct": 4.7,
                "scrap_norm_pct": 3.4,
                "downtime_hours": round(prod_dt_24h * 27.6, 1),
            },
        },
        "year": {
            "key": "year",
            "label": "Год",
            "compare_label": "к прошлому году",
            "cash_rub": ann["cash_rub"],
            "cash_count": ann["cash_count"],
            "cash_baseline_rub": round(ann["cash_rub"] / 1.114, 2),
            "cash_delta_pct": 11.4,
            "shipments_tons": ann["ship_tons"],
            "shipments_rub": round(float(report["meta"]["revenue_no_vat_rub"]), 2),
            "shipments_count": ann["ship_count"],
            "shipments_baseline_rub": round(float(report["meta"]["revenue_no_vat_rub"]) / 1.092, 2),
            "shipments_delta_pct": 9.2,
            "orders_count": ann["orders_count"],
            "orders_rub": ann["orders_rub"],
            "orders_tons": ann["orders_tons"],
            "orders_baseline_rub": round(ann["orders_rub"] / 1.087, 2),
            "orders_delta_pct": 8.7,
            "intake_unanswered_45m": unanswered_45m,
            "overdue_debt_rub": total_overdue_rub,
            "total_debt_rub": total_debt_rub,
            "overdue_delta_rub": 4900000.0,
            "overdue_delta_label": "за год",
            "production": {
                "output_tons": ann["prod_output_tons"],
                "plan_tons": ann["prod_plan_tons"],
                "plan_pct": round(ann["prod_output_tons"] / max(ann["prod_plan_tons"], 1.0) * 100.0, 1),
                "scrap_pct": ann_prod_scrap_pct,
                "scrap_norm_pct": 3.4,
                "downtime_hours": ann["prod_downtime_hours"],
            },
        },
    }

    # =========================================================================
    # 9. EVENTS FEED (30 events for today day_offset=0 and yesterday day_offset=-1)
    # =========================================================================
    events: list[dict[str, Any]] = [
        {
            "id": "EVT-01",
            "day_offset": 0,
            "time": "09:11",
            "kind": "payment",
            "tone": "ok",
            "text": f"Поступил платёж от {payments_today[0]['payer_name']} — сопоставлен с {payments_today[0]['matched_upd_code']}",
            "entity_kind": "payment",
            "entity_id": payments_today[0]["pay_id"],
            "entity_code": payments_today[0]["matched_upd_code"],
            "client_id": payments_today[0]["client_id"],
            "amount_rub": payments_today[0]["amount_rub"],
        },
        {
            "id": "EVT-02",
            "day_offset": 0,
            "time": "09:09",
            "kind": "payment",
            "tone": "warning",
            "text": f"Неразнесённый платёж от {payments_today[1]['payer_name']} — предложен {payments_today[1]['matched_upd_code']} ({payments_today[1]['confidence_pct']} %)",
            "entity_kind": "payment",
            "entity_id": payments_today[1]["pay_id"],
            "entity_code": payments_today[1]["matched_upd_code"],
            "client_id": payments_today[1]["client_id"],
            "amount_rub": payments_today[1]["amount_rub"],
        },
        {
            "id": "EVT-03",
            "day_offset": 0,
            "time": "09:02",
            "kind": "payment",
            "tone": "ok",
            "text": "Поступил платёж 503\u202f720\u00a0₽ от ООО «СибСнаб-Урал» — сопоставлен с УПД-26-03498",
            "entity_kind": "payment",
            "entity_id": 7061,
            "entity_code": "УПД-26-03498",
            "client_id": 44,
            "amount_rub": 503720.0,
        },
        {
            "id": "EVT-04",
            "day_offset": 0,
            "time": "08:56",
            "kind": "decision",
            "tone": "critical",
            "text": "Запрос на отгрузку должнику ООО «СибСнаб-Урал» по ЗК-26-04210 (просрочка 34 дня)",
            "entity_kind": "order",
            "entity_id": 4210,
            "entity_code": "ЗК-26-04210",
            "client_id": 44,
            "amount_rub": 1240000.0,
        },
        {
            "id": "EVT-05",
            "day_offset": 0,
            "time": "08:52",
            "kind": "shipment",
            "tone": "ok",
            "text": f"Отгружен заказ {shipped_today_orders[0]['order_code']} для {shipped_today_orders[0]['client_name']} ({today_upds[0]['upd_code']})",
            "entity_kind": "upd",
            "entity_id": today_upds[0]["upd_id"],
            "entity_code": today_upds[0]["upd_code"],
            "client_id": today_upds[0]["client_id"],
            "amount_rub": today_upds[0]["amount_with_vat_rub"],
        },
        {
            "id": "EVT-06",
            "day_offset": 0,
            "time": "08:47",
            "kind": "intake",
            "tone": "warning",
            "text": "Новая заявка из WhatsApp: ООО «МегаПак-Урал», термоусадка, ~4,8 т — требует уточнения ТЗ",
            "entity_kind": "client",
            "entity_id": 47,
            "entity_code": "INT-01",
            "client_id": 47,
            "amount_rub": 1017600.0,
        },
        {
            "id": "EVT-07",
            "day_offset": 0,
            "time": "08:44",
            "kind": "payment",
            "tone": "warning",
            "text": f"Платёж от третьего лица ({payments_today[4]['payer_name']}) за {payments_today[4]['client_name']} — ждёт подтверждения",
            "entity_kind": "payment",
            "entity_id": 7064,
            "entity_code": next(p["matched_upd_code"] for p in payments_today if p["pay_id"] == 7064),
            "client_id": next(p["client_id"] for p in payments_today if p["pay_id"] == 7064),
            "amount_rub": next(p["amount_rub"] for p in payments_today if p["pay_id"] == 7064),
        },
        {
            "id": "EVT-08",
            "day_offset": 0,
            "time": "08:35",
            "kind": "shipment",
            "tone": "ok",
            "text": f"Отгружен заказ {shipped_today_orders[1]['order_code']} для {shipped_today_orders[1]['client_name']} ({today_upds[1]['upd_code']})",
            "entity_kind": "upd",
            "entity_id": today_upds[1]["upd_id"],
            "entity_code": today_upds[1]["upd_code"],
            "client_id": today_upds[1]["client_id"],
            "amount_rub": today_upds[1]["amount_with_vat_rub"],
        },
        {
            "id": "EVT-09",
            "day_offset": 0,
            "time": "08:28",
            "kind": "decision",
            "tone": "critical",
            "text": "Скидка 12 % в заказе ЗК-26-04211 (Кузнецова И.) — отправлено на согласование директору",
            "entity_kind": "order",
            "entity_id": 4211,
            "entity_code": "ЗК-26-04211",
            "client_id": 251,
            "amount_rub": ord_4211["amount_rub"],
        },
        {
            "id": "EVT-10",
            "day_offset": 0,
            "time": "08:25",
            "kind": "intake",
            "tone": "warning",
            "text": "Ошибка спецификации в заявке ООО «УралЛогистик-Урал»: втулка 152 мм для стрейча",
            "entity_kind": "client",
            "entity_id": 42,
            "entity_code": "INT-03",
            "client_id": 42,
            "amount_rub": None,
        },
        {
            "id": "EVT-11",
            "day_offset": 0,
            "time": "08:19",
            "kind": "production",
            "tone": "critical",
            "text": "Аномалия ночной смены: Бригада 3 (Громов), брак 10,4 % и расход энергии 0,84 кВт·ч/кг",
            "entity_kind": "production",
            "entity_id": "BR-3",
            "entity_code": "BR-3",
            "client_id": None,
            "amount_rub": 92400.0,
        },
        {
            "id": "EVT-12",
            "day_offset": 0,
            "time": "08:14",
            "kind": "shipment",
            "tone": "ok",
            "text": f"Отгружен заказ {shipped_today_orders[2]['order_code']} для {shipped_today_orders[2]['client_name']} ({today_upds[2]['upd_code']})",
            "entity_kind": "upd",
            "entity_id": today_upds[2]["upd_id"],
            "entity_code": today_upds[2]["upd_code"],
            "client_id": today_upds[2]["client_id"],
            "amount_rub": today_upds[2]["amount_with_vat_rub"],
        },
        {
            "id": "EVT-13",
            "day_offset": 0,
            "time": "08:05",
            "kind": "decision",
            "tone": "warning",
            "text": "Срочный заказ вне очереди ЗК-26-04212 от АО «ПищеПром-Пермь» (2,2 т флексо)",
            "entity_kind": "order",
            "entity_id": 4212,
            "entity_code": "ЗК-26-04212",
            "client_id": 83,
            "amount_rub": ord_4212["amount_rub"],
        },
        {
            "id": "EVT-14",
            "day_offset": 0,
            "time": "08:01",
            "kind": "decision",
            "tone": "warning",
            "text": "Запрос на отгрузку без предоплаты ЗК-26-04213 — ТД «ФлексоТрейд-МСК»",
            "entity_kind": "order",
            "entity_id": 4213,
            "entity_code": "ЗК-26-04213",
            "client_id": 200,
            "amount_rub": ord_4213["amount_rub"],
        },
    ]

    # Add 4 more today events (total 18 today) from today's payments & shipments
    extra_today_times = ["07:56", "07:51", "07:45", "07:38"]
    for i, t_str in enumerate(extra_today_times):
        u = today_upds[3 + i]
        events.append({
            "id": f"EVT-{15 + i:02d}",
            "day_offset": 0,
            "time": t_str,
            "kind": "shipment",
            "tone": "ok",
            "text": f"Отгружен заказ {u['order_code']} для {u['client_name']} ({u['upd_code']})",
            "entity_kind": "upd",
            "entity_id": u["upd_id"],
            "entity_code": u["upd_code"],
            "client_id": u["client_id"],
            "amount_rub": u["amount_with_vat_rub"],
        })

    # Add 12 yesterday events (day_offset: -1, EVT-19..EVT-30) referencing real pipeline orders / forensic items
    yest_times = ["19:40", "18:55", "18:12", "17:34", "16:48", "16:05", "15:22", "14:40", "13:15", "11:50", "10:30", "09:20"]
    for i, t_str in enumerate(yest_times):
        evt_num = 19 + i
        if i % 3 == 0:
            o = orders_pipeline[20 + i]
            events.append({
                "id": f"EVT-{evt_num:02d}",
                "day_offset": -1,
                "time": t_str,
                "kind": "intake",
                "tone": "info",
                "text": f"Оформлен заказ {o['order_code']} для {o['client_name']} ({o['sku_name']})",
                "entity_kind": "order",
                "entity_id": o["order_id"],
                "entity_code": o["order_code"],
                "client_id": o["client_id"],
                "amount_rub": o["amount_rub"],
            })
        elif i % 3 == 1:
            o = warehouse_orders[(i + 2) % len(warehouse_orders)]
            events.append({
                "id": f"EVT-{evt_num:02d}",
                "day_offset": -1,
                "time": t_str,
                "kind": "production",
                "tone": "ok",
                "text": f"Заказ {o['order_code']} ({o['client_name']}) принят на склад готовой продукции",
                "entity_kind": "order",
                "entity_id": o["order_id"],
                "entity_code": o["order_code"],
                "client_id": o["client_id"],
                "amount_rub": o["amount_rub"],
            })
        else:
            d = debtor_items[(i + 1) % 12]
            events.append({
                "id": f"EVT-{evt_num:02d}",
                "day_offset": -1,
                "time": t_str,
                "kind": "claim" if i == 11 else "payment",
                "tone": "warning" if i == 11 else "info",
                "text": (
                    f"Направлено напоминание об оплате клиенту {d['name']} (просрочка {d['max_overdue_days']} дн.)"
                    if d["max_overdue_days"] > 0
                    else f"Сверены взаиморасчёты с клиентом {d['name']}"
                ),
                "entity_kind": "client",
                "entity_id": d["client_id"],
                "entity_code": d["inn"],
                "client_id": d["client_id"],
                "amount_rub": d["overdue_rub"] if d["overdue_rub"] > 0 else d["debt_rub"],
            })

    # Fix EVT-07 payer_name accurately from pay_id=7064
    p7064 = next(p for p in payments_today if p["pay_id"] == 7064)
    events[6]["text"] = f"Платёж от третьего лица ({p7064['payer_name']}) за {p7064['client_name']} — ждёт подтверждения"
    events[6]["entity_code"] = p7064["matched_upd_code"]
    events[6]["client_id"] = p7064["client_id"]
    events[6]["amount_rub"] = p7064["amount_rub"]

    # =========================================================================
    # 10. ASSEMBLE `today.json`
    # =========================================================================
    today_feed: dict[str, Any] = {
        "meta": {
            "seed": seed,
            "as_of_time": AS_OF_TIME,
            "enterprise_name": profile_raw["enterprise"]["name"],
            "enterprise_inn": profile_raw["enterprise"]["inn"],
            "director_name": "Ершов Андрей Павлович",
            "director_short": "Ершов А. П.",
            "director_initials": "АЕ",
            "avg_workday_rub": avg_workday_cash_rub,
            "avg_workday_cash_rub": avg_workday_cash_rub,
            "avg_workday_shipments_rub": avg_workday_ship_rub,
            "avg_workday_shipments_tons": avg_workday_ship_tons,
            "avg_workday_orders_rub": avg_workday_ord_rub,
            "avg_workday_orders_count": avg_workday_ord_cnt,
        },
        "periods": periods,
        "cash_daily": cash_daily,
        "shipments_daily": shipments_daily,
        "orders_daily": orders_daily,
        "intake_today": intake_today,
        "orders_pipeline": orders_pipeline,
        "pipeline_summary": pipeline_summary,
        "payments_today": payments_today,
        "decisions": decisions,
        "debtors": debtors_obj,
        "production_24h": production_24h,
        "events": events,
    }

    # =========================================================================
    # 11. ASSEMBLE `entities.json` (< 900 KB)
    # =========================================================================
    # 11a. ALL 484 clients (omit sparse optional dup/alias fields when empty to stay well under 900 KB)
    entities_clients: list[dict[str, Any]] = []
    for c in ctx["clients_rows"]:
        cid = int(c["client_id"])
        ost = ctx["order_stats"].get(cid, {})
        deb = debtors_by_cid.get(cid)
        can_id = ctx["dup_map"].get(cid)
        can_name = clients_by_id[can_id]["name"] if can_id and can_id in clients_by_id else None
        rec: dict[str, Any] = {
            "client_id": cid,
            "name": c["name"],
            "inn": c["inn"] or "",
            "kpp": c["kpp"] or "",
            "segment": c["segment"],
            "tax_regime": c["tax_regime"],
            "credit_limit_rub": round(float(c["credit_limit_rub"] or 0.0), 2),
            "payment_terms_days": int(c["payment_terms_days"] or 0),
            "primary_admin_id": ctx["primary_admin"].get(cid, "ADM-1"),
            "annual_revenue_rub": round(float(ctx["annual_rev"].get(cid, 0.0)), 2),
            "orders_cnt": int(ost.get("orders_cnt", 0)),
            "debt_rub": deb["debt_rub"] if deb else 0.0,
            "overdue_rub": deb["overdue_rub"] if deb else 0.0,
            "max_overdue_days": deb["max_overdue_days"] if deb else 0,
            "last_order_date": ost.get("last_order_date") or "",
            "avg_discount_pct": round(float(ost.get("avg_disc_pct") or 0.0), 1),
            "avg_pay_days": ctx["avg_pay_days_map"].get(cid, float(c["payment_terms_days"] or 0)),
            "monthly_rev_12m": ctx["monthly_rev"].get(cid, [0] * 12),
        }
        if c["linked_payer_name"]:
            rec["linked_payer_name"] = c["linked_payer_name"]
        if can_id is not None:
            rec["duplicate_of_id"] = can_id
            rec["duplicate_of_name"] = can_name
            rec["duplicate_reason"] = ctx["dup_reasons"].get(cid, "")
        aliases = ctx["aliases_by_canonical"].get(cid)
        if aliases:
            rec["aliases"] = aliases
        entities_clients.append(rec)

    # 11b. Forensic metadata indexes from full_backtest_report.json
    adm_rep = report["full_v2"]["admin"]
    acc_rep = report["full_v2"]["accounting"]

    price_leak_by_oid = {int(x["order_id"]): x for x in adm_rep["sample_price_leaks"]}
    bad_spec_by_oid = {int(x["order_id"]): x for x in adm_rep["sample_bad_specs"]}
    dup_ord_by_oid = {int(x["order_id"]): x for x in adm_rep["sample_dup_orders"]}

    forensic_order_ids = sorted(set(price_leak_by_oid) | set(bad_spec_by_oid) | set(dup_ord_by_oid))

    weight_ub_by_uid = {int(x["upd_id"]): x for x in acc_rep["sample_weight_underbill"]}
    vat_err_by_uid = {int(x["upd_id"]): x for x in acc_rep["sample_vat_errors"]}
    overlim_by_uid = {int(x["upd_id"]): x for x in acc_rep["sample_overlimit"]}
    cash_leak_by_uid = {int(x["upd_id"]): x for x in acc_rep["sample_cash_leaks"]}
    auto_pay_by_pid = {int(x["pay_id"]): x for x in acc_rep["sample_auto_matched"]}

    # Collect required historical UPD IDs: forensic + payments_today + decisions + auto_matched
    required_upd_ids: set[int] = (
        set(weight_ub_by_uid)
        | set(vat_err_by_uid)
        | set(overlim_by_uid)
        | set(cash_leak_by_uid)
        | {3498, 678}
        | {int(p["matched_upd_id"]) for p in payments_today if p.get("matched_upd_id")}
        | {int(x["matched_upd_id"]) for x in acc_rep["sample_auto_matched"] if x.get("matched_upd_id")}
    )

    # Also grab 60 claims (prioritizing ukd_issued = 0)
    claim_rows = [
        dict(r)
        for r in cur.execute(
            """
            SELECT cl.*, u.upd_code, o.order_code, c.name AS client_name
            FROM claims_and_returns cl
            JOIN shipments_upd u ON u.upd_id = cl.upd_id
            JOIN sales_orders o ON o.order_id = cl.order_id
            JOIN clients c ON c.client_id = cl.client_id
            ORDER BY cl.ukd_issued ASC, cl.claim_amount_rub DESC, cl.claim_id DESC
            LIMIT 60
            """
        ).fetchall()
    ]
    entities_claims: list[dict[str, Any]] = []
    claim_ids_by_upd: dict[int, list[int]] = defaultdict(list)
    for cl in claim_rows:
        uid = int(cl["upd_id"])
        cid_cl = int(cl["claim_id"])
        claim_ids_by_upd[uid].append(cid_cl)
        ukd_ok = bool(cl["ukd_issued"])
        amt = round(float(cl["claim_amount_rub"]), 2)
        entities_claims.append({
            "claim_id": cid_cl,
            "claim_date": cl["claim_date"],
            "upd_id": uid,
            "upd_code": cl["upd_code"],
            "order_id": int(cl["order_id"]),
            "order_code": cl["order_code"],
            "client_id": int(cl["client_id"]),
            "client_name": cl["client_name"],
            "claim_type": cl["claim_type"],
            "claimed_kg": round(float(cl["claimed_kg"]), 1),
            "claim_amount_rub": amt,
            "vat_overpaid_rub": round(amt * 22.0 / 122.0, 2) if not ukd_ok else 0.0,
            "ukd_issued": ukd_ok,
            "status": cl["status"],
        })

    # Add recent DB UPDs to reach ~205 total UPDs (including 9 today_upds)
    recent_upd_fill = [
        int(r[0])
        for r in cur.execute(
            """
            SELECT upd_id FROM shipments_upd
            ORDER BY ship_date DESC, upd_id DESC
            LIMIT 120
            """
        ).fetchall()
    ]
    # Also prioritize UPDs belonging to top 15 debtors & decision clients
    key_cids = [44, 162, 47, 83, 200, 251] + [d["client_id"] for d in debtor_items[:12]]
    placeholders_c = ",".join("?" for _ in key_cids)
    key_client_upds = [
        int(r[0])
        for r in cur.execute(
            f"SELECT upd_id FROM shipments_upd WHERE client_id IN ({placeholders_c}) ORDER BY ship_date DESC LIMIT 50",
            key_cids,
        ).fetchall()
    ]
    for uid in key_client_upds + recent_upd_fill:
        if len(required_upd_ids) >= 188:
            break
        required_upd_ids.add(uid)

    # Ensure every forensic order & key client orders are included (~255 total orders = 82 pipeline + ~173 DB)
    required_order_ids: set[int] = set(forensic_order_ids)
    # Include orders referenced by required_upd_ids (up to cap) + key client recent orders
    if required_upd_ids:
        ph_u = ",".join("?" for _ in required_upd_ids)
        upd_order_rows = cur.execute(
            f"SELECT DISTINCT order_id FROM shipments_upd WHERE upd_id IN ({ph_u})",
            list(required_upd_ids),
        ).fetchall()
        # Prioritize key clients' orders first
        key_client_orders = [
            int(r[0])
            for r in cur.execute(
                f"SELECT order_id FROM sales_orders WHERE client_id IN ({placeholders_c}) ORDER BY order_date DESC LIMIT 42",
                key_cids,
            ).fetchall()
        ]
        for oid in key_client_orders:
            required_order_ids.add(oid)
        recent_orders_fill = [
            int(r[0])
            for r in cur.execute("SELECT order_id FROM sales_orders ORDER BY order_date DESC, order_id DESC LIMIT 85").fetchall()
        ]
        for oid in recent_orders_fill:
            if len(required_order_ids) >= 170:
                break
            required_order_ids.add(oid)
        for r in upd_order_rows:
            if len(required_order_ids) >= 173:
                break
            required_order_ids.add(int(r[0]))

    # Build historical DB orders list
    ph_o = ",".join("?" for _ in required_order_ids)
    db_order_rows = [
        dict(r)
        for r in cur.execute(
            f"SELECT * FROM sales_orders WHERE order_id IN ({ph_o}) ORDER BY order_date DESC, order_id DESC",
            list(required_order_ids),
        ).fetchall()
    ]

    # Map UPDs & intake messages for these DB orders in batch
    upds_by_oid: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for r in cur.execute(
        f"SELECT upd_id, upd_code, order_id, ship_date, accountant_id FROM shipments_upd WHERE order_id IN ({ph_o})",
        list(required_order_ids),
    ).fetchall():
        upds_by_oid[int(r["order_id"])].append(dict(r))

    intake_by_oid: dict[int, str] = {}
    for r in cur.execute(
        f"SELECT linked_order_id, raw_text FROM raw_intake_messages WHERE linked_order_id IN ({ph_o})",
        list(required_order_ids),
    ).fetchall():
        intake_by_oid[int(r["linked_order_id"])] = str(r["raw_text"])

    pays_by_uid: dict[int, list[int]] = defaultdict(list)
    for p in payments_today:
        if p.get("matched_upd_id"):
            pays_by_uid[int(p["matched_upd_id"])].append(int(p["pay_id"]))

    if required_upd_ids:
        ph_u = ",".join("?" for _ in required_upd_ids)
        for r in cur.execute(
            f"SELECT pay_id, matched_upd_id FROM bank_payments WHERE matched_upd_id IN ({ph_u})",
            list(required_upd_ids),
        ).fetchall():
            pays_by_uid[int(r["matched_upd_id"])].append(int(r["pay_id"]))

    entities_orders: list[dict[str, Any]] = []
    # Include all 82 pipeline orders (compact copy without repeating bulky history/stepper already in today.orders_pipeline?
    # Keep stepper on pipeline orders, trim only repetitive historical fields so Order Detail works standalone from entities.json!)
    for po in orders_pipeline:
        entities_orders.append({
            "order_id": po["order_id"],
            "order_code": po["order_code"],
            "client_id": po["client_id"],
            "client_name": po["client_name"],
            "client_inn": po["client_inn"],
            "stage": po["stage"],
            "sku_code": po["sku_code"],
            "sku_name": po["sku_name"],
            "spec_short": po["spec_short"],
            "width_mm": po["width_mm"],
            "micron": po["micron"],
            "core_mm": po["core_mm"],
            "corona_required": po["corona_required"],
            "qty_kg": po["qty_kg"],
            "qty_rolls": po["qty_rolls"],
            "unit_price_rub_kg": po["unit_price_rub_kg"],
            "list_price_rub_kg": po["list_price_rub_kg"],
            "discount_pct": po["discount_pct"],
            "amount_rub": po["amount_rub"],
            "margin_pct": po["margin_pct"],
            "admin_id": po["admin_id"],
            "admin_name": po["admin_name"],
            "created_day_offset": po["created_day_offset"],
            "created_time": po["created_time"],
            "due_day_offset": po["due_day_offset"],
            "channel": po["channel"],
            "payment_type": po["payment_type"],
            "issues": po["issues"],
            "has_issues": po["has_issues"],
            "intake_text": po["intake_text"],
            "linked_upd_codes": po["linked_upd_codes"],
            "linked_upd_ids": po["linked_upd_ids"],
            "linked_payment_ids": po["linked_payment_ids"],
            "rolls_summary": po["rolls_summary"],
            "is_pipeline": True,
        })

    for r in db_order_rows:
        oid = int(r["order_id"])
        cid = int(r["client_id"])
        c = clients_by_id[cid]
        sku_c = r["sku_code"]
        qty_kg = round(float(r["planned_kg"] or 0.0), 1)
        unit_p = round(float(r["unit_price_rub_kg"] or 0.0), 2)
        list_p = round(float(r["list_price_rub_kg"] or unit_p), 2)
        resin_c = float(r["resin_cost_rub_kg"] or sku_map[sku_c]["raw_cost_rub_kg"])
        conv_c = sku_map[sku_c]["conversion_cost_rub_kg"]
        disc_pct = round((1.0 - unit_p / list_p) * 100.0, 1) if list_p > 0 else 0.0
        margin_pct = round((unit_p - (resin_c + conv_c)) / unit_p * 100.0, 1) if unit_p > 0 else 0.0
        amt = round(qty_kg * unit_p, 2)

        o_issues: list[dict[str, str]] = []
        if oid in price_leak_by_oid:
            pl = price_leak_by_oid[oid]
            o_issues.append({
                "level": "critical",
                "type": "price_leak",
                "text": f"Скидка {pl['disc_pct']} % ниже прайса, недополучено {int(round(pl['leak_rub'])):,} ₽".replace(",", "\u202f"),
            })
        if oid in bad_spec_by_oid:
            bs = bad_spec_by_oid[oid]
            for ecode in bs.get("errors", []):
                o_issues.append({"level": "critical", "type": "bad_spec", "text": _humanize_bad_spec_error(ecode)})
        if oid in dup_ord_by_oid:
            do = dup_ord_by_oid[oid]
            o_issues.append({
                "level": "warning",
                "type": "dup_order",
                "text": f"Дубль заказа ЗК-26-{int(do['orig_order_id']):05d} в окне 48 ч",
            })

        o_upds = upds_by_oid.get(oid, [])
        l_upd_codes = [u["upd_code"] for u in o_upds]
        l_upd_ids = [int(u["upd_id"]) for u in o_upds]
        l_pay_ids: list[int] = []
        for uid_i in l_upd_ids:
            l_pay_ids.extend(pays_by_uid.get(uid_i, []))
        ship_date_o = o_upds[0]["ship_date"] if o_upds else r["promised_ship_date"]

        ord_rec: dict[str, Any] = {
            "order_id": oid,
            "order_code": r["order_code"],
            "order_date": r["order_date"],
            "ship_date": ship_date_o,
            "client_id": cid,
            "client_name": c["name"],
            "client_inn": c["inn"] or "",
            "stage": "shipped",
            "sku_code": sku_c,
            "sku_name": SKU_SHORT_NAMES.get(sku_c, sku_c),
            "spec_short": _format_spec_short(r["width_mm"], r["micron"], r["core_mm"]),
            "width_mm": int(r["width_mm"] or 0),
            "micron": int(r["micron"] or 0),
            "core_mm": int(r["core_mm"] or 76),
            "corona_required": bool(r["corona_required"]),
            "qty_kg": qty_kg,
            "qty_rolls": int(r["planned_rolls"] or 0),
            "unit_price_rub_kg": unit_p,
            "list_price_rub_kg": list_p,
            "discount_pct": disc_pct,
            "amount_rub": amt,
            "margin_pct": margin_pct,
            "admin_id": r["admin_id"],
            "admin_name": ADMIN_DIR.get(r["admin_id"], r["admin_id"]),
            "promised_ship_date": r["promised_ship_date"],
            "channel": r["channel"],
            "payment_type": r["payment_type"],
            "issues": o_issues,
            "has_issues": len(o_issues) > 0,
            "linked_upd_codes": l_upd_codes,
            "linked_upd_ids": l_upd_ids,
            "linked_payment_ids": sorted(set(l_pay_ids))[:6],
            "is_pipeline": False,
        }
        if o_issues and intake_by_oid.get(oid):
            ord_rec["intake_text"] = intake_by_oid[oid]
        entities_orders.append(ord_rec)

    # 11c. UPDs (9 today UPDs + ~196 historical DB UPDs)
    ph_u = ",".join("?" for _ in required_upd_ids)
    db_upd_rows = [
        dict(r)
        for r in cur.execute(
            f"""
            SELECT u.*, o.order_code, c.name AS client_name, c.tax_regime
            FROM shipments_upd u
            JOIN sales_orders o ON o.order_id = u.order_id
            JOIN clients c ON c.client_id = u.client_id
            WHERE u.upd_id IN ({ph_u})
            ORDER BY u.ship_date DESC, u.upd_id DESC
            """,
            list(required_upd_ids),
        ).fetchall()
    ]

    entities_upds: list[dict[str, Any]] = list(today_upds)
    for u in db_upd_rows:
        uid = int(u["upd_id"])
        actual_kg = round(float(u["actual_weighed_kg"]), 1)
        inv_kg = round(float(u["invoiced_kg"]), 1)
        diff_kg = round(actual_kg - inv_kg, 1)
        diff_pct = round(diff_kg / max(inv_kg, 1.0) * 100.0, 2)
        amt_with_vat = round(float(u["amount_with_vat_rub"]), 2)
        paid_rub = round(float(u["paid_rub"]), 2)
        written_off = bool(u["written_off_bad_debt"])

        if written_off:
            u_status = "Списан"
        elif paid_rub >= amt_with_vat - 10.0:
            u_status = "Оплачен"
        elif paid_rub > 10.0:
            u_status = "Частично оплачен"
        else:
            u_status = "Не оплачен"

        u_issues: list[str] = []
        u_issue_types: list[str] = []
        unbilled_rub = 0.0
        expected_vat = 0.0 if "0%" in str(u["tax_regime"]) else 0.22
        vat_issue_txt = ""

        if uid in weight_ub_by_uid:
            w = weight_ub_by_uid[uid]
            unbilled_rub = round(float(w["unbilled_rub"]), 2)
            u_issues.append(f"Недовыставлен перевес {w['diff_kg']:.1f} кг (+{w['diff_pct']:.1f} %) на {int(round(unbilled_rub)):,} ₽".replace(",", "\u202f"))
            u_issue_types.append("weight_underbill")
        if uid in vat_err_by_uid:
            ve = vat_err_by_uid[uid]
            expected_vat = float(ve["expected_vat"])
            reasons_ru = [_humanize_vat_reason(x) for x in ve.get("reasons", [])]
            vat_issue_txt = "; ".join(reasons_ru)
            u_issues.extend(reasons_ru)
            u_issue_types.append("vat_error")
        if uid in overlim_by_uid:
            ov = overlim_by_uid[uid]
            u_issues.append(f"Отгрузка при просрочке {ov['overdue_days']} дн. (долг {int(round(ov['debt_rub'])):,} ₽)".replace(",", "\u202f"))
            u_issue_types.append("overlimit")
        if uid in cash_leak_by_uid:
            cl = cash_leak_by_uid[uid]
            u_issues.append(f"Расхождение наличной оплаты на {int(round(cl['leak_rub'])):,} ₽".replace(",", "\u202f"))
            u_issue_types.append("cash_leak")

        upd_rec: dict[str, Any] = {
            "upd_id": uid,
            "upd_code": u["upd_code"],
            "ship_date": u["ship_date"],
            "order_id": int(u["order_id"]),
            "order_code": u["order_code"],
            "client_id": int(u["client_id"]),
            "client_name": u["client_name"],
            "accountant_id": u["accountant_id"],
            "accountant_name": ACCOUNTANT_DIR.get(u["accountant_id"], u["accountant_id"]),
            "warehouse_clerk": u["warehouse_clerk"],
            "doc_channel": u["doc_channel"],
            "planned_kg": round(float(u["planned_kg"]), 1),
            "actual_weighed_kg": actual_kg,
            "invoiced_kg": inv_kg,
            "weight_diff_kg": diff_kg,
            "weight_diff_pct": diff_pct,
            "unbilled_rub": unbilled_rub,
            "unit_price_rub_kg": round(float(u["unit_price_rub_kg"]), 2),
            "vat_rate": float(u["vat_rate"]),
            "expected_vat_rate": expected_vat,
            "doc_reissued": bool(u["doc_reissued"]),
            "doc_delay_days": int(u["doc_delay_days"] or 0),
            "amount_no_vat_rub": round(float(u["amount_no_vat_rub"]), 2),
            "amount_with_vat_rub": amt_with_vat,
            "payment_due_date": u["payment_due_date"],
            "paid_rub": paid_rub,
            "paid_date": u["paid_date"] or "",
            "written_off_bad_debt": written_off,
            "status": u_status,
            "issues": u_issues,
            "issue_types": u_issue_types,
            "linked_payment_ids": sorted(set(pays_by_uid.get(uid, [])))[:6],
            "linked_claim_ids": claim_ids_by_upd.get(uid, []),
        }
        if vat_issue_txt:
            upd_rec["vat_issue"] = vat_issue_txt
        entities_upds.append(upd_rec)

    # 11d. Payments (~160 payments: ALL 11 today + ALL 25 forensic auto_matched + ~124 recent/key DB)
    required_pay_ids: set[int] = set(auto_pay_by_pid.keys())
    key_client_pays = [
        int(r[0])
        for r in cur.execute(
            f"SELECT pay_id FROM bank_payments WHERE client_id IN ({placeholders_c}) ORDER BY pay_date DESC, pay_id DESC LIMIT 55",
            key_cids,
        ).fetchall()
    ]
    for pid in key_client_pays:
        required_pay_ids.add(pid)
    recent_pays_fill = [
        int(r[0])
        for r in cur.execute("SELECT pay_id FROM bank_payments ORDER BY pay_date DESC, pay_id DESC LIMIT 120").fetchall()
    ]
    for pid in recent_pays_fill:
        if len(required_pay_ids) >= 149:
            break
        required_pay_ids.add(pid)

    ph_p = ",".join("?" for _ in required_pay_ids)
    db_pay_rows = [
        dict(r)
        for r in cur.execute(
            f"""
            SELECT p.*, u.upd_code, c.name AS client_name
            FROM bank_payments p
            LEFT JOIN shipments_upd u ON u.upd_id = p.matched_upd_id
            LEFT JOIN clients c ON c.client_id = p.client_id
            WHERE p.pay_id IN ({ph_p})
            ORDER BY p.pay_date DESC, p.pay_id DESC
            """,
            list(required_pay_ids),
        ).fetchall()
    ]

    # Map upd_id -> upd_code for auto_matched payments whose DB matched_upd_id is NULL
    auto_upd_ids = {int(x["matched_upd_id"]) for x in auto_pay_by_pid.values() if x.get("matched_upd_id")}
    auto_upd_meta: dict[int, tuple[str, int, str]] = {}
    if auto_upd_ids:
        ph_au = ",".join("?" for _ in auto_upd_ids)
        for r in cur.execute(
            f"""
            SELECT u.upd_id, u.upd_code, u.client_id, c.name AS client_name
            FROM shipments_upd u JOIN clients c ON c.client_id = u.client_id
            WHERE u.upd_id IN ({ph_au})
            """,
            list(auto_upd_ids),
        ).fetchall():
            auto_upd_meta[int(r["upd_id"])] = (r["upd_code"], int(r["client_id"]), r["client_name"])

    entities_payments: list[dict[str, Any]] = []
    for p in payments_today:
        entities_payments.append({
            "pay_id": p["pay_id"],
            "pay_date": None,
            "day_offset": 0,
            "time": p["time"],
            "payer_name": p["payer_name"],
            "payer_inn": p["payer_inn"],
            "client_id": p["client_id"],
            "client_name": p["client_name"],
            "amount_rub": p["amount_rub"],
            "purpose": p["purpose"],
            "matched_upd_id": p["matched_upd_id"],
            "matched_upd_code": p["matched_upd_code"],
            "payment_channel": p["payment_channel"],
            "accountant_id": "ACC-1",
            "status": p["status"],
            "confidence_pct": p["confidence_pct"],
            "match_reason_ru": p["match_reason_ru"],
            "is_third_party": p["is_third_party"],
        })

    for p in db_pay_rows:
        pid = int(p["pay_id"])
        if pid in auto_pay_by_pid:
            am = auto_pay_by_pid[pid]
            conf, reason_ru, is_3p = _humanize_pay_match_method(am["method"], p["payer_name"])
            m_uid = int(am["matched_upd_id"])
            m_ucode, m_cid, m_cname = auto_upd_meta.get(m_uid, (f"УПД-26-{m_uid:05d}", p["client_id"], p["client_name"] or p["payer_name"]))
            entities_payments.append({
                "pay_id": pid,
                "pay_date": p["pay_date"],
                "day_offset": None,
                "time": None,
                "payer_name": p["payer_name"],
                "payer_inn": p["payer_inn"] or "",
                "client_id": int(p["client_id"]) if p["client_id"] else m_cid,
                "client_name": p["client_name"] or m_cname,
                "amount_rub": round(float(p["amount_rub"]), 2),
                "purpose": p["purpose_text"],
                "matched_upd_id": m_uid,
                "matched_upd_code": m_ucode,
                "payment_channel": p["payment_channel"],
                "accountant_id": p["accountant_id"],
                "status": "unmatched",
                "confidence_pct": conf,
                "match_reason_ru": reason_ru,
                "is_third_party": is_3p,
            })
        else:
            is_matched = p["matched_upd_id"] is not None
            entities_payments.append({
                "pay_id": pid,
                "pay_date": p["pay_date"],
                "day_offset": None,
                "time": None,
                "payer_name": p["payer_name"],
                "payer_inn": p["payer_inn"] or "",
                "client_id": int(p["client_id"]) if p["client_id"] else None,
                "client_name": p["client_name"] or p["payer_name"],
                "amount_rub": round(float(p["amount_rub"]), 2),
                "purpose": p["purpose_text"],
                "matched_upd_id": int(p["matched_upd_id"]) if p["matched_upd_id"] else None,
                "matched_upd_code": p["upd_code"] or "",
                "payment_channel": p["payment_channel"],
                "accountant_id": p["accountant_id"],
                "status": "matched" if is_matched else "unmatched",
                "confidence_pct": 100 if is_matched else 75,
                "match_reason_ru": "Сопоставлен с УПД по банковской выписке" if is_matched else "Требует проверки бухгалтера",
                "is_third_party": False,
            })

    # 11e. People directory
    adm_lb = report["full_v2"]["admin"]["admin_leaderboard"]
    acc_lb = report["full_v2"]["accounting"]["accountant_leaderboard"]
    br_sum = report["full_v2"]["executive"]["brigade_summary"]

    people = {
        "director": {
            "id": "DIR-1",
            "name": "Ершов Андрей Павлович",
            "short_name": "Ершов А. П.",
            "initials": "АЕ",
            "role": "Генеральный директор",
            "department": "Руководство",
        },
        "admins": [
            {
                "id": aid,
                "name": aname,
                "role": "Администратор продаж",
                "orders_cnt": adm_lb[aid]["orders_cnt"],
                "revenue_no_vat_rub": adm_lb[aid]["revenue_no_vat_rub"],
                "price_leak_cnt": adm_lb[aid]["price_leak_cnt"],
                "price_leak_rub": adm_lb[aid]["price_leak_rub"],
                "bad_spec_cnt": adm_lb[aid]["bad_spec_cnt"],
                "sla_breach_cnt": adm_lb[aid]["sla_breach_cnt"],
            }
            for aid, aname in ADMIN_DIR.items()
        ],
        "accountants": [
            {
                "id": acc_id,
                "name": acc_name,
                "role": "Главный бухгалтер" if acc_id == "ACC-1" else "Бухгалтер",
                "upds_cnt": acc_lb[acc_id]["upds_cnt"],
                "vat_doc_errors_cnt": acc_lb[acc_id]["vat_doc_errors_cnt"],
                "weight_underbill_cnt": acc_lb[acc_id]["weight_underbill_cnt"],
                "weight_underbill_rub": acc_lb[acc_id]["weight_underbill_rub"],
                "overlimit_cnt": acc_lb[acc_id]["overlimit_cnt"],
            }
            for acc_id, acc_name in ACCOUNTANT_DIR.items()
        ],
        "brigades": [
            {
                "id": bid,
                "master_name": BRIGADE_DIR[bid][0],
                "display_name": BRIGADE_DIR[bid][1],
                "role": "Производственная бригада",
                "good_tons_year": br_sum[bid]["good_tons"],
                "avg_scrap_pct_year": br_sum[bid]["avg_scrap_pct"],
                "regrind_shrinkage_pct_year": br_sum[bid]["regrind_shrinkage_pct"],
                "is_anomaly": br_sum[bid]["is_anomaly"],
            }
            for bid in BRIGADE_DIR
        ],
        "managers": {
            "rop": {"id": "ROP-1", "name": "Киселёв Д. С.", "role": "Руководитель отдела продаж"},
            "production_head": {"id": "PROD-1", "name": "Степанов В. И.", "role": "Начальник производства"},
            "warehouse_head": {"id": "WH-HEAD", "name": "Тихонов П. А.", "role": "Начальник склада"},
        },
    }

    # 11f. SKUs directory
    entities_skus = [
        {
            "sku_code": s["sku_code"],
            "name": s["name"],
            "short_name": SKU_SHORT_NAMES.get(s["sku_code"], s["name"]),
            "category": s["category"],
            "material_code": s["material_code"],
            "width_mm": s["width_mm"],
            "micron": s["micron"],
            "pricing_mode": s["pricing_mode"],
            "std_roll_net_kg": s["std_roll_net_kg"],
            "list_price_rub_kg": s["list_price_rub_kg"],
            "raw_cost_rub_kg": s["raw_cost_rub_kg"],
            "conversion_cost_rub_kg": s["conversion_cost_rub_kg"],
            "min_margin_pct": s["min_margin_pct"],
            "target_margin_pct": s["target_margin_pct"],
            "valid_widths_mm": s["valid_widths_mm"],
            "valid_cores_mm": s["valid_cores_mm"],
        }
        for s in profile_raw["skus"]
    ]

    entities_bundle: dict[str, Any] = {
        "clients": entities_clients,
        "orders": entities_orders,
        "upds": entities_upds,
        "payments": entities_payments,
        "claims": entities_claims,
        "people": people,
        "skus": entities_skus,
    }

    conn.close()
    verify_invariants(today_feed, entities_bundle)
    return today_feed, entities_bundle


def get_client_detail(
    client_id: int,
    today_feed: dict[str, Any],
    entities_bundle: dict[str, Any],
    db_path: Path = DB_PATH,
) -> Optional[dict[str, Any]]:
    """Собирает полную карточку любого из 484 клиентов для GET /api/client/{client_id}."""
    client = next((c for c in entities_bundle["clients"] if c["client_id"] == client_id), None)
    if client is None:
        return None

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    # Combine today pipeline orders + all DB orders for this client
    pipe_orders = [o for o in today_feed["orders_pipeline"] if o["client_id"] == client_id]
    ent_orders_map = {o["order_id"]: o for o in entities_bundle["orders"] if o["client_id"] == client_id}

    db_orders_rows = cur.execute(
        "SELECT * FROM sales_orders WHERE client_id = ? ORDER BY order_date DESC, order_id DESC LIMIT 100",
        (client_id,),
    ).fetchall()
    orders_out = list(pipe_orders)
    seen_oids = {o["order_id"] for o in orders_out}
    for r in db_orders_rows:
        oid = int(r["order_id"])
        if oid in seen_oids:
            continue
        if oid in ent_orders_map:
            orders_out.append(ent_orders_map[oid])
        else:
            sku_c = r["sku_code"]
            qty_kg = round(float(r["planned_kg"] or 0.0), 1)
            unit_p = round(float(r["unit_price_rub_kg"] or 0.0), 2)
            list_p = round(float(r["list_price_rub_kg"] or unit_p), 2)
            orders_out.append({
                "order_id": oid,
                "order_code": r["order_code"],
                "order_date": r["order_date"],
                "client_id": client_id,
                "client_name": client["name"],
                "stage": "shipped",
                "sku_code": sku_c,
                "sku_name": SKU_SHORT_NAMES.get(sku_c, sku_c),
                "spec_short": _format_spec_short(r["width_mm"], r["micron"], r["core_mm"]),
                "qty_kg": qty_kg,
                "qty_rolls": int(r["planned_rolls"] or 0),
                "unit_price_rub_kg": unit_p,
                "list_price_rub_kg": list_p,
                "amount_rub": round(qty_kg * unit_p, 2),
                "admin_id": r["admin_id"],
                "admin_name": ADMIN_DIR.get(r["admin_id"], r["admin_id"]),
                "channel": r["channel"],
                "payment_type": r["payment_type"],
                "issues": [],
                "has_issues": False,
                "is_pipeline": False,
            })

    # Combine today UPDs + DB UPDs
    upds_out = [u for u in entities_bundle["upds"] if u["client_id"] == client_id and u.get("day_offset") == 0]
    seen_uids = {u["upd_id"] for u in upds_out}
    ent_upds_map = {u["upd_id"]: u for u in entities_bundle["upds"] if u["client_id"] == client_id}
    for r in cur.execute(
        """
        SELECT u.*, o.order_code FROM shipments_upd u
        JOIN sales_orders o ON o.order_id = u.order_id
        WHERE u.client_id = ? ORDER BY u.ship_date DESC, u.upd_id DESC LIMIT 100
        """,
        (client_id,),
    ).fetchall():
        uid = int(r["upd_id"])
        if uid in seen_uids:
            continue
        if uid in ent_upds_map:
            upds_out.append(ent_upds_map[uid])
        else:
            amt = round(float(r["amount_with_vat_rub"]), 2)
            paid = round(float(r["paid_rub"]), 2)
            st = "Списан" if r["written_off_bad_debt"] else ("Оплачен" if paid >= amt - 10 else ("Частично оплачен" if paid > 10 else "Не оплачен"))
            upds_out.append({
                "upd_id": uid,
                "upd_code": r["upd_code"],
                "ship_date": r["ship_date"],
                "day_offset": None,
                "order_id": int(r["order_id"]),
                "order_code": r["order_code"],
                "client_id": client_id,
                "client_name": client["name"],
                "accountant_id": r["accountant_id"],
                "accountant_name": ACCOUNTANT_DIR.get(r["accountant_id"], r["accountant_id"]),
                "doc_channel": r["doc_channel"],
                "invoiced_kg": round(float(r["invoiced_kg"]), 1),
                "actual_weighed_kg": round(float(r["actual_weighed_kg"]), 1),
                "vat_rate": float(r["vat_rate"]),
                "amount_no_vat_rub": round(float(r["amount_no_vat_rub"]), 2),
                "amount_with_vat_rub": amt,
                "paid_rub": paid,
                "paid_date": r["paid_date"] or "",
                "status": st,
                "issues": [],
            })

    # Combine today payments + DB payments
    pays_out = [p for p in today_feed["payments_today"] if p["client_id"] == client_id]
    seen_pids = {p["pay_id"] for p in pays_out}
    for r in cur.execute(
        """
        SELECT p.*, u.upd_code FROM bank_payments p
        LEFT JOIN shipments_upd u ON u.upd_id = p.matched_upd_id
        WHERE p.client_id = ? ORDER BY p.pay_date DESC, p.pay_id DESC LIMIT 100
        """,
        (client_id,),
    ).fetchall():
        pid = int(r["pay_id"])
        if pid in seen_pids:
            continue
        pays_out.append({
            "pay_id": pid,
            "pay_date": r["pay_date"],
            "day_offset": None,
            "time": None,
            "payer_name": r["payer_name"],
            "payer_inn": r["payer_inn"] or "",
            "client_id": client_id,
            "client_name": client["name"],
            "amount_rub": round(float(r["amount_rub"]), 2),
            "purpose": r["purpose_text"],
            "matched_upd_id": int(r["matched_upd_id"]) if r["matched_upd_id"] else None,
            "matched_upd_code": r["upd_code"] or "",
            "status": "matched" if r["matched_upd_id"] else "unmatched",
            "confidence_pct": 100 if r["matched_upd_id"] else 75,
        })

    # Claims for client
    claims_out = [
        {
            "claim_id": int(r["claim_id"]),
            "claim_date": r["claim_date"],
            "upd_id": int(r["upd_id"]),
            "upd_code": r["upd_code"],
            "order_id": int(r["order_id"]),
            "order_code": r["order_code"],
            "client_id": client_id,
            "claim_type": r["claim_type"],
            "claimed_kg": round(float(r["claimed_kg"]), 1),
            "claim_amount_rub": round(float(r["claim_amount_rub"]), 2),
            "ukd_issued": bool(r["ukd_issued"]),
            "status": r["status"],
        }
        for r in cur.execute(
            """
            SELECT cl.*, u.upd_code, o.order_code
            FROM claims_and_returns cl
            JOIN shipments_upd u ON u.upd_id = cl.upd_id
            JOIN sales_orders o ON o.order_id = cl.order_id
            WHERE cl.client_id = ? ORDER BY cl.claim_date DESC LIMIT 50
            """,
            (client_id,),
        ).fetchall()
    ]

    # Intake messages (today + DB)
    intake_out = [m for m in today_feed["intake_today"] if m["client_id"] == client_id]
    db_msgs = cur.execute(
        """
        SELECT m.msg_id, m.received_at, m.channel, m.sender_text, m.raw_text, m.assigned_admin, m.response_minutes, m.linked_order_id
        FROM raw_intake_messages m
        LEFT JOIN sales_orders o ON o.order_id = m.linked_order_id
        WHERE o.client_id = ?
        ORDER BY m.received_at DESC LIMIT 20
        """,
        (client_id,),
    ).fetchall()
    for r in db_msgs:
        intake_out.append({
            "msg_id": int(r["msg_id"]),
            "received_at": r["received_at"],
            "day_offset": None,
            "channel": r["channel"],
            "sender_name": r["sender_text"],
            "raw_text": r["raw_text"],
            "assigned_admin": r["assigned_admin"],
            "assigned_admin_name": ADMIN_DIR.get(r["assigned_admin"], r["assigned_admin"]),
            "wait_minutes": round(float(r["response_minutes"] or 0.0), 1),
            "linked_order_id": int(r["linked_order_id"]) if r["linked_order_id"] else None,
        })

    # Duplicates pointing to or from this client
    related_dups = [
        {
            "client_id": c["client_id"],
            "name": c["name"],
            "inn": c["inn"],
            "reason": c.get("duplicate_reason") or client.get("duplicate_reason", ""),
        }
        for c in entities_bundle["clients"]
        if c.get("duplicate_of_id") == client_id or (client.get("duplicate_of_id") == c["client_id"])
    ]

    conn.close()
    return {
        "client": client,
        "orders": orders_out,
        "upds": upds_out,
        "payments": pays_out,
        "claims": claims_out,
        "intake_messages": intake_out,
        "duplicates": related_dups,
    }


def _check_no_nan(obj: Any, path: str = "root") -> None:
    if isinstance(obj, float):
        if math.isnan(obj) or math.isinf(obj):
            raise AssertionError(f"NaN/Inf detected at {path}")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _check_no_nan(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            _check_no_nan(v, f"{path}[{i}]")


def verify_invariants(today: dict[str, Any], entities: dict[str, Any]) -> None:
    """Жёсткая проверка математической и ссылочной целостности today.json и entities.json."""
    _check_no_nan(today, "today")
    _check_no_nan(entities, "entities")

    # 1. Strict JSON serialization with allow_nan=False and compact separators
    today_bytes = json.dumps(today, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    ent_bytes = json.dumps(entities, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    assert len(ent_bytes) < 900 * 1024, f"entities.json too large: {len(ent_bytes)/1024:.1f} KB >= 900 KB"

    # 2. Time series lengths & offsets
    for key in ("cash_daily", "shipments_daily", "orders_daily"):
        series = today[key]
        assert len(series) == 60, f"{key} must have 60 days, got {len(series)}"
        assert [d["day_offset"] for d in series] == list(range(-59, 1)), f"{key} day_offsets invalid"

    # 3. Cash today exact sum == payments_today
    pay_today = today["payments_today"]
    assert len(pay_today) == 11, f"expected 11 payments_today, got {len(pay_today)}"
    sum_pay_today = round(sum(p["amount_rub"] for p in pay_today), 2)
    assert abs(today["cash_daily"][-1]["amount_rub"] - sum_pay_today) < 0.01
    assert today["cash_daily"][-1]["count"] == len(pay_today)
    assert abs(today["periods"]["today"]["cash_rub"] - sum_pay_today) < 0.01

    unmatched_confs = sorted([p["confidence_pct"] for p in pay_today if p["status"] == "unmatched"], reverse=True)
    assert unmatched_confs == [99, 96, 87, 62], f"unexpected unmatched confidences: {unmatched_confs}"

    # 4. Shipments today exact sum == orders_pipeline[shipped_today]
    pipe = today["orders_pipeline"]
    assert len(pipe) == 82, f"expected 82 orders_pipeline, got {len(pipe)}"
    shipped_today = [o for o in pipe if o["stage"] == "shipped_today"]
    assert today["shipments_daily"][-1]["count"] == len(shipped_today)
    assert abs(today["shipments_daily"][-1]["amount_rub"] - round(sum(o["amount_rub"] for o in shipped_today), 2)) < 0.01
    assert abs(today["shipments_daily"][-1]["tons"] - round(sum(o["qty_kg"] for o in shipped_today) / 1000.0, 2)) < 0.02

    # 5. New orders today exact sum == orders_daily[0]
    new_today = [o for o in pipe if o["stage"] == "new"]
    assert today["orders_daily"][-1]["count"] == len(new_today)
    assert abs(today["orders_daily"][-1]["amount_rub"] - round(sum(o["amount_rub"] for o in new_today), 2)) < 0.01
    assert abs(today["orders_daily"][-1]["tons"] - round(sum(o["qty_kg"] for o in new_today) / 1000.0, 2)) < 0.02

    # 6. Pipeline summary matches exact counts & sums
    for ps in today["pipeline_summary"]:
        sub = [o for o in pipe if o["stage"] == ps["stage"]]
        assert ps["count"] == len(sub)
        assert abs(ps["amount_rub"] - round(sum(o["amount_rub"] for o in sub), 2)) < 0.01
        assert abs(ps["tons"] - round(sum(o["qty_kg"] for o in sub) / 1000.0, 2)) < 0.02

    # 7. Intake invariants
    intake = today["intake_today"]
    assert len(intake) == 18
    assert sum(1 for m in intake if m["is_dirty"]) == 5
    assert sum(1 for m in intake if m["wait_minutes"] > 45) == 3

    # 8. Debtors bucket & sum invariants (today.json AND entities.json!)
    bk = today["debtors"]["buckets"]
    ditems = today["debtors"]["items"]
    assert len(ditems) >= 40
    assert abs(round(bk["current_rub"] + bk["d1_30_rub"] + bk["d31_60_rub"] + bk["d60_plus_rub"], 2) - bk["total_debt_rub"]) < 0.01
    assert abs(round(bk["d1_30_rub"] + bk["d31_60_rub"] + bk["d60_plus_rub"], 2) - bk["total_overdue_rub"]) < 0.01
    assert abs(round(sum(i["debt_rub"] for i in ditems), 2) - bk["total_debt_rub"]) < 0.01
    assert abs(round(sum(i["overdue_rub"] for i in ditems), 2) - bk["total_overdue_rub"]) < 0.01
    assert abs(round(sum(c["debt_rub"] for c in entities["clients"]), 2) - bk["total_debt_rub"]) < 0.01
    assert abs(round(sum(c["overdue_rub"] for c in entities["clients"]), 2) - bk["total_overdue_rub"]) < 0.01

    # 9. Production 24h exact line & brigade & warehouse invariants
    pr = today["production_24h"]
    assert len(pr["lines"]) == 6
    assert len(pr["brigades"]) == 4
    assert abs(round(sum(l["output_tons"] for l in pr["lines"]), 1) - pr["summary"]["output_tons"]) < 0.05
    assert abs(round(sum(l["plan_tons"] for l in pr["lines"]), 1) - pr["summary"]["plan_tons"]) < 0.05
    assert abs(round(sum(l["downtime_hours"] for l in pr["lines"]), 1) - pr["summary"]["downtime_hours"]) < 0.05
    assert abs(round(sum(b["output_tons"] for b in pr["brigades"]), 1) - pr["summary"]["output_tons"]) < 0.05
    assert abs(round(sum(b["plan_tons"] for b in pr["brigades"]), 1) - pr["summary"]["plan_tons"]) < 0.05
    assert abs(round(sum(b["downtime_hours"] for b in pr["brigades"]), 1) - pr["summary"]["downtime_hours"]) < 0.05
    wh_orders = [o for o in pipe if o["stage"] == "warehouse"]
    assert abs(pr["summary"]["warehouse_ready_tons"] - round(sum(o["qty_kg"] for o in wh_orders) / 1000.0, 1)) < 0.05
    assert pr["summary"]["warehouse_ready_rolls"] == sum(o["qty_rolls"] for o in wh_orders)

    # 10. Referential integrity for ALL decisions, events, payments_today, intake_today
    client_ids = {c["client_id"] for c in entities["clients"]}
    order_ids = {o["order_id"] for o in entities["orders"]}
    order_codes = {o["order_code"] for o in entities["orders"]}
    upd_ids = {u["upd_id"] for u in entities["upds"]}
    upd_codes = {u["upd_code"] for u in entities["upds"]}
    pay_ids = {p["pay_id"] for p in entities["payments"]}
    brigade_ids = {b["brigade_id"] for b in pr["brigades"]}

    assert len(client_ids) == 484
    assert len(today["decisions"]) == 6
    urg_counts = defaultdict(int)
    for dec in today["decisions"]:
        urg_counts[dec["urgency"]] += 1
        if dec["client_id"] is not None:
            assert dec["client_id"] in client_ids, f"Decision {dec['id']} bad client_id"
        if dec["entity_kind"] == "order":
            assert dec["entity_id"] in order_ids and dec["entity_code"] in order_codes, f"Decision {dec['id']} bad order"
        elif dec["entity_kind"] == "upd":
            assert dec["entity_id"] in upd_ids and dec["entity_code"] in upd_codes, f"Decision {dec['id']} bad upd"
        elif dec["entity_kind"] == "production":
            assert dec["entity_id"] in brigade_ids, f"Decision {dec['id']} bad brigade"
    assert dict(urg_counts) == {"urgent": 2, "today": 3, "later": 1}, f"unexpected urgencies: {urg_counts}"

    # Verify DEC-01 client 44 matches debtor row exactly
    d44 = next(d for d in ditems if d["client_id"] == 44)
    dec1 = today["decisions"][0]
    assert dec1["details"]["client_debt_rub"] == d44["debt_rub"]
    assert dec1["details"]["overdue_days"] == d44["max_overdue_days"] == 34

    for p in pay_today:
        assert p["client_id"] in client_ids
        assert p["matched_upd_id"] in upd_ids and p["matched_upd_code"] in upd_codes
        assert p["pay_id"] in pay_ids

    for m in intake:
        assert m["client_id"] in client_ids
        if m["linked_order_code"]:
            assert m["linked_order_code"] in order_codes

    assert len(today["events"]) == 30
    for ev in today["events"]:
        assert ev["day_offset"] in (0, -1)
        if ev["entity_kind"] == "payment":
            assert ev["entity_id"] in pay_ids
        elif ev["entity_kind"] == "order":
            assert ev["entity_id"] in order_ids
        elif ev["entity_kind"] == "upd":
            assert ev["entity_id"] in upd_ids
        elif ev["entity_kind"] == "client":
            assert ev["entity_id"] in client_ids
        elif ev["entity_kind"] == "production":
            assert ev["entity_id"] in brigade_ids

    # 11. Week & Month period aggregates match exact sums of daily arrays
    assert abs(today["periods"]["week"]["cash_rub"] - round(sum(d["amount_rub"] for d in today["cash_daily"][-7:]), 2)) < 0.01
    assert abs(today["periods"]["month"]["cash_rub"] - round(sum(d["amount_rub"] for d in today["cash_daily"][-30:]), 2)) < 0.01
    assert abs(today["periods"]["week"]["shipments_rub"] - round(sum(d["amount_rub"] for d in today["shipments_daily"][-7:]), 2)) < 0.01
    assert abs(today["periods"]["month"]["shipments_rub"] - round(sum(d["amount_rub"] for d in today["shipments_daily"][-30:]), 2)) < 0.01
    assert abs(today["periods"]["week"]["orders_rub"] - round(sum(d["amount_rub"] for d in today["orders_daily"][-7:]), 2)) < 0.01
    assert abs(today["periods"]["month"]["orders_rub"] - round(sum(d["amount_rub"] for d in today["orders_daily"][-30:]), 2)) < 0.01

    assert len(today_bytes) > 10_000


def write_today_and_entities(output_dir: Path = BASE_DIR / "docs" / "data") -> tuple[Path, Path, dict[str, Any], dict[str, Any]]:
    output_dir.mkdir(parents=True, exist_ok=True)
    today, entities = generate_today_and_entities()
    today_path = output_dir / "today.json"
    entities_path = output_dir / "entities.json"
    today_path.write_text(json.dumps(today, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")
    entities_path.write_text(json.dumps(entities, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")
    return today_path, entities_path, today, entities


if __name__ == "__main__":
    tp, ep, t_data, e_data = write_today_and_entities()
    # Determinism check
    t_data2, e_data2 = generate_today_and_entities()
    assert json.dumps(t_data, ensure_ascii=False, sort_keys=True) == json.dumps(t_data2, ensure_ascii=False, sort_keys=True), "Non-deterministic today_feed!"
    assert json.dumps(e_data, ensure_ascii=False, sort_keys=True) == json.dumps(e_data2, ensure_ascii=False, sort_keys=True), "Non-deterministic entities!"
    print(f"OK today.json:    {tp} ({tp.stat().st_size / 1024:.1f} KB)")
    print(f"OK entities.json: {ep} ({ep.stat().st_size / 1024:.1f} KB)")
    print(f"   cash today: {t_data['periods']['today']['cash_rub']:,.2f} RUB ({t_data['periods']['today']['cash_count']} pays, delta {t_data['periods']['today']['cash_delta_pct']:+.1f}%, avg_wd={t_data['meta']['avg_workday_cash_rub']:,.0f})")
    print(f"   ship today: {t_data['periods']['today']['shipments_tons']} t / {t_data['periods']['today']['shipments_rub']:,.2f} RUB ({t_data['periods']['today']['shipments_count']} orders, delta {t_data['periods']['today']['shipments_delta_pct']:+.1f}%)")
    print(f"   new orders: {t_data['periods']['today']['orders_count']} / {t_data['periods']['today']['orders_rub']:,.2f} RUB ({t_data['periods']['today']['orders_tons']} t)")
    print(f"   debtors:    {len(t_data['debtors']['items'])} clients, total={t_data['debtors']['buckets']['total_debt_rub']:,.2f}, overdue={t_data['debtors']['buckets']['total_overdue_rub']:,.2f}")
    print(f"   entities:   {len(e_data['clients'])} clients, {len(e_data['orders'])} orders, {len(e_data['upds'])} upds, {len(e_data['payments'])} payments, {len(e_data['claims'])} claims")
    print("ALL INVARIANTS & DETERMINISM PASSED!")
