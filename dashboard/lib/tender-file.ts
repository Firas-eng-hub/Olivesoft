import { checkZipBounds } from "@/lib/zip-bounds";

/** Tender file intake (Add opportunity with a PDF, DOCX or TXT): server-side checks, then raw transport to n8n 17. */
export const TENDER_FILE_MAX = 10 * 1024 * 1024;
export const TENDER_FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
};
export interface TenderMeta { title: string; organization: string; summary: string; deadline: string | null }
type Check<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("");

/** Extension, declared MIME type and file signature must agree (n8n repeats these checks). */
export function checkTenderFile(name: string, type: string, bytes: Uint8Array): Check<{ kind: string; filename: string }> {
  const filename = name.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^[^A-Za-z0-9]+/, "").slice(-120);
  const kind = /\.([a-z0-9]{1,5})$/i.exec(filename)?.[1]?.toLowerCase() ?? "";
  const mime = type.split(";")[0].trim().toLowerCase();
  if (!TENDER_FILE_TYPES[kind] || TENDER_FILE_TYPES[kind] !== mime || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\.(?:pdf|docx|txt)$/i.test(filename))
    return { ok: false, status: 415, error: "Only PDF, DOCX or TXT files are accepted." };
  if (!bytes.length || bytes.length > TENDER_FILE_MAX) return { ok: false, status: 413, error: "The file must be between 1 byte and 10 MB." };
  const head = latin1(bytes.subarray(0, 8)), tail = latin1(bytes.subarray(Math.max(0, bytes.length - 2048)));
  const invalid = { ok: false as const, status: 400, error: `This is not a valid ${kind.toUpperCase()} file.` };
  if (kind === "pdf" && (!head.startsWith("%PDF-") || !tail.includes("%%EOF"))) return invalid;
  if (kind === "docx") {
    const all = latin1(bytes);
    if (!head.startsWith("PK\x03\x04") || !all.includes("word/document.xml") || !all.includes("[Content_Types].xml")) return invalid;
    if (!checkZipBounds(bytes).ok) return invalid;
  }
  if (kind === "txt") {
    try { const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); if (/\u0000/.test(text) || /^\s*(?:%PDF-|PK\x03\x04)/.test(text)) return invalid; }
    catch { return invalid; }
  }
  return { ok: true, value: { kind, filename } };
}

export function checkTenderMeta(input: Record<string, unknown>): Check<TenderMeta> {
  const title = String(input.title ?? "").trim(), organization = String(input.organization ?? "").trim();
  const summary = String(input.summary ?? "").trim(), deadline = String(input.deadline ?? "").trim();
  if (title.length < 4 || title.length > 100 || organization.length < 2 || organization.length > 80 || summary.length > 700 ||
      (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(deadline)) || new Date(deadline).toISOString().slice(0, 10) !== deadline)))
    return { ok: false, status: 400, error: "Opportunity details are invalid." };
  return { ok: true, value: { title, organization, summary, deadline: deadline || null } };
}

const messages: Record<string, [number, string]> = {
  OCR_REQUIRED: [422, "This PDF has no text layer (scanned image). Upload a text PDF or a DOCX; OCR is not supported."],
  EMPTY_TEXT: [422, "The file contains no readable text."],
  MISSING_REQUIREMENTS: [422, "No requirement could be quoted verbatim from the file. Add the requirements manually instead."],
  UNSUPPORTED_FILE: [415, "Only PDF, DOCX or TXT files are accepted."],
  INVALID_FILE: [400, "The file is damaged or not of the type its name says."],
  INVALID_METADATA: [400, "Opportunity details are invalid."],
  FILE_SIZE: [413, "The file must be between 1 byte and 10 MB."],
  KEY_CONFLICT: [409, "This request key was used for a different tender."],
};

/** Raw bytes and header-safe metadata to n8n; only known outcomes are passed back, everything else is a 502. */
export async function forwardTenderFile(connection: { origin: string; apiKey: string },
  upload: { bytes: Uint8Array; filename: string; mime: string; meta: TenderMeta; key: string }, fetcher: typeof fetch = fetch): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    const response = await fetcher(new URL("/webhook/olivesoft/v1/tenders/file", connection.origin), {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(90000),
      headers: { "api-key": connection.apiKey, "content-type": upload.mime, "x-tender-filename": upload.filename, "idempotency-key": upload.key,
        "x-tender-meta": Buffer.from(JSON.stringify(upload.meta), "utf8").toString("base64url") },
      body: upload.bytes as BodyInit,
    });
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (response.status === 202 && body && typeof body.lead_id === "string" && typeof body.job_id === "string")
      return Response.json({ leadId: body.lead_id, jobId: body.job_id, requirements: Number(body.requirements ?? 0),
        warnings: Array.isArray(body.warnings) ? body.warnings.filter((w) => typeof w === "string") : [] }, { status: 202, headers });
    const known = messages[String(body?.code ?? "")];
    if (known && known[0] === response.status) return Response.json({ error: known[1], code: body?.code }, { status: known[0], headers });
    return Response.json({ error: "n8n could not read the tender file." }, { status: 502, headers });
  } catch {
    return Response.json({ error: "n8n could not read the tender file." }, { status: 502, headers });
  }
}
