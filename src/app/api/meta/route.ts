import { NextRequest, NextResponse } from "next/server";
import { loadMockMeta, loadSqliteMeta } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode");
    const date = searchParams.get("date") || undefined;

    if (mode === "mock") {
      const mockData = loadMockMeta();
      return NextResponse.json(mockData);
    }

    const data = await loadSqliteMeta(date);
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "讀取數據庫時發生未知錯誤";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
