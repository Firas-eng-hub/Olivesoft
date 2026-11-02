/** Transport only. Identity, orchestration, persistence and signing belong to n8n. */
interface Connection { origin: string; apiKey: string }
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (code: string, status: number) => Response.json({ code }, { status, headers });
const STORAGE = "https://okhntgauzbumgidpuyvx.supabase.co";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function bounded(response: Response | Request, max: number) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("EMPTY");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length;
      if (size > max) { await reader.cancel(); throw Error("LIMIT"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
export async function proposalWorkflowProxy(request: Request, connection: Connection | null, download = false, fetcher: typeof fetch = fetch, review = false) {
  if (!connection) return fail("NOT_CONFIGURED", 503);
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization)) return fail("UNAUTHORIZED", 401);
  let command: Record<string, unknown>;
  try {
    if (request.method === "GET") {
      const q = new URL(request.url).searchParams;
      command = { operation: download ? "download" : "get", proposalId: q.get("proposalId"), ...(download ? { artifactId: q.get("artifactId") } : {}) };
    } else {
      if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("INVALID_CONTENT_TYPE", 415);
      command = JSON.parse(new TextDecoder().decode(await bounded(request, 16384)));
      if (!command || !(review ? ["revise"] : ["generate", "retry"]).includes(String(command.operation))) return fail("INVALID_REQUEST", 400);
    }
    if (!UUID.test(String(command.proposalId)) || (download && !UUID.test(String(command.artifactId)))) return fail("INVALID_REQUEST", 400);
  } catch (cause) { return fail(cause instanceof Error && cause.message === "LIMIT" ? "REQUEST_TOO_LARGE" : "INVALID_REQUEST", cause instanceof Error && cause.message === "LIMIT" ? 413 : 400); }
  try {
    const response = await fetcher(new URL(review ? "/webhook/olivesoft/v1/proposals/review" : "/webhook/olivesoft/v1/proposals/workflow", connection.origin), {
      method: "POST", headers: { "content-type": "application/json", "api-key": connection.apiKey, authorization },
      body: JSON.stringify(command), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(download ? 20000 : 55000),
    });
    if (![200,202,400,401,404,409,503].includes(response.status)) throw Error("UPSTREAM");
    const body = JSON.parse(new TextDecoder().decode(await bounded(response, 2 * 1024 * 1024)));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw Error("UPSTREAM");
    if (!download || response.status !== 200) return Response.json(body, { status: response.status, headers });
    // Fixed private bucket and exact owner/proposal/artifact path; never accept arbitrary URLs.
    const a = body as { id: string; proposalId: string; path: string; sha256: string; sizeBytes: number; mimeType: string; signedUrl: string };
    const parts = typeof a.path === "string" ? a.path.split("/") : [];
    const mime = a.mimeType;
    const kind = mime === "application/pdf" ? "pdf" : "pptx";
    if (a.id !== command.artifactId || a.proposalId !== command.proposalId || parts.length !== 4 || !UUID.test(parts[0]) || parts[1] !== command.proposalId || !/^[1-9][0-9]{0,5}$/.test(parts[2]) || parts[3] !== a.id || !(["application/pdf", "application/vnd.openxmlformats-officedocument.presentationml.presentation"].includes(mime)) || !Number.isSafeInteger(a.sizeBytes) || a.sizeBytes < 1 || a.sizeBytes > 26214400 || !/^[a-f0-9]{64}$/.test(a.sha256) || typeof a.signedUrl !== "string") throw Error("METADATA");
    const url = new URL(a.signedUrl.startsWith("/object/sign/") ? "/storage/v1" + a.signedUrl : a.signedUrl, STORAGE);
    if (url.origin !== STORAGE || url.username || url.password || url.hash || url.pathname !== "/storage/v1/object/sign/olivesoft-proposal-private/" + a.path || !url.searchParams.get("token")) throw Error("LOCATION");
    const file = await fetcher(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000) });
    if (!file.ok) throw Error("STORAGE");
    const bytes = await bounded(file, a.sizeBytes);
    if (bytes.length !== a.sizeBytes || (kind === "pdf" ? new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-" : bytes[0] !== 80 || bytes[1] !== 75)) throw Error("FILE");
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map(b => b.toString(16).padStart(2,"0")).join("");
    if (digest !== a.sha256) throw Error("DIGEST");
    return new Response(bytes, { headers: { ...headers, "Content-Type": mime, "Content-Length": String(bytes.length), "Content-Disposition": `attachment; filename="Proposal_${a.id}.${kind}"` } });
  } catch { return fail(download ? "ARTIFACT_UNAVAILABLE" : "WORKFLOW_UNAVAILABLE_REFRESH_STATUS", 502); }
}
