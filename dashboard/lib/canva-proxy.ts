/** Transport only for workflow 28_canva. Canva calls, leases, ownership and storage belong to n8n. */
interface Connection { origin: string; apiKey: string }
export interface CanvaCommand { operation: "get" | "check" | "open" | "sync"; proposalId: string; idempotencyKey?: string }
export interface CanvaStatus {
  state: "none" | "importing" | "syncing" | "ready" | "failed" | "interrupted";
  designCurrent: boolean;
  editUrl: string | null;
  editUrlVerifiedAt: string | null;
  lastSyncedAt: string | null;
  errorCode: string | null;
  /** Canva changed the design after the last import or sync (only set by the `check` operation). */
  remoteChanged: boolean;
  /** False when no baseline was recorded (design opened before change tracking): nothing can be claimed. */
  remoteKnown: boolean;
  current: { revision: number; source: "generated" | "canva" } | null;
}
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = ["none", "importing", "syncing", "ready", "failed", "interrupted"];
// Workspace mode (migration 016): n8n checks only the bearer shape and resolves the fixed workspace actor.
const WORKSPACE_BEARER = "Bearer workspace-dashboard-0000000001";
const text = (value: unknown, pattern: RegExp) => typeof value === "string" && pattern.test(value) ? value : null;

/** Keep only fields the panel shows; an edit link must be an https Canva design URL. */
export function canvaStatus(body: Record<string, unknown>): CanvaStatus | null {
  if (!STATES.includes(String(body.state))) return null;
  let editUrl: string | null = null;
  if (typeof body.editUrl === "string") {
    try {
      const url = new URL(body.editUrl);
      if (url.protocol === "https:" && url.hostname === "www.canva.com" && !url.username && !url.password && !url.port && /^\/(?:api\/)?design\//.test(url.pathname)) editUrl = url.href;
    } catch { editUrl = null; }
  }
  const current = body.current as { revision?: unknown; source?: unknown } | null;
  return {
    state: body.state as CanvaStatus["state"], designCurrent: body.designCurrent === true, editUrl,
    editUrlVerifiedAt: text(body.editUrlVerifiedAt, /^\d{4}-\d{2}-\d{2}T/), lastSyncedAt: text(body.lastSyncedAt, /^\d{4}-\d{2}-\d{2}T/),
    errorCode: text(body.errorCode, /^[A-Z_]{3,60}$/), remoteChanged: body.remoteChanged === true, remoteKnown: body.remoteKnown === true,
    current: current && Number.isSafeInteger(current.revision) && ["generated", "canva"].includes(String(current.source))
      ? { revision: current.revision as number, source: current.source as "generated" | "canva" } : null,
  };
}

export async function canvaProxy(command: CanvaCommand, connection: Connection | null, fetcher: typeof fetch = fetch) {
  if (!connection) return Response.json({ code: "NOT_CONFIGURED" }, { status: 503, headers });
  const read = command.operation === "get" || command.operation === "check";
  if (!["get", "check", "open", "sync"].includes(command.operation) || !UUID.test(command.proposalId) ||
      (read ? command.idempotencyKey !== undefined : !/^[A-Za-z0-9_-]{8,120}$/.test(command.idempotencyKey ?? "")))
    return Response.json({ code: "INVALID_REQUEST" }, { status: 400, headers });
  try {
    const response = await fetcher(new URL("/webhook/olivesoft/v1/proposals/canva", connection.origin), {
      method: "POST", headers: { "content-type": "application/json", "api-key": connection.apiKey, authorization: WORKSPACE_BEARER },
      body: JSON.stringify(command), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
    });
    if (![200, 202, 400, 401, 404, 409, 503].includes(response.status)) throw Error("UPSTREAM");
    const body = await response.json() as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw Error("UPSTREAM");
    if (typeof body.code === "string") return Response.json({ code: text(body.code, /^[A-Z_]{3,60}$/) ?? "CANVA_FAILED" }, { status: response.status, headers });
    const status = canvaStatus(body);
    if (!status) throw Error("UPSTREAM");
    return Response.json(status, { status: response.status, headers });
  } catch {
    return Response.json({ code: "CANVA_UNAVAILABLE" }, { status: 502, headers });
  }
}
