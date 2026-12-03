"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type M = { id: string; name: string; cat: string; desc: string; price: any; skus: any;
  resolutions: any; durations: any; modalities: string; context: number };

const CATS: Record<string, string> = {
  all: "All", voice: "Voice / TTS", music: "Music", image: "Image", video: "Video", stt: "Transcription", text: "Text",
};

function priceLabel(m: M): string {
  const p = m.price || {};
  if (m.cat === "video" && m.skus) {
    const vals = Object.values(m.skus).filter((v) => !Number.isNaN(Number(v))).map((v) => Number(v));
    if (vals.length) return `from $${Math.min(...vals).toFixed(4)}/unit`;
  }
  if (p.image_output) return `$${Number(p.image_output).toFixed(5)}/img tok`;
  if (p.prompt && p.prompt !== "0") return `in $${Number(p.prompt).toFixed(6)}/tok`;
  if (p.completion && p.completion !== "0") return `out $${Number(p.completion).toFixed(6)}/tok`;
  if (p.prompt === "0" && p.completion === "0") return "free";
  return "see model page";
}

export default function ModelsPage() {
  const [cat, setCat] = useState("all");
  const [search, setSearch] = useState("");
  const [models, setModels] = useState<M[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/editor/api/ormodels").then((r) => r.json()).then((d) => {
      const all: M[] = [];
      Object.entries(d.groups || {}).forEach(([k, v]: any) => v.forEach((m: any) => all.push({ ...m, cat: k })));
      setModels(all); setMeta(d);
    }).finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => models.filter((m) =>
    (cat === "all" || m.cat === cat) && (!search || `${m.id} ${m.name} ${m.desc}`.toLowerCase().includes(search.toLowerCase()))
  ), [models, cat, search]);

  const counts = useMemo(() => models.reduce((a: any, m) => { a[m.cat] = (a[m.cat] || 0) + 1; return a; }, {}), [models]);

  return (
    <main className="min-h-screen bg-[#0b0b0e] text-neutral-100">
      <div className="mx-auto max-w-[1400px] px-6 pb-16 pt-7">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-neutral-600">fas.lol / studio / models</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">OpenRouter model playground</h1>
            <p className="mt-1 text-xs text-neutral-500">Voice · Music · Image · Video · STT · Text · snapshot {meta?.generatedAt?.slice(0, 19) || "…"}</p>
          </div>
          <Link href="/" className="rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-2 text-xs text-neutral-300 hover:border-neutral-600">← Editor</Link>
        </header>

        <section className="mt-6 space-y-3 rounded-2xl border border-neutral-800/80 bg-neutral-900/40 p-3.5">
          <div className="flex flex-wrap gap-2">
            {Object.entries(CATS).map(([k, label]) => (
              <button key={k} onClick={() => setCat(k)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${cat === k ? "border-white bg-white text-neutral-900" : "border-neutral-800 bg-neutral-900 text-neutral-400 hover:border-neutral-600"}`}>
                {label} <span className="ml-1 opacity-60">{k === "all" ? models.length : (counts[k] || 0)}</span>
              </button>
            ))}
          </div>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск модели…"
            className="w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2.5 text-xs outline-none focus:border-neutral-600" />
        </section>

        {loading ? <p className="py-20 text-center text-xs text-neutral-600">Loading models…</p> : (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filtered.map((m) => (
              <Link key={m.cat + m.id} href={`/models/${encodeURIComponent(m.id)}`}
                className="group rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 transition hover:-translate-y-0.5 hover:border-neutral-600 hover:bg-neutral-900">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-semibold group-hover:text-white">{m.name}</div>
                    <div className="mt-0.5 truncate text-[10px] text-neutral-600">{m.id}</div>
                  </div>
                  <span className="shrink-0 rounded-full border border-neutral-700 px-2 py-0.5 text-[9px] uppercase text-neutral-400">{m.cat}</span>
                </div>
                <p className="mt-2 line-clamp-2 h-8 text-[10px] leading-relaxed text-neutral-500">{m.desc || "No description"}</p>
                <div className="mt-3 flex items-center justify-between text-[10px]">
                  <span className="text-emerald-400/80">
                    {meta?.priceOverrides?.[m.id] ? `~ $${Number(meta.priceOverrides[m.id].estimateUsd).toFixed(4)} · ручная оценка` : priceLabel(m)}
                  </span>
                  <span className="text-neutral-600">Open →</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
