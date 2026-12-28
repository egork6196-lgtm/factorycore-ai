from __future__ import annotations

from typing import Any, Optional

import pandas as pd

from .adapters import EnterpriseDataAdapter
from .config import EnterpriseProfile


class ExecutiveAnalyticsEngine:
    """
    Движок управленческой отчётности для 5 руководящих ролей:
    1. Генеральный директор (P&L, маржа, свод потерь, ROI)
    2. Главный бухгалтер (ДЗ/ПДЗ, НДС 22%, весовые разрывы, УКД, авторазноска)
    3. РОП (утечка маржи по менеджерам, SLA, потерянные лиды, дубли заявок)
    4. Начальник производства (OEE, ночной дисбаланс, перевес/giveaway, подозрительный брак и ночные кВт·ч)
    5. Начальник склада (недосканы/дубли QR, влажные тяжёлые шпули, сверка отгрузок)
    """

    def __init__(self, profile: EnterpriseProfile, adapter: EnterpriseDataAdapter, version: str = "v2"):
        self.profile = profile
        self.adapter = adapter
        self.version = version

    def run_production_warehouse_audit(
        self, start_date: Optional[str] = None, end_date: Optional[str] = None
    ) -> dict[str, Any]:
        shifts = self.adapter.load_table("production_shifts", "shift_date", start_date, end_date)
        rolls = self.adapter.load_table(
            "production_rolls", "produced_at", start_date, end_date + " 23:59:59" if end_date else None
        )
        scrap_log = self.adapter.load_table("scrap_regrind_log", "log_date", start_date, end_date)
        downtimes = self.adapter.load_table("downtimes_log")
        if start_date or end_date:
            valid_sids = set(shifts["shift_id"].tolist())
            downtimes = downtimes[downtimes["shift_id"].isin(valid_sids)]

        max_shift_h = float(self.profile.executive_rules.get("shift_max_sane_hours", 14.0))
        kwh_norm_max = float(self.profile.executive_rules.get("kwh_per_kg_max_norm", 0.72))

        if self.version == "v1":
            shifts_clean = shifts.copy()
            rolls_clean = rolls.copy()
            excluded_unclosed = 0
            excluded_null_kwh = 0
        else:
            excluded_unclosed = int((shifts["duration_hours"].fillna(0) > max_shift_h).sum())
            excluded_null_kwh = int(shifts["kwh_consumed"].isna().sum())
            shifts_clean = shifts[
                shifts["duration_hours"].notna()
                & (shifts["duration_hours"] <= max_shift_h)
                & shifts["kwh_consumed"].notna()
            ].copy()
            rolls_clean = rolls[rolls["actual_net_kg"].notna()].copy()

        # 1. Brigade Scrap & Regrind Balance Audit (Extruders)
        ext_shifts = shifts_clean[shifts_clean["machine_type"] == "extruder"].copy()
        ext_shifts["scrap_pct"] = (ext_shifts["reported_scrap_kg"] / ext_shifts["good_output_kg"].clip(lower=1.0)) * 100.0
        plant_median_scrap = float(ext_shifts["scrap_pct"].median() or 3.5)

        brigade_summary: dict[str, Any] = {}
        excess_scrap_total_rub = 0.0
        for brig_id, grp in ext_shifts.groupby("brigade_id"):
            sl_b = scrap_log[scrap_log["brigade_id"] == brig_id]
            sent_kg = float(sl_b["sent_to_regrind_kg"].sum())
            rec_kg = float(sl_b["regrind_received_kg"].sum())
            regrind_shrink_pct = round(((sent_kg - rec_kg) / max(sent_kg, 1.0)) * 100.0, 2)
            avg_sc = round(float(grp["scrap_pct"].mean()), 2)
            is_anom = avg_sc > plant_median_scrap * float(self.profile.executive_rules.get("scrap_anomaly_multiplier", 1.55))
            good_sum = float(grp["good_output_kg"].sum())
            excess_kg = max(0.0, good_sum * ((avg_sc - 4.0) / 100.0)) if is_anom else 0.0
            excess_rub = round(excess_kg * 128.0 * 0.62, 2)
            excess_scrap_total_rub += excess_rub
            brigade_summary[str(brig_id)] = {
                "master": str(grp["master_name"].iloc[0]),
                "shifts_cnt": int(len(grp)),
                "good_tons": round(good_sum / 1000.0, 1),
                "avg_scrap_pct": avg_sc,
                "regrind_shrinkage_pct": regrind_shrink_pct,
                "regrind_missing_kg": round(max(0.0, sent_kg - rec_kg * 1.04), 1),
                "is_anomaly": is_anom,
                "est_excess_scrap_rub": excess_rub,
            }

        # 2. Night vs Day Productivity Drop & Off-Book Night Energy Spikes
        ext_shifts["kwh_per_kg"] = ext_shifts["kwh_consumed"] / ext_shifts["good_output_kg"].clip(lower=1.0)
        ext_shifts["kg_per_hour"] = ext_shifts["good_output_kg"] / ext_shifts["duration_hours"].clip(lower=1.0)
        day_kgh = float(ext_shifts[ext_shifts["shift_type"] == "day"]["kg_per_hour"].mean() or 0.0)
        night_kgh = float(ext_shifts[ext_shifts["shift_type"] == "night"]["kg_per_hour"].mean() or 0.0)
        night_drop_pct = round(((day_kgh - night_kgh) / max(day_kgh, 1.0)) * 100.0, 2)

        offbook_suspects = ext_shifts[
            (ext_shifts["shift_type"] == "night")
            & (ext_shifts["kwh_per_kg"] > kwh_norm_max)
            & (ext_shifts["cores_issued_cnt"] > ext_shifts["rolls_produced_cnt"] + 2)
        ].copy()

        # Estimate hidden output kg from excess kWh above 0.52 kWh/kg
        if len(offbook_suspects) > 0:
            offbook_suspects["est_hidden_kg"] = (
                (offbook_suspects["kwh_consumed"] / 0.52) - offbook_suspects["good_output_kg"]
            ).clip(lower=0.0)
            offbook_est_rub = round(float(offbook_suspects["est_hidden_kg"].sum()) * 185.0 * 0.72, 2)
        else:
            offbook_est_rub = 0.0

        # Night downtime cluster 01:00 - 05:00
        dt_hours = pd.to_datetime(downtimes["start_ts"]).dt.hour if len(downtimes) else pd.Series(dtype=int)
        night_pause_min = round(
            float(downtimes[(dt_hours >= 1) & (dt_hours <= 5) & (downtimes["reason_code"] == "Технологическая пауза")]["duration_min"].sum()),
            1,
        )

        # 3. Roll Giveaway Audit (Roll/Meter priced SKUs, strictly SCALE_RS232 in v2!)
        roll_priced_skus = [code for code, s in self.profile.skus.items() if s.get("pricing_mode") in ("roll", "meter")]
        rp_rolls = rolls_clean[(rolls_clean["sku_code"].isin(roll_priced_skus)) & (rolls_clean["qc_status"] == "OK")].copy()
        if self.version == "v1":
            rp_rolls["excess_kg"] = (rp_rolls["actual_net_kg"].fillna(0) - rp_rolls["nominal_kg"]).clip(lower=0.0)
        else:
            rp_rolls = rp_rolls[rp_rolls["weight_source"] == "SCALE_RS232"]
            # Subtract 1.0% normal extrusion tolerance; only count > +1.5% excess giveaway
            mask_over = rp_rolls["actual_net_kg"] > (rp_rolls["nominal_kg"] * 1.015)
            rp_rolls["excess_kg"] = 0.0
            rp_rolls.loc[mask_over, "excess_kg"] = (
                rp_rolls.loc[mask_over, "actual_net_kg"] - rp_rolls.loc[mask_over, "nominal_kg"] * 1.01
            )
        # Cost-weighted by SKU raw cost
        sku_raw = {k: float(v["raw_cost_rub_kg"]) * 1.05 for k, v in self.profile.skus.items()}
        rp_rolls["raw_c"] = rp_rolls["sku_code"].map(sku_raw).fillna(132.0)
        giveaway_kg = round(float(rp_rolls["excess_kg"].sum()), 1)
        giveaway_rub = round(float((rp_rolls["excess_kg"] * rp_rolls["raw_c"]).sum()), 2)

        # 4. Warehouse & Core Weight Drift
        missing_qr_cnt = int((rolls["qr_scans_cnt"] == 0).sum())
        double_qr_cnt = int((rolls["qr_scans_cnt"] > 1).sum())
        manual_w_cnt = int((rolls["weight_source"] == "MANUAL_ENTRY").sum())
        heavy_cores_cnt = 0
        for sku_code, sku_cfg in self.profile.skus.items():
            sub = rolls_clean[rolls_clean["sku_code"] == sku_code]
            heavy_cores_cnt += int((sub["core_kg"] > float(sku_cfg["core_weight_kg"]) + 0.25).sum())

        return {
            "version": self.version,
            "shifts_analyzed": len(shifts_clean),
            "shifts_excluded_dirty": int(len(shifts) - len(shifts_clean)),
            "rolls_analyzed": len(rolls_clean),
            "day_avg_kgh": round(day_kgh, 2),
            "night_avg_kgh": round(night_kgh, 2),
            "night_productivity_drop_pct": night_drop_pct,
            "night_pause_cluster_hours": round(night_pause_min / 60.0, 1),
            "offbook_suspect_shift_ids": [int(x) for x in offbook_suspects["shift_id"].tolist()],
            "offbook_suspect_count": len(offbook_suspects),
            "offbook_est_rub": offbook_est_rub,
            "brigade_summary": brigade_summary,
            "excess_scrap_est_rub": round(excess_scrap_total_rub, 2),
            "giveaway_kg": giveaway_kg,
            "giveaway_est_rub": giveaway_rub,
            "warehouse_missing_qr_rolls": missing_qr_cnt,
            "warehouse_double_qr_rolls": double_qr_cnt,
            "manual_weight_rolls": manual_w_cnt,
            "heavy_wet_cores_rolls": heavy_cores_cnt,
        }
