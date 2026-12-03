"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";

type M = { id: string; name: string; cat: string; desc: string; price: any; skus: any;
  resolutions: any; durations: any; aspects: any; voices: any; params: string[]; endpoints: string[];
  modalities?: string; context?: number; input_modalities?: any[]; output_modalities?: any[]; limits?: any };

export default function ModelDetail() {
  const params = useParams<{ id: string[] | string }>();
  const parts = Array.isArray(params.id) ? params.id : [params.id || ""];
  const id = parts.map((x) => { try { return decodeURIComponent(x); } catch { return x; } }).join("/");
  const [model, setModel] = useState<M | null>(null);
  const [prompt, setPrompt] = useState("A cinematic close-up of a glowing serum bottle, soft studio light, vertical 9:16");
  const [voice, setVoice] = useState("");
  const [aspect, setAspect] = useState("9:16");
  const [resolution, setResolution] = useState("720p");
  const [duration, setDuration] = useState(5);
  const [audioUrl, setAudioUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [projects, setProjects] = useState<any[]>([]);
  const [targetProject, setTargetProject] = useState("");
  const [portfolio, setPortfolio] = useState<any[]>([]);
  const [portfolioStatus, setPortfolioStatus] = useState("");

  useEffect(() => {
    fetch("/editor/api/ormodels").then((r) => r.json()).then((d) => {
      const all: M[] = [];
      Object.entries(d.groups || {}).forEach(([k, v]: any) => v.forEach((m: any) => all.push({ ...m, cat: k })));
      const found = all.find((m) => m.id === id) || null;
      setModel(found);
      if (found?.voices?.values?.length) setVoice(found.voices.values[0]);
    });
  }, [id]);

  useEffect(() => {
    fetch("/editor/api/projects").then((r) => r.json()).then((d) => setProjects(d.projects || []));
    fetch("/editor/api/generation/templates").then((r) => r.json()).then((d) => setPortfolio((d.templates || []).slice(0, 24)));
  }, []);

  async function addToProject(t: any) {
    setPortfolioStatus(`Adding ${t.title}…`);
    try {
      const r = await fetch("/editor/api/ormodels/portfolio-add", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: t.id, projectId: targetProject || undefined }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed");
      setPortfolioStatus(`Added ${d.asset.name}${d.project ? ` to «${d.project}»` : " to assets"}`);
    } catch (e) { setPortfolioStatus(`Error: ${String(e)}`); }
  }

  const price = useMemo(() => {
    if (!model) return "—";
    const p = model.price || {};
    if (model.skus && Object.keys(model.skus).length) {
      const v = Object.values(model.skus).filter((x) => !Number.isNaN(Number(x))).map((x) => Number(x));
      if (v.length) return `$${Math.min(...v)} / unit (${Object.keys(model.skus)[0]})`;
    }
    if (p.image_output) return `$${p.image_output} / image token`;
    if (p.prompt) return `in $${p.prompt} · out $${p.completion} / token`;
    return "see OpenRouter";
  }, [model]);

  async function run() {
    if (!model) return;
    setBusy(true); setError(""); setResult(null); setLogs(["starting…"]);
    try {
      const body: any = { kind: model.cat, model: model.id, prompt, aspect, resolution, duration,
        resolutions: model.resolutions || [] };
      if (voice) body.voice = voice;
      if (audioUrl) body.audioUrl = audioUrl;
      const r = await fetch("/editor/api/ormodels/test", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const d = await r.json();
      setLogs(d.debug || []);
      if (!r.ok) { setError(d.error || "Request failed"); setBusy(false); return; }
      setResult(d);
      if (d.jobId) {
        const tick = async () => {
          const s = await fetch(`/editor/api/ormodels/job?jobId=${d.jobId}`).then((x) => x.json());
          setLogs(s.logs || []);
          if (s.status === "running") setTimeout(tick, 1200);
          else {
            setBusy(false);
            if (s.status === "done") setResult(s.result); else setError(s.error || "Job failed");
          }
        };
        setTimeout(tick, 1200);
      } else setBusy(false);
    } catch (e) { setError(String(e)); setBusy(false); }
  }

  if (!model) return <main className="min-h-screen bg-neutral-950 p-8 text-neutral-300">Loading model…</main>;

  return (
    <main className="min-h-screen bg-[#0b0b0e] text-neutral-100">
      <div className="mx-auto max-w-5xl px-6 pb-16 pt-7 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10px] tracking-[0.2em] uppercase text-neutral-600">{model.cat} / model</div>
            <h1 className="mt-1 text-xl font-semibold">{model.name}</h1>
            <div className="mt-1 font-mono text-[11px] text-neutral-500">{model.id}</div>
          </div>
          <Link href="/models" className="rounded-lg border border-neutral-800 px-4 py-2 text-xs text-neutral-300 hover:border-neutral-600">← All models</Link>
        </header>

        <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
          <section className="space-y-3 rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4">
            <div className="text-[10px] uppercase tracking-wider text-neutral-500">About</div>
            <p className="text-xs leading-relaxed text-neutral-400">{model.desc || "No description provided."}</p>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg bg-neutral-950 p-2"><div className="text-neutral-600">Price</div><div className="text-emerald-300">{price}</div></div>
              <div className="rounded-lg bg-neutral-950 p-2"><div className="text-neutral-600">Modalities</div><div>{model.modalities || "—"}</div></div>
              <div className="rounded-lg bg-neutral-950 p-2"><div className="text-neutral-600">Endpoints</div><div className="truncate">{(model.endpoints || []).slice(0, 2).join(", ") || "—"}</div></div>
              <div className="rounded-lg bg-neutral-950 p-2"><div className="text-neutral-600">Context</div><div>{model.context || "—"}</div></div>
            </div>

            <div className="text-[10px] uppercase tracking-wider text-neutral-500 pt-2">Test prompt</div>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5}
              className="w-full rounded-lg border border-neutral-800 bg-neutral-950 p-3 text-xs outline-none focus:border-neutral-600" />

            {model.cat === "voice" && (
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[10px] text-neutral-500">Voice
                  {model.voices?.values?.length ? (
                    <select value={voice} onChange={(e) => setVoice(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]">
                      {model.voices.values.map((v: string) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  ) : <input value={voice} onChange={(e) => setVoice(e.target.value)} placeholder="voice id" className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]" />}
                </label>
                <label className="text-[10px] text-neutral-500">Notes<input value="" readOnly placeholder="optional delivery notes" className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]" /></label>
              </div>
            )}
            {model.cat === "video" && (
              <div className="grid grid-cols-3 gap-2">
                <label className="text-[10px] text-neutral-500">Seconds<input type="number" min={2} max={30} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]" /></label>
                <label className="text-[10px] text-neutral-500">Resolution<select value={resolution} onChange={(e) => setResolution(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]">{(model.resolutions || ["480p", "720p", "1080p"]).map((r: string) => <option key={r}>{r}</option>)}</select></label>
                <label className="text-[10px] text-neutral-500">Aspect<select value={aspect} onChange={(e) => setAspect(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]">{(model.aspects || ["16:9", "9:16", "1:1"]).map((r: string) => <option key={r}>{r}</option>)}</select></label>
              </div>
            )}
            {model.cat === "image" && (
              <label className="block text-[10px] text-neutral-500">Aspect<select value={aspect} onChange={(e) => setAspect(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]">{["1:1", "9:16", "16:9", "4:3", "3:4"].map((r) => <option key={r}>{r}</option>)}</select></label>
            )}
            {model.cat === "stt" && (
              <label className="block text-[10px] text-neutral-500">Public audio URL<input value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} placeholder="https://…/audio.mp3" className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-2 text-[11px]" /></label>
            )}

            <button disabled={busy} onClick={run} className="w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-neutral-900 disabled:opacity-50">
              {busy ? "Running…" : `Run test · ${model.cat}`}
            </button>
            {error && <p className="text-[11px] text-red-400">{error}</p>}
          </section>

          <aside className="space-y-3">
            <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4">
              <div className="mb-2 text-[10px] uppercase tracking-wider text-neutral-500">Result</div>
              {!result && <p className="text-[11px] text-neutral-600">Пока пусто. Нажми Run test — результат сохранится в ассеты.</p>}
              {result?.asset?.src && (
                <div className="space-y-2">
                  {model.cat === "image" ? <img src={result.asset.src} alt="" className="w-full rounded-lg" /> : null}
                  {["voice", "music"].includes(model.cat) ? <audio controls src={result.asset.src} className="w-full" /> : null}
                  {model.cat === "video" ? <video controls src={result.asset.src} className="w-full rounded-lg" /> : null}
                  <Link href="/" className="inline-block rounded-lg bg-white px-3 py-2 text-[11px] font-semibold text-neutral-900">Open in editor →</Link>
                </div>
              )}
              {result?.text && <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-black/50 p-3 text-[11px] text-neutral-300">{result.text}</pre>}
              {result?.usage && <div className="text-[10px] text-emerald-300">cost: ${result.usage?.cost ?? "?"}</div>}
            </div>
            <div className="rounded-2xl border border-neutral-800 bg-black/60">
              <div className="border-b border-neutral-800 px-4 py-2 text-[10px] uppercase tracking-wider text-neutral-500">Debug log</div>
              <div className="h-48 overflow-y-auto p-3 font-mono text-[10px] leading-relaxed text-emerald-300/80">
                {logs.length ? logs.map((l, i) => <div key={i}>{l}</div>) : <div className="text-neutral-600">idle</div>}
              </div>
            </div>
          </aside>
        </div>

        <section className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Описание и входные поля</h2>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-neutral-400">{model.desc || "Описание отсутствует."}</p>
            <div className="mt-3 text-[10px] uppercase tracking-wider text-neutral-600">Input modalities</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {(model.input_modalities || []).map((x: any, i: number) => <span key={i} className="rounded-full border border-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">{x.type || String(x)}</span>)}
              {!model.input_modalities?.length && <span className="text-[10px] text-neutral-600">—</span>}
            </div>
            <div className="mt-3 text-[10px] uppercase tracking-wider text-neutral-600">Output modalities</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {(model.output_modalities || []).map((x: any, i: number) => <span key={i} className="rounded-full border border-emerald-900/60 bg-emerald-950/20 px-2 py-0.5 text-[10px] text-emerald-300/80">{x.type || String(x)}</span>)}
            </div>
            <div className="mt-3 text-[10px] uppercase tracking-wider text-neutral-600">Supported parameters</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {(model.params || []).map((x) => <span key={x} className="rounded border border-neutral-800 bg-neutral-950 px-1.5 py-0.5 font-mono text-[10px] text-neutral-500">{x}</span>)}
            </div>
          </div>
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Price / limits</h2>
            <div className="mt-2 space-y-1">
              {model.skus && Object.entries(model.skus).map(([k, v]) => (
                <div key={k} className="flex justify-between rounded-lg bg-neutral-950 px-3 py-1.5 text-[11px]">
                  <span className="text-neutral-500">{k}</span><span className="text-emerald-300">${String(v)}</span>
                </div>
              ))}
              {(!model.skus || !Object.keys(model.skus).length) && Object.entries(model.price || {}).map(([k, v]) => (
                <div key={k} className="flex justify-between rounded-lg bg-neutral-950 px-3 py-1.5 text-[11px]">
                  <span className="text-neutral-500">{k}</span><span className="text-emerald-300">{String(v)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 text-[10px] uppercase tracking-wider text-neutral-600">Endpoints</div>
            <div className="mt-1 font-mono text-[10px] text-neutral-500">{(model.endpoints || []).join(" · ") || "—"}</div>
            <div className="mt-3 text-[10px] uppercase tracking-wider text-neutral-600">Durations / resolutions</div>
            <div className="mt-1 text-[11px] text-neutral-400">{(model.durations || []).slice(0, 12).join(", ") || "—"} · {(model.resolutions || []).join(", ") || "—"}</div>
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Portfolio · примеры из каталога</h2>
              <p className="mt-1 text-[10px] text-neutral-600">Видео можно положить в ассеты или сразу в выбранный проект.</p>
            </div>
            <div className="flex items-center gap-2">
              <select value={targetProject} onChange={(e) => setTargetProject(e.target.value)}
                className="rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-[11px] outline-none">
                <option value="">Just add to assets</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <Link href="/editor/projects" className="rounded-lg border border-neutral-800 px-3 py-2 text-[11px] text-neutral-400">Projects</Link>
            </div>
          </div>
          {portfolioStatus && <p className="mt-2 text-[11px] text-emerald-300">{portfolioStatus}</p>}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {portfolio.map((t) => (
              <div key={t.id} className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                <div className="group relative aspect-video bg-neutral-800">
                  {t.thumb ? <img src={t.thumb} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
                  {t.preview ? <video src={t.preview} muted loop playsInline className="absolute inset-0 h-full w-full object-cover opacity-0 transition group-hover:opacity-100" onMouseOver={(e) => e.currentTarget.play().catch(() => undefined)} /> : null}
                </div>
                <div className="p-2">
                  <div className="truncate text-[10px] font-medium">{t.title}</div>
                  <div className="mt-0.5 truncate text-[9px] text-neutral-600">{t.model}</div>
                  <button onClick={() => addToProject(t)} className="mt-2 w-full rounded-md bg-white py-1.5 text-[10px] font-semibold text-neutral-900 hover:bg-neutral-200">＋ В проект</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
