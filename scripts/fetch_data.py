#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 階段一（方案 B 進階版）：tactics.tools 陣容、裝備與雙語字典擷取腳本
===================================================================================
功能說明：
1. 使用 Playwright 開啟 `https://tactics.tools/tc/team-compositions`（若本地已有 Patreon 授權 Session
   `data/.auth/storage_state.json`，自動掛載使用者本人的訂閱憑證）。
2. 一次抓取三大實戰數據：
   - 【陣容大數據 + 無轉職裸陣對照】：平均名次、前四率、吃雞率、場數，以及「無轉職裸陣 (`placeNoSpat`)」vs
     「有轉職紋章 (`placeSingleSpat`)」真實實力對比。
   - 【各陣容內核心英雄出裝明細 (`unit_items`)】：每套陣容中各英雄攜帶每件裝備的場數、平均名次、前四率、吃雞率與裝備 Delta。
   - 【全服 130+ 件成裝 / 奧恩神器 / 光明裝 / 轉職紋章總表 (`global_items`)】：全服裝備強度與最佳適配英雄 (`topUsers`)。
3. 同步快取英雄、羈絆、裝備與海克斯的繁中 / 英文雙語字典 (`data/raw/i18n_lookup.json`)，供本地匯入與 Explorer 共用。
"""

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from playwright.sync_api import Page, sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data" / "raw"
AUTH_DIR = PROJECT_ROOT / "data" / ".auth"
STORAGE_STATE_PATH = AUTH_DIR / "storage_state.json"
I18N_CACHE_PATH = RAW_DIR / "i18n_lookup.json"

TARGET_URL_TC = "https://tactics.tools/tc/team-compositions"
ITEM_ICON_BASE = "https://ap.tft.tools/img/items_s14"
UNIT_ICON_BASE = "https://ap.tft.tools/img/s99/face"


def detect_antibot_challenge(title: str, html_snippet: str) -> bool:
    """偵測 Cloudflare / CAPTCHA 真人驗證頁面（遵循安全準則：絕不強行繞過）。"""
    markers = [
        "just a moment",
        "verify you are human",
        "cf-turnstile",
        "challenge-platform",
        "attention required! | cloudflare",
        "請稍候",
        "確認您是真人",
    ]
    combined = f"{title}\n{html_snippet}".lower()
    return any(m in combined for m in markers)


def launch_chromium(playwright_instance, headless: bool):
    """優先調用本機已安裝的 Chrome 或 Edge，若無則使用 Playwright 內建 Chromium。"""
    for channel in ["chrome", "msedge", None]:
        try:
            if channel:
                browser = playwright_instance.chromium.launch(headless=headless, channel=channel)
                return browser, channel
            browser = playwright_instance.chromium.launch(headless=headless)
            return browser, "chromium"
        except Exception:
            continue
    raise RuntimeError(
        "無法啟動瀏覽器。請確認已安裝 Google Chrome / Microsoft Edge，或執行 `python -m playwright install chromium`。"
    )


def parse_i18n_js(
    js_text: str,
) -> Tuple[Dict[str, str], Dict[str, str], Dict[str, str], Dict[str, str]]:
    """
    從 tactics.tools 多語系靜態檔（如 `s19/tc.js` 與 `s19/en.js`）解析：
    1. 英雄名稱 (`units_map`)
    2. 羈絆名稱 (`traits_map`)
    3. 裝備名稱 (`items_map`)
    4. 強化符文名稱 (`augments_map`)
    """
    units_map: Dict[str, str] = {}
    traits_map: Dict[str, str] = {}
    items_map: Dict[str, str] = {}
    augments_map: Dict[str, str] = {}

    units_match = re.search(r"window\.s\d+Unitsi18n\s*=\s*(\{.*?\});", js_text, re.DOTALL)
    if units_match:
        raw_units = json.loads(units_match.group(1))
        for k, v in raw_units.items():
            if not any(s in k for s in ("_ability", "_desc", "_details", "_unlock")) and isinstance(v, str):
                units_map[k] = v.strip()

    traits_match = re.search(r"window\.s\d+Traitsi18n\s*=\s*(\{.*?\});", js_text, re.DOTALL)
    if traits_match:
        raw_traits = json.loads(traits_match.group(1))
        for k, v in raw_traits.items():
            if not any(s in k for s in ("_desc", "_Stub", "_details")) and isinstance(v, str):
                traits_map[k] = v.strip()

    items_match = re.search(r"window\.s\d+Itemsi18n\s*=\s*(\{.*?\});", js_text, re.DOTALL)
    if items_match:
        raw_items = json.loads(items_match.group(1))
        for k, v in raw_items.items():
            if not any(s in k for s in ("_desc", "_statLine", "_details")) and isinstance(v, str):
                items_map[k] = v.strip()

    aug_match = re.search(r"window\.s\d+Augmentsi18n\s*=\s*(\{.*?\});", js_text, re.DOTALL)
    if aug_match:
        raw_augs = json.loads(aug_match.group(1))
        for k, v in raw_augs.items():
            if not any(s in k for s in ("_desc", "_details")) and isinstance(v, str):
                augments_map[k] = v.strip()

    return units_map, traits_map, items_map, augments_map


def clean_internal_id(raw_id: str) -> str:
    """當字典無對應翻譯時，將內部代號清理為可讀名稱。"""
    cleaned = re.sub(r"^(DA_|TFT\d+_|\d+_)", "", str(raw_id))
    cleaned = re.sub(r"^(Artifact_|Radiant_|Support_|Component_)", "", cleaned)
    cleaned = re.sub(r"\d+(_Indie|_UniqueTrait|_SuperstarTrait|_RisingStarTrait)?$", "", cleaned)
    cleaned = cleaned.replace("_UniqueTrait", "").replace("_", " ").strip()
    return cleaned or str(raw_id)


def classify_item_category(item_id: str, item_name_tc: str = "", item_name_en: str = "") -> str:
    """
    根據裝備內部代號與名稱特徵將裝備分類，方便打機途中按情境（開神器鐵砧 / 拿轉職 / 合散件）快速篩選：
    - `emblem`   : 轉職紋章 / 冠冕
    - `artifact` : 奧恩神器
    - `radiant`  : 光明聖光裝備
    - `support`  : 輔助裝備
    - `craftable`: 標準散件合成成裝
    """
    iid = item_id.lower()
    en = item_name_en.lower()
    tc = item_name_tc

    if "component_" in iid:
        return "component"
    if "emblem" in iid or "tactician" in iid or "徽章" in tc or "紋章" in tc or "冠冕" in tc or "披風" in tc and "戰術家" in tc:
        return "emblem"
    if "artifact" in iid or "ornn" in iid:
        return "artifact"
    if "radiant" in iid or "聖光" in tc or "光明" in tc or "radiant" in en:
        return "radiant"
    support_markers = [
        "aegis", "chalice", "zekes", "locket", "zephyr", "shroud", "randuin",
        "banshee", "virtue", "moonstone", "spite", "eternalflame", "knightsvow",
        "unstabletreasure", "needlesslybiggem", "obsidian",
    ]
    if "support" in iid or any(m in iid for m in support_markers):
        return "support"
    return "craftable"


def get_item_icon_url(item_id: str) -> str:
    return f"{ITEM_ICON_BASE}/{item_id}.png?w=36"


def get_unit_icon_url(unit_id: str) -> str:
    return f"{UNIT_ICON_BASE}/{unit_id.lower()}.jpg?w=40"


def derive_group_identity(
    full_obj: Dict[str, Any],
    units_tc: Dict[str, str],
    traits_tc: Dict[str, str],
    units_en: Dict[str, str],
    traits_en: Dict[str, str],
) -> Dict[str, Any]:
    """推導陣容唯一識別碼 `comp_id`、中英陣容名稱、核心英雄清單與核心羈絆清單。"""
    group_count = max(int(full_obj.get("count", 0)), 1)
    carry_entries = full_obj.get("carryUnits") or []
    unit_entries = full_obj.get("units") or []
    trait_entries = full_obj.get("traits") or []

    carry_ids: List[str] = [c[0] for c in carry_entries[:2] if isinstance(c, list) and c]
    if len(carry_ids) < 2:
        for u in sorted(unit_entries, key=lambda x: x[2] if len(x) > 2 else 0, reverse=True):
            if u[0] not in carry_ids:
                carry_ids.append(u[0])
            if len(carry_ids) >= 2:
                break

    seen_units = set()
    core_unit_ids: List[str] = []
    for cid in carry_ids:
        if cid not in seen_units:
            seen_units.add(cid)
            core_unit_ids.append(cid)

    for u in sorted(unit_entries, key=lambda x: x[2] if len(x) > 2 else 0, reverse=True):
        uid = u[0]
        ucount = u[2] if len(u) > 2 else 0
        if uid not in seen_units and (ucount >= 0.28 * group_count or len(core_unit_ids) < 6):
            seen_units.add(uid)
            core_unit_ids.append(uid)
        if len(core_unit_ids) >= 8:
            break

    non_unique_traits = [
        t
        for t in trait_entries
        if isinstance(t, list)
        and len(t) >= 3
        and "UniqueTrait" not in t[0]
        and "StarTrait" not in t[0]
    ]
    frequent_traits = [t for t in non_unique_traits if t[2] >= 0.35 * group_count]
    candidate_traits = frequent_traits if frequent_traits else non_unique_traits

    primary_trait_id = ""
    if candidate_traits:
        candidate_traits_sorted = sorted(candidate_traits, key=lambda x: (x[1], x[2]), reverse=True)
        primary_trait_id = candidate_traits_sorted[0][0]

    seen_traits = set()
    core_trait_ids: List[str] = []
    for t in sorted(non_unique_traits, key=lambda x: (x[2] >= 0.30 * group_count, x[1], x[2]), reverse=True):
        tid = t[0]
        if tid not in seen_traits:
            seen_traits.add(tid)
            core_trait_ids.append(tid)
        if len(core_trait_ids) >= 4:
            break

    def tr_unit_tc(uid: str) -> str:
        return units_tc.get(uid) or units_en.get(uid) or clean_internal_id(uid)

    def tr_unit_en(uid: str) -> str:
        return units_en.get(uid) or clean_internal_id(uid)

    def tr_trait_tc(tid: str) -> str:
        return traits_tc.get(tid) or traits_en.get(tid) or clean_internal_id(tid)

    def tr_trait_en(tid: str) -> str:
        return traits_en.get(tid) or clean_internal_id(tid)

    carry_names_tc = [tr_unit_tc(cid) for cid in carry_ids]
    carry_names_en = [tr_unit_en(cid) for cid in carry_ids]
    primary_trait_tc = tr_trait_tc(primary_trait_id) if primary_trait_id else ""
    primary_trait_en = tr_trait_en(primary_trait_id) if primary_trait_id else ""

    comp_name_tc = f"{primary_trait_tc} {' & '.join(carry_names_tc)}".strip()
    comp_name_en = f"{primary_trait_en} {' & '.join(carry_names_en)}".strip()

    stable_parts = [primary_trait_id] + carry_ids
    comp_id = "__".join([p.lower() for p in stable_parts if p]) or f"comp_{abs(hash(comp_name_en))}"

    return {
        "comp_id": comp_id,
        "carry_unit_ids": carry_ids,
        "core_unit_ids": core_unit_ids,
        "comp_name_derived": comp_name_tc,
        "comp_name_en": comp_name_en,
        "core_champions": [tr_unit_tc(uid) for uid in core_unit_ids],
        "core_champions_en": [tr_unit_en(uid) for uid in core_unit_ids],
        "core_traits": [tr_trait_tc(tid) for tid in core_trait_ids],
        "core_traits_en": [tr_trait_en(tid) for tid in core_trait_ids],
    }


def extract_comp_unit_items(
    full_obj: Dict[str, Any],
    carry_unit_ids: List[str],
    units_tc: Dict[str, str],
    units_en: Dict[str, str],
    items_tc: Dict[str, str],
    items_en: Dict[str, str],
) -> List[Dict[str, Any]]:
    """
    從陣容群組 `full_obj` 提取各英雄的出裝表現 (`unitItems`) 與裝備名次增減值 (`itemDeltas`)。
    讓玩家在打這套陣容時，點擊陣容即可秒查主 C / 副 C / 主坦的：
    - 核心三神裝 (BiS)
    - 消化散件平替裝
    - 必拿奧恩神器 / 避雷陷阱裝
    """
    delta_lookup: Dict[Tuple[str, str], float] = {}
    for entry in full_obj.get("itemDeltas") or []:
        if isinstance(entry, list) and len(entry) >= 3:
            delta_lookup[(str(entry[0]), str(entry[1]))] = float(entry[2])

    comp_avg_place = float(full_obj.get("place") or 4.5)
    parsed_items: List[Dict[str, Any]] = []
    seen_pairs = set()

    for ui in full_obj.get("unitItems") or []:
        if not isinstance(ui, dict):
            continue
        uid = str(ui.get("unitId") or "")
        iid = str(ui.get("itemId") or "")
        cnt = int(ui.get("count") or 0)
        if not uid or not iid or cnt <= 0:
            continue
        seen_pairs.add((uid, iid))

        place = float(ui.get("place") or comp_avg_place)
        top4_cnt = int(ui.get("top4") or 0)
        won_cnt = int(ui.get("won") or 0)
        # 若 itemDeltas 有官方精確組內差值則優先採用，否則以 (裝備名次 - 陣容平均名次) 計算
        delta = delta_lookup.get((uid, iid), place - comp_avg_place)

        u_tc = units_tc.get(uid) or units_en.get(uid) or clean_internal_id(uid)
        u_en = units_en.get(uid) or clean_internal_id(uid)
        i_tc = items_tc.get(iid) or items_en.get(iid) or clean_internal_id(iid)
        i_en = items_en.get(iid) or clean_internal_id(iid)
        cat = classify_item_category(iid, i_tc, i_en)

        parsed_items.append(
            {
                "unit_id": uid,
                "unit_name": u_tc,
                "unit_name_en": u_en,
                "unit_icon": get_unit_icon_url(uid),
                "is_carry": uid in carry_unit_ids,
                "item_id": iid,
                "item_name": i_tc,
                "item_name_en": i_en,
                "item_category": cat,
                "item_icon": get_item_icon_url(iid),
                "play_count": cnt,
                "avg_place": round(place, 4),
                "top4_rate": round((top4_cnt / cnt) * 100.0, 2),
                "win_rate": round((won_cnt / cnt) * 100.0, 2),
                "item_delta": round(delta, 4),
            }
        )

    # 補充只出現在 itemDeltas（例如高強度低出場神器或避雷陷阱裝）但未列入前段熱門 unitItems 的紀錄
    for (uid, iid), delta in delta_lookup.items():
        if (uid, iid) in seen_pairs:
            continue
        u_tc = units_tc.get(uid) or units_en.get(uid) or clean_internal_id(uid)
        u_en = units_en.get(uid) or clean_internal_id(uid)
        i_tc = items_tc.get(iid) or items_en.get(iid) or clean_internal_id(iid)
        i_en = items_en.get(iid) or clean_internal_id(iid)
        cat = classify_item_category(iid, i_tc, i_en)
        est_place = max(1.0, min(8.0, comp_avg_place + delta))
        parsed_items.append(
            {
                "unit_id": uid,
                "unit_name": u_tc,
                "unit_name_en": u_en,
                "unit_icon": get_unit_icon_url(uid),
                "is_carry": uid in carry_unit_ids,
                "item_id": iid,
                "item_name": i_tc,
                "item_name_en": i_en,
                "item_category": cat,
                "item_icon": get_item_icon_url(iid),
                "play_count": 0,  # 標示為僅提供官方 Delta 參考
                "avg_place": round(est_place, 4),
                "top4_rate": 0.0,
                "win_rate": 0.0,
                "item_delta": round(delta, 4),
            }
        )

    return parsed_items


def extract_global_items(
    general_data: Dict[str, Any],
    units_tc: Dict[str, str],
    units_en: Dict[str, str],
    items_tc: Dict[str, str],
    items_en: Dict[str, str],
    patch: str,
    snapshot_date: str,
) -> List[Dict[str, Any]]:
    """
    解析全服裝備總表 (`d3.tft.tools/stats2/general/...` 內的 `items` 清單)，
    包含每件成裝、神器、光明裝與轉職紋章的全服勝率及最佳適配英雄 (`top_users`)。
    """
    raw_items = general_data.get("items") or []
    total_entries = max(int(general_data.get("totalEntries") or 1), 1)
    results: List[Dict[str, Any]] = []

    for it in raw_items:
        if not isinstance(it, dict):
            continue
        iid = str(it.get("itemId") or "")
        cnt = int(it.get("count") or 0)
        if not iid or cnt <= 0:
            continue

        i_tc = items_tc.get(iid) or items_en.get(iid) or clean_internal_id(iid)
        i_en = items_en.get(iid) or clean_internal_id(iid)
        cat = classify_item_category(iid, i_tc, i_en)
        if cat == "component":
            continue

        top_users_formatted = []
        for tu in (it.get("topUsers") or [])[:6]:
            if isinstance(tu, list) and len(tu) >= 2:
                uid = str(tu[0])
                udelta = float(tu[1])
                top_users_formatted.append(
                    {
                        "unit_id": uid,
                        "unit_name": units_tc.get(uid) or units_en.get(uid) or clean_internal_id(uid),
                        "unit_name_en": units_en.get(uid) or clean_internal_id(uid),
                        "unit_icon": get_unit_icon_url(uid),
                        "delta": round(udelta, 3),
                    }
                )

        results.append(
            {
                "item_id": iid,
                "item_name": i_tc,
                "item_name_en": i_en,
                "item_category": cat,
                "item_icon": get_item_icon_url(iid),
                "play_count": cnt,
                "pick_rate": round((cnt * 8.0) / total_entries, 4),
                "avg_place": round(float(it.get("place") or 4.5), 4),
                "top4_rate": round(float(it.get("top4") or 50.0), 2),
                "win_rate": round(float(it.get("won") or 12.5), 2),
                "top_users": top_users_formatted,
                "patch": patch,
                "snapshot_date": snapshot_date,
            }
        )

    return results


def extract_dom_cards(page: Page) -> Tuple[str, List[Dict[str, Any]]]:
    """展開頁面上所有陣容卡片並解析 DOM 標題與玩法標籤。"""
    toggle_keywords = [
        "Show low play rate compositions",
        "Expand all subcomps",
        "低出場率",
        "低選取率",
        "子陣容",
    ]
    for kw in toggle_keywords:
        try:
            loc = page.get_by_text(kw, exact=False)
            if loc.count() > 0:
                loc.first.click(timeout=2000)
                page.wait_for_timeout(700)
        except Exception:
            pass

    try:
        page.evaluate(
            """() => {
                const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
                for (const cb of checkboxes) {
                    if (!cb.checked) cb.click();
                }
            }"""
        )
        page.wait_for_timeout(1000)
    except Exception:
        pass

    result = page.evaluate(
        """() => {
            const bodyLines = (document.body.innerText || '').split('\\n').map(s => s.trim()).filter(Boolean);
            let patch = '';
            for (const line of bodyLines.slice(0, 50)) {
                if (/^\\d{2}\\.\\d+[a-z]?$/i.test(line)) {
                    patch = line;
                    break;
                }
            }

            const cards = Array.from(document.querySelectorAll('.tc-summary-wrap'));
            const parsed = cards.map(card => {
                const titleEl = card.querySelector('.font-montserrat.font-semibold');
                const title = titleEl ? titleEl.innerText.trim() : '';
                const lines = (card.innerText || '').split('\\n').map(s => s.trim()).filter(Boolean);

                const imgs = Array.from(card.querySelectorAll('img'));
                const traits = [];
                const champions = [];
                for (const img of imgs) {
                    const src = img.src || '';
                    const alt = (img.alt || '').trim();
                    if (!alt) continue;
                    if (src.includes('trait-icons')) {
                        const cleanTrait = alt.replace(/\\s+\\d+$/, '').trim();
                        if (cleanTrait && !traits.includes(cleanTrait)) traits.push(cleanTrait);
                    } else if (src.includes('/face/')) {
                        if (!champions.includes(alt)) champions.push(alt);
                    }
                }

                const nums = [];
                for (const line of lines) {
                    if (/^[+-]?(\\d+\\.?\\d*|\\.\\d+)%?$/.test(line)) {
                        nums.push(line);
                    }
                }

                const tags = lines.filter(l =>
                    l.includes('Reroll') || l.includes('Level') || l.includes('Fast') ||
                    l.includes('賭') || l.includes('等') || l.includes('標準')
                );

                return {
                    title,
                    lines,
                    nums,
                    traits,
                    champions,
                    playstyle_tag: tags[0] || ''
                };
            });

            return { patch, cards: parsed };
        }"""
    )
    return result.get("patch", ""), result.get("cards", [])


def build_records_from_api_and_dom(
    all_groups: List[Dict[str, Any]],
    total_boards: int,
    dom_cards: List[Dict[str, Any]],
    units_tc: Dict[str, str],
    traits_tc: Dict[str, str],
    items_tc: Dict[str, str],
    units_en: Dict[str, str],
    traits_en: Dict[str, str],
    items_en: Dict[str, str],
    patch: str,
    snapshot_date: str,
) -> List[Dict[str, Any]]:
    """將 API 陣容數據、無轉職裸陣數據、英雄出裝明細與 DOM 繁中標題整合為標準結構。"""
    dom_lookup: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    for card in dom_cards:
        nums = card.get("nums") or []
        if len(nums) >= 4:
            try:
                p_str = f"{float(nums[1].replace('%', '')):.2f}"
                t_str = f"{float(nums[2].replace('%', '')):.1f}"
                w_str = f"{float(nums[3].replace('%', '')):.1f}"
                dom_lookup[(p_str, t_str, w_str)] = card
            except ValueError:
                continue

    records: List[Dict[str, Any]] = []
    seen_comp_ids: Dict[str, int] = {}

    for grp in all_groups:
        full_obj = grp.get("full") if isinstance(grp, dict) else None
        if not full_obj or not full_obj.get("count"):
            continue

        play_count = int(full_obj["count"])
        avg_place = float(full_obj["place"])
        top4_count = int(full_obj.get("top4", 0))
        win_count = int(full_obj.get("win", 0))

        top4_pct = (top4_count / play_count) * 100.0
        win_pct = (win_count / play_count) * 100.0
        pick_rate = (play_count * 8.0 / total_boards) if total_boards > 0 else 0.0

        identity = derive_group_identity(full_obj, units_tc, traits_tc, units_en, traits_en)
        comp_id = identity["comp_id"]

        if comp_id in seen_comp_ids:
            seen_comp_ids[comp_id] += 1
            comp_id = f"{comp_id}_v{seen_comp_ids[comp_id]}"
        else:
            seen_comp_ids[comp_id] = 1

        fp = (f"{avg_place:.2f}", f"{top4_pct:.1f}", f"{win_pct:.1f}")
        matched_dom = dom_lookup.get(fp)
        comp_name = (
            matched_dom["title"]
            if (matched_dom and matched_dom.get("title"))
            else identity["comp_name_derived"]
        )
        playstyle_tag = matched_dom.get("playstyle_tag", "") if matched_dom else ""

        # 提取無轉職裸陣 vs 單轉職紋章統計（消除轉職紋章造成的名次虛高混淆變數）
        count_no_spat = int(full_obj.get("countNoSpat") or 0)
        place_no_spat = float(full_obj["placeNoSpat"]) if full_obj.get("placeNoSpat") is not None else None
        count_single_spat = int(full_obj.get("countSingleSpat") or 0)
        place_single_spat = (
            float(full_obj["placeSingleSpat"]) if full_obj.get("placeSingleSpat") is not None else None
        )

        # 提取 1–8 名完整對局分布 [第1名場數, 第2名場數, ..., 第8名場數]，供計算波動標準差與分布直方圖
        raw_dist = full_obj.get("placementDistribution")
        placement_dist = (
            [int(x) for x in raw_dist[:8]]
            if isinstance(raw_dist, list) and len(raw_dist) >= 8
            else []
        )

        # 提取該陣容內各英雄出裝明細
        unit_items = extract_comp_unit_items(
            full_obj=full_obj,
            carry_unit_ids=identity["carry_unit_ids"],
            units_tc=units_tc,
            units_en=units_en,
            items_tc=items_tc,
            items_en=items_en,
        )

        records.append(
            {
                "comp_id": comp_id,
                "comp_name": comp_name,
                "comp_name_en": identity["comp_name_en"],
                "core_champions": identity["core_champions"],
                "core_champions_en": identity["core_champions_en"],
                "core_traits": identity["core_traits"],
                "core_traits_en": identity["core_traits_en"],
                "avg_place": round(avg_place, 4),
                "top4_rate": f"{top4_pct:.2f}%",
                "win_rate": f"{win_pct:.2f}%",
                "play_count": play_count,
                "pick_rate": round(pick_rate, 4),
                "count_no_spat": count_no_spat,
                "place_no_spat": round(place_no_spat, 4) if place_no_spat is not None else None,
                "count_single_spat": count_single_spat,
                "place_single_spat": round(place_single_spat, 4) if place_single_spat is not None else None,
                "placement_dist": placement_dist,
                "unit_items": unit_items,
                "playstyle_tag": playstyle_tag,
                "team_planner_code": full_obj.get("code", ""),
                "patch": patch or "unknown",
                "snapshot_date": snapshot_date,
                "data_source": "tactics.tools_api+dom",
            }
        )

    return records


def build_records_from_dom_only(
    dom_cards: List[Dict[str, Any]],
    total_boards_est: int,
    patch: str,
    snapshot_date: str,
) -> List[Dict[str, Any]]:
    """DOM 後備解析器（當 API 未攔截到時使用）。"""
    records: List[Dict[str, Any]] = []
    lobbies_est = max(total_boards_est // 8, 20000)

    for idx, card in enumerate(dom_cards):
        nums = card.get("nums") or []
        title = card.get("title") or f"未知陣容 #{idx + 1}"
        if len(nums) < 4:
            continue
        try:
            pick_rate = float(nums[0].replace("%", ""))
            avg_place = float(nums[1].replace("%", ""))
            top4_pct = float(nums[2].replace("%", ""))
            win_pct = float(nums[3].replace("%", ""))
        except ValueError:
            continue

        est_play_count = max(int(round(pick_rate * lobbies_est)), 1)
        slug = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fff]+", "_", title).strip("_").lower()

        records.append(
            {
                "comp_id": f"dom_{slug}_{idx}",
                "comp_name": title,
                "comp_name_en": title,
                "core_champions": card.get("champions", []),
                "core_champions_en": card.get("champions", []),
                "core_traits": card.get("traits", []),
                "core_traits_en": card.get("traits", []),
                "avg_place": avg_place,
                "top4_rate": f"{top4_pct:.2f}%",
                "win_rate": f"{win_pct:.2f}%",
                "play_count": est_play_count,
                "pick_rate": pick_rate,
                "count_no_spat": 0,
                "place_no_spat": None,
                "count_single_spat": 0,
                "place_single_spat": None,
                "unit_items": [],
                "playstyle_tag": card.get("playstyle_tag", ""),
                "team_planner_code": "",
                "patch": patch or "unknown",
                "snapshot_date": snapshot_date,
                "data_source": "tactics.tools_dom_fallback",
            }
        )
    return records


def fetch_tactics_data(headless: bool = True, snapshot_date: Optional[str] = None) -> Path:
    """執行完整抓取流程（陣容 + 陣容內英雄出裝 + 全服裝備總表 + 雙語字典）。"""
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    today_str = snapshot_date or dt.date.today().isoformat()

    captured_team_api: Dict[str, Any] = {}
    captured_general_stats: Dict[str, Any] = {}
    i18n_scripts: Dict[str, str] = {}

    has_patreon_state = STORAGE_STATE_PATH.exists()
    print(
        f"[TFT Meta Lab] 啟動 Playwright 瀏覽器 (headless={headless}, "
        f"Patreon 已保存登入態={'是' if has_patreon_state else '否'})..."
    )

    with sync_playwright() as p:
        browser, channel_used = launch_chromium(p, headless=headless)
        print(f"[TFT Meta Lab] 已使用瀏覽器核心：{channel_used}")

        ctx_kwargs: Dict[str, Any] = {
            "viewport": {"width": 1440, "height": 960},
            "locale": "zh-TW",
        }
        if has_patreon_state:
            ctx_kwargs["storage_state"] = str(STORAGE_STATE_PATH)

        context = browser.new_context(**ctx_kwargs)
        page = context.new_page()

        def handle_response(resp):
            url = resp.url
            try:
                if "api.tft.tools/team-compositions/" in url and resp.status == 200:
                    captured_team_api["url"] = url
                    captured_team_api["data"] = json.loads(resp.text())
                elif "tft.tools/stats2/general/" in url and resp.status == 200:
                    captured_general_stats["url"] = url
                    captured_general_stats["data"] = json.loads(resp.text())
                elif re.search(r"ap\.tft\.tools/static/s\d+/(tc|en)\.js", url) and resp.status == 200:
                    i18n_scripts[url] = resp.text()
            except Exception:
                pass

        page.on("response", handle_response)

        print(f"[TFT Meta Lab] 正在前往 {TARGET_URL_TC} ...")
        resp = page.goto(TARGET_URL_TC, wait_until="domcontentloaded", timeout=40000)
        http_status = resp.status if resp else None
        title = page.title()
        html_head = page.content()[:8000]

        if detect_antibot_challenge(title, html_head):
            if headless:
                browser.close()
                raise RuntimeError(
                    "偵測到目標網站啟用 Cloudflare / 真人驗證保護，無頭模式已自動停止。\n"
                    "👉 請改用 `python scripts/fetch_data.py --headed` 手動完成驗證，或使用 `scripts/import_local.py`。"
                )
            else:
                print("\n⚠️  偵測到瀏覽器需要真人驗證！請在視窗內手動完成驗證，")
                input("看到陣容列表後，請按 [Enter] 鍵繼續自動擷取...")

        page.wait_for_timeout(6000)

        # 載入同賽季英文 i18n 字典，支援中英雙語查詢
        set_tc_urls = sorted([u for u in i18n_scripts if u.endswith("/tc.js")])
        if set_tc_urls:
            # 取最高賽季代號（例如 s19/tc.js）
            latest_tc_url = sorted(
                set_tc_urls,
                key=lambda u: int(re.search(r"/s(\d+)/", u).group(1)) if re.search(r"/s(\d+)/", u) else 0,
            )[-1]
            en_url = latest_tc_url.replace("/tc.js", "/en.js")
            if en_url not in i18n_scripts:
                try:
                    en_resp = context.request.get(en_url, timeout=10000)
                    if en_resp.ok:
                        i18n_scripts[en_url] = en_resp.text()
                except Exception:
                    pass

        next_data_raw = page.evaluate(
            """() => {
                const el = document.getElementById('__NEXT_DATA__');
                return el ? el.textContent : null;
            }"""
        )

        patch_str, dom_cards = extract_dom_cards(page)
        browser.close()

    # 解析雙語字典：先合併所有賽季，再根據實際抓取到的當前賽季英雄 ID（如 DA_Jax19）精準鎖定當季專屬字典，
    # 避免懷舊賽季代號（如 s101、s151）數字較大而誤覆蓋當前賽季 (s19)！
    units_tc, traits_tc, items_tc, augments_tc = {}, {}, {}, {}
    units_en, traits_en, items_en, augments_en = {}, {}, {}, {}

    parsed_tc_sets: List[Tuple[str, Dict[str, str], Dict[str, str], Dict[str, str]]] = []
    for url, js_body in i18n_scripts.items():
        u_map, t_map, i_map, a_map = parse_i18n_js(js_body)
        if url.endswith("/tc.js"):
            units_tc.update(u_map)
            traits_tc.update(t_map)
            items_tc.update(i_map)
            augments_tc.update(a_map)
            if u_map:
                parsed_tc_sets.append((url, u_map, t_map, i_map))
        elif url.endswith("/en.js"):
            units_en.update(u_map)
            traits_en.update(t_map)
            items_en.update(i_map)
            augments_en.update(a_map)

    # 解析 __NEXT_DATA__ 的 patch_id 與預載群組
    all_groups: List[Dict[str, Any]] = []
    total_boards = 0
    patch_id: Optional[int] = None
    init_groups: List[Dict[str, Any]] = []

    if next_data_raw:
        try:
            nd_obj = json.loads(next_data_raw)
            page_props = nd_obj.get("props", {}).get("pageProps", {})
            raw_pid = page_props.get("aperture", {}).get("patch", {}).get("_0")
            if raw_pid is not None:
                patch_id = int(raw_pid)
            init_data = page_props.get("initialData") or {}
            total_boards = int(init_data.get("count") or 0)
            init_groups = init_data.get("groups") or []
        except Exception as exc:
            print(f"[TFT Meta Lab] 警告：解析 __NEXT_DATA__ 時發生例外：{exc}")

    if "data" in captured_team_api:
        api_obj = captured_team_api["data"]
        all_groups = api_obj.get("groups") or []
        if api_obj.get("count"):
            total_boards = int(api_obj["count"])
    elif init_groups:
        all_groups = init_groups

    # 依據實際陣容內出現的英雄 ID，選出命中率最高的當季字典 (例如 s19/tc.js)
    active_unit_sample = set()
    for g in all_groups[:10]:
        f = g.get("full") if isinstance(g, dict) else None
        if f:
            for c in (f.get("carryUnits") or [])[:3]:
                if isinstance(c, list) and c:
                    active_unit_sample.add(str(c[0]))

    current_set_units_tc: Dict[str, str] = {}
    current_set_traits_tc: Dict[str, str] = {}
    current_set_items_tc: Dict[str, str] = {}
    best_overlap = -1
    for _url, u_map, t_map, i_map in parsed_tc_sets:
        overlap = len(active_unit_sample.intersection(u_map.keys()))
        if overlap > best_overlap:
            best_overlap = overlap
            current_set_units_tc = u_map
            current_set_traits_tc = t_map
            current_set_items_tc = i_map
            # 同時確保當季翻譯在合併字典中具最高優先權
            units_tc.update(u_map)
            traits_tc.update(t_map)
            items_tc.update(i_map)

    # 若 URL 內含 patch_id（例如 api.tft.tools/team-compositions/1/16243），可作為後備提取
    if patch_id is None and captured_team_api.get("url"):
        m_pid = re.search(r"/team-compositions/\d+/(\d+)", captured_team_api["url"])
        if m_pid:
            patch_id = int(m_pid.group(1))

    if units_tc or units_en:
        # 保留既有快取中的 unit_costs 與 unit_traits，避免重新抓取時遺失英雄費用欄位
        prev_unit_costs: Dict[str, int] = {}
        prev_unit_traits: Dict[str, List[str]] = {}
        if I18N_CACHE_PATH.exists():
            try:
                old_cache = json.loads(I18N_CACHE_PATH.read_text(encoding="utf-8"))
                prev_unit_costs = old_cache.get("unit_costs") or {}
                prev_unit_traits = old_cache.get("unit_traits") or {}
            except Exception:
                pass

        i18n_payload = {
            "updated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "patch_id": patch_id,
            "patch": patch_str or "unknown",
            "current_set_units_tc": current_set_units_tc,
            "current_set_traits_tc": current_set_traits_tc,
            "current_set_items_tc": current_set_items_tc,
            "unit_costs": prev_unit_costs,
            "unit_traits": prev_unit_traits,
            "units_tc": units_tc,
            "traits_tc": traits_tc,
            "items_tc": items_tc,
            "augments_tc": augments_tc,
            "units_en": units_en,
            "traits_en": traits_en,
            "items_en": items_en,
            "augments_en": augments_en,
        }
        I18N_CACHE_PATH.write_text(json.dumps(i18n_payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(
            f"[TFT Meta Lab] 已更新雙語字典快取：{I18N_CACHE_PATH.name} "
            f"（當季英雄 {len(current_set_units_tc)}、羈絆 {len(current_set_traits_tc)}、裝備 {len(current_set_items_tc)}）"
        )

    if not patch_str and patch_id:
        patch_str = str(patch_id)

    if all_groups:
        records = build_records_from_api_and_dom(
            all_groups=all_groups,
            total_boards=total_boards,
            dom_cards=dom_cards,
            units_tc=units_tc,
            traits_tc=traits_tc,
            items_tc=items_tc,
            units_en=units_en,
            traits_en=traits_en,
            items_en=items_en,
            patch=patch_str,
            snapshot_date=today_str,
        )
        mode_used = "API + __NEXT_DATA__ + DOM 雙軌整合（含裝備明細）"
    elif dom_cards:
        total_entries = int(captured_general_stats.get("data", {}).get("totalEntries", 160000))
        records = build_records_from_dom_only(
            dom_cards=dom_cards,
            total_boards_est=total_entries,
            patch=patch_str,
            snapshot_date=today_str,
        )
        mode_used = "DOM 表格渲染後備解析 (Fallback)"
    else:
        raise RuntimeError(
            f"未能從頁面擷取任何陣容數據 (HTTP {http_status})。請嘗試 `--headed` 或 `scripts/import_local.py`。"
        )

    # 解析全服裝備總表 (成裝 / 神器 / 光明裝 / 轉職紋章)
    global_items: List[Dict[str, Any]] = []
    if "data" in captured_general_stats:
        global_items = extract_global_items(
            general_data=captured_general_stats["data"],
            units_tc=units_tc,
            units_en=units_en,
            items_tc=items_tc,
            items_en=items_en,
            patch=patch_str or "unknown",
            snapshot_date=today_str,
        )

    snapshot_payload = {
        "meta": {
            "project": "TFT Meta Lab",
            "is_mock": False,
            "source_url": TARGET_URL_TC,
            "api_endpoint": captured_team_api.get("url", ""),
            "general_stats_endpoint": captured_general_stats.get("url", ""),
            "fetch_mode": mode_used,
            "patch": patch_str or "unknown",
            "patch_id": patch_id,
            "total_boards_analyzed": total_boards,
            "snapshot_date": today_str,
            "fetched_at": dt.datetime.now().isoformat(timespec="seconds"),
            "composition_count": len(records),
            "global_item_count": len(global_items),
        },
        "compositions": records,
        "global_items": global_items,
    }

    out_path = RAW_DIR / f"tactics_snapshot_{today_str}.json"
    out_path.write_text(json.dumps(snapshot_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[TFT Meta Lab] ✅ 抓取成功！擷取模式：{mode_used}")
    print(
        f"[TFT Meta Lab] 📊 版本：{patch_str} (ID={patch_id}) | "
        f"陣容：{len(records)} 組 | 全服裝備：{len(global_items)} 件 | 日期：{today_str}"
    )
    print(f"[TFT Meta Lab] 💾 原始數據已儲存至：{out_path}")
    return out_path


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — tactics.tools 陣容與裝備數據擷取工具")
    parser.add_argument(
        "--headed",
        action="store_true",
        help="開啟實體瀏覽器視窗（headless=False），方便手動通過真人驗證",
    )
    parser.add_argument(
        "--login",
        action="store_true",
        help="開啟實體瀏覽器前往 tactics.tools Patreon 頁面完成登入並保存本地授權 Session",
    )
    parser.add_argument(
        "--date",
        type=str,
        default=None,
        help="指定快照日期 (格式 YYYY-MM-DD)，預設為執行當日",
    )
    args = parser.parse_args()

    if args.login:
        from patreon_auth import interactive_patreon_login

        interactive_patreon_login()
        return

    try:
        fetch_tactics_data(headless=not args.headed, snapshot_date=args.date)
    except Exception as err:
        print(f"\n[TFT Meta Lab] ❌ 擷取失敗：{err}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
