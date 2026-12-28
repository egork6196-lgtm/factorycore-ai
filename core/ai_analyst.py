from __future__ import annotations

import re
import time
from typing import Any

from .adapters import EnterpriseDataAdapter
from .config import EnterpriseProfile


def _fmt_rub(val: float | None) -> str:
    v = float(val or 0.0)
    if abs(v) >= 1_000_000:
        return f"{v / 1_000_000:,.2f} млн ₽".replace(",", " ")
    return f"{int(round(v)):,} ₽".replace(",", " ")


class ZeroHallucinationAIAnalyst:
    """
    ИИ-аналитик для директоров и руководителей отделов v2.1 (Zero-Hallucination):
    - Строго READ-ONLY SQL с индексными диапазонами `>= start AND < end` (без Full Table Scan LIKE!);
    - Точный парсинг месяцев по границам слов (`\b`), нормализация `ё -> е`;
    - Защита от NULL на пустых периодах, динамический расчёт кратности аномалий (ноль захардкоженных текстов!).
    """

    def __init__(self, profile: EnterpriseProfile, adapter: EnterpriseDataAdapter):
        self.profile = profile
        self.adapter = adapter
        self.year = int(profile.enterprise.get("fiscal_year", 2026))

    def _extract_date_bounds(self, q: str) -> tuple[str, str, str]:
        month_patterns = [
            (1, r"\bянвар[ьяею]?\b"), (2, r"\bфеврал[ьяею]?\b"), (3, r"\bмарт[аеу]?\b"),
            (4, r"\bапрел[ьяею]?\b"), (5, r"\bма[йяею]\b"), (6, r"\bиюн[ьяею]?\b"),
            (7, r"\bиюл[ьяею]?\b"), (8, r"\bавгуст[аеу]?\b"), (9, r"\bсентябр[ьяею]?\b"),
            (10, r"\bоктябр[ьяею]?\b"), (11, r"\bноябр[ьяею]?\b"), (12, r"\bдекабр[ьяею]?\b"),
        ]
        found_m = None
        for num, pat in month_patterns:
            if re.search(pat, q):
                found_m = num
                break
        if found_m is None:
            m = re.search(rf"\b{self.year}-(\d{{2}})\b", q)
            if m and 1 <= int(m.group(1)) <= 12:
                found_m = int(m.group(1))

        if found_m:
            s = f"{self.year}-{found_m:02d}-01"
            e = f"{self.year + 1}-01-01" if found_m == 12 else f"{self.year}-{found_m + 1:02d}-01"
            return s, e, f"за {found_m:02d}.{self.year}"
        return f"{self.year}-01-01", f"{self.year + 1}-01-01", f"за весь {self.year} год"

    def answer(self, question: str) -> dict[str, Any]:
        t0 = time.perf_counter()
        q = question.strip().lower().replace("ё", "е")
        d_start, d_end, period_lbl = self._extract_date_bounds(q)

        # 1. Cash Leakages (dedicated — checked BEFORE claims!)
        if any(w in q for w in ("налич", "касс")):
            sql = """
                SELECT COUNT(*) AS cash_upds,
                       SUM(CASE WHEN u.paid_rub - COALESCE(p.sum_cash, 0) > 1500 THEN 1 ELSE 0 END) AS leak_cnt,
                       ROUND(SUM(CASE WHEN u.paid_rub - COALESCE(p.sum_cash, 0) > 1500 THEN u.paid_rub - COALESCE(p.sum_cash, 0) ELSE 0 END), 2) AS leak_rub
                FROM shipments_upd u
                JOIN (
                    SELECT matched_upd_id, SUM(amount_rub) AS sum_cash
                    FROM bank_payments WHERE payment_channel = 'Наличные' GROUP BY matched_upd_id
                ) p ON u.upd_id = p.matched_upd_id
                WHERE u.ship_date >= ? AND u.ship_date < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"💵 Аудит наличных расчётов {period_lbl}:\n"
                f"• Проверено наличных отгрузок: {int(row['cash_upds'] or 0):,}\n"
                f"• Выявлено недоприходов (>1 500 ₽): {int(row['leak_cnt'] or 0):,} на сумму {_fmt_rub(row['leak_rub'])}."
            )
            return self._pack("cash_leakage", ans, row, sql, t0)

        # 2. Revenue & Volume
        if any(w in q for w in ("выручк", "оборот", "продаж", "сколько заработ", "тоннаж отгруз")):
            sql = """
                SELECT COUNT(*) AS upd_cnt,
                       ROUND(COALESCE(SUM(invoiced_kg),0)/1000.0, 2) AS invoiced_tons,
                       ROUND(COALESCE(SUM(actual_weighed_kg),0)/1000.0, 2) AS actual_tons,
                       ROUND(COALESCE(SUM(amount_no_vat_rub),0), 2) AS rev_no_vat,
                       ROUND(COALESCE(SUM(amount_with_vat_rub),0), 2) AS rev_with_vat
                FROM shipments_upd
                WHERE ship_date >= ? AND ship_date < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            diff_t = round((row["actual_tons"] or 0) - (row["invoiced_tons"] or 0), 2)
            ans = (
                f"📊 Выручка {self.profile.name} {period_lbl}:\n"
                f"• Без НДС: {_fmt_rub(row['rev_no_vat'])} | С НДС: {_fmt_rub(row['rev_with_vat'])}\n"
                f"• Проведено УПД: {int(row['upd_cnt'] or 0):,} шт. | По УПД: {row['invoiced_tons'] or 0:.2f} т | По весам: {row['actual_tons'] or 0:.2f} т.\n"
                f"• Весовой дисбаланс (факт − счёт): {diff_t:+.2f} т."
            )
            return self._pack("revenue", ans, row, sql, t0)

        # 3. Weight Underbilling (kg-billed contracts ONLY -> zero double count with roll giveaway!)
        if any(w in q for w in ("перевес", "недовыстав", "весов", "расхожден", "дарим")):
            sql = """
                SELECT COUNT(*) AS cnt,
                       ROUND(COALESCE(SUM(u.actual_weighed_kg - u.invoiced_kg), 0), 1) AS unbilled_kg,
                       ROUND(COALESCE(SUM((u.actual_weighed_kg - u.invoiced_kg) * u.unit_price_rub_kg), 0), 2) AS unbilled_rub
                FROM shipments_upd u
                JOIN sales_orders o ON u.order_id = o.order_id
                WHERE u.ship_date >= ? AND u.ship_date < ?
                  AND o.pricing_mode = 'kg'
                  AND u.actual_weighed_kg > u.invoiced_kg * 1.018
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"⚖️ Недовыставленный перевес в УПД (весовые контракты, без двойного счёта с рулонным giveaway) {period_lbl}:\n"
                f"• Выявлено весовых отгрузок с перевесом >1.8%: {int(row['cnt'] or 0):,} шт.\n"
                f"• Подарено клиентам сверх счёта: {float(row['unbilled_kg'] or 0):,.1f} кг на сумму {_fmt_rub(row['unbilled_rub'])}."
            )
            return self._pack("weight_underbilling", ans, row, sql, t0)

        # 4. Bad Debt / Overlimit Shipments
        if any(w in q for w in ("дебитор", "пдз", "долг", "просроч", "безнадеж", "лимит", "списан")):
            sql = """
                SELECT SUM(CASE WHEN u.written_off_bad_debt = 1 THEN 1 ELSE 0 END) AS written_off_cnt,
                       ROUND(COALESCE(SUM(CASE WHEN u.written_off_bad_debt = 1 THEN u.amount_with_vat_rub - u.paid_rub ELSE 0 END), 0), 2) AS bad_debt_rub,
                       SUM(CASE WHEN (c.credit_limit_rub = 0 AND u.client_debt_at_ship_rub > 100)
                                  OR (c.credit_limit_rub > 0 AND (u.client_debt_at_ship_rub > c.credit_limit_rub OR u.client_overdue_days_at_ship > 10))
                           THEN 1 ELSE 0 END) AS risk_ships
                FROM shipments_upd u JOIN clients c ON u.client_id = c.client_id
                WHERE u.ship_date >= ? AND u.ship_date < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"💳 Аудит дебиторки и стоп-листа {period_lbl}:\n"
                f"• Отгрузок с нарушением лимита/предоплаты: {int(row['risk_ships'] or 0):,} шт.\n"
                f"• Ушло в безнадёжное списание (ПДЗ): {int(row['written_off_cnt'] or 0):,} отгрузок на {_fmt_rub(row['bad_debt_rub'])}."
            )
            return self._pack("bad_debt", ans, row, sql, t0)

        # 5. VAT 22% (425-FZ) vs Legacy 20% & Reissued Primary Documents
        if any(w in q for w in ("ндс", "упд", "первичк", "перевыстав", "20%", "22%", "експорт", "экспорт", "еаэс")):
            sql = """
                SELECT COUNT(*) AS reissued_cnt,
                       SUM(CASE WHEN u.vat_rate = 0.20 AND c.tax_regime NOT LIKE 'Экспорт%' THEN 1 ELSE 0 END) AS legacy_20pct_cnt,
                       ROUND(COALESCE(AVG(CASE WHEN u.doc_reissued = 1 THEN u.doc_delay_days END), 0), 1) AS avg_delay_days,
                       ROUND(COALESCE(SUM(CASE WHEN u.doc_reissued = 1 THEN u.amount_with_vat_rub * (MAX(u.doc_delay_days, 15)/365.0) * 0.20 + 2400.0 ELSE 0 END), 0), 2) AS freeze_cost_rub
                FROM shipments_upd u JOIN clients c ON u.client_id = c.client_id
                WHERE u.ship_date >= ? AND u.ship_date < ?
                  AND (u.doc_reissued = 1 OR (u.vat_rate = 0.20 AND c.tax_regime NOT LIKE 'Экспорт%'))
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"🧾 Ошибки первички и ставки НДС 22% (425-ФЗ, без ложных на Экспорт ЕАЭС 0%) {period_lbl}:\n"
                f"• Проблемных/перевыставленных УПД: {int(row['reissued_cnt'] or 0):,} шт. (в т.ч. старая ставка 20%: {int(row['legacy_20pct_cnt'] or 0):,}).\n"
                f"• Средняя задержка оплаты из-за переделки: {float(row['avg_delay_days'] or 0):.1f} дн.\n"
                f"• Оценка потерь от заморозки оборотки (20% год.) + перевыпуска: {_fmt_rub(row['freeze_cost_rub'])}."
            )
            return self._pack("vat_errors", ans, row, sql, t0)

        # 6. Unmatched Bank Payments
        if any(w in q for w in ("платеж", "банк", "выписк", "неразнес", "3-х лиц", "треть", "оплат")):
            sql = """
                SELECT COUNT(*) AS total_pays,
                       SUM(CASE WHEN matched_upd_id IS NULL THEN 1 ELSE 0 END) AS unmatched_cnt,
                       ROUND(COALESCE(SUM(CASE WHEN matched_upd_id IS NULL THEN amount_rub ELSE 0 END), 0), 2) AS unmatched_rub,
                       ROUND(COALESCE(AVG(CASE WHEN matched_upd_id IS NULL THEN posting_lag_days END), 0), 2) AS avg_lag_days
                FROM bank_payments
                WHERE pay_date >= ? AND pay_date < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"🏦 Аудит банковских выписок {period_lbl}:\n"
                f"• Всего платежей: {int(row['total_pays'] or 0):,} | Не разнесено автоматом: {int(row['unmatched_cnt'] or 0):,} на {_fmt_rub(row['unmatched_rub'])}.\n"
                f"• Средний лаг ручной разноски: {float(row['avg_lag_days'] or 0):.2f} раб. дн."
            )
            return self._pack("bank_payments", ans, row, sql, t0)

        # 7. Admin / Manager Dumping & Margin Leakage
        if any(w in q for w in ("менеджер", "админ", "демпинг", "скидк", "марж", "прайс")):
            sql = """
                SELECT admin_id,
                       COUNT(*) AS leak_orders,
                       ROUND(COALESCE(SUM((list_price_rub_kg - unit_price_rub_kg) * planned_kg), 0), 2) AS leak_rub
                FROM sales_orders
                WHERE order_date >= ? AND order_date < ?
                  AND ((list_price_rub_kg - unit_price_rub_kg) / list_price_rub_kg) > 0.055
                GROUP BY admin_id
                ORDER BY leak_rub DESC
            """
            rows = self.adapter.execute_readonly_sql(sql, (d_start, d_end))
            tot_rub = sum(float(r["leak_rub"] or 0) for r in rows)
            tot_cnt = sum(int(r["leak_orders"] or 0) for r in rows)
            top = rows[0] if rows else {"admin_id": "—", "leak_orders": 0, "leak_rub": 0}
            ans = (
                f"📉 Утечка маржи и скидки >5.5% от динамического прайса {period_lbl}:\n"
                f"• Выявлено заказов с демпингом/старым прайсом: {tot_cnt:,} на {_fmt_rub(tot_rub)}.\n"
                f"• Антилидер: {top['admin_id']} — {int(top['leak_orders'] or 0)} заказов, утечка {_fmt_rub(top['leak_rub'])}."
            )
            return self._pack("admin_dumping", ans, {"total_leak_cnt": tot_cnt, "total_leak_rub": round(tot_rub, 2), "top_admin": top["admin_id"], "by_admin": rows}, sql, t0)

        # 8. Brigade Scrap Fraud & Regrind Loss (dynamic ratio, zero hardcoded text!)
        if any(w in q for w in ("бригад", "брак", "отход", "дробл", "вторич")):
            sql = """
                SELECT brigade_id, master_name,
                       COUNT(*) AS shifts_cnt,
                       ROUND(AVG((reported_scrap_kg / MAX(good_output_kg, 1.0)) * 100.0), 2) AS avg_scrap_pct,
                       ROUND(SUM(reported_scrap_kg)/1000.0, 2) AS scrap_tons
                FROM production_shifts
                WHERE shift_date >= ? AND shift_date < ? AND machine_type = 'extruder' AND duration_hours <= 14.0
                GROUP BY brigade_id, master_name
                ORDER BY avg_scrap_pct DESC
            """
            rows = self.adapter.execute_readonly_sql(sql, (d_start, d_end))
            if rows:
                worst = rows[0]
                others = [float(r["avg_scrap_pct"] or 0) for r in rows[1:]]
                baseline = round(sum(others) / max(len(others), 1), 2) if others else float(worst["avg_scrap_pct"] or 0)
                ratio = round(float(worst["avg_scrap_pct"] or 0) / max(baseline, 0.1), 2)
                ans = (
                    f"♻️ Анализ технологического брака по бригадам (экструзия) {period_lbl}:\n"
                    f"• Лидер по отходам: {worst['brigade_id']} ({worst['master_name']}) — {worst['avg_scrap_pct']}% ({worst['scrap_tons']} т) при среднем по остальным бригадам {baseline}% (кратность {ratio}×)."
                )
            else:
                worst = {"brigade_id": "—", "avg_scrap_pct": 0}
                ans = f"♻️ Нет валидных данных по сменам экструзии {period_lbl}."
            return self._pack("brigade_scrap", ans, {"worst_brigade": worst["brigade_id"], "worst_scrap_pct": worst["avg_scrap_pct"], "brigades": rows}, sql, t0, dq_note="Незакрытые смены >14 ч автоматически исключены.")

        # 9. Night Shifts, Hidden Downtime & Off-Book Runs (kWh/kg)
        if any(w in q for w in ("ноч", "электр", "квт", "левы", "просто", "смен", "oee", "экструд")):
            sql = """
                SELECT shift_type,
                       COUNT(*) AS cnt,
                       ROUND(AVG(good_output_kg / duration_hours), 2) AS avg_kgh,
                       SUM(CASE WHEN shift_type='night' AND (kwh_consumed / MAX(good_output_kg, 1.0)) > 0.72 AND cores_issued_cnt > rolls_produced_cnt + 2 THEN 1 ELSE 0 END) AS offbook_suspects
                FROM production_shifts
                WHERE shift_date >= ? AND shift_date < ? AND machine_type = 'extruder' AND duration_hours <= 14.0 AND kwh_consumed IS NOT NULL
                GROUP BY shift_type
            """
            rows = self.adapter.execute_readonly_sql(sql, (d_start, d_end))
            by_t = {r["shift_type"]: r for r in rows}
            day_v = float(by_t.get("day", {}).get("avg_kgh", 0) or 0)
            night_v = float(by_t.get("night", {}).get("avg_kgh", 0) or 0)
            drop = round(((day_v - night_v) / max(day_v, 1.0)) * 100.0, 2)
            offb = int(by_t.get("night", {}).get("offbook_suspects", 0) or 0)
            ans = (
                f"🌙 Ночной дисбаланс и скрытые выпуски {period_lbl}:\n"
                f"• Выработка экструдеров: День {day_v:.2f} кг/ч vs Ночь {night_v:.2f} кг/ч (просадка ночью: -{drop}%).\n"
                f"• Подозрительных ночных смен (э/э >0.72 кВт·ч/кг + перерасход шпуль): {offb} смен."
            )
            return self._pack("night_anomalies", ans, {"day_kgh": day_v, "night_kgh": night_v, "night_drop_pct": drop, "offbook_suspects": offb}, sql, t0, dq_note="Исключены незакрытые смены >14 ч и строки с NULL kWh.")

        # 10. Warehouse / QR Scans / Manual Weights
        if any(w in q for w in ("склад", "qr", "рулон", "шпул", "втулк", "ручн", "весы")):
            sql = """
                SELECT COUNT(*) AS total_rolls,
                       SUM(CASE WHEN qr_scans_cnt = 0 THEN 1 ELSE 0 END) AS missing_qr,
                       SUM(CASE WHEN qr_scans_cnt > 1 THEN 1 ELSE 0 END) AS double_qr,
                       SUM(CASE WHEN weight_source = 'MANUAL_ENTRY' THEN 1 ELSE 0 END) AS manual_weight,
                       SUM(CASE WHEN actual_net_kg IS NULL THEN 1 ELSE 0 END) AS null_weight
                FROM production_rolls
                WHERE produced_at >= ? AND produced_at < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"📦 Аудит склада и учёта рулонов {period_lbl}:\n"
                f"• Всего рулонов в БД: {int(row['total_rolls'] or 0):,} шт.\n"
                f"• Не пропикано складом (QR=0): {int(row['missing_qr'] or 0):,} | Двойной скан (QR>1): {int(row['double_qr'] or 0):,}.\n"
                f"• Введено руками (обход весов): {int(row['manual_weight'] or 0):,} | Пустой вес (NULL): {int(row['null_weight'] or 0):,}."
            )
            return self._pack("warehouse_rolls", ans, row, sql, t0)

        # 11. Claims / Missing UKD
        if any(w in q for w in ("рекламац", "торг-2", "возврат", "укд", "претенз")):
            sql = """
                SELECT COUNT(*) AS claims_cnt,
                       ROUND(COALESCE(SUM(claim_amount_rub), 0), 2) AS claims_rub,
                       SUM(CASE WHEN ukd_issued = 0 THEN 1 ELSE 0 END) AS missing_ukd_cnt,
                       ROUND(COALESCE(SUM(CASE WHEN ukd_issued = 0 THEN claim_amount_rub * 0.22 ELSE 0 END), 0), 2) AS vat_overpay_rub
                FROM claims_and_returns
                WHERE claim_date >= ? AND claim_date < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"📋 Рекламации ТОРГ-2 и отсутствующие УКД {period_lbl}:\n"
                f"• Зафиксировано претензий: {int(row['claims_cnt'] or 0):,} на сумму {_fmt_rub(row['claims_rub'])}.\n"
                f"• Без проведения УКД в 1С: {int(row['missing_ukd_cnt'] or 0):,} шт. → переплата НДС 22%: {_fmt_rub(row['vat_overpay_rub'])}."
            )
            return self._pack("claims_ukd", ans, row, sql, t0)

        # 12. Duplicate Clients & Data Quality
        if any(w in q for w in ("дубл", "контрагент", "гряз", "качество данных", "инн", "клиент")):
            sql = """
                SELECT COUNT(*) AS total_cards,
                       SUM(CASE WHEN inn IS NULL OR TRIM(inn) = '' THEN 1 ELSE 0 END) AS missing_inn,
                       SUM(CASE WHEN tax_regime = 'ОСНО 20%' THEN 1 ELSE 0 END) AS legacy_20pct_cards
                FROM clients
            """
            row = self.adapter.execute_readonly_sql(sql)[0]
            ans = (
                f"🧹 Качество справочника контрагентов (Data Quality):\n"
                f"• Всего карточек в 1С: {int(row['total_cards'] or 0):,} | Без ИНН: {int(row['missing_inn'] or 0):,} | Со старым режимом «ОСНО 20%»: {int(row['legacy_20pct_cards'] or 0):,}."
            )
            return self._pack("data_quality_clients", ans, row, sql, t0)

        # 13. SLA & Lost Leads (safe word-boundaries: no false match on флексопечать!)
        if any(w in q for w in ("sla", "лид", "заявк", "whatsapp", "мессендж")) or re.search(r"\bчат[аеу]?\b", q):
            sql = """
                SELECT COUNT(*) AS total_msgs,
                       SUM(CASE WHEN linked_order_id IS NULL AND response_minutes > 240 THEN 1 ELSE 0 END) AS lost_sla_leads,
                       SUM(CASE WHEN linked_order_id IS NOT NULL AND response_minutes > 240 THEN 1 ELSE 0 END) AS late_orders,
                       ROUND(COALESCE(AVG(response_minutes), 0), 1) AS avg_resp_min
                FROM raw_intake_messages
                WHERE received_at >= ? AND received_at < ?
            """
            row = self.adapter.execute_readonly_sql(sql, (d_start, d_end))[0]
            ans = (
                f"⏱️ SLA обработки входящих заявок {period_lbl}:\n"
                f"• Входящих обращений: {int(row['total_msgs'] or 0):,} (среднее время ответа: {float(row['avg_resp_min'] or 0):.1f} мин).\n"
                f"• Слито лидов из-за ответа >4 ч: {int(row['lost_sla_leads'] or 0):,} | Просрочен запуск заказа: {int(row['late_orders'] or 0):,}."
            )
            return self._pack("sla_intake", ans, row, sql, t0)

        # Default: Executive Full Plant Summary
        sql = """
            SELECT (SELECT COUNT(*) FROM sales_orders WHERE order_date >= ? AND order_date < ?) AS orders_cnt,
                   (SELECT ROUND(COALESCE(SUM(amount_no_vat_rub),0), 2) FROM shipments_upd WHERE ship_date >= ? AND ship_date < ?) AS rev_no_vat,
                   (SELECT COUNT(*) FROM production_rolls WHERE produced_at >= ? AND produced_at < ?) AS rolls_cnt,
                   (SELECT COUNT(*) FROM bank_payments WHERE pay_date >= ? AND pay_date < ? AND matched_upd_id IS NULL) AS unmatched_pays
        """
        row = self.adapter.execute_readonly_sql(sql, (d_start, d_end, d_start, d_end, d_start, d_end, d_start, d_end))[0]
        ans = (
            f"🏢 Сводка по {self.profile.name} {period_lbl}:\n"
            f"• Заказов: {int(row['orders_cnt'] or 0):,} | Выручка без НДС: {_fmt_rub(row['rev_no_vat'])}\n"
            f"• Выпущено рулонов в БД: {int(row['rolls_cnt'] or 0):,} | Неразнесённых платежей: {int(row['unmatched_pays'] or 0):,}."
        )
        return self._pack("executive_summary", ans, row, sql, t0)

    def _pack(
        self, intent: str, answer: str, metrics: dict[str, Any], sql: str, t0: float, dq_note: str = ""
    ) -> dict[str, Any]:
        return {
            "intent": intent,
            "answer": answer,
            "metrics": metrics,
            "sql": " ".join(sql.split()),
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            "dq_warning": dq_note or "Проверено строго через READ-ONLY SQL с индексными диапазонами (0 галлюцинаций).",
        }
