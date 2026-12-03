import { NextRequest, NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { orJobs } from "@/lib/orjobs";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const user = userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("jobId") || "";
  const job = orJobs.get(id);
  if (!job || job.user !== user.id) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  return NextResponse.json({ jobId: job.id, status: job.status, logs: job.logs, result: job.result, error: job.error });
}
