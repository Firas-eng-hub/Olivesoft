"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Palette, RefreshCw } from "lucide-react";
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

const WINDOW_NAME = "olivesoft-canva";
const WINDOW_FEATURES = "popup=yes,width=1400,height=900,left=60,top=40";

/** Text shown in the new window while the deck is being imported. Same origin until it navigates to Canva. */
function holdingPage(target: Window, text: string) {
  try {
    target.document.title = "Canva";
    target.document.body.style.cssText = "margin:0;display:grid;place-items:center;height:100vh;background:#0b1020;color:#e7ecf8;font:16px system-ui,sans-serif";
    target.document.body.textContent = text;
  } catch { /* already navigated away */ }
}

/**
 * Optional Canva round-trip under a ready proposal. "Modifier dans Canva" opens the deck in its own window;
 * closing that window brings the edits back (export, new version, refreshed preview).
 * The PPTX/PDF stay available whatever happens here.
 */
export default function CanvaActions({ leadId, password, variant, onSynced }: { leadId: string; password: string; variant: "accepted" | "draft"; onSynced: () => void }) {
  const [status, setStatus] = useState<CanvaStatus | null>(null);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const lastSync = useRef<string | null | undefined>(undefined);
  const canvaWindow = useRef<Window | null>(null);
  const waitingForLink = useRef(false);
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

  const abandonWindow = useCallback(() => {
    waitingForLink.current = false;
    try { canvaWindow.current?.close(); } catch { /* ignore */ }
    canvaWindow.current = null;
  }, []);

  const run = useCallback(async (operation: "open" | "sync") => {
    setBusy(true); setError(null);
    try {
      const response = await fetch(base, {
        method: "POST", headers: { "content-type": "application/json", "x-olivesoft-upload-password": password, "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ operation, variant }),
      });
      const body = await response.json();
      if (!response.ok) { setError(describe(body.code ?? "CANVA_UNAVAILABLE")); if (operation === "open") abandonWindow(); }
      else setStatus(body as CanvaStatus);
    } catch {
      setError("Canva is unavailable. The PPTX and PDF are unchanged.");
      if (operation === "open") abandonWindow();
    } finally { setBusy(false); }
  }, [base, password, variant, abandonWindow]);

  const showInWindow = useCallback((url: string) => {
    const target = canvaWindow.current;
    if (!target || target.closed) return;
    try { target.location.href = url; } catch { return; }
    waitingForLink.current = false;
    setEditing(true);
  }, []);

  // The window was opened inside the click; once the import finished it is pointed at the design.
  useEffect(() => {
    if (!waitingForLink.current || !status) return;
    if (status.state === "ready" && status.designCurrent && status.editUrl) showInWindow(status.editUrl);
    else if (status.state === "failed" || status.state === "interrupted") abandonWindow();
  }, [status, showInWindow, abandonWindow]);

  // Closing the Canva window brings its edits back.
  useEffect(() => {
    if (!editing) return;
    const timer = window.setInterval(() => {
      if (canvaWindow.current && !canvaWindow.current.closed) return;
      window.clearInterval(timer);
      canvaWindow.current = null;
      setEditing(false);
      void run("sync");
    }, 1000);
    return () => window.clearInterval(timer);
  }, [editing, run]);

  function launch() {
    setBlocked(false); setError(null);
    // Must happen synchronously in the click, or the browser blocks the window.
    const target = window.open("about:blank", WINDOW_NAME, WINDOW_FEATURES);
    if (!target) setBlocked(true);
    else {
      try { target.opener = null; } catch { /* ignore */ }
      holdingPage(target, "Preparing your presentation in Canva…");
      canvaWindow.current = target;
    }
    if (target && status?.editUrl && status.designCurrent) { showInWindow(status.editUrl); return; }
    waitingForLink.current = Boolean(target);
    void run("open");
  }

  if (!configured) return null;
  const canvaVersion = status?.current?.source === "canva";
  const problem = error ?? (status?.state === "interrupted" ? "The last Canva step was interrupted. Try again." : describe(status?.errorCode ?? null));
  const importing = status?.state === "importing";
  return <div className="preview-actions canva-actions">
    <div>
      <strong>Canva{canvaVersion && <span className="draft-badge" title="The compliance review describes the previous files">Review stale</span>}</strong>
      <span>
        {status?.current ? `Version ${status.current.revision}${canvaVersion ? " · edited in Canva" : ""}` : "Edit this deck in Canva; your changes come back when you close its window"}
        {status?.lastSyncedAt ? ` · last sync ${shortDate(status.lastSyncedAt)}` : ""}
        {importing ? " · importing into Canva…" : ""}
        {status?.state === "syncing" ? " · bringing your changes back…" : ""}
        {editing ? " · Canva is open in another window; close it to sync" : ""}
      </span>
      {blocked && <span className="canva-error" role="alert">Your browser blocked the Canva window. Allow pop-ups for this site and click again{status?.editUrl && status.designCurrent ? <>, or <a href={status.editUrl} target="_blank" rel="noopener noreferrer">open the Canva link</a></> : ""}.</span>}
      {problem && <span className="canva-error" role="alert">{problem}</span>}
    </div>
    <div className="btn-row">
      <button className="btn btn-ghost btn-sm" disabled={busy || running || !status} onClick={launch}><Palette size={15} /> Modifier dans Canva</button>
      {status?.designCurrent && <button className="btn btn-ghost btn-sm" disabled={busy || running || editing} onClick={() => void run("sync")} title="Replace the current PPTX and PDF with the Canva version"><RefreshCw size={15} /> Synchroniser depuis Canva</button>}
    </div>
  </div>;
}
