import { NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IS_VERCEL = Boolean(process.env.VERCEL);

export async function POST() {
  if (IS_VERCEL) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Vercel 雲端環境不含 Python / Playwright 且檔案系統為唯讀，無法直接抓取並覆寫 SQLite。請在本機執行 `npm run update-data`（或雙擊 `update_meta.bat`）更新 `data/tft_meta.db` 後，再 `git push` 觸發 Vercel 自動重新部署。",
      },
      { status: 400 }
    );
  }

  const scriptPath = path.join(process.cwd(), "scripts", "update_all.py");

  return new Promise<NextResponse>((resolve) => {
    execFile(
      "python",
      [scriptPath],
      { cwd: process.cwd(), timeout: 90_000 },
      (error, stdout, stderr) => {
        if (error) {
          resolve(
            NextResponse.json(
              {
                ok: false,
                error: stderr || error.message || "執行更新腳本失敗",
                stdout,
              },
              { status: 500 }
            )
          );
          return;
        }
        resolve(
          NextResponse.json({
            ok: true,
            message: "已成功從 tactics.tools 抓取最新數據並更新 SQLite 數據庫！",
            stdout,
          })
        );
      }
    );
  });
}
