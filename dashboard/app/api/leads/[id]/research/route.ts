import { randomUUID } from "node:crypto";
import { authorized, n8nConfig, n8nRequest, N8nRequestError } from "@/lib/n8n-server";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };

/** Refresh research for one lead: queues one 02 run through n8n 09 (operation research). n8n returns the active job on a repeat. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const config = n8nConfig();
  if (!config) return Response.json({ error: "Research refresh is not configured." }, { status: 503, headers });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401, headers });
  const { id } = await params;
  const key = request.headers.get("idempotency-key") || randomUUID();
  if (!UUID.test(id) || !/^[A-Za-z0-9_-]{8,200}$/.test(key)) return Response.json({ error: "Invalid research request." }, { status: 400, headers });
  try {
    const result = await n8nRequest(config.origin, config.apiKey, "olivesoft/v1/actions/research", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lead_id: id, idempotency_key: key }),
    });
    if (!result || typeof result !== "object" || !("job_id" in result) || typeof result.job_id !== "string") throw new Error("Missing job ID");
    const row = result as { job_id: string; status?: unknown; existing?: unknown };
    return Response.json({ jobId: row.job_id, status: String(row.status ?? "queued"), existing: row.existing === true }, { status: 202, headers });
  } catch (cause) {
    if (cause instanceof N8nRequestError && cause.status === 409)
      return Response.json({ error: "Research can be refreshed once the opportunity has been detected and queued; test leads are excluded." }, { status: 409, headers });
    if (cause instanceof N8nRequestError && cause.status === 400) return Response.json({ error: "Invalid research request." }, { status: 400, headers });
    return Response.json({ error: "Could not queue the research refresh. Try again in a minute." }, { status: 502, headers });
  }
}
