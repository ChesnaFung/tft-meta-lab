import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IS_VERCEL = Boolean(process.env.VERCEL);

function cloudPatreonResponse() {
  return NextResponse.json({
    connected: false,
    has_storage_state: false,
    tier: null,
    updated_at: null,
    message:
      "Vercel 雲端部署環境為唯讀無頭環境，不支援本機 Chrome Patreon 授權；1–3 條件 Explorer 仍可直接使用。",
  });
}

function runPatreonScript(flag: "--status" | "--login" | "--logout", timeoutMs: number) {
  const scriptPath = path.join(process.cwd(), "scripts", "patreon_auth.py");
  return new Promise<NextResponse>((resolve) => {
    execFile(
      "python",
      [scriptPath, flag],
      { cwd: process.cwd(), timeout: timeoutMs },
      (error, stdout, stderr) => {
        const lines = (stdout || "").trim().split(/\r?\n/).filter(Boolean);
        const lastJsonLine = [...lines]
          .reverse()
          .find((l) => l.trim().startsWith("{"));

        if (lastJsonLine) {
          try {
            const parsed = JSON.parse(lastJsonLine);
            resolve(NextResponse.json(parsed));
            return;
          } catch {
            // fallback below
          }
        }

        if (error) {
          resolve(
            NextResponse.json(
              {
                connected: false,
                error: stderr || error.message || "執行 Patreon 授權腳本失敗",
              },
              { status: 500 }
            )
          );
          return;
        }

        resolve(
          NextResponse.json({
            connected: false,
            message: stdout || "已完成操作",
          })
        );
      }
    );
  });
}

export async function GET() {
  if (IS_VERCEL) {
    return cloudPatreonResponse();
  }
  return runPatreonScript("--status", 15_000);
}

export async function POST(request: NextRequest) {
  if (IS_VERCEL) {
    return cloudPatreonResponse();
  }
  try {
    const body = await request.json().catch(() => ({}));
    const action = body?.action === "logout" ? "--logout" : "--login";
    const timeout = action === "--login" ? 250_000 : 15_000;
    return runPatreonScript(action, timeout);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Patreon 操作失敗";
    return NextResponse.json({ connected: false, error: msg }, { status: 500 });
  }
}
