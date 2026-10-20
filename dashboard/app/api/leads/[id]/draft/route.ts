import { randomUUID } from "node:crypto";
import { authorized, n8nConfig, n8nRequest, N8nRequestError } from "@/lib/n8n-server";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };

/** Explicit retry of a failed automatic draft (n8n 09 draft/retry resets the one draft job of the lead). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const config = n8nConfig();
  if (!config) return Response.json({ error: "Draft retry is not configured." }, { status: 503, headers });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401, headers });
  const { id } = await params;
  const key = request.headers.get("idempotency-key") || randomUUID();
  if (!UUID.test(id) || !/^[A-Za-z0-9_-]{8,200}$/.test(key)) return Response.json({ error: "Invalid draft request." }, { status: 400, headers });
  try {
    const result = await n8nRequest(config.origin, config.apiKey, "olivesoft/v1/actions/draft/retry", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lead_id: id, idempotency_key: key }),
    });
    if (!result || typeof result !== "object" || !("job_id" in result) || typeof result.job_id !== "string") throw new Error("Missing job ID");
    return Response.json({ jobId: result.job_id, status: String((result as { status?: unknown }).status ?? "queued") }, { status: 202, headers });
  } catch (cause) {
    if (cause instanceof N8nRequestError && cause.status === 409)
      return Response.json({ error: "Only a failed draft can be retried; this draft is queued, running or ready." }, { status: 409, headers });
    return Response.json({ error: "Could not retry the draft." }, { status: 502, headers });
  }
}
