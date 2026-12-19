#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 本地 Patreon 安全授權管理工具 (patreon_auth.py)
===============================================================
安全設計原則：
- 絕不要求使用者在終端機或網頁輸入帳號密碼，亦不儲存任何明文密碼。
- 啟動本機實體 Chrome 視窗開啟官方 `https://tactics.tools/patreon`，
  由使用者親手點擊「Connect with Patreon」完成官方 OAuth 授權。
- 授權成功後，僅將瀏覽器 Cookie 與 LocalStorage 狀態保存於本機 `.gitignore` 保護的
  `data/.auth/storage_state.json`，供本地 Playwright 查詢 Advanced Explorer 使用。
"""

import argparse
import datetime as dt
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any, Dict

from playwright.sync_api import sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parent.parent
AUTH_DIR = PROJECT_ROOT / "data" / ".auth"
PROFILE_DIR = AUTH_DIR / "chrome_profile"
STORAGE_STATE_PATH = AUTH_DIR / "storage_state.json"
STATUS_JSON_PATH = AUTH_DIR / "patreon_status.json"
PATREON_PAGE_URL = "https://tactics.tools/patreon"


def extract_p_status_from_storage(storage_obj: Dict[str, Any]) -> Dict[str, Any]:
    """從 Playwright storage_state JSON 檢查 tactics.tools 的官方 `p-status` 授權狀態。"""
    origins = storage_obj.get("origins") or []
    for origin_entry in origins:
        if "tactics.tools" not in str(origin_entry.get("origin", "")):
            continue
        for ls_item in origin_entry.get("localStorage") or []:
            if ls_item.get("name") == "p-status":
                raw_val = ls_item.get("value", "")
                try:
                    parsed = json.loads(raw_val)
                    # 格式通常為 ["tactician" | "master-tactician", expires_epoch_or_iso]
                    if isinstance(parsed, list) and len(parsed) >= 1:
                        tier_raw = str(parsed[0])
                        exp_raw = parsed[1] if len(parsed) > 1 else None
                        return {
                            "connected": True,
                            "tier": tier_raw,
                            "expires_raw": exp_raw,
                        }
                except Exception:
                    if raw_val:
                        return {"connected": True, "tier": "Patron", "expires_raw": None}
    return {"connected": False, "tier": None, "expires_raw": None}


def get_patreon_status() -> Dict[str, Any]:
    """讀取本地目前的 Patreon 連結狀態（不發起網路請求，秒回結果）。"""
    if not STORAGE_STATE_PATH.exists():
        return {
            "connected": False,
            "has_storage_state": False,
            "tier": None,
            "updated_at": None,
            "message": "尚未連結 Patreon 帳號（目前可使用免費 1–3 條件 Explorer 與全套陣容/裝備數據）",
        }

    try:
        storage_obj = json.loads(STORAGE_STATE_PATH.read_text(encoding="utf-8"))
        p_info = extract_p_status_from_storage(storage_obj)
        meta = {}
        if STATUS_JSON_PATH.exists():
            meta = json.loads(STATUS_JSON_PATH.read_text(encoding="utf-8"))

        connected = bool(p_info["connected"] or meta.get("connected"))
        tier = p_info.get("tier") or meta.get("tier") or ("Patron" if connected else None)
        return {
            "connected": connected,
            "has_storage_state": True,
            "tier": tier,
            "updated_at": meta.get("updated_at"),
            "message": (
                f"已連結 Patreon 訂閱（方案：{tier}）— 已解鎖 Advanced Explorer 無限條件查詢"
                if connected
                else "已保存瀏覽器狀態，但尚未偵測到有效 tactics.tools Patreon 訂閱標記"
            ),
        }
    except Exception as exc:
        return {
            "connected": False,
            "has_storage_state": False,
            "tier": None,
            "updated_at": None,
            "message": f"讀取授權狀態失敗：{exc}",
        }


def interactive_patreon_login(timeout_seconds: int = 240) -> Dict[str, Any]:
    """
    開啟本機可見 Chrome 視窗前往 `https://tactics.tools/patreon`，
    等待使用者手動點擊「Connect with Patreon」完成官方 OAuth 登入，自動保存 `storage_state.json`。
    """
    AUTH_DIR.mkdir(parents=True, exist_ok=True)
    PROFILE_DIR.mkdir(parents=True, exist_ok=True)

    print("[Patreon Auth] 🔐 正在啟動本機 Chrome 視窗開啟 https://tactics.tools/patreon ...")
    print("[Patreon Auth] 👉 請在彈出的視窗點擊『CONNECT WITH PATREON』並完成登入授權（最長等待 4 分鐘）。")

    with sync_playwright() as p:
        context = None
        for channel in ["chrome", "msedge", None]:
            try:
                kwargs: Dict[str, Any] = {
                    "user_data_dir": str(PROFILE_DIR),
                    "headless": False,
                    "viewport": {"width": 1180, "height": 840},
                    "locale": "zh-TW",
                }
                if channel:
                    kwargs["channel"] = channel
                context = p.chromium.launch_persistent_context(**kwargs)
                break
            except Exception:
                continue

        if context is None:
            raise RuntimeError("無法啟動本機瀏覽器視窗以進行 Patreon 登入。")

        page = context.pages[0] if context.pages else context.new_page()
        page.goto(PATREON_PAGE_URL, wait_until="domcontentloaded", timeout=45000)

        deadline = time.time() + timeout_seconds
        connected_tier = None
        success = False

        while time.time() < deadline:
            try:
                if page.is_closed():
                    break
                cur_url = page.url
                # 只在回到 tactics.tools 網域時檢查授權結果
                if "tactics.tools" in cur_url:
                    check = page.evaluate(
                        """() => {
                            const bodyText = document.body ? document.body.innerText : '';
                            const pStatus = window.localStorage ? window.localStorage.getItem('p-status') : null;
                            const isConnectedText =
                                bodyText.includes('Patreon connected successfully') ||
                                bodyText.includes('Reconnect with Patreon');
                            return { pStatus, isConnectedText, bodySnippet: bodyText.slice(0, 800) };
                        }"""
                    )
                    if check.get("pStatus") or check.get("isConnectedText"):
                        raw_ps = check.get("pStatus")
                        if raw_ps:
                            try:
                                arr = json.loads(raw_ps)
                                if isinstance(arr, list) and arr:
                                    connected_tier = str(arr[0])
                            except Exception:
                                connected_tier = "Patron"
                        else:
                            connected_tier = "Patron"
                        success = True
                        break
            except Exception:
                pass
            time.sleep(1.5)

        # 無論是否自動偵測到完成，若視窗未關閉則匯出最新 storage_state
        try:
            context.storage_state(path=str(STORAGE_STATE_PATH))
        except Exception:
            pass
        try:
            context.close()
        except Exception:
            pass

    now_iso = dt.datetime.now().isoformat(timespec="seconds")
    status_obj = get_patreon_status()
    if success:
        status_obj["connected"] = True
        status_obj["tier"] = connected_tier or status_obj.get("tier") or "Patron"

    meta_to_save = {
        "connected": status_obj["connected"],
        "tier": status_obj["tier"],
        "updated_at": now_iso,
    }
    STATUS_JSON_PATH.write_text(json.dumps(meta_to_save, ensure_ascii=False, indent=2), encoding="utf-8")

    result = get_patreon_status()
    print(f"[Patreon Auth] {'✅' if result['connected'] else '⚠️'} {result['message']}")
    return result


def clear_patreon_auth() -> Dict[str, Any]:
    """清除本地保存的 Patreon Session 狀態。"""
    if STORAGE_STATE_PATH.exists():
        STORAGE_STATE_PATH.unlink()
    if STATUS_JSON_PATH.exists():
        STATUS_JSON_PATH.unlink()
    if PROFILE_DIR.exists():
        shutil.rmtree(PROFILE_DIR, ignore_errors=True)
    return get_patreon_status()


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — 本地 Patreon 安全授權工具")
    parser.add_argument("--login", action="store_true", help="開啟瀏覽器完成 Patreon 登入授權")
    parser.add_argument("--status", action="store_true", help="輸出 JSON 格式的目前授權狀態")
    parser.add_argument("--logout", action="store_true", help="清除本地保存的 Patreon 登入狀態")
    args = parser.parse_args()

    try:
        if args.logout:
            res = clear_patreon_auth()
            print(json.dumps(res, ensure_ascii=False))
        elif args.login:
            res = interactive_patreon_login()
            print(json.dumps(res, ensure_ascii=False))
        else:
            res = get_patreon_status()
            print(json.dumps(res, ensure_ascii=False))
    except Exception as err:
        print(json.dumps({"connected": False, "error": str(err)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
