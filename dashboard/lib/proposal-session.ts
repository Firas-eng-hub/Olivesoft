import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Temporary workspace session (migration 016): one shared team password gates every workspace API route.
 * n8n acts as a fixed workspace actor; per-user Supabase auth replaces this when app-wide auth lands.
 */
export interface ProposalAuthConfig { password: string; secure: boolean }
const COOKIE = "olivesoft_proposal_session";
const TOKEN = /^[0-9]{10}\.[A-Za-z0-9_-]{43}$/;
const SESSION_SECONDS = 12 * 60 * 60;
// Sign-in throttle: per client, in memory. Vercel instances do not share it, so it slows guessing without bounding it.
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000, MAX_FAILED_ATTEMPTS = 10, MAX_TRACKED_CLIENTS = 5000;
const failedAttempts = new Map<string, number[]>();
const cacheHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (code: string, status: number) => Response.json({ code }, { status, headers: cacheHeaders });
export function proposalAuthConfig(): ProposalAuthConfig | null {
  const password = process.env.OLIVESOFT_UPLOAD_TEAM_PASSWORD;
  if (!password) return null;
  return { password, secure: process.env.NODE_ENV === "production" };
}
const sign = (password: string, expires: number) => createHmac("sha256", password).update(`olivesoft-proposals.${expires}`).digest("base64url");
const sameBytes = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
function issueToken(config: ProposalAuthConfig, now = Date.now()) {
  const expires = Math.floor(now / 1000) + SESSION_SECONDS;
  return `${expires}.${sign(config.password, expires)}`;
}
function validToken(config: ProposalAuthConfig, token: string | null, now = Date.now()) {
  if (!token || !TOKEN.test(token)) return false;
  const [expires, mac] = token.split(".");
  return Number(expires) > Math.floor(now / 1000) && sameBytes(mac, sign(config.password, Number(expires)));
}
function cookieToken(request: Request) {
  const values = (request.headers.get("cookie") ?? "").split(";").map(s => s.trim()).filter(s => s.startsWith(COOKIE + "="));
  return values.length === 1 ? values[0].slice(COOKIE.length + 1) : null;
}
function clientKey(request: Request) {
  return (request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 64);
}
function recentFailures(key: string, now: number) {
  const recent = (failedAttempts.get(key) ?? []).filter(at => now - at < ATTEMPT_WINDOW_MS);
  if (recent.length) failedAttempts.set(key, recent); else failedAttempts.delete(key);
  return recent;
}
function recordFailure(key: string, now: number) {
  const recent = recentFailures(key, now);
  if (!recent.length && failedAttempts.size >= MAX_TRACKED_CLIENTS) failedAttempts.delete(failedAttempts.keys().next().value as string);
  failedAttempts.set(key, [...recent, now]);
}
function sameOrigin(request: Request) { return request.headers.get("origin") === new URL(request.url).origin; }
function setSession(response: Response, token: string, seconds: number, secure: boolean) {
  response.headers.append("Set-Cookie", `${COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? "; Secure" : ""}`);
  return response;
}
async function boundedJson(request: Request, max: number) {
  const reader = request.body?.getReader(); if (!reader) throw Error("EMPTY_BODY");
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) { const { value, done } = await reader.read(); if (done) break; total += value.length; if (total > max) { await reader.cancel(); throw Error("BODY_LIMIT"); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function proposalSessionEndpoint(request: Request, config: ProposalAuthConfig | null) {
  if (!config) return fail("SIGN_IN_UNAVAILABLE", 503);
  if (request.method !== "GET" && !sameOrigin(request)) return fail("INVALID_ORIGIN", 403);
  if (request.method === "DELETE") return setSession(Response.json({ authenticated: false }, { headers: cacheHeaders }), "", 0, config.secure);
  if (request.method === "GET") {
    if (validToken(config, cookieToken(request))) return Response.json({ authenticated: true }, { headers: cacheHeaders });
    const response = Response.json({ authenticated: false }, { headers: cacheHeaders });
    return cookieToken(request) ? setSession(response, "", 0, config.secure) : response;
  }
  if (request.method !== "POST") return fail("METHOD_NOT_ALLOWED", 405);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("INVALID_REQUEST", 415);
  let body: { password: string };
  try {
    body = await boundedJson(request, 4096);
    if (!body || Object.keys(body).join() !== "password" || typeof body.password !== "string" || body.password.length < 1 || body.password.length > 1024) return fail("INVALID_REQUEST", 400);
  } catch { return fail("INVALID_REQUEST", 400); }
  const key = clientKey(request), now = Date.now();
  if (recentFailures(key, now).length >= MAX_FAILED_ATTEMPTS) {
    const blocked = fail("TOO_MANY_ATTEMPTS", 429); blocked.headers.set("Retry-After", String(Math.ceil(ATTEMPT_WINDOW_MS / 1000))); return blocked;
  }
  if (!sameBytes(body.password, config.password)) { recordFailure(key, now); return fail("INVALID_SIGN_IN", 401); }
  failedAttempts.delete(key);
  return setSession(Response.json({ authenticated: true }, { headers: cacheHeaders }), issueToken(config), SESSION_SECONDS, config.secure);
}
/** Session check for the workspace routes: a valid signed cookie, and a same-origin Origin on anything that changes state. */
export function sessionAuthorized(request: Request, password: string) {
  if (!validToken({ password, secure: false }, cookieToken(request))) return false;
  return ["GET", "HEAD"].includes(request.method) || sameOrigin(request);
}
export async function withProposalSession(request: Request, handler: (authenticated: Request) => Promise<Response>, config: ProposalAuthConfig | null = proposalAuthConfig()) {
  if (!config) return fail("SIGN_IN_UNAVAILABLE", 503);
  const token = cookieToken(request);
  if (!validToken(config, token)) return fail("UNAUTHORIZED", 401);
  if (!["GET", "HEAD"].includes(request.method) && !sameOrigin(request)) return fail("INVALID_ORIGIN", 403);
  // n8n still expects a bearer-shaped header; in workspace mode it resolves a fixed actor instead of verifying it.
  const headers = new Headers(request.headers); headers.set("authorization", `Bearer ${token}`); headers.delete("cookie");
  return handler(new Request(request, { headers }));
}
