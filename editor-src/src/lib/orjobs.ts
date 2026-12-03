export type OrJob = {
  id: string; user: string; status: "running" | "done" | "error";
  logs: string[]; result?: any; error?: string; started: number;
};
export const orJobs = new Map<string, OrJob>();
export function orLog(job: OrJob, msg: string) {
  job.logs.push(`[${new Date().toISOString().slice(11, 23)}] ${msg}`);
  if (job.logs.length > 200) job.logs.shift();
}
