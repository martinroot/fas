import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";
const CATALOG = process.env.APIMEDIA_CATALOG || "/var/www/apimedia-live/data.json";
const FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";

function clean(text: string, max: number): string {
  return text.replace(/[^\p{L}\p{N} .,:;!?()'’/-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let tmp = "";
  try {
    const { templateId, duration } = await req.json();
    const id = Number(templateId);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "templateId required" }, { status: 400 });
    const catalog = JSON.parse(await readFile(CATALOG, "utf8"));
    const tpl = (catalog.posts || []).find((p: any) => p.id === id && p.media_type === "video");
    if (!tpl) return NextResponse.json({ error: "Template not found" }, { status: 404 });

    const mediaDir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
    const userDir = path.join(mediaDir, user.id);
    const names = await readdir(userDir).catch(() => [] as string[]);
    const tplPreview = `/var/www/neuralbox-catalog/media/gallery/previews/${id}.mp4`;
    const sourcePath = existsSync(tplPreview)
      ? tplPreview
      : path.join(userDir, names.find((n) => /\.(mp4|webm|mov)$/i.test(n)) || "");
    if (!existsSync(sourcePath))
      return NextResponse.json({ error: "Upload a video asset first" }, { status: 400 });
    const audio = names.find((n) => /\.mp3$/i.test(n));

    const seconds = Math.min(15, Math.max(4, Number(duration) || 6));
    tmp = await mkdtemp(path.join(os.tmpdir(), "fasgen-"));
    const titleFile = path.join(tmp, "title.txt");
    const promptFile = path.join(tmp, "prompt.txt");
    await writeFile(titleFile, clean(tpl.title_en || tpl.title_ru || `Template ${id}`, 60));
    await writeFile(promptFile, clean(tpl.prompt || "", 58));

    const vertical = Number(tpl.aspect || 0.56) < 1;
    const w = vertical ? 720 : 1280;
    const h = vertical ? 1280 : 720;
    const f = `black@0.45`;
    const filter = `[0:v]trim=start=0:duration=${seconds},setpts=PTS-STARTPTS,scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},fps=25,format=yuv420p,` +
      `drawbox=x=40:y=${Math.round(h * 0.12)}:w=${w - 80}:h=150:color=${f}:t=fill,` +
      `drawtext=fontfile=${FONT}:textfile=${titleFile}:fontsize=${vertical ? 48 : 54}:fontcolor=white:x=(w-text_w)/2:y=${Math.round(h * 0.12) + 48},` +
      `drawbox=x=40:y=${Math.round(h * 0.72)}:w=${w - 80}:h=180:color=${f}:t=fill,` +
      `drawtext=fontfile=${FONT}:textfile=${promptFile}:fontsize=${vertical ? 28 : 30}:fontcolor=white:x=(w-text_w)/2:y=${Math.round(h * 0.72) + 45}[v]`;
    const outputName = `generated-${id}-${Date.now()}.mp4`;
    const output = path.join(userDir, outputName);
    const args = ["-y", "-v", "error", "-ss", "1", "-i", sourcePath];
    if (audio) args.push("-i", path.join(userDir, audio));
    args.push("-filter_complex", filter, "-map", "[v]");
    if (audio) args.push("-map", "1:a", "-shortest", "-c:a", "aac", "-b:a", "96k");
    args.push("-t", String(seconds), "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output);

    const run = spawnSync("ffmpeg", args, { encoding: "utf8", timeout: 120000, maxBuffer: 4 * 1024 * 1024 });
    if (run.error || run.status !== 0)
      return NextResponse.json({ error: "Render failed", details: (run.stderr || String(run.error || "")).slice(-400) }, { status: 500 });

    return NextResponse.json({
      ok: true,
      asset: {
        name: outputName,
        src: `/editor/media/${encodeURIComponent(`${user.id}/${outputName}`)}`,
        template: { id, title: tpl.title_en || tpl.title_ru, model: tpl.model },
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Generation failed" }, { status: 500 });
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}
