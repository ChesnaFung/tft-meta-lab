import { NextRequest, NextResponse } from "next/server";
import { loadCompUnitItems } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const compId = searchParams.get("compId");
    const date = searchParams.get("date") || undefined;

    if (!compId) {
      return NextResponse.json(
        { error: "缺少 compId 查詢參數" },
        { status: 400 }
      );
    }

    const items = await loadCompUnitItems(compId, date);
    return NextResponse.json({ ok: true, comp_id: compId, items });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "讀取陣容出裝數據失敗";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
