#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 多條件動態探索器引擎 (query_explorer.py)
=======================================================
功能說明：
讓玩家在實戰途中進行「控制變數 (Conditional Probability)」裝備與陣容交叉查詢：
例如：『當場上有 3 星賈克斯 + 已裝備泰坦的決意 與 精進之矛 時，第三件裝配哪件名次與 Delta 最高？』

雙軌查詢架構：
1. 【高速直連軌道 (1–3 個正向條件)】：直接查詢 `d3.tft.tools/explorer-data/{patch_id}/{rank}/{filters}`，
   0.4 秒內回傳條件基準勝率、該條件下各裝備的真實名次與貝氏平滑 Delta、以及最佳協同英雄。
2. 【Patreon Advanced Explorer 軌道 (4+ 個無限條件 / 排除條件 / 宗師王者分段)】：
   嚴格檢查本地是否已完成使用者本人的 Patreon OAuth 授權 (`data/.auth/storage_state.json`)；
   已授權時自動攜帶使用者的合法訂閱憑證查詢進階多條件結果。
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

from playwright.sync_api import sync_playwright

from fetch_data import (
    I18N_CACHE_PATH,
    STORAGE_STATE_PATH,
    classify_item_category,
    clean_internal_id,
    get_item_icon_url,
    get_unit_icon_url,
)
from patreon_auth import get_patreon_status

EXPLORER_BAYESIAN_M = 100.0


def load_i18n_cache() -> Dict[str, Any]:
    if I18N_CACHE_PATH.exists():
        try:
            return json.loads(I18N_CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def build_filter_segment(f: Dict[str, Any]) -> str:
    """
    將前端傳入的結構化條件轉換為 tactics.tools Explorer 路徑片段：
    - 英雄條件: `{"type": "unit", "id": "DA_Jax19", "star": 0}` -> `u-DA_Jax19-0`
    - 英雄帶裝: `{"type": "item", "id": "DA_TitansResolve", "unit_id": "DA_Jax19"}` -> `i-DA_TitansResolve-DA_Jax19-0`
    - 羈絆層級: `{"type": "trait", "id": "DA_Bodyguard19", "tier": 1}` -> `t-DA_Bodyguard19-1`
    （若 `exclude=True`，進階版前綴為 `!`，例如 `!u-DA_Jax19-0`）
    """
    ftype = str(f.get("type") or "unit")
    fid = str(f.get("id") or "").strip()
    exclude_prefix = "!" if f.get("exclude") else ""

    if not fid:
        raise ValueError("過濾條件缺少有效 ID")

    if ftype == "unit":
        star = int(f.get("star") or 0)
        return f"{exclude_prefix}u-{fid}-{star}"
    if ftype == "item":
        uid = str(f.get("unit_id") or "").strip()
        if not uid:
            raise ValueError("選擇裝備條件時，請一併指定攜帶該裝備的目標英雄")
        return f"{exclude_prefix}i-{fid}-{uid}-0"
    if ftype == "trait":
        tier = max(1, int(f.get("tier") or 1))
        return f"{exclude_prefix}t-{fid}-{tier}"
    raise ValueError(f"不支援的過濾條件類型：{ftype}")


def format_explorer_payload(
    raw_data: Dict[str, Any],
    i18n: Dict[str, Any],
    selected_unit_ids: List[str],
    min_games: int = 30,
) -> Dict[str, Any]:
    """
    將 Explorer 原始統計轉換為前端易讀的繁體中文結構，並加入【條件貝氏收縮 (Conditional Bayes Shrinkage)】：
    - 注意 Explorer API 回傳的 `place` 是「名次總和 (Sum of Placements)」，因此真實平均名次 = `place / count`！
    - 我們以當前查詢組合的基準平均名次 `base_avg_place` 作為先驗期望值 (`m = 100`)，
      計算每件候選裝備的貝氏修正名次 `adj_avg_place` 與收縮後 `adj_delta`，過濾只有十幾場的隨機暴擊雜訊！
    """
    units_tc = i18n.get("units_tc") or {}
    traits_tc = i18n.get("traits_tc") or {}
    items_tc = i18n.get("items_tc") or {}
    units_en = i18n.get("units_en") or {}
    items_en = i18n.get("items_en") or {}

    base_obj = raw_data.get("base") or {}
    base_count = int(base_obj.get("count") or 0)
    if base_count <= 0:
        return {
            "ok": True,
            "base": {"play_count": 0, "avg_place": 0, "top4_rate": 0, "win_rate": 0},
            "items": [],
            "units": [],
            "traits": [],
        }

    base_avg = float(base_obj.get("place", 0)) / base_count
    base_top4 = (float(base_obj.get("top4", 0)) / base_count) * 100.0
    base_win = (float(base_obj.get("won", 0)) / base_count) * 100.0

    # 1. 解析此條件組合下的「英雄 × 裝備」表現
    formatted_items = []
    for entry in raw_data.get("items") or []:
        if not isinstance(entry, list) or len(entry) < 3:
            continue
        uid, iid, st = str(entry[0]), str(entry[1]), entry[2]
        cnt = int(st.get("count") or 0)
        if cnt < min_games:
            continue

        avg_p = float(st.get("place", 0)) / cnt
        top4_r = (float(st.get("top4", 0)) / cnt) * 100.0
        win_r = (float(st.get("won", 0)) / cnt) * 100.0
        raw_delta = float(st.get("delta") if st.get("delta") is not None else (avg_p - base_avg))

        # 條件貝氏收縮：向當前查詢基準名次 base_avg 收縮 (m = 100)
        adj_p = (cnt * avg_p + EXPLORER_BAYESIAN_M * base_avg) / (cnt + EXPLORER_BAYESIAN_M)
        adj_d = (cnt / (cnt + EXPLORER_BAYESIAN_M)) * raw_delta

        i_tc = items_tc.get(iid) or items_en.get(iid) or clean_internal_id(iid)
        i_en = items_en.get(iid) or clean_internal_id(iid)
        cat = classify_item_category(iid, i_tc, i_en)
        if cat == "component":
            continue

        formatted_items.append(
            {
                "unit_id": uid,
                "unit_name": units_tc.get(uid) or units_en.get(uid) or clean_internal_id(uid),
                "unit_icon": get_unit_icon_url(uid),
                "is_focus_unit": uid in selected_unit_ids,
                "item_id": iid,
                "item_name": i_tc,
                "item_name_en": i_en,
                "item_category": cat,
                "item_icon": get_item_icon_url(iid),
                "play_count": cnt,
                "play_rate": round((cnt / base_count) * 100.0, 2),
                "avg_place": round(avg_p, 2),
                "adj_avg_place": round(adj_p, 2),
                "top4_rate": round(top4_r, 1),
                "win_rate": round(win_r, 1),
                "delta": round(raw_delta, 2),
                "adj_delta": round(adj_d, 2),
            }
        )

    # 預設優先排列焦點查詢英雄的裝備，再按貝氏修正 Delta 由負（最強加分）到正排序
    formatted_items.sort(key=lambda x: (not x["is_focus_unit"], x["adj_delta"], x["adj_avg_place"]))

    # 2. 解析協同上場英雄表現
    formatted_units = []
    for entry in raw_data.get("units") or []:
        if not isinstance(entry, list) or len(entry) < 2:
            continue
        uid, st = str(entry[0]), entry[1]
        cnt = int(st.get("count") or 0)
        if cnt < min_games or uid in selected_unit_ids:
            continue
        avg_p = float(st.get("place", 0)) / cnt
        raw_delta = float(st.get("delta") if st.get("delta") is not None else (avg_p - base_avg))
        adj_p = (cnt * avg_p + EXPLORER_BAYESIAN_M * base_avg) / (cnt + EXPLORER_BAYESIAN_M)
        adj_d = (cnt / (cnt + EXPLORER_BAYESIAN_M)) * raw_delta
        formatted_units.append(
            {
                "unit_id": uid,
                "unit_name": units_tc.get(uid) or units_en.get(uid) or clean_internal_id(uid),
                "unit_icon": get_unit_icon_url(uid),
                "play_count": cnt,
                "play_rate": round((cnt / base_count) * 100.0, 1),
                "avg_place": round(avg_p, 2),
                "adj_avg_place": round(adj_p, 2),
                "top4_rate": round((float(st.get("top4", 0)) / cnt) * 100.0, 1),
                "win_rate": round((float(st.get("won", 0)) / cnt) * 100.0, 1),
                "delta": round(raw_delta, 2),
                "adj_delta": round(adj_d, 2),
            }
        )
    formatted_units.sort(key=lambda x: x["adj_delta"])

    # 3. 解析協同羈絆表現（格式可能為 [traitId, tierInt, statsDict] 或 [traitId, statsDict]）
    formatted_traits = []
    for entry in raw_data.get("traits") or []:
        if not isinstance(entry, list):
            continue
        tier_num = 1
        if len(entry) >= 3 and isinstance(entry[2], dict):
            base_tid, tier_val, st = str(entry[0]), entry[1], entry[2]
            tier_num = max(1, int(tier_val) if str(tier_val).isdigit() else 1)
            tid_raw = f"{base_tid}-{tier_val}"
            tier_suffix = f" ({tier_val} 階)"
        elif len(entry) >= 2 and isinstance(entry[1], dict):
            tid_raw, st = str(entry[0]), entry[1]
            parts = tid_raw.rsplit("-", 1)
            base_tid = parts[0]
            if len(parts) > 1 and parts[1].isdigit():
                tier_num = max(1, int(parts[1]))
                tier_suffix = f" ({tier_num} 階)"
            else:
                tier_suffix = ""
        else:
            continue

        cnt = int(st.get("count") or 0)
        if cnt < min_games:
            continue
        t_name = (traits_tc.get(base_tid) or clean_internal_id(base_tid)) + tier_suffix
        avg_p = float(st.get("place", 0)) / cnt
        raw_delta = float(st.get("delta") if st.get("delta") is not None else (avg_p - base_avg))
        adj_p = (cnt * avg_p + EXPLORER_BAYESIAN_M * base_avg) / (cnt + EXPLORER_BAYESIAN_M)
        adj_d = (cnt / (cnt + EXPLORER_BAYESIAN_M)) * raw_delta
        formatted_traits.append(
            {
                "trait_id": tid_raw,
                "base_trait_id": base_tid,
                "tier": tier_num,
                "trait_name": t_name,
                "trait_icon": f"https://ap.tft.tools/static/trait-icons/{base_tid.lower()}_w.svg",
                "play_count": cnt,
                "play_rate": round((cnt / base_count) * 100.0, 1),
                "avg_place": round(avg_p, 2),
                "adj_avg_place": round(adj_p, 2),
                "top4_rate": round((float(st.get("top4", 0)) / cnt) * 100.0, 1),
                "win_rate": round((float(st.get("won", 0)) / cnt) * 100.0, 1),
                "delta": round(raw_delta, 2),
                "adj_delta": round(adj_d, 2),
            }
        )
    formatted_traits.sort(key=lambda x: x["adj_delta"])

    return {
        "ok": True,
        "base": {
            "play_count": base_count,
            "avg_place": round(base_avg, 2),
            "top4_rate": round(base_top4, 1),
            "win_rate": round(base_win, 1),
        },
        "items": formatted_items[:180],
        "units": formatted_units[:60],
        "traits": formatted_traits[:50],
    }


def run_explorer_query(
    filters: List[Dict[str, Any]],
    rank_group: int = 1,
    patch_id: Optional[int] = None,
    min_games: int = 30,
) -> Dict[str, Any]:
    """執行多條件 Explorer 查詢（自動根據條件數與本地 Patreon 授權狀態路由）。"""
    if not filters:
        raise ValueError("請至少選擇 1 個查詢條件（例如目標英雄）")

    i18n = load_i18n_cache()
    resolved_patch_id = patch_id or i18n.get("patch_id") or 16243

    has_exclusion = any(bool(f.get("exclude")) for f in filters)
    needs_patreon = len(filters) > 3 or has_exclusion or rank_group not in (0, 1)

    p_status = get_patreon_status()
    if needs_patreon and not p_status.get("connected"):
        return {
            "ok": False,
            "requires_patreon": True,
            "patreon_status": p_status,
            "error": (
                "此查詢使用了 Patreon 專屬進階功能（超過 3 個疊加條件、排除條件或大師/宗師以上專屬分段）。\n"
                "👉 請先點擊右上角『🔐 連結 Patreon』按鈕，在彈出的本機瀏覽器登入你的訂閱帳號即可解鎖！"
            ),
        }

    segments = [build_filter_segment(f) for f in filters]
    selected_units = [
        str(f.get("id")) for f in filters if f.get("type") == "unit" and not f.get("exclude")
    ] + [
        str(f.get("unit_id")) for f in filters if f.get("type") == "item" and f.get("unit_id")
    ]
    selected_units = list(dict.fromkeys(selected_units))

    filter_path = "/".join(segments)
    endpoint_url = f"https://d3.tft.tools/explorer-data/{resolved_patch_id}/{rank_group}/{filter_path}"

    with sync_playwright() as p:
        req_kwargs: Dict[str, Any] = {
            "extra_http_headers": {
                "Origin": "https://tactics.tools",
                "Referer": "https://tactics.tools/tc/explorer",
            }
        }
        if STORAGE_STATE_PATH.exists():
            req_kwargs["storage_state"] = str(STORAGE_STATE_PATH)

        req_ctx = p.request.new_context(**req_kwargs)
        resp = req_ctx.get(endpoint_url, timeout=20000)

        if resp.status == 200:
            raw_json = resp.json()
            result = format_explorer_payload(
                raw_data=raw_json,
                i18n=i18n,
                selected_unit_ids=selected_units,
                min_games=min_games,
            )
            result["endpoint_used"] = endpoint_url
            result["patreon_active"] = bool(p_status.get("connected"))
            req_ctx.dispose()
            return result

        status_code = resp.status
        req_ctx.dispose()

        # 若已連結 Patreon 且超過 3 個條件需要透過 explorer-advanced 動態端點查詢
        if p_status.get("connected") and STORAGE_STATE_PATH.exists():
            browser = p.chromium.launch(headless=True, channel="chrome")
            context = browser.new_context(storage_state=str(STORAGE_STATE_PATH), locale="zh-TW")
            page = context.new_page()
            captured_adv: Dict[str, Any] = {}

            def on_resp(r):
                if ("explorer" in r.url or "api.tft.tools" in r.url) and r.status == 200:
                    ct = r.headers.get("content-type", "")
                    if "json" in ct:
                        try:
                            obj = r.json()
                            if isinstance(obj, dict) and "base" in obj:
                                captured_adv["url"] = r.url
                                captured_adv["data"] = obj
                        except Exception:
                            pass

            page.on("response", on_resp)
            query_params = "&".join(
                [f"f{idx + 1}={seg.replace('-', '_')}" for idx, seg in enumerate(segments)]
            )
            adv_url = f"https://tactics.tools/tc/explorer-advanced?{query_params}&rg={rank_group}"
            page.goto(adv_url, wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(2500)
            browser.close()

            if "data" in captured_adv:
                result = format_explorer_payload(
                    raw_data=captured_adv["data"],
                    i18n=i18n,
                    selected_unit_ids=selected_units,
                    min_games=min_games,
                )
                result["endpoint_used"] = captured_adv["url"]
                result["patreon_active"] = True
                return result

        return {
            "ok": False,
            "error": (
                f"該條件組合目前樣本數過少或尚無統計資料 (HTTP {status_code})。"
                "建議先確保第一個條件為目標英雄，或減少極端冷門組合條件。"
            ),
        }


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — 多條件 Explorer 查詢引擎")
    parser.add_argument(
        "--query-json",
        type=str,
        required=True,
        help='JSON 格式查詢參數，例如 \'{"filters":[{"type":"unit","id":"DA_Jax19","star":0}],"rank_group":1}\'',
    )
    args = parser.parse_args()

    try:
        q = json.loads(args.query_json)
        res = run_explorer_query(
            filters=q.get("filters") or [],
            rank_group=int(q.get("rank_group", 1)),
            patch_id=q.get("patch_id"),
            min_games=int(q.get("min_games", 30)),
        )
        print(json.dumps(res, ensure_ascii=False))
    except Exception as err:
        print(json.dumps({"ok": False, "error": str(err)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
