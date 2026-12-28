"""
Прогон сырого ядра v1 ТОЛЬКО на контрольной выборке 1 месяца (2026-01-01 .. 2026-01-31, ~22-25 тыс. записей)
+ справочник контрагентов.
Задача: НЕ гнать сырой софт по всей базе, а честно измерить Precision/Recall/F1,
поймать ВСЕ ложные срабатывания (FP), пропуски (FN) и искажения метрик самого софта,
вытащить реальные примеры «сломавших» софт строк для инженерного журнала CORE_FAILURE_NOTES.md.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import pandas as pd

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from core.accounting_engine import AccountingAutomationEngine
from core.adapters import EnterpriseDataAdapter
from core.admin_engine import AdminAutomationEngine
from core.config import EnterpriseProfile
from core.data_quality import DataQualityEngine
from core.executive_engine import ExecutiveAnalyticsEngine


def prf(predicted: set[int], truth: set[int]) -> dict[str, Any]:
    tp = len(predicted & truth)
    fp = len(predicted - truth)
    fn = len(truth - predicted)
    prec = round((tp / max(tp + fp, 1)) * 100.0, 1)
    rec = round((tp / max(tp + fn, 1)) * 100.0, 1)
    f1 = round((2 * prec * rec / max(prec + rec, 1e-6)), 1)
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "truth_total": len(truth),
        "pred_total": len(predicted),
        "precision_pct": prec,
        "recall_pct": rec,
        "f1_pct": f1,
        "sample_fp_ids": sorted(list(predicted - truth))[:5],
        "sample_fn_ids": sorted(list(truth - predicted))[:5],
    }


def run_v1_dev_probe() -> dict[str, Any]:
    """
    Стратифицированная dev-выборка (2 месяца: январь — зимний спад + июль — летний скачок цены сырья;
    ~13% от всей 342k БД). Остальные 10 месяцев (87% БД) остаются чистым Unseen Holdout!
    """
    t0 = time.perf_counter()
    profile = EnterpriseProfile.load(BASE_DIR / "profiles" / "ural_polimer_pak.json")
    adapter = EnterpriseDataAdapter(BASE_DIR / "factory_dirty_2026.db")
    gt = json.loads((BASE_DIR / "simulator" / "ground_truth_manifest.json").read_text(encoding="utf-8"))

    slices = [("2026-01-01", "2026-01-31"), ("2026-07-01", "2026-07-31")]
    dq_rows = 0
    unclosed_tot = 0
    null_kwh_tot = 0
    adm_bad_spec_ids: set[int] = set()
    adm_dup_ord_ids: set[int] = set()
    adm_price_ids: set[int] = set()
    acc_over_ids: set[int] = set()
    acc_wub_ids: set[int] = set()
    acc_vat_ids: set[int] = set()
    acc_matched: list[dict[str, Any]] = []
    acc_unresolved: list[dict[str, Any]] = []
    dev_orders: set[int] = set()
    dev_upds: set[int] = set()
    dev_pays: set[int] = set()
    dup_clients_res: dict[str, Any] = {}
    exe_giveaway = 0.0
    exe_day_kgh = []
    exe_night_kgh = []

    for start_d, end_d in slices:
        dq = DataQualityEngine(profile, adapter).run_audit(start_d, end_d)
        adm = AdminAutomationEngine(profile, adapter, version="v1").run(start_d, end_d)
        acc = AccountingAutomationEngine(profile, adapter, version="v1").run(start_d, end_d)
        exe = ExecutiveAnalyticsEngine(profile, adapter, version="v1").run_production_warehouse_audit(start_d, end_d)

        dq_rows += dq["total_rows_scanned"]
        unclosed_tot += dq["issues"]["shifts_unclosed_gt_14h"]
        null_kwh_tot += dq["issues"]["shifts_null_kwh"]
        dup_clients_res = adm["duplicate_clients"]
        adm_bad_spec_ids |= {x["order_id"] for x in adm["bad_spec_orders"]}
        adm_dup_ord_ids |= {x["order_id"] for x in adm["duplicate_orders"]}
        adm_price_ids |= {x["order_id"] for x in adm["price_leak_orders"]}
        acc_over_ids |= {x["upd_id"] for x in acc["overlimit_shipments"]}
        acc_wub_ids |= {x["upd_id"] for x in acc["weight_underbilled"]}
        acc_vat_ids |= {x["upd_id"] for x in acc["vat_or_doc_errors"]}
        acc_matched.extend(acc["auto_matched_payments"])
        acc_unresolved.extend(acc["unresolved_payments"])
        exe_giveaway += exe["giveaway_est_rub"]
        exe_day_kgh.append(exe["day_avg_kgh"])
        exe_night_kgh.append(exe["night_avg_kgh"])

        dev_orders |= set(adapter.load_table("sales_orders", "order_date", start_d, end_d)["order_id"].tolist())
        dev_upds |= set(adapter.load_table("shipments_upd", "ship_date", start_d, end_d)["upd_id"].tolist())
        dev_pays |= set(adapter.load_table("bank_payments", "pay_date", start_d, end_d)["pay_id"].tolist())

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)

    true_dup_clients = {x[0] for x in gt["duplicate_client_ids"]}
    pred_dup_clients = set(dup_clients_res["dup_to_canonical"].keys())

    gt_bad_specs = {x["order_id"] for x in gt["bad_spec_order_ids"] if x["order_id"] in dev_orders}
    gt_dup_orders = {x["order_id"] for x in gt["duplicate_order_ids"] if x["order_id"] in dev_orders}
    gt_price_leak = {x["order_id"] for x in gt["price_leak_order_ids"] if x["order_id"] in dev_orders}
    gt_overlimit = {x["upd_id"] for x in gt["overlimit_upd_ids"] if x["upd_id"] in dev_upds}
    gt_weight_ub = {x["upd_id"] for x in gt["weight_underbill_upd_ids"] if x["upd_id"] in dev_upds}
    gt_upd_err = {x["upd_id"] for x in gt["upd_vat_or_doc_error_ids"] if x["upd_id"] in dev_upds}
    gt_unmatched = {x["pay_id"]: x["true_upd_id"] for x in gt["unmatched_payment_ids"] if x["pay_id"] in dev_pays}

    matched_correct = sum(
        1 for p in acc_matched
        if p["pay_id"] in gt_unmatched and gt_unmatched[p["pay_id"]] == p["matched_upd_id"]
    )
    matched_wrong = len(acc_matched) - matched_correct
    pay_recall = round((matched_correct / max(len(gt_unmatched), 1)) * 100.0, 1)

    metrics = {
        "slice": "2026-01 + 2026-07 (2-month stratified dev sample ~13% DB)",
        "rows_scanned_in_slice": dq_rows,
        "elapsed_ms": elapsed_ms,
        "detectors": {
            "client_dedup_full_dir": prf(pred_dup_clients, true_dup_clients),
            "admin_bad_spec": prf(adm_bad_spec_ids, gt_bad_specs),
            "admin_dup_order": prf(adm_dup_ord_ids, gt_dup_orders),
            "admin_price_leak": prf(adm_price_ids, gt_price_leak),
            "acc_overlimit_ship": prf(acc_over_ids, gt_overlimit),
            "acc_weight_underbill": prf(acc_wub_ids, gt_weight_ub),
            "acc_vat_doc_errors": prf(acc_vat_ids, gt_upd_err),
            "acc_payment_automatch": {
                "total_unmatched_dev": len(gt_unmatched),
                "matched_correct": matched_correct,
                "matched_wrong": matched_wrong,
                "recall_pct": pay_recall,
            },
        },
        "executive_v1_distortions": {
            "unclosed_shifts_leaked_into_avg": unclosed_tot,
            "null_kwh_shifts_leaked": null_kwh_tot,
            "day_avg_kgh_v1_distorted": round(sum(exe_day_kgh) / 2, 2),
            "night_avg_kgh_v1_distorted": round(sum(exe_night_kgh) / 2, 2),
            "giveaway_rub_v1_inflated": round(exe_giveaway, 2),
        },
    }

    clients_df = adapter.load_table("clients").set_index("client_id")
    orders_df = adapter.load_table("sales_orders").set_index("order_id")
    upds_df = adapter.load_table("shipments_upd").set_index("upd_id")

    examples = {
        "client_dedup_fp": [
            {"id": int(cid), "name": str(clients_df.loc[cid, "name"]), "inn": str(clients_df.loc[cid, "inn"])}
            for cid in metrics["detectors"]["client_dedup_full_dir"]["sample_fp_ids"]
            if cid in clients_df.index
        ],
        "client_dedup_fn": [
            {"id": int(cid), "name": str(clients_df.loc[cid, "name"]), "inn": str(clients_df.loc[cid, "inn"])}
            for cid in metrics["detectors"]["client_dedup_full_dir"]["sample_fn_ids"]
            if cid in clients_df.index
        ],
        "bad_spec_fn": [
            {
                "order_id": int(oid),
                "sku": str(orders_df.loc[oid, "sku_code"]),
                "width_mm": int(orders_df.loc[oid, "width_mm"]) if pd.notna(orders_df.loc[oid, "width_mm"]) else None,
                "core_mm": int(orders_df.loc[oid, "core_mm"]) if pd.notna(orders_df.loc[oid, "core_mm"]) else None,
                "corona": int(orders_df.loc[oid, "corona_required"]) if pd.notna(orders_df.loc[oid, "corona_required"]) else None,
                "notes": str(orders_df.loc[oid, "notes"]),
            }
            for oid in metrics["detectors"]["admin_bad_spec"]["sample_fn_ids"]
            if oid in orders_df.index
        ],
        "dup_order_fn": [
            {
                "order_id": int(oid),
                "client_id": int(orders_df.loc[oid, "client_id"]),
                "sku": str(orders_df.loc[oid, "sku_code"]),
                "planned_kg": float(orders_df.loc[oid, "planned_kg"]),
                "channel": str(orders_df.loc[oid, "channel"]),
            }
            for oid in metrics["detectors"]["admin_dup_order"]["sample_fn_ids"]
            if oid in orders_df.index
        ],
        "price_leak_fn": [
            {
                "order_id": int(oid),
                "date": str(orders_df.loc[oid, "order_date"]),
                "sku": str(orders_df.loc[oid, "sku_code"]),
                "unit_price": float(orders_df.loc[oid, "unit_price_rub_kg"]),
                "dynamic_list": float(orders_df.loc[oid, "list_price_rub_kg"]),
                "resin_cost": float(orders_df.loc[oid, "resin_cost_rub_kg"]),
            }
            for oid in metrics["detectors"]["admin_price_leak"]["sample_fn_ids"]
            if oid in orders_df.index
        ],
        "vat_fp": [
            {
                "upd_id": int(uid),
                "vat_rate": float(upds_df.loc[uid, "vat_rate"]),
                "client_tax": str(clients_df.loc[int(upds_df.loc[uid, "client_id"]), "tax_regime"]),
            }
            for uid in metrics["detectors"]["acc_vat_doc_errors"]["sample_fp_ids"]
            if uid in upds_df.index
        ],
        "overlimit_fn": [
            {
                "upd_id": int(uid),
                "client_id": int(upds_df.loc[uid, "client_id"]),
                "credit_limit": float(clients_df.loc[int(upds_df.loc[uid, "client_id"]), "credit_limit_rub"]),
                "debt_at_ship": float(upds_df.loc[uid, "client_debt_at_ship_rub"]),
                "overdue_days": int(upds_df.loc[uid, "client_overdue_days_at_ship"]),
            }
            for uid in metrics["detectors"]["acc_overlimit_ship"]["sample_fn_ids"]
            if uid in upds_df.index
        ],
        "unmatched_pay_samples": acc_unresolved[:5],
    }
    metrics["real_failure_examples"] = examples

    out_path = BASE_DIR / "output" / "v1_dev_probe.json"
    out_path.write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")
    return metrics


if __name__ == "__main__":
    res = run_v1_dev_probe()
    print(f"=== V1 2-MONTH DEV SAMPLE PROBE ({res['slice']} | {res['rows_scanned_in_slice']:,} rows | {res['elapsed_ms']} ms) ===")
    for name, d in res["detectors"].items():
        if "f1_pct" in d:
            print(f"  {name:24s}: P={d['precision_pct']:5.1f}%  R={d['recall_pct']:5.1f}%  F1={d['f1_pct']:5.1f}%  (TP={d['tp']} FP={d['fp']} FN={d['fn']})")
        else:
            print(f"  {name:24s}: matched={d['matched_correct']}/{d['total_unmatched_dev']} (R={d['recall_pct']}%)")
    print("V1 Executive Distortions:", res["executive_v1_distortions"])
