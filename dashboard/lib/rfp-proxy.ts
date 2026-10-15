interface RfpConnection { origin: string; apiKey: string }
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (code: string, status: number) => Response.json({ code }, { status, headers });

async function boundedBytes(stream: ReadableStream<Uint8Array> | null, max: number) {
  const reader = stream?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw Error("BODY_LIMIT"); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

/** Transport only. n8n owns file validation, identity, analysis and storage. */
export async function rfpProxy(request: Request, connection: RfpConnection | null, fetcher: typeof fetch = fetch) {
  if (!connection) return fail("NOT_CONFIGURED", 503);
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization)) return fail("UNAUTHORIZED", 401);
  let bytes: Uint8Array;
  try { bytes = await boundedBytes(request.body, 262144); }
  catch { return fail("REQUEST_TOO_LARGE", 413); }
  try {
    const response = await fetcher(new URL("/webhook/olivesoft/v1/proposals/rfp", connection.origin), {
      method: "POST", headers: {
        "api-key": connection.apiKey, authorization,
        "content-type": request.headers.get("content-type") ?? "",
        "x-proposal-id": request.headers.get("x-proposal-id") ?? "",
        "x-rfp-filename": request.headers.get("x-rfp-filename") ?? "",
        "idempotency-key": request.headers.get("idempotency-key") ?? "",
      },
      body: bytes as BodyInit, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(55000),
    });
    if (![200,201,400,401,404,409,413,415,503].includes(response.status)) throw Error("UPSTREAM");
    const body: unknown = JSON.parse(new TextDecoder().decode(await boundedBytes(response.body, 2*1024*1024)));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw Error("UPSTREAM");
    return Response.json(body, { status: response.status, headers });
  } catch { return fail("RFP_SERVICE_UNAVAILABLE", 502); }
}
