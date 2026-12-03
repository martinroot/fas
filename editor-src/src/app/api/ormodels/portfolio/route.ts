import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const model = (req.nextUrl.searchParams.get("model") || "").slice(0, 200);
  if (!model) return NextResponse.json({ error: "model required" }, { status: 400 });
  const rows = db().prepare("SELECT model_id,prompt,kind,asset_src,text_output,cost,created_at FROM model_portfolio WHERE model_id=? ORDER BY created_at DESC").all(model);
  return NextResponse.json({ entries: rows });
}

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json();
  const model = String(b.model || "").slice(0, 200);
  const prompt = String(b.prompt || "").slice(0, 4000);
  if (!model || !prompt) return NextResponse.json({ error: "model and prompt required" }, { status: 400 });
  db().prepare(`INSERT INTO model_portfolio(model_id,prompt,kind,asset_src,text_output,cost,created_at,generated_by)
    VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(model_id,prompt) DO UPDATE SET kind=excluded.kind, asset_src=excluded.asset_src,
      text_output=excluded.text_output, cost=excluded.cost, created_at=excluded.created_at, generated_by=excluded.generated_by`)
    .run(model, prompt, String(b.kind || ""), b.assetSrc || null, b.textOutput || null,
      Number(b.cost) || 0, new Date().toISOString(), user.id);
  return NextResponse.json({ ok: true });
}
