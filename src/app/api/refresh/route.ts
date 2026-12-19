import { NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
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
