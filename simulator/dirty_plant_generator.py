"""
Генератор реалистичной «грязной» производственно-учётной базы данных
ООО «УралПолимерПак» за 2026 год (~255 000 – 275 000 взаимосвязанных записей).

КРИТИЧЕСКИЙ ПРИНЦИП ЧЕСТНОГО БЭКТЕСТА:
В самой SQLite-базе `factory_dirty_2026.db` НЕТ никаких «подсказок» (is_fraud, error_code и т.п.) —
она выглядит ровно так же, как сырая 1С/CRM/MES-выгрузка реального российского завода с человеческим фактором.
Все эталонные метки (Ground Truth) и реальные суммы потерь пишутся ОТДЕЛЬНО в
`simulator/ground_truth_manifest.json`, который использует ТОЛЬКО независимый грейдер бэктеста.
"""

from __future__ import annotations

import json
import math
import random
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

BASE_DIR = Path(__file__).resolve().parent.parent
PROFILE_PATH = BASE_DIR / "profiles" / "ural_polimer_pak.json"
DB_PATH = BASE_DIR / "factory_dirty_2026.db"
GT_PATH = BASE_DIR / "simulator" / "ground_truth_manifest.json"

MONTH_SEASONALITY = {
    1: 0.72, 2: 0.86, 3: 1.02, 4: 1.10, 5: 1.06, 6: 1.08,
    7: 1.06, 8: 1.08, 9: 1.15, 10: 1.14, 11: 1.10, 12: 0.93,
}

# Полимерный индекс цен по месяцам 2026 (весенне-летний скачок сырья СИБУР/КОС)
RESIN_PRICE_MULT = {
    1: 0.96, 2: 0.97, 3: 1.00, 4: 1.04, 5: 1.07, 6: 1.09,
    7: 1.12, 8: 1.14, 9: 1.11, 10: 1.08, 11: 1.06, 12: 1.05,
}

ORG_FORMS = ["ООО", "АО", "ТД", "ИП", "ГК"]
NAME_ROOTS = [
    "АгроПак", "УралЛогистик", "ПищеПром", "СибСнаб", "ПластикТрейд", "СтройИзол",
    "МегаПак", "ВолгаФуд", "ЕвроТара", "ТрансСклад", "УралРитейл", "ФулфилментПро",
    "ХлебКомбинат", "МолПродукт", "АкваЛайн", "ПромСнаб", "ОптТорг", "КамаПак",
    "УралХим", "БалтЛогистик", "СтальПак", "ТехноСклад", "ЭкоФерма", "ЮгАгро",
    "СеверСнаб", "РегионТорг", "ПакМастер", "ФрешМаркет", "ДоставкаПлюс", "ВегаПром",
    "АльфаПак", "ДельтаСнаб", "ОмегаТрейд", "ВекторЛогистик", "ИмпульсПром", "СпектрПак",
    "УралСтрой", "СитиМаркет", "РусьПродукт", "ФлексоТрейд",
]
CITIES = ["Екб", "Урал", "Пермь", "Тюмень", "Челябинск", "МСК", "Казань", "Самара", "НСК", "Уфа"]
SURNAMES = [
    "Смирнов", "Иванов", "Кузнецов", "Попов", "Соколов", "Лебедев", "Козлов", "Новиков",
    "Морозов", "Петров", "Волков", "Соловьёв", "Васильев", "Зайцев", "Павлов", "Семёнов",
]

ADMINS = [
    ("ADM-1", "Соколова Е."),
    ("ADM-2", "Морозова А."),
    ("ADM-3", "Волкова Н."),
    ("ADM-4", "Кузнецова И."),  # Системно забывает обновлять прайс при скачках сырья и раздаёт скидки!
]
ACCOUNTANTS = [
    ("ACC-1", "Белова О."),
    ("ACC-2", "Орлова Т."),
    ("ACC-3", "Захарова М."),  # Чаще путает переходный НДС 20% vs 22% и оставляет плановый вес в УПД
]
WAREHOUSE_CLERKS = ["WH-1 Денисов", "WH-2 Крылов", "WH-3 Макаров", "WH-4 Фролов"]
BRIGADES = [
    ("BR-1", "Мастер Алексеев"),
    ("BR-2", "Мастер Дмитриев"),
    ("BR-3", "Мастер Громов"),   # Системно завышает списание брака + просадка ночной выработки
    ("BR-4", "Мастер Егоров"),
]

MACHINES = [
    ("EXT-01", "Экструдер Cast-1 (Стрейч 1500мм)", "extruder", "STR-500-23", 250.0, 0.48),
    ("EXT-02", "Экструдер ABA-2 (Термоусадка 1800мм)", "extruder", "SHR-1200-80", 185.0, 0.52),
    ("EXT-03", "Экструдер ПВД-3 (Рукав 1500мм)", "extruder", "LDPE-1500-100", 145.0, 0.51),
    ("EXT-04", "Экструдер ПВД-4 (Вторичка/Тех 1500мм)", "extruder", "TECH-1500-120", 160.0, 0.53),
    ("EXT-05", "Экструдер ПНД-5 (Фасовка 800мм)", "extruder", "HDPE-800-18", 78.0, 0.56),
    ("SLIT-01", "Бобинорезка №1 (Стрейч)", "slitter", "STR-500-23", 230.0, 0.14),
    ("SLIT-02", "Бобинорезка №2 (ПВД/Термо)", "slitter", "SHR-1200-80", 210.0, 0.14),
    ("SLIT-03", "Бобинорезка №3 (ПНД/Флексо)", "slitter", "HDPE-800-18", 150.0, 0.15),
    ("FLEX-01", "Флексомашина CI-6 (6 цв.)", "flexo", "FLEX-600-50", 135.0, 0.24),
    ("REC-01", "Линия рециклинга (Дробилка+Гранулятор)", "regrind", "TECH-1500-120", 120.0, 0.35),
]


def _make_inn(rng: random.Random, is_ip: bool) -> str:
    prefix = rng.choice(["6671", "6658", "7704", "7453", "5902", "7203", "1655", "6315"])
    tail_len = 8 if is_ip else 6
    return prefix + "".join(str(rng.randint(0, 9)) for _ in range(tail_len))


def _corrupt_client_name(rng: random.Random, name: str) -> str:
    variants = [
        lambda s: s.replace("«", "").replace("»", "").replace('"', ""),
        lambda s: s.replace("ООО ", "") + " ООО",
        lambda s: s.lower(),
        lambda s: s.replace("«", '"').replace("»", '"') + " (нал)",
        lambda s: s.replace(" ", "-") if " " in s else s + " ТД",
        lambda s: s[:max(4, len(s) - 1)] + rng.choice(["а", "к", ""]),
    ]
    return rng.choice(variants)(name)


def create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        PRAGMA temp_store = MEMORY;

        DROP TABLE IF EXISTS clients;
        DROP TABLE IF EXISTS raw_intake_messages;
        DROP TABLE IF EXISTS sales_orders;
        DROP TABLE IF EXISTS production_shifts;
        DROP TABLE IF EXISTS raw_material_issues;
        DROP TABLE IF EXISTS production_rolls;
        DROP TABLE IF EXISTS downtimes_log;
        DROP TABLE IF EXISTS shipments_upd;
        DROP TABLE IF EXISTS bank_payments;
        DROP TABLE IF EXISTS claims_and_returns;
        DROP TABLE IF EXISTS scrap_regrind_log;

        CREATE TABLE clients (
            client_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            inn TEXT,
            kpp TEXT,
            tax_regime TEXT NOT NULL,
            segment TEXT NOT NULL,
            credit_limit_rub REAL NOT NULL,
            payment_terms_days INTEGER NOT NULL,
            is_network_retail INTEGER NOT NULL,
            linked_payer_name TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE raw_intake_messages (
            msg_id INTEGER PRIMARY KEY,
            received_at TEXT NOT NULL,
            channel TEXT NOT NULL,
            sender_text TEXT NOT NULL,
            raw_text TEXT NOT NULL,
            assigned_admin TEXT NOT NULL,
            response_minutes REAL,
            linked_order_id INTEGER
        );

        CREATE TABLE sales_orders (
            order_id INTEGER PRIMARY KEY,
            order_code TEXT NOT NULL,
            order_date TEXT NOT NULL,
            client_id INTEGER NOT NULL,
            admin_id TEXT NOT NULL,
            channel TEXT NOT NULL,
            sku_code TEXT NOT NULL,
            width_mm INTEGER,
            micron INTEGER,
            core_mm INTEGER,
            corona_required INTEGER,
            pricing_mode TEXT NOT NULL,
            planned_rolls INTEGER NOT NULL,
            planned_kg REAL NOT NULL,
            unit_price_rub_kg REAL NOT NULL,
            list_price_rub_kg REAL NOT NULL,
            resin_cost_rub_kg REAL NOT NULL,
            payment_type TEXT NOT NULL,
            promised_ship_date TEXT NOT NULL,
            status TEXT NOT NULL,
            notes TEXT
        );

        CREATE TABLE production_shifts (
            shift_id INTEGER PRIMARY KEY,
            shift_date TEXT NOT NULL,
            shift_type TEXT NOT NULL,
            machine_code TEXT NOT NULL,
            machine_type TEXT NOT NULL,
            brigade_id TEXT NOT NULL,
            master_name TEXT NOT NULL,
            duration_hours REAL,
            motor_hours REAL,
            kwh_consumed REAL,
            planned_kg REAL NOT NULL,
            good_output_kg REAL NOT NULL,
            reported_scrap_kg REAL NOT NULL,
            cores_issued_cnt INTEGER NOT NULL,
            rolls_produced_cnt INTEGER NOT NULL
        );

        CREATE TABLE raw_material_issues (
            issue_id INTEGER PRIMARY KEY,
            issue_date TEXT NOT NULL,
            shift_id INTEGER NOT NULL,
            machine_code TEXT NOT NULL,
            brigade_id TEXT NOT NULL,
            material_code TEXT NOT NULL,
            issued_kg REAL NOT NULL,
            unit_cost_rub_kg REAL NOT NULL,
            is_regrind INTEGER NOT NULL
        );

        CREATE TABLE production_rolls (
            roll_id INTEGER PRIMARY KEY,
            roll_code TEXT NOT NULL,
            produced_at TEXT NOT NULL,
            shift_id INTEGER NOT NULL,
            order_id INTEGER,
            machine_code TEXT NOT NULL,
            brigade_id TEXT NOT NULL,
            sku_code TEXT NOT NULL,
            nominal_kg REAL NOT NULL,
            actual_net_kg REAL,
            core_kg REAL NOT NULL,
            fact_micron REAL NOT NULL,
            weight_source TEXT NOT NULL,
            qc_status TEXT NOT NULL,
            qr_scans_cnt INTEGER NOT NULL,
            warehouse_status TEXT NOT NULL
        );

        CREATE TABLE downtimes_log (
            dt_id INTEGER PRIMARY KEY,
            shift_id INTEGER NOT NULL,
            machine_code TEXT NOT NULL,
            brigade_id TEXT NOT NULL,
            start_ts TEXT NOT NULL,
            duration_min REAL NOT NULL,
            reason_code TEXT NOT NULL,
            transition_scrap_kg REAL NOT NULL,
            is_planned INTEGER NOT NULL
        );

        CREATE TABLE shipments_upd (
            upd_id INTEGER PRIMARY KEY,
            upd_code TEXT NOT NULL,
            ship_date TEXT NOT NULL,
            order_id INTEGER NOT NULL,
            client_id INTEGER NOT NULL,
            accountant_id TEXT NOT NULL,
            warehouse_clerk TEXT NOT NULL,
            doc_channel TEXT NOT NULL,
            planned_kg REAL NOT NULL,
            actual_weighed_kg REAL NOT NULL,
            invoiced_kg REAL NOT NULL,
            unit_price_rub_kg REAL NOT NULL,
            vat_rate REAL NOT NULL,
            amount_no_vat_rub REAL NOT NULL,
            amount_with_vat_rub REAL NOT NULL,
            payment_due_date TEXT NOT NULL,
            client_debt_at_ship_rub REAL NOT NULL,
            client_overdue_days_at_ship INTEGER NOT NULL,
            doc_reissued INTEGER NOT NULL,
            doc_delay_days INTEGER NOT NULL,
            paid_rub REAL NOT NULL,
            paid_date TEXT,
            written_off_bad_debt INTEGER NOT NULL
        );

        CREATE TABLE bank_payments (
            pay_id INTEGER PRIMARY KEY,
            pay_date TEXT NOT NULL,
            posted_date TEXT,
            accountant_id TEXT NOT NULL,
            payer_name TEXT NOT NULL,
            payer_inn TEXT,
            client_id INTEGER,
            matched_upd_id INTEGER,
            payment_channel TEXT NOT NULL,
            amount_rub REAL NOT NULL,
            purpose_text TEXT NOT NULL,
            posting_lag_days INTEGER NOT NULL
        );

        CREATE TABLE claims_and_returns (
            claim_id INTEGER PRIMARY KEY,
            claim_date TEXT NOT NULL,
            upd_id INTEGER NOT NULL,
            order_id INTEGER NOT NULL,
            client_id INTEGER NOT NULL,
            claim_type TEXT NOT NULL,
            claimed_kg REAL NOT NULL,
            claim_amount_rub REAL NOT NULL,
            ukd_issued INTEGER NOT NULL,
            status TEXT NOT NULL
        );

        CREATE TABLE scrap_regrind_log (
            log_id INTEGER PRIMARY KEY,
            log_date TEXT NOT NULL,
            shift_id INTEGER NOT NULL,
            brigade_id TEXT NOT NULL,
            machine_code TEXT NOT NULL,
            scrap_type TEXT NOT NULL,
            sent_to_regrind_kg REAL NOT NULL,
            regrind_received_kg REAL NOT NULL
        );
        """
    )


def generate_dataset(seed: int = 42) -> dict[str, Any]:
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    profile = json.loads(PROFILE_PATH.read_text(encoding="utf-8"))
    skus = profile["skus"]
    sku_map = {s["sku_code"]: s for s in skus}

    if DB_PATH.exists():
        DB_PATH.unlink()
    conn = sqlite3.connect(DB_PATH)
    create_schema(conn)
    cur = conn.cursor()

    # Ground-truth ledger (STRICTLY EXTERNAL, NOT IN SQLITE!)
    gt: dict[str, Any] = {
        "meta": {"seed": seed, "fiscal_year": 2026, "plant": profile["enterprise"]["name"]},
        "duplicate_client_ids": [],       # [dup_client_id, canonical_client_id]
        "orders_on_dup_client": [],
        "duplicate_order_ids": [],        # second (redundant) order_id
        "bad_spec_order_ids": [],         # order_id -> loss_rub
        "price_leak_order_ids": [],       # order_id -> leakage_rub
        "sla_lost_msg_ids": [],           # msg_id -> lost_margin_rub
        "sla_late_order_ids": [],         # order_id -> penalty_rub
        "overlimit_upd_ids": [],          # upd_id -> bad_debt_or_financing_rub
        "weight_underbill_upd_ids": [],   # upd_id -> unbilled_rub
        "weight_overbill_upd_ids": [],    # upd_id -> claim_rub
        "upd_vat_or_doc_error_ids": [],   # upd_id -> freeze_cost_rub
        "unmatched_payment_ids": [],      # pay_id -> (true_upd_id, true_client_id)
        "cash_leak_payment_ids": [],      # pay_id -> leak_rub
        "missing_ukd_claim_ids": [],      # claim_id -> tax_overpay_rub
        "offbook_night_shift_ids": [],    # shift_id -> stolen_est_rub
        "brigade3_scrap_fraud_shifts": [],
        "unclosed_shift_ids": [],
        "manual_weight_roll_ids_count": 0,
        "missing_qr_roll_ids_count": 0,
        "double_qr_roll_ids_count": 0,
        "giveaway_total_rub": 0.0,
        "losses_rub_by_category": {
            "dup_clients": 0.0,
            "bad_specs": 0.0,
            "dup_orders": 0.0,
            "price_leakage": 0.0,
            "sla_penalties_and_leads": 0.0,
            "overlimit_bad_debt": 0.0,
            "weight_invoice_gap": 0.0,
            "unmatched_payments": 0.0,
            "upd_vat_errors": 0.0,
            "recon_cash_claims": 0.0,
            "giveaway_excess": 0.0,
            "brigade_scrap_fraud": 0.0,
            "night_offbook_and_downtime": 0.0,
        },
        "month1_ground_truth": {
            "duplicate_order_ids": [],
            "bad_spec_order_ids": [],
            "price_leak_order_ids": [],
            "overlimit_upd_ids": [],
            "weight_underbill_upd_ids": [],
            "upd_vat_or_doc_error_ids": [],
            "unmatched_payment_ids": [],
        },
    }

    # =========================================================================
    # 1. CLIENTS (400 real + 84 dirty duplicate cards = 484 rows)
    # =========================================================================
    clients_rows = []
    real_clients = []
    segments = ["Дистрибьютор", "Пищепром/FMCG", "Федеральная сеть", "Логистика/МП", "Стройка/АПК"]
    for cid in range(1, 401):
        form = rng.choices(ORG_FORMS, weights=[58, 8, 12, 16, 6])[0]
        is_ip = form == "ИП"
        if is_ip:
            name = f"ИП {rng.choice(SURNAMES)} {rng.choice('АВЕКМНОРСТ')}.{rng.choice('АВИПС')}."
        else:
            root = NAME_ROOTS[(cid - 1) % len(NAME_ROOTS)]
            city = CITIES[(cid // len(NAME_ROOTS)) % len(CITIES)]
            suffix = f"-{city}" if cid > len(NAME_ROOTS) else ""
            name = f"{form} «{root}{suffix}»"
        inn = _make_inn(rng, is_ip)
        kpp = None if is_ip else f"{inn[:4]}01001"
        tax_regime = "Экспорт ЕАЭС 0%" if (not is_ip and rng.random() < 0.14) else "ОСНО 22%"
        seg = rng.choices(segments, weights=[28, 22, 16, 20, 14])[0]
        is_net = 1 if seg == "Федеральная сеть" else 0
        credit_limit = rng.choice([0, 350000, 750000, 1500000, 2800000, 4500000]) if not is_net else rng.choice([3000000, 5000000, 8000000])
        pay_days = 0 if credit_limit == 0 else rng.choice([14, 21, 30, 45])
        linked_payer = f"ИП {rng.choice(SURNAMES)} {rng.choice('АВИД')}." if rng.random() < 0.28 else None
        created = f"202{rng.randint(2,5)}-{rng.randint(1,12):02d}-{rng.randint(1,28):02d}"
        rec = (cid, name, inn, kpp, tax_regime, seg, float(credit_limit), pay_days, is_net, linked_payer, created)
        clients_rows.append(rec)
        real_clients.append(rec)

    # 84 dirty duplicate client cards (21% clutter)
    dup_map: dict[int, int] = {}
    dup_by_real: dict[int, int] = {}
    dup_targets = rng.sample(real_clients, 84)
    for idx, orig in enumerate(dup_targets, start=401):
        dup_name = _corrupt_client_name(rng, orig[1])
        # 55% same INN (classic 1C duplicate), 25% missing/typo INN, 20% different branch KPP
        mode = rng.random()
        if mode < 0.55:
            dup_inn, dup_kpp = orig[2], orig[3]
        elif mode < 0.80:
            dup_inn = None if rng.random() < 0.5 else (orig[2][:-1] + str((int(orig[2][-1]) + 1) % 10))
            dup_kpp = orig[3]
        else:
            dup_inn = orig[2]
            dup_kpp = f"{orig[2][:4]}45001" if orig[3] else None
        dup_tax = "ОСНО 20%" if rng.random() < 0.25 else orig[4]
        dup_rec = (idx, dup_name, dup_inn, dup_kpp, dup_tax, orig[5], orig[6], orig[7], orig[8], orig[9], f"2026-{rng.randint(1,11):02d}-{rng.randint(1,28):02d}")
        clients_rows.append(dup_rec)
        dup_map[idx] = orig[0]
        dup_by_real[orig[0]] = idx
        gt["duplicate_client_ids"].append([idx, orig[0]])

    cur.executemany("INSERT INTO clients VALUES(?,?,?,?,?,?,?,?,?,?,?)", clients_rows)
    client_lookup = {r[0]: r for r in clients_rows}

    # =========================================================================
    # 2. RAW INTAKE MESSAGES (~5,450) & SALES ORDERS (~4,250) OVER 2026
    # =========================================================================
    intake_rows = []
    order_rows = []
    sku_weights = [0.28, 0.20, 0.18, 0.12, 0.12, 0.10]

    start_year = datetime(2026, 1, 5, 8, 0)
    msg_id = 0
    order_id = 0

    # Generate ~4,220 real + duplicate orders distributed by monthly seasonality
    monthly_counts = {}
    total_idx = sum(MONTH_SEASONALITY.values())
    for m in range(1, 13):
        monthly_counts[m] = int(round(4180 * (MONTH_SEASONALITY[m] / total_idx)))

    for month in range(1, 13):
        n_orders_m = monthly_counts[month]
        resin_mult = RESIN_PRICE_MULT[month]
        days_in_m = 28 if month == 2 else (30 if month in (4, 6, 9, 11) else 31)
        start_day = 9 if month == 1 else 1
        end_day = 26 if month == 12 else days_in_m

        # 2a. Lost leads (never converted due to SLA breach >4h: ~10% of incoming inquiries)
        n_lost_leads = int(n_orders_m * 0.28)  # ~1,170 non-converted inquiries, of which ~30% lost purely to slow SLA
        for _ in range(n_lost_leads):
            msg_id += 1
            day = rng.randint(start_day, end_day)
            dt = datetime(2026, month, day, rng.randint(8, 19), rng.randint(0, 59))
            cl = rng.choice(real_clients)
            sku = rng.choices(skus, weights=sku_weights)[0]
            admin = rng.choice(ADMINS)[0]
            chan = rng.choices(["WhatsApp", "Telegram", "Email", "Телефон"], weights=[44, 24, 22, 10])[0]
            is_sla_loss = rng.random() < 0.28
            resp_min = round(rng.uniform(260, 1440), 1) if is_sla_loss else round(rng.uniform(15, 190), 1)
            est_kg = rng.choice([800, 1200, 1800, 2500, 3500])
            raw_txt = (
                f"Добрый день, это {cl[1]}. Срочно нужен расчёт: {sku['category']} "
                f"{sku['width_mm']}мм {sku['micron']}мкм, объём {est_kg} кг, отгрузка на этой неделе."
            )
            intake_rows.append((msg_id, dt.strftime("%Y-%m-%d %H:%M:%S"), chan, cl[1], raw_txt, admin, resp_min, None))
            if is_sla_loss:
                # Realistic expected lost margin (only 22% conversion prob * 22% margin * 0.6 capacity)
                lost_margin = round(est_kg * sku["list_price_rub_kg"] * 0.22 * 0.22 * 0.60, 2)
                gt["sla_lost_msg_ids"].append({"msg_id": msg_id, "lost_margin_rub": lost_margin})
                gt["losses_rub_by_category"]["sla_penalties_and_leads"] += lost_margin

        # 2b. Actual converted sales orders
        for _ in range(n_orders_m):
            order_id += 1
            msg_id += 1
            day = rng.randint(start_day, end_day)
            dt = datetime(2026, month, day, rng.randint(8, 18), rng.randint(0, 59))
            dt_str = dt.strftime("%Y-%m-%d %H:%M:%S")
            date_str = dt.strftime("%Y-%m-%d")

            real_cl = rng.choice(real_clients)
            used_client_id = real_cl[0]
            is_dup_client_used = False
            if real_cl[0] in dup_by_real and rng.random() < 0.10:
                used_client_id = dup_by_real[real_cl[0]]
                is_dup_client_used = True

            sku = rng.choices(skus, weights=sku_weights)[0]
            admin = rng.choices(ADMINS, weights=[24, 25, 24, 27])[0][0]
            chan = rng.choices(["WhatsApp", "Telegram", "Email", "1С-Портал"], weights=[40, 22, 26, 12])[0]

            # Order size ~1.4 - 2.6 tons avg (~350k RUB avg check -> ~1.50B RUB/yr across ~4,250 orders)
            target_kg = round(rng.uniform(750, 3450), 1)
            planned_rolls = max(4, int(round(target_kg / sku["std_roll_net_kg"])))
            planned_kg = round(planned_rolls * sku["std_roll_net_kg"], 1)

            width_mm = sku["width_mm"]
            micron = sku["micron"]
            core_mm = 76
            corona_req = 1 if sku["sku_code"] == "FLEX-600-50" else (1 if rng.random() < 0.12 else 0)

            cur_resin_cost = round(sku["raw_cost_rub_kg"] * resin_mult, 2)
            # Updated list price tracks resin cost
            cur_list_price = round(sku["list_price_rub_kg"] * (0.25 + 0.75 * resin_mult), 2)
            unit_price = round(cur_list_price * rng.uniform(0.985, 1.025), 2)

            pay_type = "Предоплата (Безнал)" if real_cl[6] == 0 else rng.choices(
                ["Отсрочка (Безнал)", "Предоплата (Безнал)", "Наличные"],
                weights=[68, 25, 7],
            )[0]

            promised_ship = (dt + timedelta(days=rng.randint(3, 8))).strftime("%Y-%m-%d")
            resp_min = round(rng.uniform(8, 175), 1)
            notes = ""
            raw_txt = (
                f"{client_lookup[used_client_id][1]}: заказ {sku['category']} {width_mm}мм, "
                f"{micron}мкм, {planned_rolls} рул (~{planned_kg} кг), втулка {core_mm}мм, {pay_type}."
            )

            # ---- INJECT ADMIN ERRORS ----
            # 1) ERR_DUP_CLIENT (~2.1% orders)
            if is_dup_client_used:
                gt["orders_on_dup_client"].append(order_id)
                gt["losses_rub_by_category"]["dup_clients"] += rng.uniform(9500, 16500)

            # 2) ERR_BAD_SPEC (~1.8% orders: wrong width/micron/core or incomplete WhatsApp text)
            if rng.random() < 0.018:
                err_kind = rng.choice(["missing_micron", "bad_width", "wrong_core", "missing_corona"])
                if err_kind == "missing_micron":
                    micron = None
                    raw_txt = f"Привет, {client_lookup[used_client_id][1]}, повтори как в прошлый раз {planned_rolls} рулонов {sku['category']}, только чуть потолще!"
                elif err_kind == "bad_width":
                    width_mm = rng.choice([150, 2650, width_mm + 175])
                    raw_txt = f"{client_lookup[used_client_id][1]} просит {sku['category']} ширина {width_mm}мм {micron}мкм {planned_rolls} шт"
                elif err_kind == "wrong_core":
                    core_mm = 152 if sku["sku_code"] != "FLEX-600-50" else 38
                    notes = "Втулка со слов менеджера"
                else:
                    corona_req = 0 if sku["sku_code"] == "FLEX-600-50" else 1
                    if sku["sku_code"] == "FLEX-600-50":
                        notes = "Печать 6 цв, без отметки коронации"
                # 45% become actual scrap/rework/deadstock (~58% of COGS), 55% caught at changeover (~42k RUB)
                cogs_order = planned_kg * (cur_resin_cost + sku["conversion_cost_rub_kg"])
                spec_loss = round(cogs_order * 0.58 + 22000, 2) if rng.random() < 0.45 else round(rng.uniform(28000, 56000), 2)
                gt["bad_spec_order_ids"].append({"order_id": order_id, "err_kind": err_kind, "loss_rub": spec_loss})
                gt["losses_rub_by_category"]["bad_specs"] += spec_loss
                if month == 1:
                    gt["month1_ground_truth"]["bad_spec_order_ids"].append(order_id)

            # 3) ERR_PRICE_LEAK (~6.0% overall; concentrated on ADM-4 & resin spike months Apr-Sep)
            price_leak_p = 0.135 if admin == "ADM-4" else (0.045 if 4 <= month <= 9 else 0.025)
            if rng.random() < price_leak_p:
                # Either stale winter price list OR unapproved 6-11% discount below min margin
                disc = rng.uniform(0.068, 0.125)
                unit_price = round(cur_list_price * (1.0 - disc), 2)
                leak_rub = round((cur_list_price - unit_price) * planned_kg, 2)
                notes = (notes + " | " if notes else "") + rng.choice(
                    ["По прошлому счёту", "Скидка постоянному клиенту", "Прайс январь", "Срочное согласование"]
                )
                gt["price_leak_order_ids"].append({"order_id": order_id, "admin_id": admin, "leak_rub": leak_rub})
                gt["losses_rub_by_category"]["price_leakage"] += leak_rub
                if month == 1:
                    gt["month1_ground_truth"]["price_leak_order_ids"].append(order_id)

            # 4) ERR_SLA_MISS (~5.4% orders delayed launch -> network penalty / rush freight)
            if rng.random() < 0.054:
                resp_min = round(rng.uniform(280, 1100), 1)
                order_val = planned_kg * unit_price
                pen = round(order_val * rng.uniform(0.05, 0.09), 2) if real_cl[8] == 1 else round(rng.uniform(6000, 19000), 2)
                gt["sla_late_order_ids"].append({"order_id": order_id, "penalty_rub": pen})
                gt["losses_rub_by_category"]["sla_penalties_and_leads"] += pen

            intake_rows.append((msg_id, dt_str, chan, client_lookup[used_client_id][1], raw_txt, admin, resp_min, order_id))
            order_rows.append((
                order_id, f"ЗК-26-{order_id:05d}", date_str, used_client_id, admin, chan, sku["sku_code"],
                width_mm, micron, core_mm, corona_req, sku["pricing_mode"], planned_rolls, planned_kg,
                unit_price, cur_list_price, cur_resin_cost, pay_type, promised_ship, "Отгружен", notes,
            ))

            # 5) ERR_DUP_ORDER (~0.65% orders double-submitted via 2nd channel within 2-36h!)
            if rng.random() < 0.0065:
                order_id += 1
                msg_id += 1
                dt2 = dt + timedelta(hours=rng.randint(2, 34))
                if dt2.year > 2026:
                    dt2 = dt + timedelta(hours=2)
                chan2 = "Email" if chan in ("WhatsApp", "Telegram") else "WhatsApp"
                admin2 = rng.choice([a[0] for a in ADMINS if a[0] != admin])
                # Subtle client dup or exact client
                dup_cl_id = dup_by_real.get(real_cl[0], used_client_id) if rng.random() < 0.35 else used_client_id
                qty_rolls2 = planned_rolls + rng.choice([0, 0, 0, 1, -1])
                qty_kg2 = round(max(4, qty_rolls2) * sku["std_roll_net_kg"], 1)
                raw_txt2 = f"Дублирую заявку на почту/мессенджер: {client_lookup[dup_cl_id][1]}, {sku['category']} {qty_kg2} кг"
                intake_rows.append((msg_id, dt2.strftime("%Y-%m-%d %H:%M:%S"), chan2, client_lookup[dup_cl_id][1], raw_txt2, admin2, round(rng.uniform(15, 110), 1), order_id))
                order_rows.append((
                    order_id, f"ЗК-26-{order_id:05d}", dt2.strftime("%Y-%m-%d"), dup_cl_id, admin2, chan2, sku["sku_code"],
                    width_mm, micron, core_mm, corona_req, sku["pricing_mode"], max(4, qty_rolls2), qty_kg2,
                    unit_price, cur_list_price, cur_resin_cost, pay_type, promised_ship, "Отгружен", "Повторный ввод с канала " + chan2,
                ))
                # Half get caught before full waste; half become deadstock/overproduction (~32% avg loss on order cost)
                dup_loss = round(qty_kg2 * (cur_resin_cost + sku["conversion_cost_rub_kg"]) * rng.uniform(0.18, 0.55), 2)
                gt["duplicate_order_ids"].append({"order_id": order_id, "orig_order_id": order_id - 1, "loss_rub": dup_loss})
                gt["losses_rub_by_category"]["dup_orders"] += dup_loss
                if month == 1:
                    gt["month1_ground_truth"]["duplicate_order_ids"].append(order_id)

    cur.executemany("INSERT INTO raw_intake_messages VALUES(?,?,?,?,?,?,?,?)", intake_rows)
    cur.executemany("INSERT INTO sales_orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", order_rows)

    # Index orders by month and SKU for realistic linkage to shifts & rolls
    orders_by_month_sku: dict[tuple[int, str], list[tuple]] = {}
    for o in order_rows:
        m = int(o[2][5:7])
        orders_by_month_sku.setdefault((m, o[6]), []).append(o)

    # =========================================================================
    # 3. SHIFTS (7,040), RAW ISSUES (~18,500), DOWNTIMES (~15,800),
    #    SCRAP/REGRIND (~14,080) & PRODUCTION ROLLS (~165,000!)
    # =========================================================================
    shift_rows = []
    raw_issue_rows = []
    downtime_rows = []
    scrap_log_rows = []
    roll_rows_batch = []

    shift_id = 0
    issue_id = 0
    dt_id = 0
    scrap_log_id = 0
    roll_id = 0

    # Keep actual produced kg per order for realistic shipment linkage
    order_actual_kg_map: dict[int, list[float]] = {}

    # 352 working days in 2026 (skip Jan 1-6 & Dec 26-31 maintenance/holidays -> 352 days)
    cur_date = datetime(2026, 1, 7)
    end_date = datetime(2026, 12, 24)
    day_index = 0

    while cur_date <= end_date:
        day_index += 1
        d_str = cur_date.strftime("%Y-%m-%d")
        month = cur_date.month
        seas = MONTH_SEASONALITY[month]
        resin_mult = RESIN_PRICE_MULT[month]

        for s_idx, shift_type in enumerate(("day", "night")):
            # 4-brigade rotation
            brig = BRIGADES[(day_index + s_idx) % 4]
            brig_id, master_name = brig
            is_night = shift_type == "night"
            is_brig3 = brig_id == "BR-3"

            for m_code, m_name, m_type, primary_sku_code, nom_kgh, base_kwh_kg in MACHINES:
                shift_id += 1
                sku = sku_map[primary_sku_code]
                is_extruder = m_type == "extruder"

                # Planned output for 12h shift
                planned_kg = round(nom_kgh * 10.2 * seas * rng.uniform(0.90, 1.06), 1)
                perf_mult = rng.uniform(0.86, 1.04)

                # Hidden night slowdown on BR-3 and on extruders at night (-16% to -22%)
                is_night_slow = is_night and is_extruder and (is_brig3 or (m_code in ("EXT-02", "EXT-04") and rng.random() < 0.42))
                if is_night_slow:
                    perf_mult *= rng.uniform(0.76, 0.85)

                # Off-book night production ("левые рулоны"): ~38 shifts/year on EXT-01/EXT-02 at night with BR-3!
                is_offbook_night = is_night and is_brig3 and m_code in ("EXT-01", "EXT-02") and rng.random() < 0.22
                if is_offbook_night:
                    # Reported low output ("repair/downtime"), yet real energy + extra cores consumed!
                    good_kg = round(planned_kg * rng.uniform(0.45, 0.62), 1)
                    hidden_kg = round(planned_kg * rng.uniform(0.28, 0.42), 1)
                    kwh = round((good_kg + hidden_kg) * base_kwh_kg * rng.uniform(1.02, 1.12), 1)
                    motor_h = round(rng.uniform(10.2, 11.4), 2)
                    stolen_rub = round(hidden_kg * sku["list_price_rub_kg"] * 0.72, 2)
                    gt["offbook_night_shift_ids"].append({"shift_id": shift_id, "hidden_kg": hidden_kg, "stolen_rub": stolen_rub})
                    gt["losses_rub_by_category"]["night_offbook_and_downtime"] += stolen_rub
                else:
                    good_kg = round(planned_kg * perf_mult, 1)
                    kwh = round(good_kg * base_kwh_kg * rng.uniform(0.92, 1.09), 1)
                    motor_h = round(min(11.8, (good_kg / max(nom_kgh, 1.0)) * rng.uniform(1.03, 1.15)), 2)
                    if is_night_slow:
                        lost_cap_kg = max(0.0, planned_kg * 0.92 - good_kg)
                        # Value lost contribution margin (conservative 12% of lost revenue)
                        gt["losses_rub_by_category"]["night_offbook_and_downtime"] += round(lost_cap_kg * sku["list_price_rub_kg"] * 0.12, 2)

                # Scrap rate (Brigade #3 inflates reported scrap 2.2x on extruders!)
                if is_extruder and is_brig3:
                    scrap_pct = rng.uniform(0.078, 0.128)
                    excess_scrap_kg = round(good_kg * max(0.0, scrap_pct - 0.04), 1)
                    gt["brigade3_scrap_fraud_shifts"].append(shift_id)
                    gt["losses_rub_by_category"]["brigade_scrap_fraud"] += round(excess_scrap_kg * sku["raw_cost_rub_kg"] * resin_mult * 0.62, 2)
                elif is_extruder:
                    scrap_pct = rng.uniform(0.024, 0.044)
                else:
                    scrap_pct = rng.uniform(0.012, 0.032)
                reported_scrap_kg = round(good_kg * scrap_pct, 1)

                # Data quality dirt: ~1.3% unclosed shifts (duration 18-34h) or NULL kwh
                dur_h: float | None = 12.0
                if rng.random() < 0.013:
                    dur_h = round(rng.uniform(18.5, 34.0), 1)
                    gt["unclosed_shift_ids"].append(shift_id)
                kwh_val: float | None = None if rng.random() < 0.008 else kwh

                # Rolls produced in this shift (extruders + slitters + flexo)
                if m_type != "regrind":
                    std_w = sku["std_roll_net_kg"]
                    # Cap roll count cleanly so total rolls ~165k across year
                    est_rolls = max(4, int(round(good_kg / max(std_w, 16.0))))
                    if m_code == "SLIT-01":
                        est_rolls = min(est_rolls, 48)  # packed boxes/mini-pallets of manual stretch
                    cores_issued = est_rolls + (int(round(hidden_kg / max(std_w, 16.0))) if is_offbook_night else rng.randint(0, 1))
                else:
                    est_rolls = 0
                    cores_issued = 0

                shift_rows.append((
                    shift_id, d_str, shift_type, m_code, m_type, brig_id, master_name,
                    dur_h, motor_h, kwh_val, planned_kg, good_kg, reported_scrap_kg, cores_issued, est_rolls,
                ))

                # Raw material issues (2-3 issues per extruder/flexo shift)
                if m_type in ("extruder", "flexo"):
                    n_iss = rng.randint(2, 4)
                    # Total raw issued ~= good_kg + scrap + small balance gap (larger gap on BR-3!)
                    gap_mult = rng.uniform(1.028, 1.055) if is_brig3 else rng.uniform(0.996, 1.012)
                    tot_raw = (good_kg + reported_scrap_kg) * gap_mult
                    for k in range(n_iss):
                        issue_id += 1
                        part = round(tot_raw / n_iss, 1)
                        is_reg = 1 if (m_code == "EXT-04" or (k == n_iss - 1 and rng.random() < 0.15)) else 0
                        mat_c = "REGRIND-LDPE" if is_reg else sku["material_code"]
                        u_cost = round((68.0 if is_reg else sku["raw_cost_rub_kg"]) * resin_mult, 2)
                        raw_issue_rows.append((issue_id, d_str, shift_id, m_code, brig_id, mat_c, part, u_cost, is_reg))

                # Scrap & regrind log (2 entries per shift for extruders/slitters)
                if m_type in ("extruder", "slitter", "flexo"):
                    for stype, frac in (("edge_trim", 0.55), ("transition_defect", 0.45)):
                        scrap_log_id += 1
                        sent_kg = round(reported_scrap_kg * frac, 1)
                        # On BR-3, 18-32% of "reported scrap" never reaches regrind (stolen virgin resin/film!)
                        loss_f = rng.uniform(0.68, 0.82) if is_brig3 else rng.uniform(0.92, 0.98)
                        rec_kg = round(sent_kg * loss_f, 1)
                        scrap_log_rows.append((scrap_log_id, d_str, shift_id, brig_id, m_code, stype, sent_kg, rec_kg))

                # Downtimes & changeovers (1-3 per shift)
                n_dt = rng.randint(1, 3)
                for _ in range(n_dt):
                    dt_id += 1
                    hr = rng.randint(1, 5) if (is_night and rng.random() < 0.65) else (rng.randint(8, 19) if not is_night else rng.randint(20, 23))
                    ts_dt = f"{d_str} {hr:02d}:{rng.randint(0,59):02d}:00"
                    if is_offbook_night:
                        reason, dmin, tscrap, is_pl = "Аварийный ремонт / прогрев", round(rng.uniform(110, 210), 1), round(rng.uniform(5, 18), 1), 0
                    elif is_night_slow and rng.random() < 0.55:
                        reason, dmin, tscrap, is_pl = "Технологическая пауза", round(rng.uniform(45, 115), 1), round(rng.uniform(4, 15), 1), 0
                    else:
                        reason = rng.choices(
                            ["Переналадка ширина/мкм", "Смена цвета/рецептуры", "Замена сетки/ТЭН", "Ожидание сырья", "Плановое ТО"],
                            weights=[42, 20, 18, 10, 10],
                        )[0]
                        dmin = round(rng.uniform(18, 75), 1)
                        tscrap = round(rng.uniform(6, 38), 1) if "Переналадка" in reason or "Смена" in reason else round(rng.uniform(0, 8), 1)
                        is_pl = 1 if reason in ("Переналадка ширина/мкм", "Плановое ТО") else 0
                    downtime_rows.append((dt_id, shift_id, m_code, brig_id, ts_dt, dmin, reason, tscrap, is_pl))

                # Production rolls (vectorized speed for ~165k rolls!)
                if est_rolls > 0:
                    cand_orders = orders_by_month_sku.get((month, primary_sku_code))
                    base_hr = 8 if not is_night else 20
                    nom_w = float(sku["std_roll_net_kg"])
                    # Giveaway drift on roll/meter priced SKUs (STR-500-23, FLEX-600-50): avg +3.4% overweight!
                    mean_mult = 1.034 if sku["pricing_mode"] in ("roll", "meter") else 1.008
                    w_factors = np_rng.normal(mean_mult, 0.022, size=est_rolls)
                    m_factors = np_rng.normal(mean_mult, 0.025, size=est_rolls)
                    core_drifts = np_rng.normal(0.03, 0.08, size=est_rolls)

                    for ri in range(est_rolls):
                        roll_id += 1
                        ord_rec = cand_orders[(roll_id + ri) % len(cand_orders)] if cand_orders else None
                        # 0.35% orphan rolls with NULL order_id (human error!)
                        ord_id_val = None if (ord_rec is None or rng.random() < 0.0035) else ord_rec[0]

                        actual_w = round(max(2.0, nom_w * float(w_factors[ri])), 2)
                        # Data quality dirt: 0.4% NULL weight, 3.1% manually entered weight
                        if rng.random() < 0.004:
                            actual_w_db: float | None = None
                            w_src = "MANUAL_ENTRY"
                        elif rng.random() < 0.031:
                            actual_w_db = round(nom_w, 2)  # Operator typed nominal weight by hand!
                            w_src = "MANUAL_ENTRY"
                            gt["manual_weight_roll_ids_count"] += 1
                        else:
                            actual_w_db = actual_w
                            w_src = "SCALE_RS232"

                        core_w = round(max(0.2, sku["core_weight_kg"] + float(core_drifts[ri])), 2)
                        if rng.random() < 0.015:
                            core_w = round(sku["core_weight_kg"] + rng.uniform(0.32, 0.55), 2)  # Wet heavy cardboard core!

                        fact_mkm = round(max(6.0, sku["micron"] * float(m_factors[ri])), 1)
                        qc = "DEFECT" if rng.random() < 0.016 else "OK"

                        # QR scan anomalies (double scan / missing scan)
                        q_rnd = rng.random()
                        if q_rnd < 0.0055:
                            qr_scans = 0
                            wh_st = "НЕ_ПРИНЯТ_СКЛАД"
                            gt["missing_qr_roll_ids_count"] += 1
                        elif q_rnd < 0.0135:
                            qr_scans = 2
                            wh_st = "ОТГРУЖЕН"
                            gt["double_qr_roll_ids_count"] += 1
                        else:
                            qr_scans = 1
                            wh_st = "ОТГРУЖЕН" if qc == "OK" else "БРАК_ДРОБЛЕНИЕ"

                        prod_hr = (base_hr + int((ri / max(est_rolls, 1)) * 11)) % 24
                        prod_ts = f"{d_str} {prod_hr:02d}:{rng.randint(0,59):02d}:{rng.randint(0,59):02d}"

                        roll_rows_batch.append((
                            roll_id, f"RL-26-{roll_id:06d}", prod_ts, shift_id, ord_id_val, m_code, brig_id,
                            primary_sku_code, nom_w, actual_w_db, core_w, fact_mkm, w_src, qc, qr_scans, wh_st,
                        ))

                        # Track giveaway excess (> +1.5% on roll/meter billed SKUs)
                        if sku["pricing_mode"] in ("roll", "meter") and actual_w > nom_w * 1.015 and qc == "OK":
                            excess_kg = actual_w - nom_w * 1.01
                            gt["giveaway_total_rub"] += excess_kg * sku["raw_cost_rub_kg"] * resin_mult

                        if ord_id_val is not None and actual_w_db is not None and qc == "OK":
                            order_actual_kg_map.setdefault(ord_id_val, []).append(actual_w_db)

                    if len(roll_rows_batch) >= 25000:
                        cur.executemany("INSERT INTO production_rolls VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", roll_rows_batch)
                        roll_rows_batch.clear()

        cur_date += timedelta(days=1)

    if roll_rows_batch:
        cur.executemany("INSERT INTO production_rolls VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", roll_rows_batch)
        roll_rows_batch.clear()

    gt["losses_rub_by_category"]["giveaway_excess"] = round(gt["giveaway_total_rub"], 2)
    cur.executemany("INSERT INTO production_shifts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", shift_rows)
    cur.executemany("INSERT INTO raw_material_issues VALUES(?,?,?,?,?,?,?,?,?)", raw_issue_rows)
    cur.executemany("INSERT INTO downtimes_log VALUES(?,?,?,?,?,?,?,?,?)", downtime_rows)
    cur.executemany("INSERT INTO scrap_regrind_log VALUES(?,?,?,?,?,?,?,?)", scrap_log_rows)

    # =========================================================================
    # 4. SHIPMENTS / UPD (~5,500), BANK PAYMENTS (~8,600) & CLAIMS (~1,600)
    # =========================================================================
    upd_rows = []
    pay_rows = []
    claim_rows = []
    upd_id = 0
    pay_id = 0
    claim_id = 0

    dup_order_set = {x["order_id"] for x in gt["duplicate_order_ids"]}

    for o in order_rows:
        o_id, o_code, o_date, c_id, adm_id, chan, s_code, w_mm, mic, core_m, cor_r, pmode, p_rolls, p_kg, u_price, l_price, r_cost, pay_type, prom_ship, st, notes = o
        cl = client_lookup[c_id]
        month = int(o_date[5:7])
        # ~30% of orders split into 2 partial shipments (UPD) -> ~5,500 UPDs total
        n_parts = 2 if (p_kg > 2100 and rng.random() < 0.42) else 1

        for part_i in range(n_parts):
            upd_id += 1
            frac = 1.0 if n_parts == 1 else (0.55 if part_i == 0 else 0.45)
            part_plan_kg = round(p_kg * frac, 1)
            ship_dt = datetime.strptime(prom_ship, "%Y-%m-%d") + timedelta(days=part_i * rng.randint(1, 3))
            if ship_dt.year > 2026:
                ship_dt = datetime(2026, 12, 27)
            ship_str = ship_dt.strftime("%Y-%m-%d")
            acc = rng.choices(ACCOUNTANTS, weights=[33, 33, 34])[0][0]
            clerk = rng.choice(WAREHOUSE_CLERKS)
            doc_chan = rng.choices(["ЭДО (Диадок)", "Бумага"], weights=[64, 36])[0]

            # ---- WEIGHT VS INVOICE GAP (ERR_WEIGHT_GAP: ONLY kg-billed contracts can be underbilled in UPD!) ----
            if pmode == "kg" and rng.random() < 0.34:
                is_over = rng.random() < 0.60
                drift = rng.uniform(0.024, 0.062) if is_over else -rng.uniform(0.022, 0.055)
                actual_weighed = round(part_plan_kg * (1.0 + drift), 1)
                if is_over:
                    if rng.random() < 0.70:
                        invoiced_kg = part_plan_kg
                        unbilled_rub = round((actual_weighed - invoiced_kg) * u_price, 2)
                        gt["weight_underbill_upd_ids"].append({"upd_id": upd_id, "unbilled_rub": unbilled_rub})
                        gt["losses_rub_by_category"]["weight_invoice_gap"] += unbilled_rub
                        if month == 1:
                            gt["month1_ground_truth"]["weight_underbill_upd_ids"].append(upd_id)
                    else:
                        invoiced_kg = actual_weighed
                else:
                    invoiced_kg = part_plan_kg if rng.random() < 0.45 else actual_weighed
                    if invoiced_kg > actual_weighed * 1.02:
                        claim_id += 1
                        diff_kg = round(invoiced_kg - actual_weighed, 1)
                        c_amt = round(diff_kg * u_price, 2)
                        ukd_ok = 0 if rng.random() < 0.35 else 1
                        claim_rows.append((claim_id, (ship_dt + timedelta(days=rng.randint(3, 14))).strftime("%Y-%m-%d"), upd_id, o_id, c_id, "ТОРГ-2: Недовес нетто", diff_kg, c_amt, ukd_ok, "Претензия"))
                        gt["weight_overbill_upd_ids"].append({"upd_id": upd_id, "claim_rub": c_amt})
                        gt["losses_rub_by_category"]["weight_invoice_gap"] += c_amt * 0.35
                        if ukd_ok == 0:
                            tax_ovp = round(c_amt * 0.22, 2)
                            gt["missing_ukd_claim_ids"].append({"claim_id": claim_id, "tax_overpay_rub": tax_ovp})
                            gt["losses_rub_by_category"]["recon_cash_claims"] += tax_ovp
            else:
                actual_weighed = round(part_plan_kg * rng.uniform(0.990, 1.012), 1)
                invoiced_kg = actual_weighed

            # ---- VAT & PRIMARY DOC ERRORS (NK RF 2026 / 425-FZ: Domestic OSNO 22% vs Export EAEU 0%) ----
            expected_vat = 0.0 if cl[4] == "Экспорт ЕАЭС 0%" else 0.22
            vat_rate = expected_vat
            doc_reissued = 0
            doc_delay_days = 0
            upd_err_p = 0.125 if (acc == "ACC-3" or month <= 3) else 0.062
            if rng.random() < upd_err_p:
                if rng.random() < 0.48:
                    # Classic 2026 Russian error: legacy 20% VAT instead of 22% (425-ФЗ) or wrongly billed 22% on 0% export!
                    vat_rate = 0.20 if expected_vat == 0.22 else 0.22
                doc_reissued = 1
                doc_delay_days = rng.randint(12, 22) if doc_chan == "ЭДО (Диадок)" else rng.randint(25, 46)
                amt_novat_tmp = invoiced_kg * u_price
                amt_vat_tmp = amt_novat_tmp * (1.0 + vat_rate)
                # Financing cost of frozen working capital at 20%/yr + avg rework/fine risk
                freeze_cost = round(amt_vat_tmp * (doc_delay_days / 365.0) * 0.20 + rng.uniform(1200, 4500), 2)
                gt["upd_vat_or_doc_error_ids"].append({"upd_id": upd_id, "freeze_cost_rub": freeze_cost, "vat_error": vat_rate != expected_vat})
                gt["losses_rub_by_category"]["upd_vat_errors"] += freeze_cost
                if month == 1:
                    gt["month1_ground_truth"]["upd_vat_or_doc_error_ids"].append(upd_id)

            amt_no_vat = round(invoiced_kg * u_price, 2)
            amt_with_vat = round(amt_no_vat * (1.0 + vat_rate), 2)
            due_dt = ship_dt + timedelta(days=int(cl[7]))
            due_str = due_dt.strftime("%Y-%m-%d")

            # ---- CREDIT LIMIT / OVERDUE VIOLATION (ERR_OVERLIMIT_SHIP: ~4.3% shipments) ----
            is_dup_cl = c_id in dup_map
            overlimit_p = 0.11 if is_dup_cl else 0.036
            is_overlimit = rng.random() < overlimit_p
            if is_overlimit:
                overdue_at_ship = rng.randint(15, 62) if cl[6] > 0 else 0
                debt_at_ship = round(max(cl[6] * rng.uniform(1.08, 1.45), amt_with_vat * 1.4), 2)
            else:
                overdue_at_ship = rng.randint(0, 6)
                debt_at_ship = round(cl[6] * rng.uniform(0.10, 0.78), 2) if cl[6] > 0 else 0.0

            written_off = 0
            paid_rub = amt_with_vat
            paid_dt = due_dt + timedelta(days=doc_delay_days + rng.randint(-3, 6))
            if is_overlimit:
                # 11% of overlimit shipments default to bad debt write-off; rest pay 45-110 days late!
                if rng.random() < 0.115:
                    written_off = 1
                    paid_rub = round(amt_with_vat * rng.uniform(0.0, 0.15), 2)
                    paid_dt = None
                    loss_bd = round(amt_with_vat - paid_rub, 2)
                else:
                    late_d = rng.randint(42, 110)
                    paid_dt = due_dt + timedelta(days=late_d + doc_delay_days)
                    loss_bd = round(amt_with_vat * (late_d / 365.0) * 0.20, 2)
                gt["overlimit_upd_ids"].append({"upd_id": upd_id, "written_off": written_off, "loss_rub": loss_bd})
                gt["losses_rub_by_category"]["overlimit_bad_debt"] += loss_bd
                if month == 1:
                    gt["month1_ground_truth"]["overlimit_upd_ids"].append(upd_id)

            paid_str = paid_dt.strftime("%Y-%m-%d") if (paid_dt and paid_dt <= datetime(2026, 12, 31)) else None
            if paid_str is None and written_off == 0:
                paid_rub = 0.0

            upd_code = f"УПД-26-{upd_id:05d}"
            upd_rows.append((
                upd_id, upd_code, ship_str, o_id, c_id, acc, clerk, doc_chan,
                part_plan_kg, actual_weighed, invoiced_kg, u_price, vat_rate,
                amt_no_vat, amt_with_vat, due_str, debt_at_ship, overdue_at_ship,
                doc_reissued, doc_delay_days, paid_rub, paid_str, written_off,
            ))

            # ---- BANK PAYMENTS & CASH RECEIPTS (~8,600 rows) ----
            if paid_rub > 0 and paid_str:
                # 45% of orders paid in 2 tranches (prepay + final) -> boosts payments to ~8,500
                n_pays = 2 if (rng.random() < 0.56 and pay_type != "Наличные") else 1
                for pi in range(n_pays):
                    pay_id += 1
                    p_amt = round(paid_rub * (0.5 if n_pays == 2 else 1.0), 2)
                    p_dt = datetime.strptime(paid_str, "%Y-%m-%d") - timedelta(days=(12 if (n_pays == 2 and pi == 0) else 0))
                    if p_dt.year < 2026:
                        p_dt = datetime(2026, 1, 9)
                    p_str = p_dt.strftime("%Y-%m-%d")
                    p_chan = "Наличные" if pay_type == "Наличные" else "Банк-Клиент"

                    # Cash leakage (~7% of cash receipts short-recorded by 5-18%)
                    if p_chan == "Наличные" and rng.random() < 0.09:
                        leak = round(p_amt * rng.uniform(0.06, 0.16), 2)
                        p_amt = round(p_amt - leak, 2)
                        gt["cash_leak_payment_ids"].append({"pay_id": pay_id, "upd_id": upd_id, "leak_rub": leak})
                        gt["losses_rub_by_category"]["recon_cash_claims"] += leak

                    # ERR_UNMATCHED_PAY (~19.5% payments not auto-matched: 3rd party payer, missing invoice #, typo!)
                    if p_chan == "Банк-Клиент" and rng.random() < 0.195:
                        lag_d = rng.randint(2, 5)
                        posted_str = (p_dt + timedelta(days=lag_d)).strftime("%Y-%m-%d")
                        u_mode = rng.random()
                        if u_mode < 0.35 and cl[9]:
                            # 3rd-party payer (linked IP)
                            payer_name = cl[9]
                            payer_inn = _make_inn(rng, True)
                            purpose = f"Оплата за упаковочную плёнку по дог. без счёта, за {cl[1].split()[1] if len(cl[1].split())>1 else cl[1]}"
                        elif u_mode < 0.72:
                            # Missing UPD/Order number
                            payer_name = cl[1]
                            payer_inn = cl[2]
                            purpose = f"Оплата за полимерную продукцию по договору поставки, в т.ч. НДС 22%"
                        else:
                            # Typo in order code (e.g. ЗК-26-00142 -> ЗК26-142)
                            payer_name = cl[1]
                            payer_inn = cl[2]
                            purpose = f"Оплата сч. {o_code.replace('-0', '')} за плёнку"
                        # Stored as unmatched (matched_upd_id = NULL, sometimes client_id = NULL!)
                        stored_cid = None if u_mode < 0.35 else c_id
                        pay_rows.append((pay_id, p_str, posted_str, acc, payer_name, payer_inn, stored_cid, None, p_chan, p_amt, purpose, lag_d))
                        gt["unmatched_payment_ids"].append({"pay_id": pay_id, "true_upd_id": upd_id, "true_client_id": c_id})
                        if month == 1:
                            gt["month1_ground_truth"]["unmatched_payment_ids"].append(pay_id)
                        # Cost of manual delay/truck hold on ~12% of unmatched payments
                        if rng.random() < 0.12:
                            gt["losses_rub_by_category"]["unmatched_payments"] += round(rng.uniform(12000, 26000), 2)
                    else:
                        lag_d = rng.choice([0, 0, 1])
                        posted_str = (p_dt + timedelta(days=lag_d)).strftime("%Y-%m-%d")
                        purpose = f"Оплата по {upd_code} (заказ {o_code}) за плёнку, в т.ч. НДС {int(vat_rate*100)}%"
                        pay_rows.append((pay_id, p_str, posted_str, acc, cl[1], cl[2], c_id, upd_id, p_chan, p_amt, purpose, lag_d))

            # Additional random quality/spec/core claims (~3.5% of shipments)
            if rng.random() < 0.035:
                claim_id += 1
                ctype = rng.choice([
                    "ТОРГ-2: Тяжёлая влажная втулка (+0.4 кг)",
                    "Брак печати / слабая адгезия (<36 дин)",
                    "Обрывы плёнки (минус толщины)",
                    "Пересорт ширины на отгрузке",
                    "Устный возврат некондиции (без УКД)",
                ])
                c_kg = round(part_plan_kg * rng.uniform(0.08, 0.35), 1)
                c_amt = round(c_kg * u_price, 2)
                ukd_ok = 0 if ("без УКД" in ctype or rng.random() < 0.30) else 1
                claim_rows.append((claim_id, (ship_dt + timedelta(days=rng.randint(4, 21))).strftime("%Y-%m-%d"), upd_id, o_id, c_id, ctype, c_kg, c_amt, ukd_ok, "Открыта" if ukd_ok == 0 else "Урегулирована"))
                if ukd_ok == 0:
                    tax_ovp = round(c_amt * 0.22, 2)
                    gt["missing_ukd_claim_ids"].append({"claim_id": claim_id, "tax_overpay_rub": tax_ovp})
                    gt["losses_rub_by_category"]["recon_cash_claims"] += tax_ovp

    cur.executemany("INSERT INTO shipments_upd VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", upd_rows)
    cur.executemany("INSERT INTO bank_payments VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", pay_rows)
    cur.executemany("INSERT INTO claims_and_returns VALUES(?,?,?,?,?,?,?,?,?,?)", claim_rows)

    # Indexes for snappy enterprise analytics on 250k+ rows
    cur.executescript(
        """
        CREATE INDEX idx_orders_date ON sales_orders(order_date);
        CREATE INDEX idx_orders_client ON sales_orders(client_id);
        CREATE INDEX idx_rolls_shift ON production_rolls(shift_id);
        CREATE INDEX idx_rolls_order ON production_rolls(order_id);
        CREATE INDEX idx_rolls_prod ON production_rolls(produced_at);
        CREATE INDEX idx_shifts_date ON production_shifts(shift_date);
        CREATE INDEX idx_upd_date ON shipments_upd(ship_date);
        CREATE INDEX idx_upd_order ON shipments_upd(order_id);
        CREATE INDEX idx_pay_date ON bank_payments(pay_date);
        CREATE INDEX idx_pay_upd ON bank_payments(matched_upd_id);
        CREATE INDEX idx_raw_shift ON raw_material_issues(shift_id);
        CREATE INDEX idx_dt_shift ON downtimes_log(shift_id);
        """
    )
    conn.commit()

    # Collect summary counts & revenue
    tables = [
        "clients", "raw_intake_messages", "sales_orders", "production_shifts",
        "raw_material_issues", "production_rolls", "downtimes_log",
        "shipments_upd", "bank_payments", "claims_and_returns", "scrap_regrind_log",
    ]
    counts = {t: int(cur.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]) for t in tables}
    total_rows = sum(counts.values())
    rev_no_vat = float(cur.execute("SELECT COALESCE(SUM(amount_no_vat_rub), 0) FROM shipments_upd").fetchone()[0])
    rev_with_vat = float(cur.execute("SELECT COALESCE(SUM(amount_with_vat_rub), 0) FROM shipments_upd").fetchone()[0])
    conn.close()

    gt["counts"] = counts
    gt["total_rows"] = total_rows
    gt["revenue_no_vat_rub"] = round(rev_no_vat, 2)
    gt["revenue_with_vat_rub"] = round(rev_with_vat, 2)
    gt["losses_rub_by_category"] = {k: round(v, 2) for k, v in gt["losses_rub_by_category"].items()}
    gt["total_ground_truth_losses_rub"] = round(sum(gt["losses_rub_by_category"].values()), 2)

    GT_PATH.write_text(json.dumps(gt, ensure_ascii=False, indent=2), encoding="utf-8")
    return gt


if __name__ == "__main__":
    summary = generate_dataset(seed=42)
    print(f"DB GENERATED: {DB_PATH}")
    print(f"TOTAL ROWS: {summary['total_rows']:,}")
    for k, v in summary["counts"].items():
        print(f"  - {k:24s}: {v:>9,}")
    print(f"REVENUE (no VAT):  {summary['revenue_no_vat_rub']/1e6:,.2f} mln RUB")
    print(f"REVENUE (w/ VAT):  {summary['revenue_with_vat_rub']/1e6:,.2f} mln RUB")
    print(f"GROUND TRUTH LOSSES (all categories): {summary['total_ground_truth_losses_rub']/1e6:,.2f} mln RUB")
    for k, v in summary["losses_rub_by_category"].items():
        print(f"  * {k:28s}: {v/1e6:7.2f} mln RUB")
