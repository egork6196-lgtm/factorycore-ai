from __future__ import annotations

import re
import sqlite3
from pathlib import Path
from typing import Any, Optional

import pandas as pd

FORBIDDEN_SQL = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX)\b",
    re.IGNORECASE,
)


class EnterpriseDataAdapter:
    """
    Универсальный адаптер чтения данных предприятия.
    Поддерживает SQLite (или папку с CSV-выгрузками из 1С/CRM) в строго READ-ONLY режиме.
    Обеспечивает срезы по датам для честного train/dev/holdout бэктестинга.
    """

    def __init__(self, db_path: str | Path):
        self.db_path = Path(db_path)
        if not self.db_path.exists():
            raise FileNotFoundError(f"База данных не найдена: {self.db_path}")

    def connect_readonly(self) -> sqlite3.Connection:
        uri = f"file:{self.db_path.as_posix()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def execute_readonly_sql(
        self, sql: str, params: tuple[Any, ...] | dict[str, Any] = (), max_rows: int = 5000
    ) -> list[dict[str, Any]]:
        if FORBIDDEN_SQL.search(sql):
            raise ValueError("Запрещённая SQL-операция: аналитический контур работает строго в режиме READ-ONLY.")
        conn = self.connect_readonly()
        try:
            cur = conn.execute(sql, params)
            rows = cur.fetchmany(max_rows)
            return [dict(r) for r in rows]
        finally:
            conn.close()

    def load_table(
        self,
        table: str,
        date_col: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> pd.DataFrame:
        if not re.match(r"^[a-zA-Z0-9_]+$", table):
            raise ValueError(f"Недопустимое имя таблицы: {table}")
        if date_col and not re.match(r"^[a-zA-Z0-9_]+$", date_col):
            raise ValueError(f"Недопустимое имя столбца даты: {date_col}")
        clauses = []
        params: list[Any] = []
        if date_col and start_date:
            clauses.append(f"{date_col} >= ?")
            params.append(start_date)
        if date_col and end_date:
            clauses.append(f"{date_col} <= ?")
            params.append(end_date)
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM {table}{where}"
        conn = self.connect_readonly()
        try:
            return pd.read_sql_query(sql, conn, params=params)
        finally:
            conn.close()

    def table_counts(self) -> dict[str, int]:
        conn = self.connect_readonly()
        try:
            tables = [
                r["name"]
                for r in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
                ).fetchall()
            ]
            return {t: int(conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]) for t in tables}
        finally:
            conn.close()
