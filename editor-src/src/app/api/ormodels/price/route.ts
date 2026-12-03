import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const model = (req.nextUrl.searchParams.get("model") || "").slice(0, 200);
  if (!model) return NextResponse.json({ error: "model required" }, { status: 400 });
  const override = db().prepare("SELECT model_id,estimate_usd,note,updated_at FROM model_price_overrides WHERE model_id=?").get(model) || null;
  const obs = db().prepare("SELECT cost,created_at FROM model_cost_observations WHERE model_id=? ORDER BY created_at DESC LIMIT 20").all(model) as { cost: number; created_at: string }[];
  const costs = obs.map((o) => Number(o.cost)).filter((n) => n > 0);
  return NextResponse.json({
    override,
    observed: {
      count: costs.length,
      last: costs[0] ?? null,
      avg: costs.length ? +(costs.reduce((a, b) => a + b, 0) / costs.length).toFixed(6) : null,
      min: costs.length ? Math.min(...costs) : null,
      max: costs.length ? Math.max(...costs) : null,
    },
  });
}

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json();
  const model = String(b.model || "").slice(0, 200);
  const estimate = Number(b.estimateUsd);
  if (!model || !Number.isFinite(estimate) || estimate < 0)
    return NextResponse.json({ error: "model and valid estimateUsd required" }, { status: 400 });
  db().prepare(`INSERT INTO model_price_overrides(model_id,estimate_usd,note,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(model_id) DO UPDATE SET estimate_usd=excluded.estimate_usd, note=excluded.note, updated_at=excluded.updated_at`)
    .run(model, estimate, String(b.note || "").slice(0, 300), new Date().toISOString());
  return NextResponse.json({ ok: true, model, estimateUsd: estimate });
}
