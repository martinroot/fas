import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!userFromRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const raw = await readFile("/var/lib/fas-editor/or-catalog.json", "utf8");
    return NextResponse.json(JSON.parse(raw));
  } catch (e) {
    return NextResponse.json({ error: "Catalog missing", details: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
