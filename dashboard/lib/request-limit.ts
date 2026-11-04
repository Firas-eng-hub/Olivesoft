/**
 * Per-client request budget for routes that spend paid provider calls (LLM, search). In memory: Vercel instances do not
 * share it, so it bounds a runaway loop on one instance rather than guaranteeing a global cap.
 */
const MAX_TRACKED = 5000;
const hits = new Map<string, number[]>();

function clientKey(request: Request) {
  return (request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 64);
}

/** Returns a 429 response when the client has used its budget for this bucket, otherwise records the request and returns null. */
export function overBudget(request: Request, bucket: string, max: number, windowMs: number, now = Date.now()): Response | null {
  const key = `${bucket}:${clientKey(request)}`;
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    const retry = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
    return Response.json({ error: "Too many requests. Please try again later." }, { status: 429, headers: { "Retry-After": String(retry), "Cache-Control": "no-store" } });
  }
  recent.push(now);
  hits.delete(key);
  hits.set(key, recent);
  if (hits.size > MAX_TRACKED) { const oldest = hits.keys().next().value; if (oldest !== undefined) hits.delete(oldest); }
  return null;
}
