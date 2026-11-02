import { authorized, n8nConfig, n8nRequest, N8nRequestError } from "@/lib/n8n-server";
import { checkTenderMeta, TENDER_FILE_MAX, TENDER_FILE_TYPES } from "@/lib/tender-file";

export async function tenderUpload(request: Request, operation: "initiate" | "complete") {
  const config = n8nConfig();
  if (!config) return Response.json({ error: "Opportunity intake is unavailable." }, { status: 503 });
  if (!authorized(request, config.teamPassword)) return Response.json({ error: "Workspace access denied." }, { status: 401 });
  // These routes transport metadata only. File bytes never enter a dashboard function.
  if (Number(request.headers.get("content-length") ?? 0) > 8192) return Response.json({ error: "Invalid request." }, { status: 413 });
  let body;
  try { const text = await request.text(); if (text.length > 8192) throw Error(); body = JSON.parse(text); }
  catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Invalid request." }, { status: 400 });
  let payload;
  if (operation === "initiate") {
    const meta = checkTenderMeta(body.meta ?? {}), kind = String(body.filename ?? "").split(".").pop()?.toLowerCase() ?? "";
    const key = request.headers.get("idempotency-key") ?? "";
    if (!meta.ok) return Response.json({ error: meta.error }, { status: meta.status });
    if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\.(?:pdf|docx|txt)$/i.test(body.filename ?? "") || TENDER_FILE_TYPES[kind] !== body.mime || !TENDER_FILE_TYPES[kind])
      return Response.json({ error: "Only PDF, DOCX or TXT files are accepted." }, { status: 415 });
    if (!Number.isInteger(body.size) || body.size < 1 || body.size > TENDER_FILE_MAX) return Response.json({ error: "The file must be between 1 byte and 10 MB." }, { status: 413 });
    if (!/^[a-f0-9]{64}$/.test(body.sha256 ?? "") || !/^[A-Za-z0-9_-]{8,200}$/.test(key)) return Response.json({ error: "Invalid upload identity." }, { status: 400 });
    payload = { key, request: { filename: body.filename, mime: body.mime, size: body.size, sha256: body.sha256, meta: meta.value } };
  } else {
    if (Object.keys(body).join() !== "uploadId" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.uploadId ?? ""))
      return Response.json({ error: "Invalid upload ID." }, { status: 400 });
    payload = { uploadId: body.uploadId };
  }
  try {
    const result = await n8nRequest(config.origin, config.apiKey, `olivesoft/v1/tenders/uploads/${operation}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(operation === "complete" ? 90000 : 20000),
    }) as Record<string, unknown>;
    if (typeof result.lead_id === "string" && typeof result.job_id === "string")
      return Response.json({ leadId: result.lead_id, jobId: result.job_id, requirements: result.requirements ?? 0, warnings: result.warnings ?? [] }, { status: 202 });
    if (operation === "initiate" && typeof result.uploadId === "string" && typeof result.signedUrl === "string") {
      const url = new URL(result.signedUrl);
      if (url.protocol !== "https:" || !url.hostname.endsWith(".supabase.co") || !url.pathname.startsWith("/storage/v1/object/upload/sign/")) throw Error();
      return Response.json({ uploadId: result.uploadId, signedUrl: url.href, expiresAt: result.expiresAt }, { headers: { "Cache-Control": "no-store" } });
    }
    throw Error();
  } catch (cause) {
    const messages: Record<string, string> = {
      KEY_CONFLICT: "This request key was used for a different tender.", UPLOAD_EXPIRED: "This upload expired. Start again with a new request.",
      UPLOAD_BUSY: "This upload is still processing. Retry completion shortly.", INVALID_FILE: "The file is damaged or does not match its metadata.",
      FILE_SIZE: "The file must be between 1 byte and 10 MB.", UPLOAD_NOT_FOUND: "This upload is unavailable.",
      OCR_REQUIRED: "This PDF has no text layer. Upload a text PDF or DOCX.", MISSING_REQUIREMENTS: "No requirements could be quoted from this file.",
    };
    if (cause instanceof N8nRequestError && cause.code && messages[cause.code] && [400,404,409,410,413,415,422].includes(cause.status))
      return Response.json({ code: cause.code, error: messages[cause.code] }, { status: cause.status });
    return Response.json({ error: "Could not process the tender upload. Retry with the same file and details." }, { status: 502 });
  }
}
