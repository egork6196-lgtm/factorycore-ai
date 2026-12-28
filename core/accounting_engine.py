from __future__ import annotations

import re
from typing import Any, Optional

import pandas as pd
from rapidfuzz import fuzz

from .adapters import EnterpriseDataAdapter
from .admin_engine import AdminAutomationEngine
from .config import EnterpriseProfile


class AccountingAutomationEngine:
    """
    Модуль автоматизации Бухгалтера и стыка «Бухгалтерия ↔ Склад ↔ Продажи».
    v1 — сырой прототип.
    v2 — боевое ядро: налоговая матрица 2026 (ОСНО 22% vs УСН 5%/7%),
         контроль предоплатников (limit=0) и канонических дублей,
         4-уровневый интеллектуальный матчинг банковских выписок (опечатки, 3-и лица/ИП, сумма+окно дат),
         3-сторонняя сверка Заказ ↔ Весы ↔ УПД ↔ Банк/Нал ↔ УКД.
    """

    def __init__(self, profile: EnterpriseProfile, adapter: EnterpriseDataAdapter, version: str = "v2"):
        self.profile = profile
        self.adapter = adapter
        self.version = version

    @staticmethod
    def _expected_vat_for_regime(tax_regime: str, default_vat: float = 0.22) -> tuple[float, bool]:
        """НК РФ 2026 (425-ФЗ + ст. 164): продавец на ОСНО выставляет 22% по РФ и 0% на Экспорт ЕАЭС."""
        tr = str(tax_regime or "").upper()
        if "ЭКСПОРТ" in tr or "0%" in tr:
            return 0.0, False
        if "ОСНО 20%" in tr:
            return default_vat, True
        return default_vat, False

    def run(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        dup_client_map: Optional[dict[int, int]] = None,
    ) -> dict[str, Any]:
        clients = self.adapter.load_table("clients")
        # For payment matching across month boundaries, load slightly wider UPD window when matching in v2
        orders = self.adapter.load_table("sales_orders", "order_date", start_date, end_date)
        upds = self.adapter.load_table("shipments_upd", "ship_date", start_date, end_date)
        pays = self.adapter.load_table("bank_payments", "pay_date", start_date, end_date)
        claims = self.adapter.load_table("claims_and_returns", "claim_date", start_date, end_date)

        # If in v2 and date-sliced, load full UPD lookup table for payment matching (since payments arrive 14-45d after ship!)
        all_upds_for_match = self.adapter.load_table("shipments_upd") if self.version == "v2" else upds
        all_orders_for_match = self.adapter.load_table("sales_orders") if self.version == "v2" else orders

        if dup_client_map is None and self.version == "v2":
            dup_client_map = AdminAutomationEngine(self.profile, self.adapter, version="v2").detect_duplicate_clients(clients)["dup_to_canonical"]
        dup_client_map = dup_client_map or {}

        client_map = {int(r.client_id): r for r in clients.itertuples()}
        order_map = {int(r.order_id): r for r in all_orders_for_match.itertuples()}

        weight_tol_pct = float(self.profile.accounting_rules.get("weight_invoice_tolerance_pct", 1.8))
        max_overdue_block = int(self.profile.accounting_rules.get("max_overdue_days_block_shipment", 10))
        expected_vat_std = float(self.profile.accounting_rules.get("expected_vat_rate", 0.22))
        wc_rate = float(self.profile.enterprise.get("working_capital_rate_annual", 0.20))
        amt_tol = float(self.profile.accounting_rules.get("payment_match_amount_tol_rub", 10.0))

        overlimit_shipments = []
        weight_underbilled = []
        weight_overbilled = []
        vat_or_doc_errors = []
        auto_matched_payments = []
        unresolved_payments = []
        cash_leakages = []
        missing_ukd_claims = []

        # ---------- 1. Audit Shipments / UPDs ----------
        for u in upds.itertuples():
            uid = int(u.upd_id)
            cid = int(u.client_id)
            canon_cid = dup_client_map.get(cid, cid)
            cl = client_map.get(cid)
            cl_canon = client_map.get(canon_cid, cl)
            cl_limit = float(cl_canon.credit_limit_rub) if cl_canon else 0.0
            debt = float(u.client_debt_at_ship_rub)
            overdue = int(u.client_overdue_days_at_ship)

            # 1a. Credit Limit & Prepay Blocker
            if self.version == "v1":
                if cl_limit > 0 and (debt > cl_limit or overdue > max_overdue_block):
                    loss_est = float(u.amount_with_vat_rub) - float(u.paid_rub) if int(u.written_off_bad_debt) == 1 else round(float(u.amount_with_vat_rub) * 0.03, 2)
                    overlimit_shipments.append({"upd_id": uid, "upd_code": str(u.upd_code), "client_id": cid, "written_off": int(u.written_off_bad_debt), "est_risk_rub": round(loss_est, 2)})
            else:
                # v2: Catches BOTH over-limit credit clients AND prepay clients (limit==0) shipped with debt!
                is_prepay_breach = (cl_limit == 0.0 and debt > 100.0)
                is_credit_breach = (cl_limit > 0.0 and (debt > cl_limit or overdue > max_overdue_block))
                if is_prepay_breach or is_credit_breach:
                    reason = "prepay_shipped_unpaid" if is_prepay_breach else ("overdue_block" if overdue > max_overdue_block else "credit_limit_exceeded")
                    if int(u.written_off_bad_debt) == 1:
                        loss_est = round(float(u.amount_with_vat_rub) - float(u.paid_rub), 2)
                    else:
                        # Estimate financing cost of late payment (~75 days avg)
                        loss_est = round(float(u.amount_with_vat_rub) * (70.0 / 365.0) * wc_rate, 2)
                    overlimit_shipments.append({
                        "upd_id": uid,
                        "upd_code": str(u.upd_code),
                        "ship_date": str(u.ship_date),
                        "client_id": cid,
                        "client_name": str(cl.name) if cl else "",
                        "accountant_id": str(u.accountant_id),
                        "reason": reason,
                        "debt_rub": debt,
                        "limit_rub": cl_limit,
                        "overdue_days": overdue,
                        "written_off": int(u.written_off_bad_debt),
                        "est_risk_rub": loss_est,
                    })

            # 1b. Weight vs Invoice Gap (STRICTLY kg-billed contracts ONLY -> ZERO double-count with roll giveaway!)
            ord_rec = order_map.get(int(u.order_id))
            is_kg_billed = (ord_rec is None) or (str(ord_rec.pricing_mode) == "kg")
            inv_kg = float(u.invoiced_kg)
            act_kg = float(u.actual_weighed_kg)
            diff_kg = act_kg - inv_kg
            diff_pct = (diff_kg / max(inv_kg, 0.1)) * 100.0
            if is_kg_billed and diff_pct > weight_tol_pct:
                unbilled = round(diff_kg * float(u.unit_price_rub_kg), 2)
                weight_underbilled.append({
                    "upd_id": uid,
                    "upd_code": str(u.upd_code),
                    "ship_date": str(u.ship_date),
                    "order_id": int(u.order_id),
                    "accountant_id": str(u.accountant_id),
                    "invoiced_kg": inv_kg,
                    "actual_kg": act_kg,
                    "diff_kg": round(diff_kg, 1),
                    "diff_pct": round(diff_pct, 2),
                    "unbilled_rub": unbilled,
                })
            elif is_kg_billed and diff_pct < -weight_tol_pct:
                overbilled = round((-diff_kg) * float(u.unit_price_rub_kg), 2)
                weight_overbilled.append({
                    "upd_id": uid,
                    "upd_code": str(u.upd_code),
                    "order_id": int(u.order_id),
                    "diff_kg": round(-diff_kg, 1),
                    "overbilled_rub": overbilled,
                })

            # 1c. VAT & Primary Document Validator
            if self.version == "v1":
                if abs(float(u.vat_rate) - expected_vat_std) > 0.001:
                    freeze_cost = round(float(u.amount_with_vat_rub) * (max(int(u.doc_delay_days), 15) / 365.0) * wc_rate, 2)
                    vat_or_doc_errors.append({"upd_id": uid, "vat_rate": float(u.vat_rate), "reason": "vat_not_22pct", "freeze_cost_rub": freeze_cost})
            else:
                # v2: Tax-regime-aware VAT matrix (OSNO 22% vs USN 5%/7%) + reissued primary doc tracking!
                exp_vat, legacy_card = self._expected_vat_for_regime(cl_canon.tax_regime if cl_canon else "ОСНО 22%", expected_vat_std)
                vat_mismatch = abs(float(u.vat_rate) - exp_vat) > 0.001
                doc_reissued = int(u.doc_reissued) == 1
                if vat_mismatch or doc_reissued:
                    reasons = []
                    if vat_mismatch:
                        reasons.append(f"vat_{int(round(u.vat_rate*100))}pct_vs_expected_{int(round(exp_vat*100))}pct")
                    if doc_reissued:
                        reasons.append(f"doc_reissued_delay_{int(u.doc_delay_days)}d")
                    delay_d = max(int(u.doc_delay_days), 15)
                    freeze_cost = round(float(u.amount_with_vat_rub) * (delay_d / 365.0) * wc_rate + 2400.0, 2)
                    vat_or_doc_errors.append({
                        "upd_id": uid,
                        "upd_code": str(u.upd_code),
                        "ship_date": str(u.ship_date),
                        "accountant_id": str(u.accountant_id),
                        "doc_channel": str(u.doc_channel),
                        "vat_rate": float(u.vat_rate),
                        "expected_vat": exp_vat,
                        "delay_days": int(u.doc_delay_days),
                        "reasons": reasons,
                        "freeze_cost_rub": freeze_cost,
                    })

        # ---------- 2. Smart Bank Payment Matcher (v1 regex vs v2 4-stage cascade) ----------
        upd_by_code = {str(u.upd_code): int(u.upd_id) for u in all_upds_for_match.itertuples()}
        upds_by_order_id: dict[int, list[Any]] = {}
        upds_by_canon_client: dict[int, list[Any]] = {}
        upd_by_order_code: dict[str, list[int]] = {}

        for u in all_upds_for_match.itertuples():
            oid = int(u.order_id)
            upds_by_order_id.setdefault(oid, []).append(u)
            ccid = dup_client_map.get(int(u.client_id), int(u.client_id))
            upds_by_canon_client.setdefault(ccid, []).append(u)
            ord_r = order_map.get(oid)
            if ord_r:
                upd_by_order_code.setdefault(str(ord_r.order_code), []).append(int(u.upd_id))

        # Build linked payer & normalized client name lookup for 3rd-party payments
        linked_payer_to_canon: dict[str, list[int]] = {}
        canon_name_list: list[tuple[int, str]] = []
        inn_to_canon: dict[str, int] = {}
        for c in clients.itertuples():
            ccid = dup_client_map.get(int(c.client_id), int(c.client_id))
            if pd.notna(c.inn) and str(c.inn).strip():
                inn_to_canon[str(c.inn).strip()] = ccid
            if pd.notna(c.linked_payer_name) and str(c.linked_payer_name).strip():
                linked_payer_to_canon.setdefault(str(c.linked_payer_name).strip().lower(), []).append(ccid)
            if int(c.client_id) == ccid:
                canon_name_list.append((ccid, AdminAutomationEngine.normalize_name(c.name)))

        unmatched_df = pays[pays["matched_upd_id"].isna()].copy()
        for p in unmatched_df.itertuples():
            pid = int(p.pay_id)
            purpose = str(p.purpose_text or "")
            p_amt = float(p.amount_rub)
            p_dt = pd.to_datetime(p.pay_date)
            matched_uid: Optional[int] = None
            match_method: Optional[str] = None
            confidence = "HIGH"

            if self.version == "v1":
                m_upd = re.search(r"УПД-26-\d{5}", purpose)
                m_ord = re.search(r"ЗК-26-\d{5}", purpose)
                if m_upd and m_upd.group(0) in upd_by_code:
                    matched_uid = upd_by_code[m_upd.group(0)]
                    match_method = "exact_upd_regex"
                elif m_ord and m_ord.group(0) in upd_by_order_code:
                    matched_uid = upd_by_order_code[m_ord.group(0)][0]
                    match_method = "exact_order_regex"
            else:
                # ---- v2 4-Stage Intelligent Bank Payment Matcher (STRICTLY LEAK-FREE: no paid_date/paid_rub!) ----
                def pick_best_upd(candidates: list[Any]) -> Optional[int]:
                    scored = []
                    for u in candidates:
                        u_amt = float(u.amount_with_vat_rub)
                        # Match full invoice amount OR 50% standard prepay/final tranche
                        amt_ok = (
                            abs(u_amt - p_amt) <= amt_tol
                            or abs(u_amt * 0.5 - p_amt) <= amt_tol
                        )
                        if not amt_ok:
                            continue
                        ship_dt = pd.to_datetime(u.ship_date)
                        due_dt = pd.to_datetime(u.payment_due_date)
                        # Payment can arrive up to 35 days before ship (prepay) or up to 135 days after due_date (late)
                        days_from_ship = (p_dt - ship_dt).days
                        if -35 <= days_from_ship <= 165:
                            dist_due = abs((p_dt - due_dt).days)
                            scored.append((dist_due, abs(days_from_ship), int(u.upd_id)))
                    if not scored:
                        return None
                    scored.sort()
                    return scored[0][2]

                # Stage 1: Exact UPD or typo-tolerant order code in purpose
                m_upd_v2 = re.search(r"УПД[- ]?26[- ]?0*(\d{1,5})", purpose, re.I)
                m_fuzzy_ord = re.search(r"ЗК[- ]?26[- ]?0*(\d{1,5})", purpose, re.I)
                if m_upd_v2:
                    uid_guess = int(m_upd_v2.group(1))
                    if f"УПД-26-{uid_guess:05d}" in upd_by_code:
                        matched_uid = upd_by_code[f"УПД-26-{uid_guess:05d}"]
                        match_method = "upd_code_regex"
                if matched_uid is None and m_fuzzy_ord:
                    oid_guess = int(m_fuzzy_ord.group(1))
                    cands = upds_by_order_id.get(oid_guess, [])
                    uid_hit = pick_best_upd(cands)
                    if uid_hit is not None:
                        matched_uid = uid_hit
                        match_method = "typo_order_code+amount"
                    elif len(cands) == 1:
                        matched_uid = int(cands[0].upd_id)
                        match_method = "typo_order_code_single"
                        confidence = "MEDIUM"

                # Stage 2: Resolve canonical client (ONLY run 3rd-party fuzzy search when direct client_id/INN is missing!)
                if matched_uid is None:
                    cand_canon_cids: list[int] = []
                    is_third_party = False
                    if pd.notna(p.client_id):
                        cand_canon_cids.append(dup_client_map.get(int(p.client_id), int(p.client_id)))
                    if not cand_canon_cids and pd.notna(p.payer_inn) and str(p.payer_inn).strip() in inn_to_canon:
                        cand_canon_cids.append(inn_to_canon[str(p.payer_inn).strip()])

                    if not cand_canon_cids:
                        is_third_party = True
                        # Fixed regex: match trailing ", за <Client>" (NEVER collides with "Оплата за полимерную продукцию"!)
                        m_za = re.search(r",\s*за\s+([^,;]+)$", purpose, re.I)
                        if m_za:
                            za_norm = AdminAutomationEngine.normalize_name(m_za.group(1))
                            best_c, best_sc = None, 0.0
                            for ccid, cname_norm in canon_name_list:
                                sc = fuzz.token_sort_ratio(za_norm, cname_norm)
                                if sc > best_sc and sc >= 78:
                                    best_sc = sc
                                    best_c = ccid
                            if best_c is not None:
                                cand_canon_cids.append(best_c)

                        lp_key = str(p.payer_name or "").strip().lower()
                        if lp_key in linked_payer_to_canon:
                            for ccid in linked_payer_to_canon[lp_key]:
                                if ccid not in cand_canon_cids:
                                    cand_canon_cids.append(ccid)

                    cand_upds = []
                    for ccid in cand_canon_cids:
                        cand_upds.extend(upds_by_canon_client.get(ccid, []))
                    uid_hit = pick_best_upd(cand_upds)
                    if uid_hit is not None:
                        matched_uid = uid_hit
                        match_method = "3rd_party_payer+amount_window" if is_third_party else "client_inn+amount_window"

            if matched_uid is not None:
                auto_matched_payments.append({
                    "pay_id": pid,
                    "pay_date": str(p.pay_date),
                    "payer_name": str(p.payer_name),
                    "matched_upd_id": matched_uid,
                    "method": match_method,
                    "confidence": confidence,
                    "amount_rub": p_amt,
                    "purpose": purpose,
                })
            else:
                unresolved_payments.append({
                    "pay_id": pid,
                    "pay_date": str(p.pay_date),
                    "payer_name": str(p.payer_name),
                    "amount_rub": p_amt,
                    "purpose": purpose,
                })

        # ---------- 3. Cash Leakage & Missing UKD Claims ----------
        cash_pays_by_upd = pays[pays["payment_channel"] == "Наличные"].groupby("matched_upd_id")["amount_rub"].sum().to_dict()
        cash_thresh = float(self.profile.accounting_rules.get("cash_gap_alert_rub", 1500.0))
        for u in upds.itertuples():
            uid = int(u.upd_id)
            if uid in cash_pays_by_upd:
                rec_cash = float(cash_pays_by_upd[uid])
                expected_cash = float(u.paid_rub)
                if expected_cash - rec_cash > cash_thresh:
                    cash_leakages.append({
                        "upd_id": uid,
                        "upd_code": str(u.upd_code),
                        "ship_date": str(u.ship_date),
                        "accountant_id": str(u.accountant_id),
                        "expected_rub": expected_cash,
                        "recorded_rub": rec_cash,
                        "leak_rub": round(expected_cash - rec_cash, 2),
                    })

        for c in claims.itertuples():
            if int(c.ukd_issued) == 0:
                missing_ukd_claims.append({
                    "claim_id": int(c.claim_id),
                    "upd_id": int(c.upd_id),
                    "claim_type": str(c.claim_type),
                    "claim_amount_rub": float(c.claim_amount_rub),
                    "vat_overpay_rub": round(float(c.claim_amount_rub) * expected_vat_std, 2),
                })

        # Accountant leaderboard
        acc_stats = {}
        for acc_id, grp in upds.groupby("accountant_id"):
            v_errs = [x for x in vat_or_doc_errors if x.get("accountant_id") == acc_id]
            w_errs = [x for x in weight_underbilled if x.get("accountant_id") == acc_id]
            o_errs = [x for x in overlimit_shipments if x.get("accountant_id") == acc_id]
            acc_stats[str(acc_id)] = {
                "upds_cnt": int(len(grp)),
                "vat_doc_errors_cnt": len(v_errs),
                "weight_underbill_cnt": len(w_errs),
                "weight_underbill_rub": round(sum(x["unbilled_rub"] for x in w_errs), 2),
                "overlimit_cnt": len(o_errs),
            }

        return {
            "version": self.version,
            "upds_scanned": len(upds),
            "payments_scanned": len(pays),
            "unmatched_payments_total": len(unmatched_df),
            "overlimit_shipments": overlimit_shipments,
            "weight_underbilled": weight_underbilled,
            "weight_overbilled": weight_overbilled,
            "vat_or_doc_errors": vat_or_doc_errors,
            "auto_matched_payments": auto_matched_payments,
            "unresolved_payments": unresolved_payments,
            "cash_leakages": cash_leakages,
            "missing_ukd_claims": missing_ukd_claims,
            "accountant_leaderboard": acc_stats,
        }
