import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const raw = await readFile("/var/lib/fas-editor/or-catalog.json", "utf8");
    const data = JSON.parse(raw);
    const rows = db().prepare("SELECT model_id,estimate_usd,note FROM model_price_overrides").all() as any[];
    data.priceOverrides = Object.fromEntries(rows.map((r) => [r.model_id, { estimateUsd: r.estimate_usd, note: r.note }]));
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: "Catalog missing", details: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
