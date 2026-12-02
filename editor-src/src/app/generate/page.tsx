"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Tpl = { id: number; title: string; description: string; prompt: string; model: string;
  topics: string[]; topicNames: string[]; thumb: string; preview: string; aspect: number };

const K = (s: string) => s.replace(/[^\p{L}\p{N} .,:;!?()'’/-]/gu, " ").replace(/\s+/g, " ").trim();

export default function GeneratePage() {
  const [templates, setTemplates] = useState<Tpl[]>([]);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [topic, setTopic] = useState("all");
  const [showFavorites, setShowFavorites] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Tpl | null>(null);
  const [duration, setDuration] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ src: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/editor/api/generation/templates").then((r) => r.json()),
      fetch("/editor/api/generation/favorites").then((r) => r.json()),
    ]).then(([t, f]) => {
      setTemplates(t.templates || []);
      setFavorites(f.ids || []);
    }).catch(() => setError("Failed to load catalog"))
      .finally(() => setLoading(false));
  }, []);

  const topics = useMemo(() => {
    const counts = new Map<string, { name: string; n: number }>();
    templates.forEach((t) => t.topics.forEach((k, i) => {
      const prev = counts.get(k) || { name: t.topicNames?.[i] || k, n: 0 };
      counts.set(k, { ...prev, n: prev.n + 1 });
    }));
    return Array.from(counts.entries()).sort((a, b) => b[1].n - a[1].n);
  }, [templates]);

  const filtered = useMemo(() => templates.filter((t) =>
    (!showFavorites || favorites.includes(t.id)) &&
    (topic === "all" || t.topics.includes(topic)) &&
    (!search || `${t.title} ${t.prompt} ${t.model}`.toLowerCase().includes(search.toLowerCase()))
  ), [templates, topic, search, showFavorites, favorites]);

  async function toggleFavorite(id: number) {
    const r = await fetch("/editor/api/generation/favorites", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: id }),
    });
    if (!r.ok) return;
    const d = await r.json();
    setFavorites((prev) => d.favorite ? [...prev, id] : prev.filter((x) => x !== id));
  }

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

  const pill = (active: boolean) =>
    `shrink-0 rounded-full border px-3.5 py-1.5 text-[11px] font-medium transition ` +
    (active ? "border-white bg-white text-neutral-900" : "border-neutral-800 bg-neutral-900 text-neutral-400 hover:border-neutral-600 hover:text-neutral-100");

  return (
    <main className="min-h-screen bg-[#0b0b0e] text-neutral-100">
      <div className="mx-auto max-w-[1400px] px-6 pb-16 pt-7">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-neutral-600">fas.lol / studio / generate</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Video generation from templates</h1>
            <p className="mt-1 text-xs text-neutral-500">Каталог apimedia.live · результат сохраняется в ваши ассеты</p>
          </div>
          <Link href="/" className="rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-2 text-xs text-neutral-300 transition hover:border-neutral-600 hover:text-white">← Back to editor</Link>
        </header>

        {/* top section filters */}
        <section className="mt-6 space-y-3 rounded-2xl border border-neutral-800/80 bg-neutral-900/40 p-3.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
            <button className={pill(!showFavorites && topic === "all")} onClick={() => { setShowFavorites(false); setTopic("all"); }}>
              All <span className="ml-1 opacity-60">{templates.length}</span>
            </button>
            <button className={pill(showFavorites)} onClick={() => setShowFavorites((v) => !v)}>
              ★ Favorites <span className="ml-1 opacity-60">{favorites.length}</span>
            </button>
            <span className="mx-1 h-5 w-px shrink-0 bg-neutral-800" />
            {topics.map(([key, v]) => (
              <button key={key} className={pill(!showFavorites && topic === key)}
                onClick={() => { setShowFavorites(false); setTopic(topic === key ? "all" : key); }}>
                {v.name} <span className="ml-1 opacity-60">{v.n}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-600">⌕</span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по названию, промпту или модели…"
                className="w-full rounded-lg border border-neutral-800 bg-neutral-950 py-2.5 pl-9 pr-3 text-xs outline-none transition focus:border-neutral-600" />
            </div>
            <span className="shrink-0 text-[11px] text-neutral-500">{filtered.length} шаблонов</span>
          </div>
        </section>

        <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_360px]">
          <section>
            {loading ? <div className="py-20 text-center text-xs text-neutral-600">Loading catalog…</div> :
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                {filtered.map((t) => {
                  const fav = favorites.includes(t.id);
                  const active = selected?.id === t.id;
                  return (
                    <div key={t.id} onClick={() => { setSelected(t); setResult(null); }}
                      className={`group relative cursor-pointer overflow-hidden rounded-xl border bg-neutral-900 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl ${active ? "border-white ring-1 ring-white/40" : "border-neutral-800 hover:border-neutral-600"}`}>
                      <div className="relative aspect-[3/4] overflow-hidden bg-neutral-800">
                        {t.thumb ? <img src={t.thumb} alt="" loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : null}
                        <button onClick={(e) => { e.stopPropagation(); toggleFavorite(t.id); }}
                          title={fav ? "Убрать из избранного" : "В избранное"}
                          className={`absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition ${fav ? "border-amber-300/60 bg-amber-400/25 text-amber-300" : "border-white/15 bg-black/40 text-white/60 hover:text-white"}`}>
                          {fav ? "★" : "☆"}
                        </button>
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent px-3 pb-2.5 pt-8">
                          <div className="line-clamp-2 text-[12px] font-medium leading-tight text-white">{t.title}</div>
                          <div className="mt-1 truncate text-[10px] text-neutral-400">{t.model}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>}
            {!loading && !filtered.length && (
              <div className="rounded-xl border border-dashed border-neutral-800 py-16 text-center text-xs text-neutral-500">
                {showFavorites ? "В избранном пока пусто — нажмите ☆ на карточке." : "Ничего не найдено."}
              </div>
            )}
          </section>

          <aside className="sticky top-6 h-fit space-y-4 rounded-2xl border border-neutral-800 bg-neutral-900/70 p-4">
            {!selected ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 text-center">
                <div className="text-3xl text-neutral-700">✦</div>
                <p className="text-xs text-neutral-500">Выберите шаблон слева</p>
              </div>
            ) : (
              <>
                <div className="overflow-hidden rounded-lg border border-neutral-800 bg-black">
                  {selected.preview ? (
                    <video src={selected.preview} muted loop autoPlay playsInline className="aspect-video w-full object-cover" />
                  ) : selected.thumb ? (
                    <img src={selected.thumb} alt="" className="aspect-video w-full object-cover" />
                  ) : null}
                </div>
                <div>
                  <div className="text-[10px] font-semibold tracking-widest uppercase text-neutral-600">Шаблон #{selected.id}</div>
                  <h2 className="mt-0.5 text-sm font-semibold leading-snug">{selected.title}</h2>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selected.topicNames?.slice(0, 4).map((n) => <span key={n} className="rounded-full border border-neutral-800 px-2 py-0.5 text-[10px] text-neutral-500">{n}</span>)}
                  </div>
                </div>
                <p className="max-h-32 overflow-y-auto rounded-lg bg-neutral-950/70 p-2.5 text-[11px] leading-relaxed text-neutral-400">{selected.prompt}</p>
                <label className="block text-[11px] text-neutral-500">Длительность, сек
                  <input type="number" min={4} max={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600" />
                </label>
                <button disabled={busy} onClick={generate}
                  className="w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-neutral-900 transition hover:bg-neutral-200 disabled:opacity-50">
                  {busy ? "Рендер…" : "Generate video"}
                </button>
                {error && <p className="text-[11px] text-red-400">{error}</p>}
                {result && (
                  <div className="space-y-2 rounded-lg border border-emerald-900/70 bg-emerald-950/25 p-3">
                    <p className="text-[11px] text-emerald-300">Сохранено в ассеты: {K(result.name)}</p>
                    <video controls src={result.src} className="w-full rounded-lg border border-neutral-800" />
                    <Link href="/" className="inline-block rounded-lg bg-white px-3 py-2 text-[11px] font-semibold text-neutral-900">Open in editor →</Link>
                  </div>
                )}
                <p className="border-t border-neutral-800 pt-3 text-[10px] leading-relaxed text-neutral-600">
                  Локальный рендер через ffmpeg: AI-провайдер не подключён.
                </p>
              </>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
