import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  return runPatreonScript("--status", 15_000);
}

export async function POST(request: NextRequest) {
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
