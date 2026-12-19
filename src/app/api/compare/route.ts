import { NextRequest, NextResponse } from "next/server";
import { loadPatchComparison } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const fromDate = searchParams.get("from") || undefined;
    const toDate = searchParams.get("to") || undefined;
    const data = await loadPatchComparison(fromDate, toDate);
    return NextResponse.json(data);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "載入雙版本對比數據失敗";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
