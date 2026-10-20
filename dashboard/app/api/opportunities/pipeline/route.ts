import { authorized, n8nConfig, n8nRequest, N8nRequestError } from "@/lib/n8n-server";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const config = n8nConfig();
  if (!config) return Response.json({ error: "Pipeline is not configured." }, { status: 503 });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Invalid request." }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (Object.keys(input).join() !== "candidateId" || typeof input.candidateId !== "string" || !UUID.test(input.candidateId))
    return Response.json({ error: "Invalid opportunity." }, { status: 400 });
  try {
    const result = await n8nRequest(config.origin, config.apiKey, "olivesoft/v1/opportunities/pipeline", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ candidate_id: input.candidateId }),
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    if (cause instanceof N8nRequestError && cause.status === 409)
      return Response.json({ error: "Complete the opportunity details and check its deadline before adding it." }, { status: 409 });
    if (cause instanceof N8nRequestError && cause.status === 404)
      return Response.json({ error: "Opportunity not found." }, { status: 404 });
    return Response.json({ error: "Could not add the opportunity to the pipeline." }, { status: 502 });
  }
}
