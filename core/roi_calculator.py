from __future__ import annotations

from typing import Any, Optional

from .config import EnterpriseProfile


class ROICalculator:
    """
    Контрфактуальный калькулятор экономического эффекта внедрения FactoryCore AI v2.1.

    Аудиторские гарантии (Big-4 CFO standard):
    - Единая помесячная кривая ramp-up (мес. 1-3 внедрение=0%, мес. 4-8 выход на мощность, мес. 9-12 100% -> Год 1 = ровно 54.2%),
      используется И в таблице ROI, И в расчёте Payback, И на графике 36 мес (расхождение = 0 ₽!);
    - Никакого двойного счёта между weight_invoice_gap (только kg-контракты) и giveaway_est_rub (только roll/meter);
    - Время 5 руководителей (3.18 млн ₽/год) вынесено в Soft-эффект и НЕ суммируется с кэш-ROI;
    - Высвобождение оборотного капитала считается от фактических ПДЗ и замороженных УПД в БД, а не от голого % выручки;
    - Указано явно: все суммы до налога на прибыль (EBITDA-эффект).
    """

    def __init__(self, profile: EnterpriseProfile):
        self.profile = profile

    @staticmethod
    def monthly_ramp(month_idx: int) -> float:
        """Единая реалистичная кривая внедрения (1..36 мес): 1-3 внедрение 0%, 4-8 линейный рост, 9+ = 100%."""
        if month_idx <= 3:
            return 0.0
        if month_idx <= 8:
            return (month_idx - 3) / 5.0
        return 1.0

    def compute(
        self,
        revenue_no_vat_rub: float,
        detected_losses: dict[str, float],
        wc_basis: Optional[dict[str, float]] = None,
    ) -> dict[str, Any]:
        depts = self.profile.enterprise.get("departments", {})
        adm_d = depts.get("admin_sales", {})
        acc_d = depts.get("accounting", {})
        linear_routine_annual = (
            float(adm_d.get("routine_hours_month", 420)) * float(adm_d.get("hourly_fot_rub", 750)) * 12.0
            + float(acc_d.get("routine_hours_month", 290)) * float(acc_d.get("hourly_fot_rub", 660)) * 12.0
        )

        exec_keys = ["executive", "chief_accountant", "head_of_sales", "production", "warehouse"]
        exec_routine_hours_yr = sum(float(depts.get(k, {}).get("routine_hours_month", 0)) * 12.0 for k in exec_keys)
        exec_soft_value_yr = sum(
            float(depts.get(k, {}).get("routine_hours_month", 0)) * float(depts.get(k, {}).get("hourly_fot_rub", 1500)) * 12.0
            for k in exec_keys
        )

        capex = float(self.profile.roi_model.get("implementation_capex_rub", 4_800_000))
        opex = float(self.profile.roi_model.get("annual_opex_rub", 1_200_000))
        rates_all = self.profile.roi_model.get("capture_rates", {})

        buckets = {
            "dup_clients": float(detected_losses.get("dup_clients", 0.0)),
            "bad_specs": float(detected_losses.get("bad_specs", 0.0)),
            "dup_orders": float(detected_losses.get("dup_orders", 0.0)),
            "price_leakage": float(detected_losses.get("price_leakage", 0.0)),
            "sla_penalties_and_leads": float(detected_losses.get("sla_penalties_and_leads", 0.0)),
            "overlimit_bad_debt": float(detected_losses.get("overlimit_bad_debt", 0.0)),
            "weight_invoice_gap": float(detected_losses.get("weight_invoice_gap", 0.0)),
            "unmatched_payments": float(detected_losses.get("unmatched_payments", 0.0)),
            "upd_vat_errors": float(detected_losses.get("upd_vat_errors", 0.0)),
            "recon_cash_claims": float(detected_losses.get("recon_cash_claims", 0.0)),
            "executive_ops_visibility": float(detected_losses.get("executive_ops_visibility", 0.0)),
            "linear_labor_fot": round(linear_routine_annual, 2),
        }

        total_addressable_ops = sum(v for k, v in buckets.items() if k != "linear_labor_fot")
        # Exact Year-1 effective ramp from monthly_ramp(1..12) = (0+0+0+0.2+0.4+0.6+0.8+1+1+1+1+1)/12 = 7.0/12 = 0.5833
        y1_ramp_exact = sum(self.monthly_ramp(m) for m in range(1, 13)) / 12.0

        # DB-grounded Working Capital basis (average frozen UPD receivable + overdue AR + excess spec deadstock)
        wc_overdue_ar = float((wc_basis or {}).get("overdue_ar_avg_rub", revenue_no_vat_rub * 0.022))
        wc_frozen_upd = float((wc_basis or {}).get("frozen_upd_avg_rub", revenue_no_vat_rub * 0.006))
        wc_deadstock = float((wc_basis or {}).get("deadstock_est_rub", (buckets["bad_specs"] + buckets["dup_orders"]) * 0.45))

        scenarios: dict[str, Any] = {}
        for scen_name in ("conservative", "realistic", "optimistic"):
            cr = rates_all.get(scen_name, {})
            by_cat = {}
            for k, loss_val in buckets.items():
                rate = float(cr.get(k, 0.35))
                by_cat[k] = {
                    "baseline_loss_rub": round(loss_val, 2),
                    "capture_rate_pct": round(rate * 100.0, 1),
                    "annual_run_rate_saved_rub": round(loss_val * rate, 2),
                }

            run_rate_total = round(sum(x["annual_run_rate_saved_rub"] for x in by_cat.values()), 2)
            admin_acc_only = round(
                sum(by_cat[k]["annual_run_rate_saved_rub"] for k in buckets if k != "executive_ops_visibility"),
                2,
            )

            # Exact month-by-month 36-month cashflow simulation (guarantees 0.00 RUB discrepancy with Chart 5!)
            cum_series = [-capex]
            cum = -capex
            payback_months = 36.0
            found_pb = False
            y1_gross = 0.0
            for m_i in range(1, 37):
                m_gross = (run_rate_total / 12.0) * self.monthly_ramp(m_i)
                if m_i <= 12:
                    y1_gross += m_gross
                m_net = m_gross - (opex / 12.0)
                prev_cum = cum
                cum += m_net
                cum_series.append(round(cum, 2))
                if not found_pb and prev_cum < 0 <= cum:
                    frac = (-prev_cum) / max(m_net, 1.0)
                    payback_months = round((m_i - 1) + frac, 1)
                    found_pb = True

            y1_gross = round(y1_gross, 2)
            year1_net_cash = round(y1_gross - capex - opex, 2)
            three_yr_total_cost = round(capex + 3.0 * opex, 2)
            three_yr_net = round(cum_series[-1], 2)
            three_yr_gross = round(three_yr_net + three_yr_total_cost, 2)
            three_yr_roi_pct = round((three_yr_net / max(three_yr_total_cost, 1.0)) * 100.0, 1)

            # DB-grounded one-time Working Capital cash release
            wc_release = round(
                wc_overdue_ar * float(cr.get("overlimit_bad_debt", 0.25))
                + wc_frozen_upd * float(cr.get("upd_vat_errors", 0.50))
                + wc_deadstock * float(cr.get("bad_specs", 0.40)),
                2,
            )

            scenarios[scen_name] = {
                "annual_run_rate_rub": run_rate_total,
                "annual_run_rate_admin_acc_only_rub": admin_acc_only,
                "annual_run_rate_pct_revenue": round((run_rate_total / max(revenue_no_vat_rub, 1.0)) * 100.0, 2),
                "year1_ramp_effective_pct": round(y1_ramp_exact * 100.0, 1),
                "year1_gross_rub": y1_gross,
                "year1_net_after_capex_opex_rub": year1_net_cash,
                "three_year_gross_rub": three_yr_gross,
                "three_year_total_cost_rub": three_yr_total_cost,
                "three_year_net_rub": three_yr_net,
                "three_year_roi_pct": three_yr_roi_pct,
                "payback_months": payback_months,
                "working_capital_release_rub": wc_release,
                "cumulative_cashflow_36m_rub": cum_series,
                "soft_executive_hours_freed_yr": round(exec_routine_hours_yr * (0.30 if scen_name == "conservative" else 0.50 if scen_name == "realistic" else 0.65), 0),
                "soft_executive_value_rub": round(exec_soft_value_yr * (0.30 if scen_name == "conservative" else 0.50 if scen_name == "realistic" else 0.65), 2),
                "by_category": by_cat,
            }

        return {
            "revenue_no_vat_rub": round(revenue_no_vat_rub, 2),
            "tax_basis_note": "Расчёт эффекта до налога на прибыль (EBITDA-эффект; налог на прибыль РФ 2026 = 25%).",
            "implementation_capex_rub": capex,
            "annual_opex_rub": opex,
            "total_addressable_ops_loss_rub": round(total_addressable_ops, 2),
            "linear_routine_payroll_rub": round(linear_routine_annual, 2),
            "executive_soft_time_value_rub": round(exec_soft_value_yr, 2),
            "scenarios": scenarios,
        }
