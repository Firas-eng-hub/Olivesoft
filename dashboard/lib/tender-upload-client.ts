/** Only the short-lived, path-bound Storage capability crosses to the browser. */
export async function uploadTender(file: File, meta: { title: string; organization: string; summary: string; deadline: string }, key: string,
  api: (path: string, init: RequestInit) => Promise<Record<string, unknown>>, fetcher: typeof fetch = fetch) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const mime = file.type || ({ pdf: "application/pdf", txt: "text/plain", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? "");
  const intent = await api("/api/tenders/uploads", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ filename: file.name.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^[^A-Za-z0-9]+/, "").slice(-120), mime, size: file.size, sha256, meta }) });
  if (intent.leadId) return intent;
  // Completion resolves the persisted intent, including a prior successful intake.
  const complete = () => api("/api/tenders/uploads/complete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uploadId: intent.uploadId }) });
  const response = await fetcher(String(intent.signedUrl), { method: "PUT", headers: { "content-type": mime, "x-upsert": "false" }, body: file, credentials: "omit", redirect: "error" });
  if (!response.ok) {
    // Existing immutable object or lost upload acknowledgment: n8n verifies the persisted checksum.
    if (![400,409].includes(response.status)) throw Error("File upload interrupted. Retry with the same file and details.");
  }
  return complete();
}
