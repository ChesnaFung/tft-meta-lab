import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();
    const scriptPath = path.join(process.cwd(), "scripts", "query_explorer.py");
    const jsonArg = JSON.stringify(payload);

    return new Promise<NextResponse>((resolve) => {
      execFile(
        "python",
        [scriptPath, "--query-json", jsonArg],
        { cwd: process.cwd(), timeout: 45_000, maxBuffer: 10 * 1024 * 1024 },
        (error, stdout, stderr) => {
          const lines = (stdout || "").trim().split(/\r?\n/).filter(Boolean);
          const lastJsonLine = [...lines]
            .reverse()
            .find((l) => l.trim().startsWith("{"));

          if (lastJsonLine) {
            try {
              const parsed = JSON.parse(lastJsonLine);
              resolve(
                NextResponse.json(parsed, {
                  status: parsed.ok || parsed.requires_patreon ? 200 : 400,
                })
              );
              return;
            } catch {
              // fallback below
            }
          }

          resolve(
            NextResponse.json(
              {
                ok: false,
                error: stderr || error?.message || "Explorer 查詢失敗",
              },
              { status: 500 }
            )
          );
        }
      );
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "查詢請求格式無效";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
