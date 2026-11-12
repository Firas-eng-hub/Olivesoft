import { sessionAuthorized } from "@/lib/proposal-session";

export function n8nConfig() {
  const uploadUrl = process.env.OLIVESOFT_N8N_UPLOAD_URL;
  const apiKey = process.env.OLIVESOFT_N8N_UPLOAD_API_KEY;
  const teamPassword = process.env.OLIVESOFT_UPLOAD_TEAM_PASSWORD;
  if (!uploadUrl || !apiKey || !teamPassword) return null;
  let parsed: URL;
  try { parsed = new URL(uploadUrl); } catch { return null; }
  if (parsed.protocol !== "https:" || !parsed.pathname.endsWith("/webhook/olivesoft/v1/knowledge/upload")) return null;
  return { origin: parsed.origin, apiKey, teamPassword, asyncIntake: process.env.OLIVESOFT_N8N_ASYNC_INTAKE === "1" };
}

/** Workspace routes accept only the signed session cookie from /api/proposals/session, never the raw team password. */
export function authorized(request: Request, expected: string) {
  return sessionAuthorized(request, expected);
}

export class N8nRequestError extends Error {
  constructor(public readonly path: string, public readonly status: number, public readonly code?: string) {
    super(`n8n ${path} returned ${status}`);
  }
}

export async function n8nRequest(origin: string, apiKey: string, path: string, init: RequestInit = {}) {
  const response = await fetch(new URL(`/webhook/${path}`, origin), {
    ...init,
    headers: { "api-key": apiKey, ...init.headers },
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new N8nRequestError(path, response.status, typeof body?.code === "string" ? body.code : undefined);
  }
  return response.json() as Promise<unknown>;
}
