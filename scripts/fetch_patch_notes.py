#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TFT Meta Lab — 版本更新公告擷取與歸因字典工具 (fetch_patch_notes.py)
===================================================================
功能說明：
1. 從 `https://tactics.tools/tc/info/patch-notes/<patch>` 取得 Riot 官方公告連結與結構化章節；
2. 結合本地 `data/patch_notes/patch_<ver>.json` 知識庫，供前端「雙版本對比 & 公告歸因」分頁
   自動將官方 Buff / Nerf 改動與 SQLite 實測名次升跌進行交叉對照。
"""

import argparse
import json
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PATCH_NOTES_DIR = PROJECT_ROOT / "data" / "patch_notes"


def fetch_patch_meta(patch: str) -> Path:
    PATCH_NOTES_DIR.mkdir(parents=True, exist_ok=True)
    safe_ver = re.sub(r"[^0-9a-zA-Z]+", "_", patch).strip("_")
    out_path = PATCH_NOTES_DIR / f"patch_{safe_ver}.json"

    with sync_playwright() as p:
        req = p.request.new_context()
        resp = req.get(f"https://tactics.tools/tc/info/patch-notes/{patch}", timeout=20000)
        html = resp.text()
        m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html, re.S)
        source_url = f"https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-{patch.replace('.', '-')}/"
        release_date = ""
        if m:
            nd = json.loads(m.group(1))
            data = nd.get("props", {}).get("pageProps", {}).get("data") or []
            if len(data) >= 2 and isinstance(data[1], dict):
                source_url = data[1].get("url") or source_url
                release_date = data[1].get("date") or ""

    if out_path.exists():
        existing = json.loads(out_path.read_text(encoding="utf-8"))
        if source_url:
            existing["source_url"] = source_url
        if release_date:
            existing["release_date"] = release_date
        out_path.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[fetch_patch_notes] ✅ 已同步更新公告元資料：{out_path} ({source_url})")
    else:
        skeleton = {
            "patch": patch,
            "release_date": release_date,
            "source_url": source_url,
            "overview": f"TFT Patch {patch} 更新公告（可將重點改動條目補充至 changes 清單供自動歸因）。",
            "changes": [],
        }
        out_path.write_text(json.dumps(skeleton, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[fetch_patch_notes] ✅ 已建立新版本公告檔：{out_path}")

    return out_path


def main():
    parser = argparse.ArgumentParser(description="TFT Meta Lab — 取得版本更新公告元資料")
    parser.add_argument("--patch", type=str, required=True, help="版本號，例如 19.2")
    args = parser.parse_args()
    fetch_patch_meta(args.patch)


if __name__ == "__main__":
    main()
