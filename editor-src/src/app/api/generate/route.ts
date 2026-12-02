import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";
const CATALOG = process.env.APIMEDIA_CATALOG || "/var/www/apimedia-live/data.json";
const FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";

type Job = {
  id: string; user: string; status: "running" | "done" | "error";
  logs: string[]; result?: any; error?: string; started: number;
};
const jobs = new Map<string, Job>();
const cleanup = new Map<string, string>();

function log(job: Job, msg: string) {
  const line = `[${new Date().toISOString().slice(11, 23)}] ${msg}`;
  job.logs.push(line);
  if (job.logs.length > 240) job.logs.shift();
}
function clean(text: string, max: number): string {
  return text.replace(/[^\p{L}\p{N} .,:;!?()'’/-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function cost(model: string, duration: number): number {
  const flow = /video|hailuo|kling|wan|seedance|grok-imagine-video|veo/i.test(model) ? "video" : "img";
  return flow === "video" ? +(0.02 + 0.05 * duration).toFixed(3) : 0.02;
}

export async function GET(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("jobId");
  if (!id) return NextResponse.json({ error: "jobId required" }, { status: 400 });
  const job = jobs.get(id);
  if (!job || job.user !== user.id) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  return NextResponse.json({ jobId: job.id, status: job.status, logs: job.logs, result: job.result, error: job.error });
}

async function run(job: Job, params: { id: number; duration: number; model: string; userId: string }) {
  let tmp = "";
  try {
    const catalog = JSON.parse(await readFile(CATALOG, "utf8"));
    const tpl = (catalog.posts || []).find((p: any) => p.id === params.id && p.media_type === "video");
    if (!tpl) throw new Error(`Template ${params.id} not found`);
    log(job, `template resolved: #${tpl.id} ${clean(tpl.title_en || tpl.title_ru || "", 60)}`);
    log(job, `model selected: ${params.model}`);
    log(job, `estimate: $${cost(params.model, params.duration).toFixed(3)} (provider estimate, not billing)`);

    const mediaDir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
    const userDir = path.join(mediaDir, params.userId);
    const names = await readdir(userDir).catch(() => [] as string[]);
    const tplPreview = `/var/www/neuralbox-catalog/media/gallery/previews/${params.id}.mp4`;
    const sourcePath = existsSync(tplPreview) ? tplPreview : path.join(userDir, names.find((n) => /\.(mp4|webm|mov)$/i.test(n)) || "");
    if (!existsSync(sourcePath)) throw new Error("No source video available (upload an asset first)");
    log(job, `source: ${sourcePath === tplPreview ? "catalog preview" : path.basename(sourcePath)}`);

    const audio = names.find((n) => /\.mp3$/i.test(n));
    if (audio) log(job, `audio bed: ${audio}`);

    tmp = await mkdtemp(path.join(os.tmpdir(), "fasgen-"));
    cleanup.set(job.id, tmp);
    await writeFile(path.join(tmp, "title.txt"), clean(tpl.title_en || tpl.title_ru || `Template ${params.id}`, 60));
    await writeFile(path.join(tmp, "prompt.txt"), clean(tpl.prompt || "", 58));

    const seconds = params.duration;
    const vertical = Number(tpl.aspect || 0.56) < 1;
    const w = vertical ? 720 : 1280;
    const h = vertical ? 1280 : 720;
    const filter = `[0:v]trim=start=0:duration=${seconds},setpts=PTS-STARTPTS,scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},fps=25,format=yuv420p,` +
      `drawbox=x=40:y=${Math.round(h * 0.12)}:w=${w - 80}:h=150:color=black@0.45:t=fill,` +
      `drawtext=fontfile=${FONT}:textfile=${path.join(tmp, "title.txt")}:fontsize=${vertical ? 48 : 54}:fontcolor=white:x=(w-text_w)/2:y=${Math.round(h * 0.12) + 48},` +
      `drawbox=x=40:y=${Math.round(h * 0.72)}:w=${w - 80}:h=180:color=black@0.45:t=fill,` +
      `drawtext=fontfile=${FONT}:textfile=${path.join(tmp, "prompt.txt")}:fontsize=${vertical ? 28 : 30}:fontcolor=white:x=(w-text_w)/2:y=${Math.round(h * 0.72) + 45}[v]`;
    const outputName = `generated-${params.id}-${Date.now()}.mp4`;
    const output = path.join(userDir, outputName);
    const args = ["-y", "-v", "info", "-stats", "-ss", "1", "-i", sourcePath];
    if (audio) args.push("-i", path.join(userDir, audio));
    args.push("-filter_complex", filter, "-map", "[v]");
    if (audio) args.push("-map", "1:a", "-shortest", "-c:a", "aac", "-b:a", "96k");
    args.push("-t", String(seconds), "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output);
    log(job, `ffmpeg: ${w}x${h}, ${seconds}s, libx264/veryfast`);

    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    child.stdout?.on("data", (b: Buffer) => b.toString().split(/\r?\n/).filter(Boolean).slice(-2).forEach((l) => log(job, l.slice(0, 180))));
    child.stderr?.on("data", (b: Buffer) => b.toString().split(/\r?\n/).filter(Boolean).slice(-3).forEach((l) => log(job, l.slice(0, 180))));
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    if (code !== 0) throw new Error(`ffmpeg exited with code ${code}`);
    log(job, `asset saved: ${outputName}`);
    job.result = {
      asset: {
        name: outputName,
        src: `/editor/media/${encodeURIComponent(`${params.userId}/${outputName}`)}`,
        template: { id: params.id, title: tpl.title_en || tpl.title_ru },
        model: params.model,
        estimateUsd: cost(params.model, params.duration),
      },
    };
    job.status = "done";
    log(job, "DONE");
  } catch (e) {
    job.status = "error";
    job.error = e instanceof Error ? e.message : String(e);
    log(job, `ERROR: ${job.error}`);
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    cleanup.delete(job.id);
  }
}

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const id = Number(body.templateId);
  const duration = Math.min(15, Math.max(4, Number(body.duration) || 6));
  const model = String(body.model || "video").slice(0, 100);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "templateId required" }, { status: 400 });
  const job: Job = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    user: user.id, status: "running", logs: [], started: Date.now() };
  jobs.set(job.id, job);
  log(job, `job ${job.id} created for user ${user.id}`);
  void run(job, { id, duration, model, userId: user.id });
  return NextResponse.json({ jobId: job.id, status: "running" });
}
