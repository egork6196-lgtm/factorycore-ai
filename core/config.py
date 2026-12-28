from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class EnterpriseProfile:
    raw: dict[str, Any]
    enterprise: dict[str, Any] = field(default_factory=dict)
    skus: dict[str, dict[str, Any]] = field(default_factory=dict)
    admin_rules: dict[str, Any] = field(default_factory=dict)
    accounting_rules: dict[str, Any] = field(default_factory=dict)
    executive_rules: dict[str, Any] = field(default_factory=dict)
    roi_model: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def load(cls, path: str | Path) -> "EnterpriseProfile":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        skus_by_code = {s["sku_code"]: s for s in data.get("skus", [])}
        return cls(
            raw=data,
            enterprise=data.get("enterprise", {}),
            skus=skus_by_code,
            admin_rules=data.get("admin_rules", {}),
            accounting_rules=data.get("accounting_rules", {}),
            executive_rules=data.get("executive_rules", {}),
            roi_model=data.get("roi_model", {}),
        )

    @property
    def name(self) -> str:
        return self.enterprise.get("name", "Предприятие")

    @property
    def expected_vat(self) -> float:
        return float(self.accounting_rules.get("expected_vat_rate", 0.22))

    def sku_cost_kg(self, sku_code: str) -> float:
        s = self.skus.get(sku_code)
        if not s:
            return 140.0
        return float(s["raw_cost_rub_kg"]) + float(s["conversion_cost_rub_kg"])
