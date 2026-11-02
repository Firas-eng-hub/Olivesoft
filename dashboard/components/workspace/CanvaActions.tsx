"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Palette, RefreshCw } from "lucide-react";
import type { CanvaStatus } from "@/lib/canva-proxy";
import { shortDate } from "./shared";

const messages: Record<string, string> = {
  CANVA_AUTHORIZATION_REQUIRED: "Canva authorization expired. Reconnect the canva credential in n8n.",
  CANVA_BUSY: "Another Canva operation is running. Try again in a moment.",
  CANVA_IMPORT_SPLIT: "Canva split this deck into several designs, so it cannot be synced back.",
  CANVA_EXPORT_SPLIT: "Canva exported several files instead of one; the current files were kept.",
  CANVA_SYNC_STALE: "The proposal was regenerated during the sync; open it in Canva again.",
  CANVA_DESIGN_MISSING: "Open the current proposal in Canva first.",
  CANVA_OUTCOME_UNKNOWN: "Canva did not confirm the import. Check Canva before trying again.",
  CANVA_RATE_LIMITED: "Canva is rate limiting requests. Try again in a minute.",
  CANVA_TIMEOUT: "Canva took too long. Try again.",
  PROPOSAL_NOT_READY: "The proposal files are not ready yet.",
};
const describe = (code: string | null) => code ? messages[code] ?? `Canva step failed (${code}). The PPTX and PDF are unchanged.` : null;

/** Optional Canva round-trip under a ready proposal. The PPTX/PDF stay available whatever happens here. */
export default function CanvaActions({ leadId, password, variant, onSynced }: { leadId: string; password: string; variant: "accepted" | "draft"; onSynced: () => void }) {
  const [status, setStatus] = useState<CanvaStatus | null>(null);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lastSync = useRef<string | null | undefined>(undefined);
  const base = `/api/leads/${encodeURIComponent(leadId)}/canva`;

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`${base}${variant === "draft" ? "?variant=draft" : ""}`, { headers: { "x-olivesoft-upload-password": password }, cache: "no-store", signal });
    if (response.status === 503) { setConfigured(false); return; }
    const body = await response.json();
    if (!response.ok) { setError(describe(body.code ?? "CANVA_UNAVAILABLE")); return; }
    setStatus(body as CanvaStatus);
  }, [base, password, variant]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(() => { if (!controller.signal.aborted) setError("Canva status is unavailable."); });
    return () => controller.abort();
  }, [load]);

  const running = status?.state === "importing" || status?.state === "syncing";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => { load().catch(() => undefined); }, 3000);
    return () => window.clearInterval(timer);
  }, [running, load]);

  // A finished sync changed the current files: reload the preview once.
  useEffect(() => {
    if (!status) return;
    if (lastSync.current !== undefined && status.lastSyncedAt && status.lastSyncedAt !== lastSync.current) onSynced();
    lastSync.current = status.lastSyncedAt;
  }, [status, onSynced]);

  async function run(operation: "open" | "sync") {
    setBusy(true); setError(null);
    try {
      const response = await fetch(base, {
        method: "POST", headers: { "content-type": "application/json", "x-olivesoft-upload-password": password, "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ operation, variant }),
      });
      const body = await response.json();
      if (!response.ok) setError(describe(body.code ?? "CANVA_UNAVAILABLE"));
      else setStatus(body as CanvaStatus);
    } catch { setError("Canva is unavailable. The PPTX and PDF are unchanged."); }
    finally { setBusy(false); }
  }

  if (!configured) return null;
  const canvaVersion = status?.current?.source === "canva";
  const problem = error ?? (status?.state === "interrupted" ? "The last Canva step was interrupted. Try again." : describe(status?.errorCode ?? null));
  return <div className="preview-actions canva-actions">
    <div>
      <strong>Canva{canvaVersion && <span className="draft-badge" title="The compliance review describes the previous files">Review stale</span>}</strong>
      <span>
        {status?.current ? `Version ${status.current.revision}${canvaVersion ? " · edited in Canva" : ""}` : "Edit this deck in Canva, then sync it back"}
        {status?.lastSyncedAt ? ` · last sync ${shortDate(status.lastSyncedAt)}` : ""}
        {running ? ` · ${status?.state === "importing" ? "importing into Canva…" : "syncing from Canva…"}` : ""}
      </span>
      {problem && <span className="canva-error" role="alert">{problem}</span>}
    </div>
    <div className="btn-row">
      {status?.editUrl && status.designCurrent
        ? <a className="btn btn-ghost btn-sm" href={status.editUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Ouvrir dans Canva</a>
        : <button className="btn btn-ghost btn-sm" disabled={busy || running || !status} onClick={() => void run("open")}><Palette size={15} /> Modifier dans Canva</button>}
      {status?.designCurrent && <button className="btn btn-ghost btn-sm" disabled={busy || running} onClick={() => void run("sync")} title="Replace the current PPTX and PDF with the Canva version"><RefreshCw size={15} /> Synchroniser depuis Canva</button>}
    </div>
  </div>;
}
