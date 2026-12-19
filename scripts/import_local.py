#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 階段一（後備機制）：本地 Chrome DevTools JSON 匯入解析工具
=========================================================================
支援將從 Chrome DevTools 複製的 `api.tft.tools/team-compositions/...` 或
`d3.tft.tools/stats2/general/...` JSON 檔案放入 `data/raw/` 進行離線解析（含英雄出裝明細與全服裝備）。
"""

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from fetch_data import (
    I18N_CACHE_PATH,
    RAW_DIR,
    derive_group_identity,
    extract_comp_unit_items,
    extract_global_items,
    parse_i18n_js,
)


def load_local_i18n_dictionary() -> Tuple[
    Dict[str, str],
    Dict[str, str],
    Dict[str, str],
    Dict[str, str],
    Dict[str, str],
    Dict[str, str],
]:
    """載入本地英雄、羈絆與裝備中英雙語快取字典。"""
    units_tc: Dict[str, str] = {}
    traits_tc: Dict[str, str] = {}
    items_tc: Dict[str, str] = {}
    units_en: Dict[str, str] = {}
    traits_en: Dict[str, str] = {}
    items_en: Dict[str, str] = {}

    if I18N_CACHE_PATH.exists():
        try:
            cached = json.loads(I18N_CACHE_PATH.read_text(encoding="utf-8"))
            units_tc.update(cached.get("units_tc") or {})
            traits_tc.update(cached.get("traits_tc") or {})
            items_tc.update(cached.get("items_tc") or {})
            units_en.update(cached.get("units_en") or {})
            traits_en.update(cached.get("traits_en") or {})
            items_en.update(cached.get("items_en") or {})
        except Exception as exc:
            print(f"[import_local] 警告：讀取字典快取失敗 ({exc})。")

    for js_file in RAW_DIR.glob("*.js"):
        try:
            u_map, t_map, i_map, _ = parse_i18n_js(js_file.read_text(encoding="utf-8"))
            if any(tag in js_file.stem.lower() for tag in ("tc", "tw", "zh")):
                units_tc.update(u_map)
                traits_tc.update(t_map)
                items_tc.update(i_map)
            else:
                units_en.update(u_map)
                traits_en.update(t_map)
                items_en.update(i_map)
        except Exception:
            continue

    return units_tc, traits_tc, items_tc, units_en, traits_en, items_en


def infer_snapshot_date(file_path: Path, explicit_date: Optional[str] = None) -> str:
    if explicit_date:
        return explicit_date
    m = re.search(r"(\d{4}-\d{2}-\d{2})", file_path.name)
    if m:
        return m.group(1)
    return dt.date.fromtimestamp(file_path.stat().st_mtime).isoformat()


def parse_devtools_json(
    raw_obj: Any,
    source_file: Path,
    snapshot_date: str,
    units_tc: Dict[str, str],
    traits_tc: Dict[str, str],
    items_tc: Dict[str, str],
    units_en: Dict[str, str],
    traits_en: Dict[str, str],
    items_en: Dict[str, str] = None,
) -> Dict[str, Any]:
    """支援解析 team-compositions API、stats2/general 裝備 API、__NEXT_DATA__ 或陣容陣列。"""
    items_en = items_en or {}

    if isinstance(raw_obj, dict) and raw_obj.get("meta", {}).get("is_mock") is True:
        raise ValueError(f"檔案 {source_file.name} 標記為範例數據 (Mock Data)，嚴禁匯入正式數據管線！")

    if isinstance(raw_obj, dict) and isinstance(raw_obj.get("compositions"), list) and "meta" in raw_obj:
        return raw_obj

    # 若為 d3.tft.tools/stats2/general 全服裝備與英雄統計 JSON
    if isinstance(raw_obj, dict) and "totalEntries" in raw_obj and isinstance(raw_obj.get("items"), list):
        g_items = extract_global_items(
            general_data=raw_obj,
            units_tc=units_tc,
            units_en=units_en,
            items_tc=items_tc,
            items_en=items_en,
            patch="local_import",
            snapshot_date=snapshot_date,
        )
        return {
            "meta": {
                "project": "TFT Meta Lab",
                "is_mock": False,
                "source_url": f"local://{source_file.name}",
                "fetch_mode": "Chrome DevTools 本地全服裝備 JSON 匯入",
                "patch": "local_import",
                "total_boards_analyzed": int(raw_obj.get("totalEntries") or 0),
                "snapshot_date": snapshot_date,
                "fetched_at": dt.datetime.now().isoformat(timespec="seconds"),
                "composition_count": 0,
                "global_item_count": len(g_items),
            },
            "compositions": [],
            "global_items": g_items,
        }

    groups: List[Dict[str, Any]] = []
    total_boards = 0
    patch_str = "imported"

    if isinstance(raw_obj, dict) and isinstance(raw_obj.get("groups"), list):
        groups = raw_obj["groups"]
        total_boards = int(raw_obj.get("count") or 0)
    elif isinstance(raw_obj, dict) and "props" in raw_obj:
        pp = raw_obj.get("props", {}).get("pageProps", {})
        patch_num = pp.get("aperture", {}).get("patch", {}).get("_0")
        if patch_num:
            patch_str = str(patch_num)
        init_data = pp.get("initialData") or {}
        groups = init_data.get("groups") or []
        total_boards = int(init_data.get("count") or 0)
    elif isinstance(raw_obj, list):
        standardized: List[Dict[str, Any]] = []
        for idx, item in enumerate(raw_obj):
            if not isinstance(item, dict):
                continue
            name = str(item.get("comp_name") or item.get("name") or item.get("title") or f"匯入陣容 #{idx + 1}")
            slug = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fff]+", "_", name).strip("_").lower()
            standardized.append(
                {
                    "comp_id": str(item.get("comp_id") or f"local_{slug}_{idx}"),
                    "comp_name": name,
                    "comp_name_en": str(item.get("comp_name_en") or name),
                    "core_champions": item.get("core_champions") or item.get("units") or [],
                    "core_champions_en": item.get("core_champions_en") or item.get("units") or [],
                    "core_traits": item.get("core_traits") or item.get("traits") or [],
                    "core_traits_en": item.get("core_traits_en") or item.get("traits") or [],
                    "avg_place": item.get("avg_place") or item.get("place"),
                    "top4_rate": item.get("top4_rate") or item.get("top4"),
                    "win_rate": item.get("win_rate") or item.get("win"),
                    "play_count": item.get("play_count") or item.get("count") or 0,
                    "pick_rate": item.get("pick_rate") or item.get("play_rate") or 0.0,
                    "unit_items": item.get("unit_items") or [],
                    "playstyle_tag": str(item.get("playstyle_tag") or ""),
                    "team_planner_code": str(item.get("team_planner_code") or item.get("code") or ""),
                    "patch": str(item.get("patch") or "local_import"),
                    "snapshot_date": str(item.get("snapshot_date") or snapshot_date),
                    "data_source": f"local_json:{source_file.name}",
                }
            )
        return {
            "meta": {
                "project": "TFT Meta Lab",
                "is_mock": False,
                "source_url": f"local://{source_file.name}",
                "fetch_mode": "Chrome DevTools 本地 JSON 匯入 (陣列格式)",
                "patch": "local_import",
                "total_boards_analyzed": 0,
                "snapshot_date": snapshot_date,
                "fetched_at": dt.datetime.now().isoformat(timespec="seconds"),
                "composition_count": len(standardized),
                "global_item_count": 0,
            },
            "compositions": standardized,
            "global_items": [],
        }
    else:
        raise ValueError(
            f"無法識別 {source_file.name} 的 JSON 結構。請確認複製的是 `api.tft.tools/team-compositions/...` 或 `stats2/general/...`。"
        )

    if total_boards <= 0:
        total_boards = max(sum(int((g.get("full") or {}).get("count", 0)) for g in groups) * 2, 1)

    records: List[Dict[str, Any]] = []
    seen_ids: Dict[str, int] = {}

    for grp in groups:
        full_obj = grp.get("full") if isinstance(grp, dict) else None
        if not full_obj or not full_obj.get("count"):
            continue

        play_count = int(full_obj["count"])
        avg_place = float(full_obj["place"])
        top4_pct = (int(full_obj.get("top4", 0)) / play_count) * 100.0
        win_pct = (int(full_obj.get("win", 0)) / play_count) * 100.0
        pick_rate = (play_count * 8.0) / total_boards

        identity = derive_group_identity(full_obj, units_tc, traits_tc, units_en, traits_en)
        comp_id = identity["comp_id"]
        if comp_id in seen_ids:
            seen_ids[comp_id] += 1
            comp_id = f"{comp_id}_v{seen_ids[comp_id]}"
        else:
            seen_ids[comp_id] = 1

        unit_items = extract_comp_unit_items(
            full_obj=full_obj,
            carry_unit_ids=identity["carry_unit_ids"],
            units_tc=units_tc,
            units_en=units_en,
            items_tc=items_tc,
            items_en=items_en,
        )

        raw_dist = full_obj.get("placementDistribution")
        placement_dist = (
            [int(x) for x in raw_dist[:8]]
            if isinstance(raw_dist, list) and len(raw_dist) >= 8
            else []
        )

        records.append(
            {
                "comp_id": comp_id,
                "comp_name": identity["comp_name_derived"],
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
                "count_no_spat": int(full_obj.get("countNoSpat") or 0),
                "place_no_spat": float(full_obj["placeNoSpat"]) if full_obj.get("placeNoSpat") is not None else None,
                "count_single_spat": int(full_obj.get("countSingleSpat") or 0),
                "place_single_spat": float(full_obj["placeSingleSpat"]) if full_obj.get("placeSingleSpat") is not None else None,
                "placement_dist": placement_dist,
                "unit_items": unit_items,
                "playstyle_tag": "",
                "team_planner_code": full_obj.get("code", ""),
                "patch": patch_str,
                "snapshot_date": snapshot_date,
                "data_source": f"devtools_json:{source_file.name}",
            }
        )

    return {
        "meta": {
            "project": "TFT Meta Lab",
            "is_mock": False,
            "source_url": f"local://{source_file.name}",
            "fetch_mode": "Chrome DevTools 本地 JSON 匯入",
            "patch": patch_str,
            "total_boards_analyzed": total_boards,
            "snapshot_date": snapshot_date,
            "fetched_at": dt.datetime.now().isoformat(timespec="seconds"),
            "composition_count": len(records),
            "global_item_count": 0,
        },
        "compositions": records,
        "global_items": [],
    }


def import_local_files(target_file: Optional[str] = None, explicit_date: Optional[str] = None) -> List[Path]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    units_tc, traits_tc, items_tc, units_en, traits_en, items_en = load_local_i18n_dictionary()

    if target_file:
        candidate_files = [Path(target_file).resolve()]
    else:
        candidate_files = sorted(
            [
                p
                for p in RAW_DIR.glob("*.json")
                if p.name != I18N_CACHE_PATH.name
                and not p.name.startswith("tactics_snapshot_")
                and not p.name.startswith("imported_snapshot_")
            ]
        )

    if not candidate_files:
        print(
            f"[import_local] ℹ️ 在 {RAW_DIR} 內未找到待轉換的外部 DevTools JSON 檔案。\n"
            f"👉 使用方式：將從 Chrome DevTools 複製的 JSON 儲存為 `data/raw/devtools.json`，再執行本腳本。"
        )
        return []

    generated_paths: List[Path] = []
    for fpath in candidate_files:
        if not fpath.exists():
            raise FileNotFoundError(f"找不到指定檔案：{fpath}")

        snap_date = infer_snapshot_date(fpath, explicit_date)
        raw_obj = json.loads(fpath.read_text(encoding="utf-8"))
        parsed_payload = parse_devtools_json(
            raw_obj=raw_obj,
            source_file=fpath,
            snapshot_date=snap_date,
            units_tc=units_tc,
            traits_tc=traits_tc,
            items_tc=items_tc,
            units_en=units_en,
            traits_en=traits_en,
            items_en=items_en,
        )

        safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", fpath.stem).strip("_")
        out_path = RAW_DIR / f"imported_snapshot_{snap_date}_{safe_stem}.json"
        out_path.write_text(json.dumps(parsed_payload, ensure_ascii=False, indent=2), encoding="utf-8")
        generated_paths.append(out_path)
        print(
            f"[import_local] ✅ 已解析 {fpath.name} -> {out_path.name} "
            f"（陣容 {parsed_payload['meta']['composition_count']} 組、"
            f"全服裝備 {parsed_payload['meta'].get('global_item_count', 0)} 件，日期：{snap_date}）"
        )

    print("[import_local] 💡 接下來請執行 `python scripts/process_data.py` 更新 SQLite 數據庫。")
    return generated_paths


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — Chrome DevTools 本地 JSON 匯入工具")
    parser.add_argument("--file", type=str, default=None, help="指定要解析的 JSON 檔案路徑")
    parser.add_argument("--date", type=str, default=None, help="指定快照日期 (YYYY-MM-DD)")
    args = parser.parse_args()

    try:
        import_local_files(target_file=args.file, explicit_date=args.date)
    except Exception as err:
        print(f"\n[import_local] ❌ 匯入解析失敗：{err}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
