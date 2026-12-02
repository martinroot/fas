import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";
const MIRROR = "/var/www/neuralbox-catalog/media";
const CACHE = "/var/lib/fas-editor/template-video";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number(req.nextUrl.searchParams.get("templateId"));
  if (!Number.isInteger(id)) return NextResponse.json({ error: "templateId required" }, { status: 400 });
  const out = `${CACHE}/${id}.mp4`;
  if (existsSync(out)) return NextResponse.json({ url: `/editor/template-video/${id}.mp4` });
  const catalog = JSON.parse(await readFile(process.env.APIMEDIA_CATALOG || "/var/www/apimedia-live/data.json", "utf8"));
  const post = (catalog.posts || []).find((p: any) => p.id === id);
  if (!post) return NextResponse.json({ error: "Template not found" }, { status: 404 });
  const rel = String(post.params?.input?.video_url || "").replace(/^https?:\/\/cdn\.neuralbox\.io/, "");
  const src = MIRROR + rel;
  if (!rel || !existsSync(src))
    return NextResponse.json({ url: `/editor/template-media/gallery/previews/${id}.mp4` });
  await mkdir(CACHE, { recursive: true });
  const tmp = `${CACHE}/${id}.${Date.now()}.tmp.mp4`;
  const run = spawn("ffmpeg", ["-y", "-v", "error", "-i", src, "-c", "copy", "-movflags", "+faststart", tmp]);
  const err = await new Promise<string>((resolve) => {
    let buf = "";
    run.stderr?.on("data", (b: Buffer) => { buf += b.toString(); });
    run.on("close", () => resolve(buf));
  });
  if (!existsSync(tmp)) return NextResponse.json({ error: "Video remux failed", details: err.slice(-300) }, { status: 500 });
  await rename(tmp, out);
  return NextResponse.json({ url: `/editor/template-video/${id}.mp4` });
}
