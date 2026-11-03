import { authorized, n8nConfig, n8nRequest } from "@/lib/n8n-server";
import { canvaProxy, type CanvaCommand } from "@/lib/canva-proxy";

export const runtime = "nodejs";
export const maxDuration = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** Canva round-trip for a lead's ready proposal (or its draft with ?variant=draft); n8n workflow 28 does the work. */
async function handle(request: Request, id: string, operation: CanvaCommand["operation"], variant: string | null) {
  const config = n8nConfig();
  if (!config || process.env.OLIVESOFT_N8N_CANVA !== "1") return Response.json({ code: "NOT_CONFIGURED" }, { status: 503, headers });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401, headers });
  if (!UUID.test(id)) return Response.json({ code: "INVALID_REQUEST" }, { status: 400, headers });
  let proposalId: string;
  try {
    const lead = await n8nRequest(config.origin, config.apiKey, `lead?id=${encodeURIComponent(id)}`) as { proposal?: Record<string, unknown> | null; draft?: Record<string, unknown> | null };
    const proposal = (variant === "draft" ? lead?.draft : lead?.proposal) ?? null;
    proposalId = String(proposal?.proposal_id ?? "");
    if (proposal?.state !== "ready" || !UUID.test(proposalId)) return Response.json({ code: "PROPOSAL_NOT_READY" }, { status: 409, headers });
  } catch {
    return Response.json({ code: "CANVA_UNAVAILABLE" }, { status: 502, headers });
  }
  const idempotencyKey = operation === "get" ? undefined : request.headers.get("idempotency-key") ?? "";
  return canvaProxy({ operation, proposalId, ...(idempotencyKey !== undefined ? { idempotencyKey } : {}) }, { origin: config.origin, apiKey: config.apiKey });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const query = new URL(request.url).searchParams;
  // ?check=1 asks n8n to compare Canva's last change with the last import or sync (one read of the design).
  return handle(request, (await params).id, query.get("check") === "1" ? "check" : "get", query.get("variant"));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let body: { operation?: unknown; variant?: unknown };
  try { body = await request.json(); } catch { return Response.json({ code: "INVALID_REQUEST" }, { status: 400, headers }); }
  if (body?.operation !== "open" && body?.operation !== "sync") return Response.json({ code: "INVALID_REQUEST" }, { status: 400, headers });
  return handle(request, (await params).id, body.operation, body.variant === "draft" ? "draft" : null);
}
