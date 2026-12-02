import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

const CATALOG = process.env.APIMEDIA_CATALOG || "/var/www/apimedia-live/data.json";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const raw = await readFile(CATALOG, "utf8");
    const data = JSON.parse(raw);
    const topics = data.topics || {};
    const templates = (data.posts || [])
      .filter((p: any) => p.media_type === "video" && p.prompt && p.status === "approved")
      .slice(0, 160)
      .map((p: any) => {
        const mirror = "/var/www/neuralbox-catalog/media";
        const thumbPath = p.thumb && typeof p.thumb === "string"
          ? mirror + p.thumb.replace(/^https?:\/\/cdn\.neuralbox\.io/, "") : "";
        const localThumb = thumbPath && existsSync(thumbPath)
          ? "/editor/template-media" + p.thumb.replace(/^https?:\/\/cdn\.neuralbox\.io/, "")
          : existsSync(`${mirror}/gallery/refthumbs/${p.id}-0.webp`)
            ? `/editor/template-media/gallery/refthumbs/${p.id}-0.webp` : "";
        const localPreview = existsSync(`${mirror}/gallery/previews/${p.id}.mp4`)
          ? `/editor/template-media/gallery/previews/${p.id}.mp4` : "";
        const mapMaterial = (url: string, label: string) => {
          const rel = String(url).replace(/^https?:\/\/cdn\.neuralbox\.io/, "");
          const local = rel && existsSync(mirror + rel);
          const ext = (String(url).split("?")[0].split(".").pop() || "").toLowerCase();
          const isVideo = ["mp4", "mov", "webm"].includes(ext);
          const cached = `/var/lib/fas-editor/template-video/${p.id}.mp4`;
          return {
            url: isVideo && local
              ? (existsSync(cached) ? `/editor/template-video/${p.id}.mp4` : `/editor/api/generation/video?templateId=${p.id}`)
              : (local ? `/editor/template-media${rel}` : String(url)),
            local: Boolean(local),
            kind: isVideo ? "video" : "image",
            label,
            needsResolve: isVideo && local && !existsSync(cached),
          };
        };
        const inputs = (p.input_urls || []).filter((u: any) => typeof u === "string" && u);
        const refs = (p.refs || []).filter((u: any) => typeof u === "string" && u);
        const sourceVideo = p.params?.input?.video_url || "";
        const materials: any[] = [];
        if (sourceVideo) materials.push(mapMaterial(sourceVideo, "Исходное видео"));
        inputs.forEach((u: string, i: number) => materials.push(mapMaterial(u, `Референс ${i + 1}`)));
        // refs are usually downscaled duplicates of input_urls — keep them only when there are fewer inputs
        if (refs.length > inputs.length) refs.slice(inputs.length).forEach((u: string, i: number) => materials.push(mapMaterial(u, `Референс ${inputs.length + i + 1}`)));
        return {
        id: p.id,
        title: p.title_en || p.title_ru || `Template ${p.id}`,
        description: p.description_en || p.description_ru || "",
        prompt: String(p.prompt).slice(0, 600),
        model: p.model || "",
        topics: p.topics || [],
        topicNames: (p.topics || []).map((t: string) => topics[t] || t),
          thumb: localThumb || p.thumb || "",
          preview: localPreview || p.preview || "",
          localPreview: localPreview ? `${mirror}/gallery/previews/${p.id}.mp4` : "",
          likes: Number(p.like_count || 0),
          materials,
          aspect: p.aspect || 0.5625,
        };
      });
    return NextResponse.json({ source: "apimedia.live", count: templates.length, templates });
  } catch (e) {
    return NextResponse.json({ error: "Catalog unavailable", details: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
