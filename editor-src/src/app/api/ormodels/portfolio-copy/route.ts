import { copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { assetSrc, projectId, title } = await req.json();
  const src = String(assetSrc || "");
  if (!src.startsWith("/editor/media/")) return NextResponse.json({ error: "Invalid assetSrc" }, { status: 400 });
  const key = decodeURIComponent(src.slice("/editor/media/".length));
  if (!/^[a-zA-Z0-9_/-]+\.[a-zA-Z0-9]+$/.test(key) || key.includes(".."))
    return NextResponse.json({ error: "Invalid key" }, { status: 400 });
  const mediaDir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
  const from = path.join(mediaDir, key);
  if (!existsSync(from)) return NextResponse.json({ error: "Source asset missing" }, { status: 404 });
  const ext = path.extname(key).slice(1) || "mp4";
  const name = `portfolio-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  await copyFile(from, path.join(mediaDir, user.id, name));
  const asset = { name, src: `/editor/media/${encodeURIComponent(`${user.id}/${name}`)}`, title: String(title || name) };

  let projectName = "";
  if (projectId) {
    const row = db().prepare("SELECT id,name,data FROM projects WHERE id=? AND user_id=?").get(String(projectId), user.id) as
      | { id: string; name: string; data: string } | undefined;
    if (!row) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const data = JSON.parse(row.data || "{}");
    data.portfolioAssets = Array.isArray(data.portfolioAssets) ? data.portfolioAssets : [];
    data.portfolioAssets.push({ ...asset, addedAt: new Date().toISOString() });
    db().prepare("UPDATE projects SET data=?,updated_at=? WHERE id=? AND user_id=?")
      .run(JSON.stringify(data), new Date().toISOString(), String(projectId), user.id);
    projectName = row.name;
  }
  return NextResponse.json({ ok: true, asset, project: projectName || null });
}
