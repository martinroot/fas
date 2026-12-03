import { copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { templateId, projectId } = await req.json();
  const id = Number(templateId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "templateId required" }, { status: 400 });

  const catalog = JSON.parse(await (await import("node:fs/promises")).readFile(
    process.env.APIMEDIA_CATALOG || "/var/www/apimedia-live/data.json", "utf8"));
  const post = (catalog.posts || []).find((p: any) => p.id === id);
  if (!post) return NextResponse.json({ error: "Template not found" }, { status: 404 });

  const src = `/var/www/neuralbox-catalog/media/gallery/previews/${id}.mp4`;
  if (!existsSync(src)) return NextResponse.json({ error: "Preview media unavailable" }, { status: 404 });
  const name = `portfolio-${id}-${Date.now()}.mp4`;
  const mediaDir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
  await copyFile(src, path.join(mediaDir, user.id, name));
  const asset = { name, src: `/editor/media/${encodeURIComponent(`${user.id}/${name}`)}`,
    title: post.title_en || post.title_ru || `Template ${id}` };

  let projectName = "";
  if (projectId) {
    const row = db().prepare("SELECT id,name,data FROM projects WHERE id=? AND user_id=?").get(String(projectId), user.id) as
      | { id: string; name: string; data: string } | undefined;
    if (!row) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const data = JSON.parse(row.data || "{}");
    data.portfolioAssets = Array.isArray(data.portfolioAssets) ? data.portfolioAssets : [];
    data.portfolioAssets.push({ name: asset.name, src: asset.src, title: asset.title, templateId: id, addedAt: new Date().toISOString() });
    db().prepare("UPDATE projects SET data=?, updated_at=? WHERE id=? AND user_id=?")
      .run(JSON.stringify(data), new Date().toISOString(), String(projectId), user.id);
    projectName = row.name;
  }
  return NextResponse.json({ ok: true, asset, project: projectName || null });
}
