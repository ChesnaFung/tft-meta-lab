import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";
import {
  needsPatreonForExplorer,
  runExplorerQueryDirect,
} from "@/lib/explorer";
import { ExplorerFilterInput } from "@/types/meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IS_VERCEL = Boolean(process.env.VERCEL);

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();
    const filters: ExplorerFilterInput[] = Array.isArray(payload?.filters)
      ? payload.filters
      : [];
    const rankGroup = Number.isFinite(Number(payload?.rank_group))
      ? Math.trunc(Number(payload.rank_group))
      : 1;
    const patchId = payload?.patch_id ? Number(payload.patch_id) : undefined;
    const minGames = Number.isFinite(Number(payload?.min_games))
      ? Math.trunc(Number(payload.min_games))
      : 30;

    // 1–3 個正向條件且分段為翡翠+/鑽石+：直接由 Node.js 高速直連查詢（Vercel 與本機皆適用，不需啟動 Python）
    if (!needsPatreonForExplorer(filters, rankGroup)) {
      const directResult = await runExplorerQueryDirect({
        filters,
        rankGroup,
        patchId,
        minGames,
      });
      return NextResponse.json(directResult, {
        status: directResult.ok ? 200 : 400,
      });
    }

    // 4+ 條件 / 排除條件 / 宗師王者分段：雲端 Serverless 無本機 Chrome Session
    if (IS_VERCEL) {
      return NextResponse.json(
        {
          ok: false,
          requires_patreon: true,
          error:
            "此查詢使用了 Patreon 專屬進階功能（超過 3 個疊加條件、排除條件或大師/宗師以上專屬分段）。雲端預覽環境（Vercel）無法保存本機 Patreon Chrome Session；請改用 1–3 個正向條件，或在本機執行 `npm run dev` 並連結 Patreon 帳號。",
        },
        { status: 200 }
      );
    }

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
