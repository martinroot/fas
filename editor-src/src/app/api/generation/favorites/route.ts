import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rows = db().prepare("SELECT template_id FROM favorites WHERE user_id=? ORDER BY created_at DESC").all(user.id) as { template_id: number }[];
  return NextResponse.json({ ids: rows.map((r) => r.template_id) });
}

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { templateId } = await req.json();
  const id = Number(templateId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "templateId required" }, { status: 400 });
  const existing = db().prepare("SELECT 1 FROM favorites WHERE user_id=? AND template_id=?").get(user.id, id);
  if (existing) {
    db().prepare("DELETE FROM favorites WHERE user_id=? AND template_id=?").run(user.id, id);
    return NextResponse.json({ favorite: false, id });
  }
  db().prepare("INSERT INTO favorites(user_id,template_id,created_at) VALUES(?,?,?)")
    .run(user.id, id, new Date().toISOString());
  return NextResponse.json({ favorite: true, id });
}
