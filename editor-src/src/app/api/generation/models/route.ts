import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";
const MODELS_FILE = process.env.APIMEDIA_MODELS || "/var/lib/fas-editor/generation-models.json";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const raw = await readFile(MODELS_FILE, "utf8");
    return NextResponse.json(JSON.parse(raw));
  } catch (e) {
    return NextResponse.json({ error: "Models unavailable", details: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
