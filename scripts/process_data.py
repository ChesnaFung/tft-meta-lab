#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 階段二（方案 B 進階版）：Data Science 陣容與裝備清洗、階層式貝氏平滑與標準化管線
====================================================================================================
本程式附有完整繁體中文統計教學註解，涵蓋四大核心 Data Science 概念：

1. 【數據清洗與混淆變數拆解 (Data Cleaning & Confounding Variable Control)】
   - 除了清洗整體平均名次與比率外，進一步拆解「無轉職裸陣 (`place_no_spat`)」與「有轉職紋章 (`place_single_spat`)」。
   - 統計學意義（消除混淆變數 Confounding Variable）：不少陣容整體名次看似高達 4.05，其實是被 20% 拿到轉職紋章（名次 3.45）
     的天胡局拉高；拆出「無轉職裸陣名次」並做貝氏修正，才能反映空城/硬玩時的真實強度！

2. 【經驗貝氏收縮估計 (Empirical Bayes Shrinkage)】
   - 陣容整體與無轉職裸陣：`adj_avg_place = (play_count * avg_place + m * 4.5) / (play_count + m)` (`m = 500`)
   - 全服裝備總榜 (`item_stats`)：以 `4.5` 為先驗期望名次 (`m_item = 300`)，懲罰極少出場的冷門裝備。

3. 【階層式貝氏收縮 (Hierarchical Bayesian Shrinkage) — 陣容內英雄出裝 (`comp_unit_items`)】
   - 在一套平均名次已經是 `4.08` 的強勢陣容內，評估主 C 某件裝備好壞的先驗基準（Prior Mean）不應是全服 `4.5`，
     而應是「該陣容本身的平均名次 `comp_avg_place`」！
   - 公式：`adj_avg_place = (n * item_place + m_unit * comp_avg_place) / (n + m_unit)` (`m_unit = 120`)
     同時對裝備 Delta 進行收縮：`adj_item_delta = (n / (n + m_unit)) * item_delta`（若僅有純 Delta 無場數則給予保守權重 0.5），
     避免只出過 8 場剛好胡牌的冷門裝誤導玩家合錯神裝！

4. 【分層特徵標準化 (Stratified Min-Max Scaling, 0–100 分) 與跨日快照差值 (Snapshot Diff)】
   - 陣容指標在同一日期橫斷面做正向 / 反向 Min-Max Scaling；
   - 全服裝備則按 `(snapshot_date, item_category)` 做「分層標準化」：將合成成裝、奧恩神器、光明裝、轉職紋章各自在同類中
     評出 0–100 分（否則光明裝與紋章天生名次約 3.6，會把所有普通合成裝壓制在低分區，失去同類比較的意義！）。
"""

import argparse
import datetime as dt
import json
import math
import sqlite3
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RAW_DIR = PROJECT_ROOT / "data" / "raw"
DEFAULT_DB_PATH = PROJECT_ROOT / "data" / "tft_meta.db"

PRIOR_MEAN_PLACEMENT = 4.5
DEFAULT_BAYESIAN_M = 500.0
ITEM_GLOBAL_BAYESIAN_M = 300.0
UNIT_ITEM_BAYESIAN_M = 120.0


def clean_percentage_series(series: pd.Series) -> pd.Series:
    """將百分比字串（如 `'56.6%'`）或比例值（`0.566`）統一清洗為 `0.0 ~ 100.0` 區間的 float。"""
    str_series = series.astype(str).str.strip()
    has_percent_sign = str_series.str.contains("%", regex=False).any()

    cleaned_str = str_series.str.replace("%", "", regex=False).str.replace(",", "", regex=False).str.strip()
    numeric = pd.to_numeric(cleaned_str, errors="coerce")

    valid_vals = numeric.dropna()
    if not has_percent_sign and not valid_vals.empty and valid_vals.max() <= 1.0 and valid_vals.min() >= 0.0:
        numeric = numeric * 100.0

    return numeric


def compute_placement_std(dist_val: Any) -> float | None:
    """
    【Data Science 統計指標：1–8 名離散分布標準差 (Standard Deviation / Volatility)】
    目的：
    只睇「平均名次」無法區分「穩定吃爛分」定「大起大落賭命」！
    假設兩套陣容平均名次都係 4.30：
      - 陣容 A 大量集中在第 3、4、5 名 -> 標準差較低 (<= 2.15)，代表極穩低波動；
      - 陣容 B 唔係第 1 就第 7、8 名   -> 標準差較高 (>= 2.32)，代表高風險雙峰賭命！
    計算公式（對 1~8 名離散次數分布 [c1, c2, ..., c8]）：
      mu = sum(k * c_k) / N
      sigma = sqrt( sum(c_k * (k - mu)^2) / N )
    （註：若 1~8 名完全隨機均勻出現，理論標準差為 sqrt(5.25) ≈ 2.291）
    """
    dist = dist_val
    if isinstance(dist_val, str):
        try:
            dist = json.loads(dist_val)
        except Exception:
            return None
    if not isinstance(dist, list) or len(dist) < 8:
        return None
    counts = [max(0, int(x)) for x in dist[:8]]
    total = sum(counts)
    if total <= 0:
        return None
    mean = sum((i + 1) * c for i, c in enumerate(counts)) / total
    variance = sum(c * ((i + 1) - mean) ** 2 for i, c in enumerate(counts)) / total
    return round(math.sqrt(variance), 3)


def serialize_list_field(val: Any) -> str:
    """將列表或 JSON 字串統一序列化為標準 JSON 陣列字串。"""
    if isinstance(val, list):
        return json.dumps(val, ensure_ascii=False)
    if isinstance(val, str):
        stripped = val.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            try:
                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return json.dumps(parsed, ensure_ascii=False)
            except Exception:
                pass
        items = [x.strip() for x in stripped.split(",") if x.strip()]
        return json.dumps(items, ensure_ascii=False)
    return "[]"


def read_raw_files(
    raw_dir: Path,
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, List[Dict[str, Any]]]:
    """
    讀取 `data/raw/` 下所有真實快照檔案，拆分為三個原始 DataFrame：
    1. `df_comps`      : 陣容層級統計
    2. `df_unit_items` : 各陣容內英雄出裝明細
    3. `df_glob_items` : 全服裝備總表
    並嚴格攔截任何 `is_mock == True` 的測試資料。
    """
    if not raw_dir.exists():
        raise FileNotFoundError(f"找不到原始數據資料夾：{raw_dir}。請先執行 `python scripts/fetch_data.py`。")

    snapshot_files = sorted(
        [
            p
            for p in raw_dir.glob("*.json")
            if p.name.startswith(("tactics_snapshot_", "imported_snapshot_"))
        ]
    )
    if not snapshot_files:
        raise FileNotFoundError(
            f"在 {raw_dir} 中找不到任何快照檔案 (`tactics_snapshot_*.json` 或 `imported_snapshot_*.json`)。"
        )

    comp_rows: List[Dict[str, Any]] = []
    unit_item_rows: List[Dict[str, Any]] = []
    global_item_rows: List[Dict[str, Any]] = []
    meta_records: List[Dict[str, Any]] = []

    for fpath in snapshot_files:
        payload = json.loads(fpath.read_text(encoding="utf-8"))
        meta = payload.get("meta") or {}

        if meta.get("is_mock") is True:
            print(f"[process_data] ⚠️ 略過範例數據檔案 {fpath.name}（嚴禁混入正式數據庫）。")
            continue

        comps = payload.get("compositions") or []
        g_items = payload.get("global_items") or []
        snap_date = str(meta.get("snapshot_date") or dt.date.today().isoformat())
        patch = str(meta.get("patch") or "unknown")
        patch_id = meta.get("patch_id")

        for row in comps:
            row_copy = dict(row)
            row_copy.setdefault("snapshot_date", snap_date)
            row_copy.setdefault("patch", patch)
            row_copy["source_file"] = fpath.name
            comp_id = str(row_copy.get("comp_id") or "")
            comp_avg_place = float(row_copy.get("avg_place") or 4.5)

            # 拆出陣容內英雄出裝明細
            u_items = row_copy.pop("unit_items", None) or []
            for ui in u_items:
                if isinstance(ui, dict):
                    ui_copy = dict(ui)
                    ui_copy["snapshot_date"] = str(row_copy["snapshot_date"])
                    ui_copy["comp_id"] = comp_id
                    ui_copy["comp_avg_place"] = comp_avg_place
                    unit_item_rows.append(ui_copy)

            comp_rows.append(row_copy)

        for gi in g_items:
            if isinstance(gi, dict):
                gi_copy = dict(gi)
                gi_copy.setdefault("snapshot_date", snap_date)
                gi_copy.setdefault("patch", patch)
                global_item_rows.append(gi_copy)

        meta_records.append(
            {
                "snapshot_date": snap_date,
                "patch": patch,
                "patch_id": int(patch_id) if patch_id is not None else None,
                "fetch_mode": str(meta.get("fetch_mode") or "unknown"),
                "total_boards": int(meta.get("total_boards_analyzed") or 0),
                "comp_count": len(comps),
                "item_count": len(g_items),
                "source_file": fpath.name,
                "fetched_at": str(meta.get("fetched_at") or dt.datetime.now().isoformat(timespec="seconds")),
            }
        )

    if not comp_rows and not global_item_rows:
        raise ValueError("所有原始檔案均無有效陣容或裝備資料可供處理。")

    return (
        pd.DataFrame(comp_rows),
        pd.DataFrame(unit_item_rows),
        pd.DataFrame(global_item_rows),
        meta_records,
    )


def clean_dataframe(df_raw: pd.DataFrame) -> pd.DataFrame:
    """步驟一：陣容資料清洗、無轉職裸陣欄位轉型與異常邊界檢查。"""
    if df_raw.empty:
        return df_raw

    df = df_raw.copy()
    text_defaults = {
        "comp_id": "",
        "comp_name": "未命名陣容",
        "comp_name_en": "",
        "playstyle_tag": "",
        "team_planner_code": "",
        "patch": "unknown",
        "snapshot_date": dt.date.today().isoformat(),
        "data_source": "tactics.tools",
        "source_file": "",
    }
    for col, default_val in text_defaults.items():
        if col not in df.columns:
            df[col] = default_val
        df[col] = df[col].fillna(default_val).astype(str).str.strip()

    missing_id_mask = df["comp_id"] == ""
    if missing_id_mask.any():
        df.loc[missing_id_mask, "comp_id"] = (
            df.loc[missing_id_mask, "comp_name"].str.lower().str.replace(r"\s+", "_", regex=True)
        )

    for list_col in ["core_champions", "core_champions_en", "core_traits", "core_traits_en", "placement_dist"]:
        if list_col not in df.columns:
            df[list_col] = "[]"
        else:
            df[list_col] = df[list_col].apply(serialize_list_field)

    # 計算每組陣容 1–8 名分布的波動標準差 (Standard Deviation / Volatility)
    df["place_std_dev"] = df["placement_dist"].apply(compute_placement_std)

    df["search_text"] = (
        df["comp_name"]
        + " "
        + df["comp_name_en"]
        + " "
        + df["core_champions"]
        + " "
        + df["core_champions_en"]
        + " "
        + df["core_traits"]
        + " "
        + df["core_traits_en"]
    )

    df["avg_place"] = pd.to_numeric(df["avg_place"], errors="coerce")
    df["top4_rate"] = clean_percentage_series(df["top4_rate"])
    df["win_rate"] = clean_percentage_series(df["win_rate"])
    df["play_count"] = pd.to_numeric(df["play_count"], errors="coerce")

    if "pick_rate" in df.columns:
        df["pick_rate"] = pd.to_numeric(
            df["pick_rate"].astype(str).str.replace("%", "", regex=False).str.strip(),
            errors="coerce",
        ).fillna(0.0)
    else:
        df["pick_rate"] = 0.0

    # 無轉職裸陣 vs 單轉職紋章欄位清洗
    for int_col in ["count_no_spat", "count_single_spat"]:
        if int_col in df.columns:
            df[int_col] = pd.to_numeric(df[int_col], errors="coerce").fillna(0).round().astype(int)
        else:
            df[int_col] = 0

    for float_col in ["place_no_spat", "place_single_spat"]:
        if float_col in df.columns:
            df[float_col] = pd.to_numeric(df[float_col], errors="coerce")
        else:
            df[float_col] = pd.NA

    df = df.dropna(subset=["avg_place", "top4_rate", "win_rate", "play_count"]).copy()
    df["play_count"] = df["play_count"].round().astype(int)

    valid_mask = (
        (df["play_count"] > 0)
        & (df["avg_place"] >= 1.0)
        & (df["avg_place"] <= 8.0)
        & (df["top4_rate"] >= 0.0)
        & (df["top4_rate"] <= 100.0)
        & (df["win_rate"] >= 0.0)
        & (df["win_rate"] <= 100.0)
    )
    df = df[valid_mask].copy()

    df = (
        df.sort_values(["snapshot_date", "comp_id", "play_count"], ascending=[True, True, False])
        .drop_duplicates(subset=["snapshot_date", "comp_id"], keep="first")
        .reset_index(drop=True)
    )
    return df


def compute_bayesian_and_scaled_scores(df_clean: pd.DataFrame, m: float = DEFAULT_BAYESIAN_M) -> pd.DataFrame:
    """
    步驟二 & 三：計算陣容貝氏修正名次（含「無轉職裸陣」貝氏修正）與 Min-Max 標準化分數 (0–100)。
    """
    if df_clean.empty:
        return df_clean

    df = df_clean.copy()
    df["bayesian_m"] = float(m)

    # 1. 全體樣本貝氏修正名次
    df["adj_avg_place"] = (
        (df["play_count"] * df["avg_place"]) + (m * PRIOR_MEAN_PLACEMENT)
    ) / (df["play_count"] + m)
    df["bayesian_shrinkage"] = df["adj_avg_place"] - df["avg_place"]

    # 2. 無轉職裸陣貝氏修正名次（消除轉職紋章混淆變數！）
    # 若某陣容無 place_no_spat 紀錄，退回使用整體 avg_place
    eff_no_spat_place = df["place_no_spat"].fillna(df["avg_place"])
    eff_no_spat_count = df["count_no_spat"].where(df["count_no_spat"] > 0, df["play_count"])
    df["adj_place_no_spat"] = (
        (eff_no_spat_count * eff_no_spat_place) + (m * PRIOR_MEAN_PLACEMENT)
    ) / (eff_no_spat_count + m)

    # 轉職依賴度 = 無轉職名次 - 有轉職名次（正值越大代表越依賴轉職紋章先有強度！）
    df["spat_dependency"] = (df["place_no_spat"] - df["place_single_spat"]).where(
        df["place_no_spat"].notna() & df["place_single_spat"].notna(), None
    )

    def minmax_forward(s: pd.Series) -> pd.Series:
        s_min, s_max = s.min(), s.max()
        if pd.isna(s_min) or pd.isna(s_max) or (s_max - s_min) == 0:
            return pd.Series(50.0, index=s.index)
        return 100.0 * (s - s_min) / (s_max - s_min)

    def minmax_reverse(s: pd.Series) -> pd.Series:
        s_min, s_max = s.min(), s.max()
        if pd.isna(s_min) or pd.isna(s_max) or (s_max - s_min) == 0:
            return pd.Series(50.0, index=s.index)
        return 100.0 * (s_max - s) / (s_max - s_min)

    df["score_place"] = df.groupby("snapshot_date", group_keys=False)["adj_avg_place"].apply(minmax_reverse)
    df["score_place_no_spat"] = df.groupby("snapshot_date", group_keys=False)["adj_place_no_spat"].apply(
        minmax_reverse
    )
    df["score_top4"] = df.groupby("snapshot_date", group_keys=False)["top4_rate"].apply(minmax_forward)
    df["score_win"] = df.groupby("snapshot_date", group_keys=False)["win_rate"].apply(minmax_forward)

    df["tier_score_default"] = (
        0.40 * df["score_place"] + 0.35 * df["score_top4"] + 0.25 * df["score_win"]
    )
    return df


def compute_snapshot_diffs(df_scored: pd.DataFrame) -> pd.DataFrame:
    """步驟四：計算跨日期多版本對比差值 (Snapshot Diff)。"""
    if df_scored.empty:
        return df_scored

    df = df_scored.sort_values(["comp_id", "snapshot_date"], ascending=[True, True]).reset_index(drop=True)
    grouped = df.groupby("comp_id")

    df["prev_snapshot_date"] = grouped["snapshot_date"].shift(1)
    df["prev_avg_place"] = grouped["avg_place"].shift(1)
    df["prev_adj_avg_place"] = grouped["adj_avg_place"].shift(1)

    df["avg_place_delta"] = df["avg_place"] - df["prev_avg_place"]
    df["adj_place_delta"] = df["adj_avg_place"] - df["prev_adj_avg_place"]
    df["top4_rate_delta"] = df["top4_rate"] - grouped["top4_rate"].shift(1)
    df["win_rate_delta"] = df["win_rate"] - grouped["win_rate"].shift(1)

    round_4 = [
        "avg_place", "adj_avg_place", "bayesian_shrinkage", "pick_rate",
        "place_no_spat", "adj_place_no_spat", "place_single_spat", "spat_dependency",
        "prev_avg_place", "prev_adj_avg_place", "avg_place_delta", "adj_place_delta",
    ]
    round_2 = [
        "top4_rate", "win_rate", "score_place", "score_place_no_spat",
        "score_top4", "score_win", "tier_score_default", "top4_rate_delta", "win_rate_delta",
    ]
    for c in round_4:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce").round(4)
    for c in round_2:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce").round(2)

    return df


def process_comp_unit_items(df_ui_raw: pd.DataFrame, m_unit: float = UNIT_ITEM_BAYESIAN_M) -> pd.DataFrame:
    """
    【陣容內英雄出裝階層式貝氏平滑 (Hierarchical Bayesian Shrinkage)】：
    以該陣容本身平均名次 `comp_avg_place` 作為先驗期望值（而非全服 4.5），
    計算收縮後的裝備名次 `adj_avg_place` 與收縮後的名次增減值 `adj_item_delta`，
    讓玩家在打該陣容時能一眼分出：
    - 核心三神裝 (BiS：高出場率 + 優秀收縮名次)
    - 強力神器 / 奇兵裝 (高負值 `adj_item_delta`)
    - 避雷陷阱裝 (顯著正值 `adj_item_delta`)
    """
    if df_ui_raw.empty:
        return pd.DataFrame()

    df = df_ui_raw.copy()
    df["play_count"] = pd.to_numeric(df["play_count"], errors="coerce").fillna(0).astype(int)
    df["avg_place"] = pd.to_numeric(df["avg_place"], errors="coerce").fillna(4.5)
    df["comp_avg_place"] = pd.to_numeric(df["comp_avg_place"], errors="coerce").fillna(4.5)
    df["top4_rate"] = pd.to_numeric(df["top4_rate"], errors="coerce").fillna(0.0)
    df["win_rate"] = pd.to_numeric(df["win_rate"], errors="coerce").fillna(0.0)
    df["item_delta"] = pd.to_numeric(df["item_delta"], errors="coerce").fillna(0.0)
    df["is_carry"] = df["is_carry"].astype(bool).astype(int)

    # 對有明確場數的紀錄套用階層式貝氏公式；僅有 itemDeltas (play_count == 0) 的紀錄給予保守 0.55 收縮係數
    has_count = df["play_count"] > 0
    df["adj_avg_place"] = df["avg_place"]
    df.loc[has_count, "adj_avg_place"] = (
        df.loc[has_count, "play_count"] * df.loc[has_count, "avg_place"]
        + m_unit * df.loc[has_count, "comp_avg_place"]
    ) / (df.loc[has_count, "play_count"] + m_unit)

    weight = (df["play_count"] / (df["play_count"] + m_unit)).where(has_count, 0.55)
    df["adj_item_delta"] = weight * df["item_delta"]
    df.loc[~has_count, "adj_avg_place"] = (df.loc[~has_count, "comp_avg_place"] + df.loc[~has_count, "adj_item_delta"]).clip(1.0, 8.0)

    for c in ["avg_place", "adj_avg_place", "item_delta", "adj_item_delta"]:
        df[c] = df[c].round(4)
    for c in ["top4_rate", "win_rate"]:
        df[c] = df[c].round(2)

    df = df.drop_duplicates(subset=["snapshot_date", "comp_id", "unit_id", "item_id"], keep="first").reset_index(
        drop=True
    )
    return df


def process_global_items(df_gi_raw: pd.DataFrame, m_item: float = ITEM_GLOBAL_BAYESIAN_M) -> pd.DataFrame:
    """
    【全服裝備總表：貝氏平滑 + 分層標準化評分 (Stratified Min-Max Scaling)】：
    1. 以全服先驗名次 4.5 與 `m_item = 300` 計算每件裝備的 `adj_avg_place`；
    2. 按 `(snapshot_date, item_category)` 分層標準化至 `0~100` 分 (`score_item`)，
       確保「合成成裝」、「奧恩神器」、「光明聖光裝」、「轉職紋章」各自在同層級內公平比較！
    """
    if df_gi_raw.empty:
        return pd.DataFrame()

    df = df_gi_raw.copy()
    df["play_count"] = pd.to_numeric(df["play_count"], errors="coerce").fillna(0).astype(int)
    df = df[df["play_count"] > 0].copy()
    df["avg_place"] = pd.to_numeric(df["avg_place"], errors="coerce").fillna(4.5)
    df["top4_rate"] = pd.to_numeric(df["top4_rate"], errors="coerce").fillna(50.0)
    df["win_rate"] = pd.to_numeric(df["win_rate"], errors="coerce").fillna(12.5)
    df["pick_rate"] = pd.to_numeric(df["pick_rate"], errors="coerce").fillna(0.0)
    df["top_users"] = df["top_users"].apply(serialize_list_field)
    df["search_text"] = (
        df["item_name"].astype(str)
        + " "
        + df["item_name_en"].astype(str)
        + " "
        + df["top_users"].astype(str)
    )

    df["adj_avg_place"] = (
        df["play_count"] * df["avg_place"] + m_item * PRIOR_MEAN_PLACEMENT
    ) / (df["play_count"] + m_item)

    def minmax_reverse(s: pd.Series) -> pd.Series:
        s_min, s_max = s.min(), s.max()
        if pd.isna(s_min) or pd.isna(s_max) or (s_max - s_min) == 0:
            return pd.Series(50.0, index=s.index)
        return 100.0 * (s_max - s) / (s_max - s_min)

    df["score_item"] = df.groupby(["snapshot_date", "item_category"], group_keys=False)[
        "adj_avg_place"
    ].apply(minmax_reverse)

    for c in ["avg_place", "adj_avg_place", "pick_rate"]:
        df[c] = df[c].round(4)
    for c in ["top4_rate", "win_rate", "score_item"]:
        df[c] = df[c].round(2)

    df = df.drop_duplicates(subset=["snapshot_date", "item_id"], keep="first").reset_index(drop=True)
    return df


def init_sqlite_schema(conn: sqlite3.Connection) -> None:
    """建立或無損升級 SQLite 資料表結構（支援 snapshots、comp_stats、comp_unit_items、item_stats）。"""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS snapshots (
            snapshot_date   TEXT PRIMARY KEY,
            patch           TEXT NOT NULL,
            patch_id        INTEGER,
            fetch_mode      TEXT,
            total_boards    INTEGER DEFAULT 0,
            comp_count      INTEGER DEFAULT 0,
            item_count      INTEGER DEFAULT 0,
            source_file     TEXT,
            fetched_at      TEXT,
            processed_at    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS comp_stats (
            snapshot_date       TEXT NOT NULL,
            comp_id             TEXT NOT NULL,
            comp_name           TEXT NOT NULL,
            comp_name_en        TEXT,
            core_champions      TEXT NOT NULL,
            core_champions_en   TEXT,
            core_traits         TEXT NOT NULL,
            core_traits_en      TEXT,
            search_text         TEXT,
            playstyle_tag       TEXT,
            team_planner_code   TEXT,
            patch               TEXT,
            play_count          INTEGER NOT NULL,
            pick_rate           REAL,
            avg_place           REAL NOT NULL,
            top4_rate           REAL NOT NULL,
            win_rate            REAL NOT NULL,
            count_no_spat       INTEGER DEFAULT 0,
            place_no_spat       REAL,
            adj_place_no_spat   REAL,
            count_single_spat   INTEGER DEFAULT 0,
            place_single_spat   REAL,
            spat_dependency     REAL,
            placement_dist      TEXT DEFAULT '[]',
            place_std_dev       REAL,
            bayesian_m          REAL NOT NULL,
            adj_avg_place       REAL NOT NULL,
            bayesian_shrinkage  REAL NOT NULL,
            score_place         REAL NOT NULL,
            score_place_no_spat REAL DEFAULT 50.0,
            score_top4          REAL NOT NULL,
            score_win           REAL NOT NULL,
            tier_score_default  REAL NOT NULL,
            prev_snapshot_date  TEXT,
            prev_avg_place      REAL,
            prev_adj_avg_place  REAL,
            avg_place_delta     REAL,
            adj_place_delta     REAL,
            top4_rate_delta     REAL,
            win_rate_delta      REAL,
            data_source         TEXT,
            source_file         TEXT,
            PRIMARY KEY (snapshot_date, comp_id)
        );

        CREATE TABLE IF NOT EXISTS comp_unit_items (
            snapshot_date   TEXT NOT NULL,
            comp_id         TEXT NOT NULL,
            unit_id         TEXT NOT NULL,
            unit_name       TEXT NOT NULL,
            unit_name_en    TEXT,
            unit_icon       TEXT,
            is_carry        INTEGER DEFAULT 0,
            item_id         TEXT NOT NULL,
            item_name       TEXT NOT NULL,
            item_name_en    TEXT,
            item_category   TEXT NOT NULL,
            item_icon       TEXT,
            play_count      INTEGER DEFAULT 0,
            avg_place       REAL NOT NULL,
            adj_avg_place   REAL NOT NULL,
            top4_rate       REAL DEFAULT 0,
            win_rate        REAL DEFAULT 0,
            item_delta      REAL DEFAULT 0,
            adj_item_delta  REAL DEFAULT 0,
            PRIMARY KEY (snapshot_date, comp_id, unit_id, item_id)
        );

        CREATE TABLE IF NOT EXISTS item_stats (
            snapshot_date   TEXT NOT NULL,
            item_id         TEXT NOT NULL,
            item_name       TEXT NOT NULL,
            item_name_en    TEXT,
            item_category   TEXT NOT NULL,
            item_icon       TEXT,
            play_count      INTEGER NOT NULL,
            pick_rate       REAL DEFAULT 0,
            avg_place       REAL NOT NULL,
            adj_avg_place   REAL NOT NULL,
            top4_rate       REAL NOT NULL,
            win_rate        REAL NOT NULL,
            score_item      REAL NOT NULL,
            top_users       TEXT,
            search_text     TEXT,
            patch           TEXT,
            PRIMARY KEY (snapshot_date, item_id)
        );

        CREATE INDEX IF NOT EXISTS idx_comp_stats_date ON comp_stats(snapshot_date);
        CREATE INDEX IF NOT EXISTS idx_comp_stats_comp_id ON comp_stats(comp_id);
        CREATE INDEX IF NOT EXISTS idx_comp_unit_items_lookup ON comp_unit_items(snapshot_date, comp_id);
        CREATE INDEX IF NOT EXISTS idx_item_stats_date ON item_stats(snapshot_date);
        """
    )

    # 自動無損補齊舊版資料庫缺少的欄位（Migration Guard）
    existing_snap_cols = {r[1] for r in conn.execute("PRAGMA table_info(snapshots)").fetchall()}
    for col, col_def in [("patch_id", "INTEGER"), ("item_count", "INTEGER DEFAULT 0")]:
        if col not in existing_snap_cols:
            conn.execute(f"ALTER TABLE snapshots ADD COLUMN {col} {col_def}")

    existing_comp_cols = {r[1] for r in conn.execute("PRAGMA table_info(comp_stats)").fetchall()}
    new_comp_cols = [
        ("count_no_spat", "INTEGER DEFAULT 0"),
        ("place_no_spat", "REAL"),
        ("adj_place_no_spat", "REAL"),
        ("count_single_spat", "INTEGER DEFAULT 0"),
        ("place_single_spat", "REAL"),
        ("spat_dependency", "REAL"),
        ("score_place_no_spat", "REAL DEFAULT 50.0"),
        ("placement_dist", "TEXT DEFAULT '[]'"),
        ("place_std_dev", "REAL"),
    ]
    for col, col_def in new_comp_cols:
        if col not in existing_comp_cols:
            conn.execute(f"ALTER TABLE comp_stats ADD COLUMN {col} {col_def}")


def load_existing_db_history(conn: sqlite3.Connection, incoming_dates: set[str]) -> pd.DataFrame:
    try:
        existing = pd.read_sql_query("SELECT * FROM comp_stats", conn)
    except Exception:
        return pd.DataFrame()
    if existing.empty:
        return pd.DataFrame()
    return existing[~existing["snapshot_date"].isin(incoming_dates)].copy()


def save_to_sqlite(
    df_final: pd.DataFrame,
    df_unit_items: pd.DataFrame,
    df_global_items: pd.DataFrame,
    meta_records: List[Dict[str, Any]],
    db_path: Path,
    m: float,
) -> None:
    """將陣容指標、陣容內英雄出裝明細及全服裝備總表寫入 SQLite。"""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now().isoformat(timespec="seconds")

    with sqlite3.connect(db_path) as conn:
        init_sqlite_schema(conn)

        if not df_final.empty:
            incoming_dates = set(df_final["snapshot_date"].unique())
            hist_df = load_existing_db_history(conn, incoming_dates)
            if not hist_df.empty:
                base_cols = [
                    "comp_id", "comp_name", "comp_name_en", "core_champions", "core_champions_en",
                    "core_traits", "core_traits_en", "search_text", "playstyle_tag", "team_planner_code",
                    "patch", "play_count", "pick_rate", "avg_place", "top4_rate", "win_rate",
                    "count_no_spat", "place_no_spat", "count_single_spat", "place_single_spat",
                    "placement_dist", "place_std_dev",
                    "snapshot_date", "data_source", "source_file",
                ]
                for bc in base_cols:
                    if bc not in hist_df.columns:
                        hist_df[bc] = None
                combined = pd.concat([hist_df[base_cols], df_final[base_cols]], ignore_index=True)
                combined_scored = compute_bayesian_and_scaled_scores(combined, m=m)
                df_to_write = compute_snapshot_diffs(combined_scored)
            else:
                df_to_write = df_final

            all_dates = list(df_to_write["snapshot_date"].unique())
            placeholders = ",".join(["?"] * len(all_dates))
            conn.execute(f"DELETE FROM comp_stats WHERE snapshot_date IN ({placeholders})", all_dates)

            ordered_cols = [
                "snapshot_date", "comp_id", "comp_name", "comp_name_en",
                "core_champions", "core_champions_en", "core_traits", "core_traits_en",
                "search_text", "playstyle_tag", "team_planner_code", "patch",
                "play_count", "pick_rate", "avg_place", "top4_rate", "win_rate",
                "count_no_spat", "place_no_spat", "adj_place_no_spat",
                "count_single_spat", "place_single_spat", "spat_dependency",
                "placement_dist", "place_std_dev",
                "bayesian_m", "adj_avg_place", "bayesian_shrinkage",
                "score_place", "score_place_no_spat", "score_top4", "score_win", "tier_score_default",
                "prev_snapshot_date", "prev_avg_place", "prev_adj_avg_place",
                "avg_place_delta", "adj_place_delta", "top4_rate_delta", "win_rate_delta",
                "data_source", "source_file",
            ]
            df_to_write[ordered_cols].to_sql("comp_stats", conn, if_exists="append", index=False)
        else:
            df_to_write = pd.DataFrame()

        if not df_unit_items.empty:
            ui_dates = list(df_unit_items["snapshot_date"].unique())
            ph = ",".join(["?"] * len(ui_dates))
            conn.execute(f"DELETE FROM comp_unit_items WHERE snapshot_date IN ({ph})", ui_dates)
            ui_cols = [
                "snapshot_date", "comp_id", "unit_id", "unit_name", "unit_name_en", "unit_icon",
                "is_carry", "item_id", "item_name", "item_name_en", "item_category", "item_icon",
                "play_count", "avg_place", "adj_avg_place", "top4_rate", "win_rate",
                "item_delta", "adj_item_delta",
            ]
            df_unit_items[ui_cols].to_sql("comp_unit_items", conn, if_exists="append", index=False)

        if not df_global_items.empty:
            gi_dates = list(df_global_items["snapshot_date"].unique())
            ph = ",".join(["?"] * len(gi_dates))
            conn.execute(f"DELETE FROM item_stats WHERE snapshot_date IN ({ph})", gi_dates)
            gi_cols = [
                "snapshot_date", "item_id", "item_name", "item_name_en", "item_category", "item_icon",
                "play_count", "pick_rate", "avg_place", "adj_avg_place", "top4_rate", "win_rate",
                "score_item", "top_users", "search_text", "patch",
            ]
            df_global_items[gi_cols].to_sql("item_stats", conn, if_exists="append", index=False)

        for meta in meta_records:
            date_key = meta["snapshot_date"]
            date_comp_count = (
                int((df_to_write["snapshot_date"] == date_key).sum())
                if not df_to_write.empty
                else meta["comp_count"]
            )
            date_item_count = (
                int((df_global_items["snapshot_date"] == date_key).sum())
                if not df_global_items.empty
                else meta.get("item_count", 0)
            )
            conn.execute(
                """
                INSERT INTO snapshots (
                    snapshot_date, patch, patch_id, fetch_mode, total_boards,
                    comp_count, item_count, source_file, fetched_at, processed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(snapshot_date) DO UPDATE SET
                    patch=excluded.patch,
                    patch_id=COALESCE(excluded.patch_id, snapshots.patch_id),
                    fetch_mode=excluded.fetch_mode,
                    total_boards=CASE WHEN excluded.total_boards > 0 THEN excluded.total_boards ELSE snapshots.total_boards END,
                    comp_count=CASE WHEN excluded.comp_count > 0 THEN excluded.comp_count ELSE snapshots.comp_count END,
                    item_count=CASE WHEN excluded.item_count > 0 THEN excluded.item_count ELSE snapshots.item_count END,
                    source_file=excluded.source_file,
                    fetched_at=excluded.fetched_at,
                    processed_at=excluded.processed_at
                """,
                (
                    date_key,
                    meta["patch"],
                    meta.get("patch_id"),
                    meta["fetch_mode"],
                    meta["total_boards"],
                    date_comp_count,
                    date_item_count,
                    meta["source_file"],
                    meta["fetched_at"],
                    now_iso,
                ),
            )
        conn.commit()


def run_pipeline(raw_dir: Path, db_path: Path, m: float = DEFAULT_BAYESIAN_M) -> None:
    print(f"[process_data] 📂 讀取原始數據目錄：{raw_dir}")
    df_raw, df_ui_raw, df_gi_raw, meta_records = read_raw_files(raw_dir)

    print(
        f"[process_data] 🧹 步驟 1/4：清洗陣容 ({len(df_raw)} 筆)、"
        f"陣容內出裝 ({len(df_ui_raw)} 筆)、全服裝備 ({len(df_gi_raw)} 筆)..."
    )
    df_clean = clean_dataframe(df_raw)

    print(f"[process_data] 📐 步驟 2/4 & 3/4：計算貝氏平滑修正 (m={m})、無轉職裸陣修正與階層式裝備收縮...")
    df_scored = compute_bayesian_and_scaled_scores(df_clean, m=m)
    df_unit_items = process_comp_unit_items(df_ui_raw)
    df_global_items = process_global_items(df_gi_raw)

    print("[process_data] 📈 步驟 4/4：計算跨日期多版本快照差值 (Snapshot Diff)...")
    df_final = compute_snapshot_diffs(df_scored)

    save_to_sqlite(
        df_final=df_final,
        df_unit_items=df_unit_items,
        df_global_items=df_global_items,
        meta_records=meta_records,
        db_path=db_path,
        m=m,
    )

    print(f"\n[process_data] ✅ SQLite 數據庫更新完成：{db_path}")
    print(
        f"[process_data] 📊 已入庫：陣容 {len(df_final)} 筆 | "
        f"陣容英雄出裝明細 {len(df_unit_items)} 筆 | 全服裝備 {len(df_global_items)} 件"
    )


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — Data Science 陣容與裝備指標計算管線")
    parser.add_argument("--raw-dir", type=str, default=str(DEFAULT_RAW_DIR), help="原始 JSON 快照資料夾路徑")
    parser.add_argument("--db", type=str, default=str(DEFAULT_DB_PATH), help="輸出 SQLite 數據庫路徑")
    parser.add_argument("--m", type=float, default=DEFAULT_BAYESIAN_M, help="貝氏平滑先驗場數權重 m（預設 500）")
    args = parser.parse_args()

    try:
        run_pipeline(raw_dir=Path(args.raw_dir), db_path=Path(args.db), m=args.m)
    except Exception as err:
        print(f"\n[process_data] ❌ 處理失敗：{err}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
