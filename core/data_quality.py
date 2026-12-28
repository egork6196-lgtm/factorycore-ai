from __future__ import annotations

from typing import Any, Optional

import pandas as pd

from .adapters import EnterpriseDataAdapter
from .config import EnterpriseProfile


class DataQualityEngine:
    """
    Движок аудита качества данных (Data Quality Audit).
    Выполняется ДО любых управленческих расчётов, чтобы честно предупредить директора
    о грязных данных, пропусках, ручных правках и незакрытых сменах.
    """

    def __init__(self, profile: EnterpriseProfile, adapter: EnterpriseDataAdapter):
        self.profile = profile
        self.adapter = adapter

    def run_audit(self, start_date: Optional[str] = None, end_date: Optional[str] = None) -> dict[str, Any]:
        clients = self.adapter.load_table("clients")
        orders = self.adapter.load_table("sales_orders", "order_date", start_date, end_date)
        shifts = self.adapter.load_table("production_shifts", "shift_date", start_date, end_date)
        rolls = self.adapter.load_table("production_rolls", "produced_at", start_date, end_date + " 23:59:59" if end_date else None)
        upds = self.adapter.load_table("shipments_upd", "ship_date", start_date, end_date)
        pays = self.adapter.load_table("bank_payments", "pay_date", start_date, end_date)

        max_shift_h = float(self.profile.executive_rules.get("shift_max_sane_hours", 14.0))

        # 1. Clients quality (exact without double-counting NULL vs empty string!)
        null_inn = int((clients["inn"].isna() | (clients["inn"].astype(str).str.strip() == "")).sum())
        dup_inn_groups = clients[clients["inn"].notna() & (clients["inn"] != "")].groupby("inn").size()
        exact_inn_dups = int((dup_inn_groups > 1).sum())
        legacy_tax_clients = int((clients["tax_regime"] == "ОСНО 20%").sum())

        # 2. Orders quality
        null_micron = int(orders["micron"].isna().sum())
        null_width = int(orders["width_mm"].isna().sum())

        # 3. Shifts quality
        unclosed_shifts = shifts[shifts["duration_hours"].fillna(0) > max_shift_h]
        null_kwh_shifts = int(shifts["kwh_consumed"].isna().sum())

        # 4. Rolls quality
        null_weight_rolls = int(rolls["actual_net_kg"].isna().sum())
        manual_weight_rolls = int((rolls["weight_source"] == "MANUAL_ENTRY").sum())
        orphan_rolls = int(rolls["order_id"].isna().sum())
        missing_qr_rolls = int((rolls["qr_scans_cnt"] == 0).sum())
        double_qr_rolls = int((rolls["qr_scans_cnt"] > 1).sum())

        # 5. Payments & UPDs quality
        unmatched_pays = int(pays["matched_upd_id"].isna().sum())
        null_client_pays = int(pays["client_id"].isna().sum())
        reissued_upds = int((upds["doc_reissued"] == 1).sum())

        total_rows_scanned = len(clients) + len(orders) + len(shifts) + len(rolls) + len(upds) + len(pays)
        dirty_records = (
            null_inn
            + null_micron
            + len(unclosed_shifts)
            + null_kwh_shifts
            + null_weight_rolls
            + manual_weight_rolls
            + orphan_rolls
            + missing_qr_rolls
            + double_qr_rolls
            + unmatched_pays
        )
        dq_score = round(max(0.0, 100.0 - (dirty_records / max(total_rows_scanned, 1)) * 450.0), 1)

        return {
            "scope": {"start_date": start_date or "FULL", "end_date": end_date or "FULL"},
            "total_rows_scanned": total_rows_scanned,
            "dq_health_score_pct": dq_score,
            "issues": {
                "clients_missing_inn": null_inn,
                "clients_exact_inn_dup_groups": exact_inn_dups,
                "clients_legacy_20pct_tax_regime": legacy_tax_clients,
                "orders_missing_micron": null_micron,
                "orders_missing_width": null_width,
                "shifts_unclosed_gt_14h": len(unclosed_shifts),
                "shifts_null_kwh": null_kwh_shifts,
                "rolls_null_weight": null_weight_rolls,
                "rolls_manual_weight_entry": manual_weight_rolls,
                "rolls_orphan_no_order": orphan_rolls,
                "rolls_missing_qr_scan": missing_qr_rolls,
                "rolls_double_qr_scan": double_qr_rolls,
                "payments_unmatched_upd": unmatched_pays,
                "payments_null_client": null_client_pays,
                "upds_reissued_due_to_errors": reissued_upds,
            },
            "unclosed_shift_ids": [int(x) for x in unclosed_shifts["shift_id"].tolist()],
        }
