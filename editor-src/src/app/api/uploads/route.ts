import { readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const dir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
  const userDir = `${dir}/${user.id}`;
  let names: string[] = [];
  try { names = await readdir(userDir); } catch { /* empty */ }
  const types: Record<string, string> = { mp4: "video", webm: "video", mov: "video",
    mp3: "audio", wav: "audio", m4a: "audio", ogg: "audio", flac: "audio",
    png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image" };
  const files = names.filter((n) => !n.startsWith("thumb_")).map((name) => {
    const ext = name.split(".").pop()?.toLowerCase() || "";
    const clean = name.replace(/^[0-9a-f-]{36}-/, "");
    return {
      id: `srv_${Buffer.from(name).toString("base64url")}`,
      spaceId: user.id,
      name: clean,
      type: types[ext] || "image",
      src: `/editor/media/${encodeURIComponent(`${user.id}/${name}`)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      indexingStatus: null,
    };
  });
  return NextResponse.json({ files });
}

export async function DELETE(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { src } = await req.json();
  if (typeof src !== "string") return NextResponse.json({ error: "src is required" }, { status: 400 });
  const key = decodeURIComponent(new URL(src, "http://local").pathname.split("/editor/media/")[1] || "");
  if (!key.startsWith(`${user.id}/`) || !/^[a-zA-Z0-9_./-]+$/.test(key) || key.includes(".."))
    return NextResponse.json({ error: "Invalid src" }, { status: 400 });
  const dir = process.env.FAS_MEDIA_DIR || "/var/lib/fas-editor/media";
  await unlink(path.join(dir, key)).catch(() => undefined);
  return NextResponse.json({ success: true });
}
