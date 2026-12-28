from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Tuple

import httpx

CONFIG_PATH = Path(__file__).resolve().parent.parent / "output" / "telegram_config.json"


def load_tg_config() -> dict[str, Any]:
    if CONFIG_PATH.exists():
        try:
            return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {"bot_token": "", "chat_id": "", "enabled": False, "schedule_hour": 8}


def save_tg_config(bot_token: str, chat_id: str, enabled: bool, schedule_hour: int = 8) -> dict[str, Any]:
    cur = load_tg_config()
    final_token = bot_token.strip() if bot_token.strip() else cur.get("bot_token", "")
    cfg = {
        "bot_token": final_token,
        "chat_id": chat_id.strip(),
        "enabled": bool(enabled),
        "schedule_hour": int(schedule_hour),
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    return cfg


def public_tg_config() -> dict[str, Any]:
    cfg = load_tg_config()
    tok = cfg.get("bot_token", "")
    masked = f"{tok[:6]}...{tok[-4:]}" if len(tok) > 12 else ""
    return {
        "configured": bool(tok and cfg.get("chat_id")),
        "token_masked": masked,
        "chat_id": cfg.get("chat_id", ""),
        "enabled": bool(cfg.get("enabled", False)),
        "schedule_hour": int(cfg.get("schedule_hour", 8)),
    }


async def send_telegram_digest(
    title: str,
    body_html: str,
    bot_token: str = "",
    chat_id: str = "",
) -> Tuple[bool, str]:
    cfg = load_tg_config()
    tok = bot_token.strip() or cfg.get("bot_token", "")
    cid = chat_id.strip() or cfg.get("chat_id", "")
    if not tok or not cid:
        return False, "Не указаны Bot Token и Chat ID (укажите токен @BotFather и ваш Chat ID)"

    text = f"🏭 <b>FactoryCore AI — {title}</b>\n\n{body_html}\n\n🕒 <i>{datetime.now().strftime('%d.%m.%Y %H:%M')}</i>"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"https://api.telegram.org/bot{tok}/sendMessage",
                json={"chat_id": cid, "text": text, "parse_mode": "HTML"},
            )
            data = resp.json()
            if resp.status_code == 200 and data.get("ok"):
                return True, "Управленческий отчёт успешно доставлен в Telegram!"
            return False, f"Ошибка Telegram API: {data.get('description', resp.text[:140])}"
    except Exception as exc:
        return False, f"Сбой сети при отправке в Telegram: {exc}"
