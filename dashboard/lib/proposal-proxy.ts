import type { ProposalCommand } from "../../n8n/contracts/proposals";

interface ProposalConnection { origin: string; apiKey: string }
const MAX_REQUEST = 16 * 1024;
const MAX_RESPONSE = 2 * 1024 * 1024;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const failure = (code: string, status: number) => Response.json({ code }, { status, headers });

async function boundedText(stream: ReadableStream<Uint8Array> | null, max: number) {
  if (!stream) return "";
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new Error("BODY_LIMIT"); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return new TextDecoder().decode(bytes);
}

/** Transport only: n8n verifies Supabase identity, validates commands and owns SQL decisions. */
export async function proposalProxy(request: Request, connection: ProposalConnection | null, fetcher: typeof fetch = fetch) {
  if (!connection) return failure("NOT_CONFIGURED", 503);
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization)) return failure("UNAUTHORIZED", 401);
  let command: ProposalCommand;
  if (request.method === "GET") {
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    command = id ? { operation: "get", input: { proposalId: id } } : {
      operation: "list", input: { limit: Number(query.get("limit") ?? 50), offset: Number(query.get("offset") ?? 0) },
    };
  } else {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return failure("INVALID_CONTENT_TYPE", 415);
    try { command = JSON.parse(await boundedText(request.body, MAX_REQUEST)); }
    catch (cause) { return failure(cause instanceof Error && cause.message === "BODY_LIMIT" ? "REQUEST_TOO_LARGE" : "INVALID_JSON", cause instanceof Error && cause.message === "BODY_LIMIT" ? 413 : 400); }
  }
  try {
    const response = await fetcher(new URL("/webhook/olivesoft/v1/proposals", connection.origin), {
      method: "POST", headers: { "content-type": "application/json", "api-key": connection.apiKey, authorization },
      body: JSON.stringify(command), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
    });
    // Only known service statuses are relayed; never return upstream HTML, SQL errors or tokens.
    if (![200,201,202,400,401,404,409,413,503].includes(response.status)) return failure("PROPOSAL_SERVICE_UNAVAILABLE", 502);
    const body: unknown = JSON.parse(await boundedText(response.body, MAX_RESPONSE));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("INVALID_RESPONSE");
    return Response.json(body, { status: response.status, headers });
  } catch { return failure("PROPOSAL_SERVICE_UNAVAILABLE", 502); }
}
