# TFT Meta Lab — 聯盟戰棋本地數據二次分析與實戰裝備秒查實驗室

一套完全在本地運行的聯盟戰棋（Teamfight Tactics）數據二次分析管線與互動視覺化儀表板，結合 **Playwright 雙軌擷取**、**Pandas 階層式貝氏平滑修正**、**SQLite 多版本快照儲存**、**實戰裝備 / 神器秒查** 與 **Patreon 本地授權多條件 Explorer**。

---

## 一、核心目錄結構

```text
TFT/
├── scripts/
│   ├── fetch_data.py      # 擷取陣容、無轉職裸陣數據、4800+ 筆陣容內英雄出裝與 136 件全服裝備
│   ├── import_local.py    # 後備模式：解析從 Chrome DevTools 複製至 data/raw/ 的 JSON
│   ├── process_data.py    # 數據清洗、貝氏平滑、階層式裝備收縮、分層 Min-Max 標準化與 Snapshot Diff
│   ├── patreon_auth.py    # 本地 Patreon 安全 OAuth 登入與 Session 管理 (不經手任何密碼)
│   ├── query_explorer.py  # 多條件控制變數 Explorer 查詢引擎 (支援 1-3 條件高速直連與 Patreon 4+ 無限條件)
│   └── update_all.py      # 日常一鍵更新腳本 (自動串聯 fetch_data + process_data)
├── data/
│   ├── .auth/             # 本地 Patreon 瀏覽器 Session (已列入 .gitignore 保護)
│   ├── raw/               # 真實抓取或本地匯入的原始 JSON 快照與雙語字典快取
│   ├── mock/              # 獨立存放的範例多日數據 (嚴格與正式 DB 隔離)
│   └── tft_meta.db        # 正式 SQLite 數據庫 (snapshots / comp_stats / comp_unit_items / item_stats)
├── src/
│   ├── app/               # Next.js App Router 頁面與 API (/api/meta, /api/comp-items, /api/patreon, /api/explorer, /api/refresh)
│   ├── components/        # 排行榜、四象限散點圖、陣容出裝抽屜、全服神器/成裝反查器、多條件 Explorer、數據小教室
│   ├── lib/db.ts          # SQLite 本地讀取層
│   └── types/             # TypeScript 型別定義
└── update_meta.bat        # Windows 雙擊一鍵更新最新數據批次檔
```

---

## 二、日常使用與實戰秒查工作流

### 1. 啟動本地分析儀表板
```powershell
npm run dev
```
打開瀏覽器前往 `http://localhost:3000`：
- **分頁一（陣容 Meta 排行 & 點擊查出裝）**：調整權重滑桿、開啟「🚫 排除轉職紋章虛高」睇無轉職裸陣實力；點擊任何陣容即彈出 **主 C 核心三神裝、平替合成裝、必拿神器與避雷裝**。
- **分頁二（神器 / 轉職 / 成裝反查器）**：開奧恩神器鐵砧 4 選 1 或拿到轉職紋章時，3 秒查同類強度評分與最佳適配英雄。
- **分頁三（多條件 Explorer 探索器）**：鎖定「英雄星級 + 已帶 1~2 件裝 + 羈絆」，精算第三件配邊件裝 Delta 最高。

### 2. 連結你的 Patreon 訂閱帳號（解鎖 4+ 無限條件與排除條件）
- **網頁介面一鍵連結**：切去「多條件 Explorer 探索器」分頁，點擊 **「🔐 連結 Patreon 帳號」**，系統會開啟你電腦本機的 Chrome 視窗前往 `https://tactics.tools/patreon`，由你親手點擊 `CONNECT WITH PATREON` 登入一次即可自動保存本地 Session。
- **或終端機指令**：執行 `npm run patreon-login`（即 `python scripts/patreon_auth.py --login`）。

### 3. 一鍵更新最新 Meta 與裝備數據
- **本機模式**：網頁右上角點擊 **「🔄 一鍵更新數據」**、雙擊 `update_meta.bat`、或執行 `npm run update-data`。
- **Vercel 雲端模式（GitHub Actions 自動排程 + 網頁一鍵觸發）**：
  - 專案已內建 `.github/workflows/update-meta.yml`，每日 **08:00 與 20:00（UTC+8）** 自動透過 Playwright 抓取最新數據、重建 `data/tft_meta.db` 並推送回 `main`，自動觸發 Vercel 重新部署。
  - 若要在 Vercel 線上網頁直接點擊 **「🔄 一鍵更新數據」** 立即觸發雲端抓取，只需完成一次設定：
    1. 前往 GitHub `Settings → Developer settings → Personal access tokens → Fine-grained tokens` 建立新 Token，Repository access 選擇本專案，權限勾選 **Actions: Read and write**。
    2. 前往 Vercel 專案 `Settings → Environment Variables`，新增 `GITHUB_TOKEN` 並貼上該 Token，重新部署即可。
