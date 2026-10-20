import { authorized, n8nConfig, n8nRequest, N8nRequestError } from "@/lib/n8n-server";
import { proposalWorkflowProxy } from "@/lib/proposal-workflow-proxy";

export const runtime = "nodejs";
export const maxDuration = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
// Workspace mode (migration 016): n8n checks only the bearer shape and resolves the fixed workspace actor.
const WORKSPACE_BEARER = "Bearer workspace-dashboard-0000000001";

/** Download (or preview) the generated proposal of an accepted lead, or its automatic draft with ?variant=draft. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const config = n8nConfig();
  if (!config) return Response.json({ error: "Proposals are not configured." }, { status: 503, headers });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401, headers });
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const kind = query.get("kind");
  if (!UUID.test(id) || (kind !== "pdf" && kind !== "pptx")) return Response.json({ error: "Invalid request." }, { status: 400, headers });
  try {
    const lead = await n8nRequest(config.origin, config.apiKey, `lead?id=${encodeURIComponent(id)}`) as { proposal?: Record<string, unknown> | null; draft?: Record<string, unknown> | null };
    const proposal = (query.get("variant") === "draft" ? lead?.draft : lead?.proposal) ?? null;
    const proposalId = String(proposal?.proposal_id ?? "");
    const artifactId = String(proposal?.[kind === "pdf" ? "pdf_artifact_id" : "pptx_artifact_id"] ?? "");
    if (proposal?.state !== "ready" || !UUID.test(proposalId) || !UUID.test(artifactId))
      return Response.json({ error: "The proposal is not ready yet." }, { status: 404, headers });
    const upstream = new Request(`https://dashboard.internal/download?proposalId=${proposalId}&artifactId=${artifactId}`, { headers: { authorization: WORKSPACE_BEARER } });
    const file = await proposalWorkflowProxy(upstream, { origin: config.origin, apiKey: config.apiKey }, true);
    if (!file.ok || query.get("disposition") !== "inline") return file;
    const inline = new Headers(file.headers);
    inline.set("Content-Disposition", (inline.get("Content-Disposition") ?? "").replace(/^attachment/, "inline"));
    return new Response(file.body, { status: file.status, headers: inline });
  } catch {
    return Response.json({ error: "Could not deliver the proposal." }, { status: 502, headers });
  }
}

/** Restart generation for an accepted lead; every step in n8n workflow 24 is idempotent. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const config = n8nConfig();
  if (!config) return Response.json({ error: "Proposals are not configured." }, { status: 503, headers });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401, headers });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Invalid request." }, { status: 400, headers });
  try {
    const result = await n8nRequest(config.origin, config.apiKey, "olivesoft/v1/opportunities/proposal/retry", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lead_id: id }),
    });
    return Response.json(result, { status: 202, headers });
  } catch (cause) {
    if (cause instanceof N8nRequestError && cause.status === 409)
      return Response.json({ error: "Accept the opportunity before generating its proposal." }, { status: 409, headers });
    return Response.json({ error: "Could not restart generation." }, { status: 502, headers });
  }
}
