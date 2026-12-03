import { NextRequest, NextResponse } from "next/server";
import { db, userFromRequest } from "@/lib/auth";
import { orFetch, orKey, saveAsset } from "@/lib/orclient";
import { orJobs, orLog, type OrJob } from "@/lib/orjobs";

export const runtime = "nodejs";

async function debugOf(res: Response) {
  const text = await res.text();
  try { return { status: res.status, json: JSON.parse(text) }; }
  catch { return { status: res.status, text: text.slice(0, 600) }; }
}

function observe(model: string, kind: string, cost: any) {
  const n = Number(cost);
  if (!model || !Number.isFinite(n) || n <= 0) return;
  db().prepare("INSERT INTO model_cost_observations(model_id,cost,kind,created_at) VALUES(?,?,?,?)")
    .run(model, n, kind, new Date().toISOString());
}

function extension(ct: string, fallback: string) {
  if (ct.includes("png")) return "png";
  if (ct.includes("jpeg")) return "jpg";
  if (ct.includes("webp")) return "webp";
  if (ct.includes("mpeg") || ct.includes("mp3")) return "mp3";
  if (ct.includes("wav")) return "wav";
  return fallback;
}

export async function POST(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json();
  const kind = String(b.kind || "text");
  const model = String(b.model || "");
  const prompt = String(b.prompt || "").slice(0, 12000);
  const logs: string[] = [];
  const note = (m: string) => logs.push(`[${new Date().toISOString().slice(11, 23)}] ${m}`);
  if (!model) return NextResponse.json({ error: "model required" }, { status: 400 });

  try {
    note(`kind=${kind} model=${model} promptChars=${prompt.length}`);

    if (kind === "image") {
      const res = await orFetch("/images", { method: "POST", body: JSON.stringify({
        model, prompt, response_format: "url", n: 1,
        ...(b.aspect ? { aspect_ratio: b.aspect } : {}),
      }) });
      const d = await debugOf(res);
      note(`POST /images -> ${d.status}`);
      if (!res.ok) return NextResponse.json({ error: "Image API error", debug: logs, detail: d }, { status: 502 });
      const item = d.json?.data?.[0] || {};
      let bytes: Uint8Array | null = null;
      let ext = "png";
      if (item.url) {
        const file = await fetch(item.url);
        ext = extension(file.headers.get("content-type") || "", "png");
        bytes = new Uint8Array(await file.arrayBuffer());
      } else if (item.b64_json) {
        bytes = new Uint8Array(Buffer.from(item.b64_json, "base64"));
      }
      if (!bytes) return NextResponse.json({ error: "No image returned", debug: logs, detail: d }, { status: 502 });
      const asset = await saveAsset(user.id, bytes, ext, "or-image");
      note(`saved asset ${asset.name} (${bytes.length} bytes)`);
      observe(model, "image", d.json?.usage?.cost);
      return NextResponse.json({ ok: true, asset, usage: d.json?.usage, debug: logs });
    }

    if (kind === "voice") {
      const res = await orFetch("/audio/speech", { method: "POST", body: JSON.stringify({
        model, input: prompt, response_format: "mp3", output_delivery: "stream",
        ...(b.voice ? { voice: b.voice } : {}),
        ...(b.instructions ? { instructions: b.instructions } : {}),
      }) });
      note(`POST /audio/speech -> ${res.status} ${res.headers.get("content-type") || ""}`);
      if (!res.ok) return NextResponse.json({ error: "Speech API error", debug: logs, detail: await debugOf(res) }, { status: 502 });
      const bytes = new Uint8Array(await res.arrayBuffer());
      const asset = await saveAsset(user.id, bytes, "mp3", "or-voice");
      note(`saved asset ${asset.name} (${bytes.length} bytes)`);
      return NextResponse.json({ ok: true, asset, debug: logs });
    }

    if (kind === "music") {
      const res = await orFetch("/chat/completions", { method: "POST", body: JSON.stringify({
        model, messages: [{ role: "user", content: prompt }], modalities: ["audio"], stream: true,
      }) });
      note(`POST /chat/completions(stream) -> ${res.status}`);
      if (!res.ok) return NextResponse.json({ error: "Music API error", debug: logs, detail: await debugOf(res) }, { status: 502 });
      const body = await res.text();
      let audioData = "";
      let text = "";
      let usage: any = null;
      for (const line of body.split(/\r?\n/)) {
        if (!line.startsWith("data: ")) continue;
        try {
          const ev = JSON.parse(line.slice(6));
          const delta = (ev.choices || [{}])[0]?.delta || {};
          if (delta.audio?.data) audioData += delta.audio.data;
          if (delta.content) text += delta.content;
          if (ev.usage) usage = ev.usage;
        } catch { /* ignore keepalive */ }
      }
      note(`audio bytes(base64)=${audioData.length}`);
      let asset = null;
      if (audioData) {
        const clean = audioData.includes(",") && audioData.startsWith("data:") ? audioData.split(",").slice(1).join(",") : audioData;
        const bytes = new Uint8Array(Buffer.from(clean, "base64"));
        asset = await saveAsset(user.id, bytes, "wav", "or-music");
        note(`saved audio asset ${asset.name} (${bytes.length} bytes)`);
      }
      observe(model, "music", usage?.cost);
      return NextResponse.json({ ok: true, asset, text: text.slice(0, 3000) || undefined, usage, debug: logs });
    }

    if (kind === "text") {
      const res = await orFetch("/chat/completions", { method: "POST", body: JSON.stringify({
        model, messages: [{ role: "user", content: prompt }],
      }) });
      const d = await debugOf(res);
      note(`POST /chat/completions -> ${d.status}`);
      if (!res.ok) return NextResponse.json({ error: "Chat API error", debug: logs, detail: d }, { status: 502 });
      const msg = d.json?.choices?.[0]?.message || {};
      observe(model, "text", d.json?.usage?.cost);
      return NextResponse.json({ ok: true, text: typeof msg.content === "string" ? msg.content.slice(0, 6000) : JSON.stringify(msg).slice(0, 3000),
        usage: d.json?.usage, debug: logs });
    }

    if (kind === "stt") {
      const audioUrl = String(b.audioUrl || "");
      if (!/^https?:\/\//.test(audioUrl)) return NextResponse.json({ error: "audioUrl required" }, { status: 400 });
      const file = await fetch(audioUrl);
      const bytes = await file.arrayBuffer();
      const form = new FormData();
      form.append("model", model);
      form.append("file", new Blob([bytes], { type: file.headers.get("content-type") || "audio/mpeg" }), "audio.mp3");
      const key = await orKey();
      const res = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
        method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form,
      });
      const d = await debugOf(res);
      note(`POST /audio/transcriptions -> ${d.status}`);
      if (!res.ok) return NextResponse.json({ error: "STT API error", debug: logs, detail: d }, { status: 502 });
      return NextResponse.json({ ok: true, text: (d.json?.text || JSON.stringify(d.json)).slice(0, 8000), debug: logs });
    }

    if (kind === "video") {
      const payload: any = { model, prompt, duration: Number(b.duration) || 5, aspect_ratio: b.aspect || "16:9" };
      // Clamp to the values this model actually supports (e.g. Gemini Omni: 3–15s, 360p/720p/1080p/4K).
      if (Array.isArray(b.durations) && b.durations.length) {
        const want = Number(payload.duration);
        payload.duration = b.durations.reduce((best: number, x: number) =>
          Math.abs(Number(x) - want) < Math.abs(best - want) ? Number(x) : best, Number(b.durations[0]));
      }
      if (Array.isArray(b.resolutions) && b.resolutions.length) {
        payload.resolution = b.resolutions.includes(b.resolution) ? b.resolution :
          (b.resolutions.includes("360p") ? "360p" : b.resolutions[0]);
      }
      if (b.generateAudio === true) payload.generate_audio = true;
      note("video params: " + JSON.stringify({ duration: payload.duration, resolution: payload.resolution, aspect: payload.aspect_ratio }));
      const res = await orFetch("/videos", { method: "POST", body: JSON.stringify(payload) });
      const d = await debugOf(res);
      note(`POST /videos -> ${d.status}`);
      if (!res.ok) {
        const msg = d?.json?.error?.message || d?.text || "Video API error";
        note(`OPENROUTER ERROR: ${msg}`);
        return NextResponse.json({ error: msg, debug: logs, detail: d }, { status: 502 });
      }
      const id = String(d.json?.id || d.json?.job_id || "");
      if (!id) return NextResponse.json({ error: "No job id", detail: d, debug: logs }, { status: 502 });
      const job: OrJob = { id: `or-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        user: user.id, status: "running" as const, logs: [...logs, `video job submitted: ${id}`], started: Date.now() };
      orJobs.set(job.id, job);
      const poll = async () => {
        for (let i = 0; i < 120; i++) {
          await new Promise((r) => setTimeout(r, 2500));
          try {
            const s = await orFetch(`/videos/${id}`);
            const j = await s.json();
            orLog(job, `status ${j?.status || "unknown"} (${i + 1})`);
            if (j?.status === "completed" || j?.status === "succeeded" || j?.status === "done") {
              const candidates = [...(j.urls || []), ...(j.unsigned_urls || []),
                ...((j.output || j.outputs || j.result || []).map((x: any) => typeof x === "string" ? x : x?.url))];
              const url = candidates.find(Boolean);
              let asset = null;
              if (url) {
                try {
                  const headers = new Headers();
                  if (String(url).includes("openrouter.ai")) headers.set("Authorization", `Bearer ${await orKey()}`);
                  const f = await fetch(url, { headers });
                  if (!f.ok) throw new Error(`download ${f.status}`);
                  asset = await saveAsset(user.id, new Uint8Array(await f.arrayBuffer()), "mp4", "or-video");
                  orLog(job, `saved ${asset.name}`);
                } catch (e) { orLog(job, `result download failed: ${String(e).slice(0, 120)}`); }
              }
              observe(model, "video", j?.usage?.cost);
              job.result = { asset, url, raw: j };
              job.status = "done"; return;
            }
            if (["failed", "cancelled", "expired", "error"].includes(String(j?.status || ""))) {
              job.error = JSON.stringify(j).slice(0, 500); job.status = "error"; return;
            }
          } catch (e) { orLog(job, `poll error: ${String(e).slice(0, 120)}`); }
        }
        job.status = "error"; job.error = "timeout";
      };
      void poll();
      return NextResponse.json({ ok: true, jobId: job.id, status: "running", debug: logs });
    }

    return NextResponse.json({ error: "Unknown kind" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e), debug: logs }, { status: 500 });
  }
}
