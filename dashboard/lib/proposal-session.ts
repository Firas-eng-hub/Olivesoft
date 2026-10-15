/** Server-side authentication transport. n8n still verifies identity and ownership. */
export interface ProposalAuthConfig { url: string; anonKey: string; secure: boolean }
const COOKIE = "olivesoft_proposal_session";
const TOKEN = /^[A-Za-z0-9._~-]{20,3800}$/;
const cacheHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (code: string, status: number) => Response.json({ code }, { status, headers: cacheHeaders });
export function proposalAuthConfig(): ProposalAuthConfig | null {
  const url = process.env.OLIVESOFT_SUPABASE_URL;
  const anonKey = process.env.OLIVESOFT_SUPABASE_ANON_KEY;
  if (url !== "https://okhntgauzbumgidpuyvx.supabase.co" || !anonKey) return null;
  return { url, anonKey, secure: process.env.NODE_ENV === "production" };
}
function cookieToken(request: Request) {
  const values = (request.headers.get("cookie") ?? "").split(";").map(s => s.trim()).filter(s => s.startsWith(COOKIE + "="));
  const token = values.length === 1 ? values[0].slice(COOKIE.length + 1) : "";
  return TOKEN.test(token) ? token : null;
}
function sameOrigin(request: Request) { return request.headers.get("origin") === new URL(request.url).origin; }
function setSession(response: Response, token: string, seconds: number, secure: boolean) {
  response.headers.append("Set-Cookie", `${COOKIE}=${token}; Path=/api/proposals; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? "; Secure" : ""}`);
  return response;
}
async function boundedJson(request: Request | Response, max: number) {
  const reader = request.body?.getReader(); if (!reader) throw Error("EMPTY_BODY");
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) { const { value, done } = await reader.read(); if (done) break; total += value.length; if (total > max) { await reader.cancel(); throw Error("BODY_LIMIT"); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function proposalSessionEndpoint(request: Request, config: ProposalAuthConfig | null, fetcher: typeof fetch = fetch) {
  if (!config) return fail("SIGN_IN_UNAVAILABLE", 503);
  const token = cookieToken(request);
  if (request.method !== "GET" && !sameOrigin(request)) return fail("INVALID_ORIGIN", 403);
  if (request.method === "DELETE") {
    if (token) {
      try { await fetcher(config.url + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: config.anonKey, authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) }); } catch { /* Always clear the local cookie. */ }
    }
    return setSession(Response.json({ authenticated: false }, { headers: cacheHeaders }), "", 0, config.secure);
  }
  if (request.method === "GET") {
    if (!token) return Response.json({ authenticated: false }, { headers: cacheHeaders });
    try {
      const response = await fetcher(config.url + "/auth/v1/user", { headers: { apikey: config.anonKey, authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
      if (response.status >= 500) return fail("SIGN_IN_UNAVAILABLE", 503);
      const user = response.ok ? await boundedJson(response, 65536) : null;
      if (typeof user?.id === "string" && user.is_anonymous === false) return Response.json({ authenticated: true }, { headers: cacheHeaders });
      return setSession(Response.json({ authenticated: false }, { headers: cacheHeaders }), "", 0, config.secure);
    } catch { return fail("SIGN_IN_UNAVAILABLE", 503); }
  }
  if (request.method !== "POST") return fail("METHOD_NOT_ALLOWED", 405);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("INVALID_REQUEST", 415);
  let body: { email: string; password: string };
  try {
    body = await boundedJson(request, 4096);
    if (!body || Object.keys(body).sort().join() !== "email,password" || typeof body.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) || body.email.length > 254 || typeof body.password !== "string" || body.password.length < 1 || body.password.length > 1024) return fail("INVALID_REQUEST", 400);
  } catch { return fail("INVALID_REQUEST", 400); }
  try {
    const response = await fetcher(config.url + "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: config.anonKey, "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
    if ([400,401,403,422].includes(response.status)) return fail("INVALID_SIGN_IN", 401);
    if (response.status === 429) return fail("TOO_MANY_ATTEMPTS", 429);
    if (!response.ok) return fail("SIGN_IN_UNAVAILABLE", 503);
    const session = await boundedJson(response, 65536);
    if (!TOKEN.test(session?.access_token ?? "") || session.user?.is_anonymous !== false || typeof session.user?.id !== "string" || !Number.isSafeInteger(session.expires_in) || session.expires_in < 1 || session.expires_in > 86400) throw Error("INVALID_SESSION");
    // No refresh token or access token is returned to JavaScript or browser storage.
    return setSession(Response.json({ authenticated: true }, { headers: cacheHeaders }), session.access_token, session.expires_in, config.secure);
  } catch { return fail("SIGN_IN_UNAVAILABLE", 503); }
}
export async function withProposalSession(request: Request, handler: (authenticated: Request) => Promise<Response>) {
  // Preserve explicit bearer clients; browser UI uses only its HttpOnly cookie.
  if (request.headers.has("authorization")) return handler(request);
  const token = cookieToken(request);
  if (!token) return fail("UNAUTHORIZED", 401);
  if (!["GET", "HEAD"].includes(request.method) && !sameOrigin(request)) return fail("INVALID_ORIGIN", 403);
  const headers = new Headers(request.headers); headers.set("authorization", `Bearer ${token}`); headers.delete("cookie");
  return handler(new Request(request, { headers }));
}
