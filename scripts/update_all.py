#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 一鍵更新最新數據管線 (Fetch + Process)
=====================================================
串聯執行：
1. `scripts/fetch_data.py`：從 tactics.tools 抓取當日最新陣容數據
2. `scripts/process_data.py`：執行數據清洗、貝氏平滑修正、Min-Max 標準化並更新 SQLite
"""

import argparse
import sys
from pathlib import Path

from fetch_data import fetch_tactics_data
from process_data import DEFAULT_BAYESIAN_M, DEFAULT_DB_PATH, DEFAULT_RAW_DIR, run_pipeline


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — 一鍵更新最新數據")
    parser.add_argument("--headed", action="store_true", help="以可見瀏覽器模式抓取（手動通過驗證用）")
    parser.add_argument("--m", type=float, default=DEFAULT_BAYESIAN_M, help="貝氏平滑先驗參數 m（預設 500）")
    args = parser.parse_args()

    try:
        print("=== [1/2] 開始從 tactics.tools 擷取最新陣容數據 ===")
        fetch_tactics_data(headless=not args.headed)
        print("\n=== [2/2] 開始執行 Data Science 清洗與指標運算 ===")
        run_pipeline(raw_dir=Path(DEFAULT_RAW_DIR), db_path=Path(DEFAULT_DB_PATH), m=args.m)
        print("\n🎉 [TFT Meta Lab] 最新數據一鍵更新完成！重新整理 Dashboard 網頁即可查看最新排名。")
    except Exception as err:
        print(f"\n❌ 一鍵更新失敗：{err}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
