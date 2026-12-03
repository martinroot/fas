import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ENV = process.env.FAS_OR_ENV || "/var/lib/fas-editor/openrouter.env";

export async function orKey(): Promise<string> {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  const raw = await readFile(ENV, "utf8");
  return raw.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith("OPENROUTER_API_KEY="))
    ?.slice("OPENROUTER_API_KEY=".length).replace(/^["']|["']$/g, "") || "";
}

export async function orFetch(endpoint: string, init: RequestInit = {}): Promise<Response> {
  const key = await orKey();
  if (!key) throw new Error("OPENROUTER_API_KEY missing on server");
  return fetch(`https://openrouter.ai/api/v1${endpoint}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
}

export async function saveAsset(userId: string, bytes: Uint8Array, ext: string, prefix: string) {
  const dir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
  const name = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const dest = path.join(dir, userId, name);
  await writeFile(dest, bytes);
  return { name, src: `/editor/media/${encodeURIComponent(`${userId}/${name}`)}` };
}
