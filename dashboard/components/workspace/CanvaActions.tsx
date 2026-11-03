"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Palette, RefreshCw } from "lucide-react";
import type { CanvaStatus } from "@/lib/canva-proxy";
import { shortDate } from "./shared";

const messages: Record<string, string> = {
  CANVA_AUTHORIZATION_REQUIRED: "Canva authorization expired. Reconnect the canva credential in n8n.",
  CANVA_BUSY: "Another Canva operation is running. Try again in a moment.",
  CANVA_IMPORT_SPLIT: "Canva split this deck into several designs, so it cannot be synced back.",
  CANVA_EXPORT_SPLIT: "Canva exported several files instead of one; the current files were kept.",
  CANVA_SYNC_STALE: "The proposal was regenerated during the update; open it in Canva again.",
  CANVA_DESIGN_MISSING: "Open the current proposal in Canva first.",
  CANVA_OUTCOME_UNKNOWN: "Canva did not confirm the import. Check Canva before trying again.",
  CANVA_RATE_LIMITED: "Canva is rate limiting requests. Try again in a minute.",
  CANVA_TIMEOUT: "Canva took too long. Try again.",
  PROPOSAL_NOT_READY: "The proposal files are not ready yet.",
};
const describe = (code: string | null) => code ? messages[code] ?? `Canva step failed (${code}). The PPTX and PDF are unchanged.` : null;

const WINDOW_NAME = "olivesoft-canva";
const WINDOW_FEATURES = "popup=yes,width=1400,height=900,left=60,top=40";
const CHECK_EVERY_MS = 15000;
// Canva saves edits a moment after they are made, so look again a few times once its window closes.
const AFTER_CLOSE_CHECKS_MS = [1000, 4000, 9000, 16000];

/** Text shown in the new window while the deck is being imported. Same origin until it navigates to Canva. */
function holdingPage(target: Window, text: string) {
  try {
    target.document.title = "Canva";
    target.document.body.style.cssText = "margin:0;display:grid;place-items:center;height:100vh;background:#0b1020;color:#e7ecf8;font:16px system-ui,sans-serif";
    target.document.body.textContent = text;
  } catch { /* already navigated away */ }
}

/**
 * Optional Canva round-trip under a ready proposal. "Modifier dans Canva" opens the deck in its own window.
 * The panel keeps asking n8n whether Canva has changes newer than this preview and offers "Mettre à jour depuis Canva".
 * The PPTX/PDF stay available whatever happens here.
 */
export default function CanvaActions({ leadId, password, variant, onSynced }: { leadId: string; password: string; variant: "accepted" | "draft"; onSynced: () => void }) {
  const [status, setStatus] = useState<CanvaStatus | null>(null);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [remote, setRemote] = useState<"unknown" | "untracked" | "same" | "changed">("unknown");
  const lastSync = useRef<string | null | undefined>(undefined);
  const canvaWindow = useRef<Window | null>(null);
  const waitingForLink = useRef(false);
  const afterClose = useRef<number[]>([]);
  const base = `/api/leads/${encodeURIComponent(leadId)}/canva`;
  const query = variant === "draft" ? "variant=draft" : "";

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`${base}${query ? `?${query}` : ""}`, { headers: { "x-olivesoft-upload-password": password }, cache: "no-store", signal });
    if (response.status === 503) { setConfigured(false); return; }
    const body = await response.json();
    if (!response.ok) { setError(describe(body.code ?? "CANVA_UNAVAILABLE")); return; }
    setStatus(body as CanvaStatus);
  }, [base, password, query]);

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

  // A finished update changed the current files: reload the preview once.
  useEffect(() => {
    if (!status) return;
    if (lastSync.current !== undefined && status.lastSyncedAt && status.lastSyncedAt !== lastSync.current) onSynced();
    lastSync.current = status.lastSyncedAt;
  }, [status, onSynced]);

  // One read of the design in Canva, compared by n8n with the last import or update.
  const checkRemote = useCallback(async () => {
    try {
      const response = await fetch(`${base}?check=1${query ? `&${query}` : ""}`, { headers: { "x-olivesoft-upload-password": password }, cache: "no-store" });
      if (!response.ok) return;
      const body = await response.json() as CanvaStatus;
      if (body.designCurrent) setRemote(!body.remoteKnown ? "untracked" : body.remoteChanged ? "changed" : "same");
    } catch { /* the next check tries again */ }
  }, [base, password, query]);

  const idle = status?.state === "ready" && status.designCurrent;
  useEffect(() => {
    if (!idle) { setRemote("unknown"); return; }
    void checkRemote();
    const visible = () => { if (document.visibilityState === "visible") void checkRemote(); };
    const timer = window.setInterval(visible, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); window.removeEventListener("focus", visible); };
  }, [idle, status?.lastSyncedAt, checkRemote]);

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
      else { setStatus(body as CanvaStatus); if (operation === "sync") setRemote("unknown"); }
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

  // When the Canva window closes, look for the changes made in it.
  useEffect(() => {
    if (!editing) return;
    const timer = window.setInterval(() => {
      if (canvaWindow.current && !canvaWindow.current.closed) return;
      window.clearInterval(timer);
      canvaWindow.current = null;
      setEditing(false);
      afterClose.current = AFTER_CLOSE_CHECKS_MS.map((ms) => window.setTimeout(() => { void checkRemote(); }, ms));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [editing, checkRemote]);
  useEffect(() => () => afterClose.current.forEach((id) => window.clearTimeout(id)), []);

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
  // A stored failure is from an earlier attempt: say so, and say how to continue.
  const retryHint = " Click “Modifier dans Canva” to try again.";
  const stored = status?.state === "interrupted" ? `The last Canva step was interrupted.${retryHint}` : status?.state === "failed" && status.errorCode ? `${describe(status.errorCode)}${retryHint}` : describe(status?.errorCode ?? null);
  const problem = error ?? stored;
  const working = status?.state === "importing" ? "Importing your presentation into Canva…" : status?.state === "syncing" ? "Bringing your Canva changes back…" : null;
  return <div className={`preview-actions canva-actions${remote === "changed" ? " has-update" : ""}`}>
    <div>
      <strong>Canva{canvaVersion && <span className="draft-badge" title="The compliance review describes the previous files">Review stale</span>}</strong>
      <span>
        {status?.current ? `Version ${status.current.revision}${canvaVersion ? " · edited in Canva" : ""}` : "Edit this deck in Canva; changes can be brought back here"}
        {status?.lastSyncedAt ? ` · last update ${shortDate(status.lastSyncedAt)}` : ""}
      </span>
      {working && <span className="canva-working" role="status" aria-live="polite"><span className="loader-spinner small" aria-hidden="true" />{working}</span>}
      {!working && remote === "changed" && <span className="canva-update" role="status" aria-live="polite"><span className="dot" aria-hidden="true" />Canva has newer changes than this preview{editing ? " — you can keep editing" : ""}</span>}
      {!working && remote === "same" && !editing && <span className="canva-uptodate"><Check size={13} aria-hidden="true" />Preview matches Canva</span>}
      {!working && remote === "untracked" && !editing && <span className="canva-hint">Changes made in Canva are not tracked for this design yet. Update once to start tracking them.</span>}
      {editing && remote !== "changed" && <span className="canva-hint">Canva is open in another window. Your edits are detected here automatically.</span>}
      {blocked && <span className="canva-error" role="alert">Your browser blocked the Canva window. Allow pop-ups for this site and click again{status?.editUrl && status.designCurrent ? <>, or <a href={status.editUrl} target="_blank" rel="noopener noreferrer">open the Canva link</a></> : ""}.</span>}
      {problem && <span className="canva-error" role="alert">{problem}</span>}
    </div>
    <div className="btn-row">
      <button className="btn btn-ghost btn-sm" disabled={busy || running || !status} onClick={launch}><Palette size={15} /> Modifier dans Canva</button>
      {status?.designCurrent && <button className={`btn btn-sm ${remote === "changed" ? "btn-primary" : "btn-ghost"}`} disabled={busy || running} onClick={() => void run("sync")} title="Replace the current PPTX and PDF with the Canva version"><RefreshCw size={15} /> Mettre à jour depuis Canva</button>}
    </div>
  </div>;
}
