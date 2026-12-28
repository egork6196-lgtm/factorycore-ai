from __future__ import annotations

import re
from typing import Any, Optional

import pandas as pd
from rapidfuzz import fuzz

from .adapters import EnterpriseDataAdapter
from .config import EnterpriseProfile


class AdminAutomationEngine:
    """
    Модуль автоматизации Администратора / отдела приёма заявок.
    v1 — базовый сырой прототип (сохранён для воспроизводимости A/B бэктеста).
    v2 — закалённое боевое ядро (3-ступенчатая дедупликация по ИНН/нормализации,
         SKU-aware валидация спецификаций, динамический контроль маржи и прайса,
         кросс-дублевый детектор повторных заявок, живой парсер грязных WhatsApp-текстов).
    """

    def __init__(self, profile: EnterpriseProfile, adapter: EnterpriseDataAdapter, version: str = "v2"):
        self.profile = profile
        self.adapter = adapter
        self.version = version

    @staticmethod
    def normalize_name(name: str) -> str:
        s = str(name or "").lower().replace("ё", "е")
        s = re.sub(r"[«»\"'().,]", " ", s)
        s = re.sub(r"\b(ооо|ао|пао|зао|тд|гк|ип|нал|безнал|торговый|дом)\b", " ", s)
        s = re.sub(r"[-_/]+", " ", s)
        s = re.sub(r"\s+", " ", s).strip()
        return s

    @staticmethod
    def _hamming_close(a: str, b: str) -> bool:
        if not a or not b or len(a) != len(b):
            return False
        diffs = sum(1 for x, y in zip(a, b) if x != y)
        return diffs == 1

    # ---------- Client Deduplication (v1 naive vs v2 hardened) ----------
    def detect_duplicate_clients(self, clients: pd.DataFrame) -> dict[str, Any]:
        clients_sorted = clients.sort_values("client_id").reset_index(drop=True)
        dup_to_canonical: dict[int, int] = {}
        reasons: list[dict[str, Any]] = []

        if self.version == "v1":
            seen: list[tuple[int, str]] = []
            for row in clients_sorted.itertuples():
                matched_cid = None
                best_score = 0
                for prev_id, prev_name in seen:
                    score = fuzz.ratio(str(row.name), prev_name)
                    if score >= 82 and score > best_score:
                        best_score = score
                        matched_cid = prev_id
                if matched_cid is not None:
                    dup_to_canonical[int(row.client_id)] = matched_cid
                    reasons.append({"dup_id": int(row.client_id), "canonical_id": matched_cid, "reason": f"raw_fuzz={best_score}"})
                else:
                    seen.append((int(row.client_id), str(row.name)))
            return {"dup_to_canonical": dup_to_canonical, "details": reasons}

        # ---- HARDENED v2: 3-stage INN + Canonical Name Cascade ----
        inn_index: dict[str, int] = {}
        canonical_records: list[dict[str, Any]] = []

        for row in clients_sorted.itertuples():
            cid = int(row.client_id)
            inn = str(row.inn).strip() if pd.notna(row.inn) and str(row.inn).strip() else ""
            norm = self.normalize_name(row.name)
            matched_cid: Optional[int] = None
            reason = ""

            # Stage 1: Exact INN match (even if KPP/name/case/(нал) differs!)
            if inn and inn in inn_index:
                matched_cid = inn_index[inn]
                reason = f"exact_inn={inn}"
            else:
                # Stage 2: 1-digit INN typo + high normalized name similarity
                if inn:
                    for rec in canonical_records:
                        if rec["inn"] and self._hamming_close(inn, rec["inn"]):
                            sc = fuzz.token_sort_ratio(norm, rec["norm"])
                            if sc >= 80:
                                matched_cid = rec["id"]
                                reason = f"inn_1digit_typo+name={round(sc,1)}"
                                break
                # Stage 3: Missing INN -> strict normalized name match (forbids merging different cities or different valid INNs!)
                if matched_cid is None and not inn:
                    best_sc = 0.0
                    for rec in canonical_records:
                        sc = fuzz.token_sort_ratio(norm, rec["norm"])
                        # Require city/suffix token alignment when hyphen/space multi-token
                        t_cur = set(norm.split())
                        t_rec = set(rec["norm"].split())
                        if sc >= 88 and len(t_cur & t_rec) >= max(1, min(len(t_cur), len(t_rec)) - 1):
                            if sc > best_sc:
                                best_sc = sc
                                matched_cid = rec["id"]
                                reason = f"null_inn+norm_name={round(sc,1)}"

            if matched_cid is not None:
                dup_to_canonical[cid] = matched_cid
                reasons.append({"dup_id": cid, "canonical_id": matched_cid, "name": str(row.name), "reason": reason})
            else:
                if inn:
                    inn_index[inn] = cid
                canonical_records.append({"id": cid, "inn": inn, "norm": norm, "name": str(row.name)})

        return {"dup_to_canonical": dup_to_canonical, "details": reasons}

    # ---------- Real-time Interactive Dirty WhatsApp/Email Order Parser (Hardened v2.1) ----------
    def parse_single_intake_text(self, raw_text: str, clients_df: Optional[pd.DataFrame] = None) -> dict[str, Any]:
        """Боевой парсер грязных заявок из WhatsApp/Telegram/Email для рабочего места Администратора."""
        txt = str(raw_text or "").strip()
        low = txt.lower().replace("ё", "е")
        warnings = []
        blockers = []

        # 1. Detect SKU safely (respect negations like "без печати", avoid false hits on "чёрного цвета")
        detected_sku = None
        has_no_print = bool(re.search(r"без\s+печат", low))
        is_flexo = (not has_no_print) and bool(re.search(r"флексо|печат\w*\s*\d*\s*цв|\b\d\s*цв(?:ет|\.)|логотип|с\s+печатью", low))
        if is_flexo:
            detected_sku = "FLEX-600-50"
        else:
            for scode, kws in [
                ("STR-500-23", ["стрейч", "stretch", "паллет"]),
                ("SHR-1200-80", ["термоусад", "термо"]),
                ("TECH-1500-120", ["техплен", "вторич", "технич"]),
                ("HDPE-800-18", ["пнд", "фасов"]),
                ("LDPE-1500-100", ["рукав", "пвд"]),
            ]:
                if any(k in low for k in kws):
                    detected_sku = scode
                    break
        if not detected_sku:
            blockers.append("Не удалось определить тип плёнки (SKU) — уточните материал у клиента")

        # 2. Extract core diameter FIRST and strip its span so "втулка 152 мм" NEVER collides with width_mm!
        core_mm = 76
        low_no_core = low
        m_core = re.search(r"(?:втулк\w*|шпул\w*|гильз\w*|ø|d\s*=)\s*(?:ø|d\s*=)?\s*(\d{2,3})(?:\s*мм)?", low)
        if m_core:
            core_mm = int(m_core.group(1))
            low_no_core = low[: m_core.start()] + " " + low[m_core.end() :]

        m_w = re.search(r"(\d{3,4})\s*мм", low_no_core)
        m_mkm = re.search(r"(\d{1,3})\s*мкм", low_no_core)
        # Support space-separated thousands ("1 500 кг", "2,5 тн") & meters ("5000 м")
        m_kg = re.search(r"(\d{1,3}(?:\s\d{3})+|\d+(?:[.,]\d+)?)\s*(кг|тн\b|тонн\w*|т\b)", low_no_core)
        m_rolls = re.search(r"(\d+)\s*(?:рул|шт)", low_no_core)
        m_meters = re.search(r"(\d{1,3}(?:\s\d{3})+|\d+)\s*м\b(?!м|к)", low_no_core)

        width_mm = int(m_w.group(1)) if m_w else None
        micron = int(m_mkm.group(1)) if m_mkm else None
        qty_kg = None
        if m_kg:
            val = float(m_kg.group(1).replace(" ", "").replace(",", "."))
            unit = m_kg.group(2)
            qty_kg = round(val * 1000.0, 1) if unit.startswith("т") else round(val, 1)
        qty_rolls = int(m_rolls.group(1)) if m_rolls else None
        qty_meters = int(m_meters.group(1).replace(" ", "")) if m_meters else None

        if re.search(r"как в прошлый раз|потолще|потоньше|примерно|на глаз", low):
            blockers.append("Обнаружена размытая формулировка («как в прошлый раз» / «потолще») — запрещён запуск в цех без подтверждённого ТЗ")

        sku_cfg = self.profile.skus.get(detected_sku) if detected_sku else None
        if width_mm is None:
            blockers.append("Не указана ширина рулона (мм)")
        elif sku_cfg and width_mm not in sku_cfg.get("valid_widths_mm", []):
            blockers.append(f"Ширина {width_mm} мм не входит в стандартную матрицу {detected_sku} ({sku_cfg['valid_widths_mm']})")

        if micron is None:
            blockers.append("Не указана толщина плёнки (мкм)")
        elif not (self.profile.admin_rules["min_valid_micron"] <= micron <= self.profile.admin_rules["max_valid_micron"]):
            blockers.append(f"Толщина {micron} мкм выходит за технологические пределы цеха")

        if sku_cfg and core_mm not in sku_cfg.get("valid_cores_mm", [76]):
            blockers.append(f"Недопустимая втулка Ø{core_mm} мм для {detected_sku} (разрешено: {sku_cfg['valid_cores_mm']})")

        if detected_sku == "FLEX-600-50" and not re.search(r"корон|активац|дин", low):
            warnings.append("Для флексопечати автоматически добавлена обязательная коронация ≥38 дин/см")

        if qty_kg is None and qty_rolls is None and qty_meters is None:
            blockers.append("Не указан объём заказа (кг, метры или количество рулонов)")
        elif qty_kg is None and qty_rolls and sku_cfg:
            qty_kg = round(qty_rolls * float(sku_cfg["std_roll_net_kg"]), 1)
        elif qty_kg is None and qty_meters and width_mm and micron and sku_cfg:
            qty_kg = round((qty_meters * (width_mm / 1000.0) * micron * float(sku_cfg["density"])) / 1000.0, 1)

        # Strict word-boundary payment detection (no false hit on "в наличии" / "оригинал" / "переналадка"!)
        if re.search(r"\bбезнал\w*\b", low):
            pay_type = "Отсрочка (Безнал)" if "отсроч" in low else "Предоплата (Безнал)"
        elif re.search(r"\bнал(?:ом|ичн\w*)?\b", low):
            pay_type = "Наличные"
        elif "отсроч" in low:
            pay_type = "Отсрочка (Безнал)"
        else:
            pay_type = "Предоплата (Безнал)"

        # 3. Match client by explicit 10/12-digit INN first, else canonical deduplicated name
        matched_client = None
        if clients_df is not None and not clients_df.empty:
            m_inn = re.search(r"\b(\d{10}|\d{12})\b", low)
            if m_inn:
                hit = clients_df[clients_df["inn"].astype(str) == m_inn.group(1)]
                if not hit.empty:
                    c = hit.iloc[0]
                    matched_client = {
                        "client_id": int(c["client_id"]), "name": str(c["name"]),
                        "inn": str(c["inn"] or ""), "tax_regime": str(c["tax_regime"]),
                        "credit_limit_rub": float(c["credit_limit_rub"]), "match_score": 100.0,
                    }
            if not matched_client:
                norm_txt = self.normalize_name(txt)
                best_sc = 0.0
                # Prefer canonical cards (client_id <= 400 or deduplicated first occurrences)
                for c in clients_df.sort_values("client_id").itertuples():
                    cn = self.normalize_name(c.name)
                    if len(cn) < 5:
                        continue
                    sc = fuzz.partial_ratio(cn, norm_txt)
                    if sc > best_sc and sc >= 86:
                        best_sc = sc
                        matched_client = {
                            "client_id": int(c.client_id), "name": str(c.name),
                            "inn": str(c.inn or ""), "tax_regime": str(c.tax_regime),
                            "credit_limit_rub": float(c.credit_limit_rub), "match_score": round(sc, 1),
                        }
        if not matched_client:
            warnings.append("Контрагент не распознан однозначно — требуется выбор по ИНН перед созданием счёта")

        est_price = float(sku_cfg["list_price_rub_kg"]) if sku_cfg else None
        est_amount = round(qty_kg * est_price, 2) if (qty_kg and est_price) else None

        return {
            "status": "BLOCKED" if blockers else ("REVIEW" if warnings else "READY_FOR_1C"),
            "detected_sku": detected_sku,
            "sku_name": sku_cfg["name"] if sku_cfg else None,
            "client": matched_client,
            "extracted": {
                "width_mm": width_mm, "micron": micron, "core_mm": core_mm,
                "qty_rolls": qty_rolls, "qty_kg": qty_kg, "qty_meters": qty_meters,
                "payment_type": pay_type, "recommended_price_rub_kg": est_price,
                "est_amount_no_vat_rub": est_amount,
            },
            "blockers": blockers,
            "warnings": warnings,
        }

    def parse_intake_messages(self, msgs: pd.DataFrame) -> dict[str, Any]:
        parsed_incomplete = []
        sla_breached_unconverted = []
        max_sla_min = float(self.profile.admin_rules.get("max_sla_order_processing_hours", 4.0)) * 60.0

        for row in msgs.itertuples():
            txt = str(row.raw_text or "")
            has_width = bool(re.search(r"\b\d{3,4}\s*мм\b", txt, re.I))
            has_micron = bool(re.search(r"\b\d{1,3}\s*мкм\b", txt, re.I))
            is_vague = bool(re.search(r"как в прошлый раз|потолще|потоньше", txt, re.I))
            if is_vague or (pd.notna(row.linked_order_id) and (not has_width or not has_micron)):
                parsed_incomplete.append({
                    "msg_id": int(row.msg_id),
                    "linked_order_id": int(row.linked_order_id) if pd.notna(row.linked_order_id) else None,
                    "channel": str(row.channel),
                    "reason": "vague_or_missing_spec",
                })
            if pd.isna(row.linked_order_id) and pd.notna(row.response_minutes) and float(row.response_minutes) > max_sla_min:
                sla_breached_unconverted.append({
                    "msg_id": int(row.msg_id),
                    "admin_id": str(row.assigned_admin),
                    "response_minutes": float(row.response_minutes),
                    "channel": str(row.channel),
                })

        return {
            "total_messages": len(msgs),
            "incomplete_intake_msgs": parsed_incomplete,
            "sla_lost_leads": sla_breached_unconverted,
        }

    # ---------- Full Admin Audit (v1 vs v2) ----------
    def run(self, start_date: Optional[str] = None, end_date: Optional[str] = None) -> dict[str, Any]:
        clients = self.adapter.load_table("clients")
        msgs = self.adapter.load_table(
            "raw_intake_messages", "received_at", start_date, end_date + " 23:59:59" if end_date else None
        )
        orders = self.adapter.load_table("sales_orders", "order_date", start_date, end_date)

        dup_client_res = self.detect_duplicate_clients(clients)
        dup_map = dup_client_res["dup_to_canonical"]
        intake_res = self.parse_intake_messages(msgs)

        orders_on_dup_client = []
        bad_spec_orders = []
        price_leak_orders = []
        dup_orders = []
        sla_late_orders = []

        msg_resp_map: dict[int, float] = {}
        msg_text_map: dict[int, str] = {}
        for r in msgs[msgs["linked_order_id"].notna()].itertuples():
            lid = int(r.linked_order_id)
            msg_resp_map[lid] = float(r.response_minutes or 0.0)
            msg_text_map[lid] = str(r.raw_text or "")

        max_sla_min = float(self.profile.admin_rules.get("max_sla_order_processing_hours", 4.0)) * 60.0
        min_mkm = int(self.profile.admin_rules.get("min_valid_micron", 8))
        max_mkm = int(self.profile.admin_rules.get("max_valid_micron", 250))
        min_w = int(self.profile.admin_rules.get("min_valid_width_mm", 200))
        max_w = int(self.profile.admin_rules.get("max_valid_width_mm", 2400))
        max_disc = float(self.profile.admin_rules.get("max_price_discount_without_approval_pct", 5.5))
        qty_tol_pct = float(self.profile.admin_rules.get("duplicate_order_qty_tol_pct", 5.0))

        orders_sorted = orders.sort_values(["order_date", "order_id"]).reset_index(drop=True)
        orders_sorted["order_dt"] = pd.to_datetime(orders_sorted["order_date"])

        recent_by_key: dict[tuple[int, str], list[dict[str, Any]]] = {}

        for row in orders_sorted.itertuples():
            oid = int(row.order_id)
            cid = int(row.client_id)
            canon_cid = dup_map.get(cid, cid)
            sku = self.profile.skus.get(row.sku_code, {})

            # 1. Order placed on duplicate client card
            if cid in dup_map:
                orders_on_dup_client.append({"order_id": oid, "order_code": str(row.order_code), "client_id": cid, "canonical_client_id": canon_cid})

            # 2. Specification Validation
            spec_errs = []
            if pd.isna(row.micron) or not (min_mkm <= float(row.micron) <= max_mkm):
                spec_errs.append("invalid_or_missing_micron")
            if pd.isna(row.width_mm) or not (min_w <= float(row.width_mm) <= max_w):
                spec_errs.append("invalid_or_missing_width")

            if self.version == "v2":
                # SKU-aware width, core diameter, and mandatory flexo corona check!
                valid_widths = sku.get("valid_widths_mm", [])
                if pd.notna(row.width_mm) and valid_widths and int(row.width_mm) not in valid_widths:
                    if "invalid_or_missing_width" not in spec_errs:
                        spec_errs.append(f"nonstandard_sku_width_{int(row.width_mm)}mm")
                valid_cores = sku.get("valid_cores_mm", [76])
                if pd.notna(row.core_mm) and int(row.core_mm) not in valid_cores:
                    spec_errs.append(f"invalid_core_{int(row.core_mm)}mm")
                if row.sku_code == "FLEX-600-50" and (pd.isna(row.corona_required) or int(row.corona_required) == 0):
                    spec_errs.append("missing_flexo_corona_activation")
                if re.search(r"как в прошлый раз|потолще|потоньше", msg_text_map.get(oid, ""), re.I):
                    if "invalid_or_missing_micron" not in spec_errs:
                        spec_errs.append("vague_intake_spec_text")

            if spec_errs:
                bad_spec_orders.append({
                    "order_id": oid,
                    "order_code": str(row.order_code),
                    "sku_code": str(row.sku_code),
                    "admin_id": str(row.admin_id),
                    "errors": spec_errs,
                    "planned_kg": float(row.planned_kg),
                })

            # 3. Price Leakage / Margin Guard
            if self.version == "v1":
                static_list = float(sku.get("list_price_rub_kg", row.list_price_rub_kg))
                disc_pct = ((static_list - float(row.unit_price_rub_kg)) / max(static_list, 1.0)) * 100.0
                if disc_pct > max_disc:
                    leak_rub = round((static_list - float(row.unit_price_rub_kg)) * float(row.planned_kg), 2)
                    price_leak_orders.append({"order_id": oid, "order_code": str(row.order_code), "admin_id": str(row.admin_id), "disc_pct": round(disc_pct, 2), "leak_rub": leak_rub})
            else:
                # v2: Dynamic resin-indexed list price + live cost margin floor!
                dyn_list = float(row.list_price_rub_kg)
                unit_p = float(row.unit_price_rub_kg)
                disc_pct = ((dyn_list - unit_p) / max(dyn_list, 1.0)) * 100.0
                live_cost = float(row.resin_cost_rub_kg) + float(sku.get("conversion_cost_rub_kg", 25.0))
                fact_margin_pct = ((unit_p - live_cost) / max(unit_p, 1.0)) * 100.0
                min_margin = float(sku.get("min_margin_pct", 12.0))
                if disc_pct > max_disc or fact_margin_pct < min_margin - 2.5:
                    leak_rub = round(max(0.0, dyn_list - unit_p) * float(row.planned_kg), 2)
                    price_leak_orders.append({
                        "order_id": oid,
                        "order_code": str(row.order_code),
                        "order_date": str(row.order_date),
                        "admin_id": str(row.admin_id),
                        "sku_code": str(row.sku_code),
                        "disc_pct": round(disc_pct, 2),
                        "fact_margin_pct": round(fact_margin_pct, 1),
                        "leak_rub": leak_rub,
                    })

            # 4. Duplicate Order Detector
            if self.version == "v1":
                key = (cid, str(row.sku_code))
                is_dup = False
                for prev in recent_by_key.get(key, []):
                    delta_days = (row.order_dt - prev["dt"]).days
                    if 0 <= delta_days <= 2 and abs(float(row.planned_kg) - prev["kg"]) < 0.1 and row.channel != prev["channel"]:
                        is_dup = True
                        dup_orders.append({"order_id": oid, "orig_order_id": prev["oid"], "planned_kg": float(row.planned_kg)})
                        break
                if not is_dup:
                    recent_by_key.setdefault(key, []).append({"oid": oid, "dt": row.order_dt, "kg": float(row.planned_kg), "channel": row.channel})
            else:
                # v2: Canonical deduplicated client + 48h window + relative qty tolerance (<= 6% or <= 1 roll) + different channel/admin
                key = (canon_cid, str(row.sku_code))
                is_dup = False
                std_roll_w = float(sku.get("std_roll_net_kg", 40.0))
                for prev in reversed(recent_by_key.get(key, [])):
                    delta_days = (row.order_dt - prev["dt"]).days
                    if delta_days > 2:
                        break
                    rel_diff_pct = abs(float(row.planned_kg) - prev["kg"]) / max(prev["kg"], 1.0) * 100.0
                    roll_diff = abs(float(row.planned_kg) - prev["kg"]) / max(std_roll_w, 1.0)
                    diff_chan_or_adm = (row.channel != prev["channel"]) and (row.admin_id != prev["admin_id"])
                    if 0 <= delta_days <= 2 and (rel_diff_pct <= qty_tol_pct or roll_diff <= 1.05) and diff_chan_or_adm:
                        is_dup = True
                        dup_orders.append({
                            "order_id": oid,
                            "order_code": str(row.order_code),
                            "orig_order_id": prev["oid"],
                            "client_canonical_id": canon_cid,
                            "sku_code": str(row.sku_code),
                            "planned_kg": float(row.planned_kg),
                            "est_cost_rub": round(float(row.planned_kg) * (float(row.resin_cost_rub_kg) + float(sku.get("conversion_cost_rub_kg", 25.0))), 2),
                        })
                        break
                if not is_dup:
                    recent_by_key.setdefault(key, []).append({
                        "oid": oid, "dt": row.order_dt, "kg": float(row.planned_kg), "channel": row.channel, "admin_id": row.admin_id
                    })

            # 5. SLA Breach
            resp = msg_resp_map.get(oid, 0.0)
            if resp > max_sla_min:
                sla_late_orders.append({"order_id": oid, "order_code": str(row.order_code), "admin_id": str(row.admin_id), "response_minutes": resp})

        # Admin-level leaderboard
        admin_stats = {}
        for adm, grp in orders.groupby("admin_id"):
            leaks = [x for x in price_leak_orders if x["admin_id"] == adm]
            specs = [x for x in bad_spec_orders if x["admin_id"] == adm]
            slas = [x for x in sla_late_orders if x["admin_id"] == adm]
            admin_stats[str(adm)] = {
                "orders_cnt": int(len(grp)),
                "revenue_no_vat_rub": round(float((grp["planned_kg"] * grp["unit_price_rub_kg"]).sum()), 2),
                "price_leak_cnt": len(leaks),
                "price_leak_rub": round(sum(x["leak_rub"] for x in leaks), 2),
                "bad_spec_cnt": len(specs),
                "sla_breach_cnt": len(slas),
            }

        return {
            "version": self.version,
            "orders_scanned": len(orders),
            "duplicate_clients": dup_client_res,
            "orders_on_dup_client": orders_on_dup_client,
            "bad_spec_orders": bad_spec_orders,
            "price_leak_orders": price_leak_orders,
            "duplicate_orders": dup_orders,
            "sla_late_orders": sla_late_orders,
            "intake_audit": intake_res,
            "admin_leaderboard": admin_stats,
        }
