"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Tpl = { id: number; title: string; description: string; prompt: string; model: string;
  topics: string[]; topicNames: string[]; thumb: string; preview: string; aspect: number };

export default function GeneratePage() {
  const [templates, setTemplates] = useState<Tpl[]>([]);
  const [topic, setTopic] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Tpl | null>(null);
  const [duration, setDuration] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ src: string; name: string } | null>(null);

  useEffect(() => {
    fetch("/editor/api/generation/templates")
      .then((r) => r.json())
      .then((d) => setTemplates(d.templates || []))
      .catch((e) => setError(String(e)));
  }, []);

  const topics = useMemo(() => {
    const s = new Map<string, string>();
    templates.forEach((t) => t.topics.forEach((k, i) => s.set(k, t.topicNames?.[i] || k)));
    return Array.from(s.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [templates]);

  const filtered = useMemo(() => templates.filter((t) =>
    (topic === "all" || t.topics.includes(topic)) &&
    (!search || `${t.title} ${t.prompt} ${t.model}`.toLowerCase().includes(search.toLowerCase()))
  ), [templates, topic, search]);

  async function generate() {
    if (!selected) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const r = await fetch("/editor/api/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: selected.id, duration }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Generation failed");
      setResult(d.asset);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] tracking-[0.18em] uppercase text-neutral-500">fas.lol / studio / generate</div>
            <h1 className="text-xl font-semibold">Video generation from templates</h1>
            <p className="text-xs text-neutral-400">Catalog from apimedia.live · result is saved into your Media library</p>
          </div>
          <Link href="/" className="rounded-md border border-neutral-700 px-3 py-2 text-xs hover:bg-neutral-800">← Back to editor</Link>
        </header>

        <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 p-3 text-[11px] text-amber-200/90">
          Local template render: this composes your uploaded video with the template title/prompt using ffmpeg.
          It does not call an AI generation provider; no external model keys are configured.
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search templates…"
            className="min-w-[220px] flex-1 rounded-md border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs outline-none focus:border-neutral-600" />
          <select value={topic} onChange={(e) => setTopic(e.target.value)}
            className="rounded-md border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs">
            <option value="all">All topics ({templates.length})</option>
            {topics.map(([k, v]) => <option key={k} value={k}>{v} ({templates.filter((t) => t.topics.includes(k)).length})</option>)}
          </select>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4">
            {filtered.map((t) => (
              <button key={t.id} onClick={() => { setSelected(t); setResult(null); }}
                className={`overflow-hidden rounded-lg border text-left transition ${selected?.id === t.id ? "border-white" : "border-neutral-800 hover:border-neutral-600"}`}>
                <div className="aspect-video w-full bg-neutral-800">
                  {t.thumb ? <img src={t.thumb} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
                </div>
                <div className="space-y-1 p-2">
                  <div className="line-clamp-2 text-[11px] font-medium">{t.title}</div>
                  <div className="truncate text-[10px] text-neutral-500">{t.model}</div>
                </div>
              </button>
            ))}
            {!filtered.length && <p className="col-span-full text-xs text-neutral-500">No templates found.</p>}
          </div>

          <aside className="space-y-4 rounded-lg border border-neutral-800 bg-neutral-900 p-4">
            {!selected ? <p className="text-xs text-neutral-400">Select a template on the left.</p> : <>
              <div className="text-[10px] uppercase tracking-widest text-neutral-500">Selected template #{selected.id}</div>
              <h2 className="text-sm font-semibold">{selected.title}</h2>
              <p className="max-h-28 overflow-y-auto text-[11px] text-neutral-400">{selected.prompt}</p>
              <label className="block text-[11px] text-neutral-400">Duration, seconds
                <input type="number" min={4} max={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-xs" />
              </label>
              <button disabled={busy} onClick={generate}
                className="w-full rounded-md bg-white py-2 text-xs font-semibold text-neutral-900 disabled:opacity-50">
                {busy ? "Rendering…" : "Generate video"}
              </button>
              {error && <p className="text-[11px] text-red-400">{error}</p>}
              {result && <div className="space-y-2 rounded-md border border-emerald-900 bg-emerald-950/30 p-3">
                <p className="text-[11px] text-emerald-300">Saved to your Media library: {result.name}</p>
                <video controls src={result.src} className="w-full rounded-md border border-neutral-800" />
                <Link href="/" className="inline-block rounded-md bg-white px-3 py-2 text-[11px] font-semibold text-neutral-900">Open in editor →</Link>
              </div>}
            </>}
          </aside>
        </div>
      </div>
    </main>
  );
}
