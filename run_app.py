from __future__ import annotations

import threading
import time
import webbrowser

import uvicorn


def _open() -> None:
    time.sleep(1.2)
    webbrowser.open("http://127.0.0.1:8090")


if __name__ == "__main__":
    print("=" * 68)
    print("  FactoryCore AI v2.0 — Платформа автоматизации и бэктест (342 883 строк)")
    print("  Откройте в браузере: http://127.0.0.1:8090")
    print("=" * 68)
    threading.Thread(target=_open, daemon=True).start()
    uvicorn.run("web.server:app", host="127.0.0.1", port=8090, reload=False)
