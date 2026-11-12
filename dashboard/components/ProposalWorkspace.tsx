"use client";

import Link from "next/link";
import ProposalReviewPanel from "./ProposalReviewPanel";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Proposal, ProposalRequest } from "../../n8n/contracts/proposals";
import OliveMark from "./brand/OliveMark";

type Generation = {
  artifactId?: string; pdfArtifactId?: string; jobId: string; state: "running" | "failed" | "ready"; stage: string; attempts: number;
  idempotencyKey: string; retryAllowed: boolean; error: string | null;
  updatedAt: string; trace: Array<{ stage: string; at: string; failedStage?: string }>;
  qa: { status: string; warnings?: string[]; contentWarnings?: string[]; [key: string]: unknown } | null;
};
type Detail = { proposal: Proposal; generation: Generation | null };
const initial: ProposalRequest = { schemaVersion: 1, title: "", clientName: "", bidderName: "OliveSoft", language: "en", desiredSlideCount: 12, templateVersion: "olivesoft-corporate@2.0.1", instructions: "", rfpArtifactId: null };
const messages: Record<string, string> = {
  NOT_CONFIGURED: "Proposal generation is temporarily unavailable. Please try again later.",
  UNAUTHORIZED: "Your session has expired. Sign out and sign in again.",
  NOT_FOUND: "This proposal or file is unavailable to your account.",
  WORKFLOW_UNAVAILABLE_REFRESH_STATUS: "The request could not be confirmed. Refresh status before retrying; the backend may still be working.",
  RFP_OR_TEMPLATE_NOT_READY: "Upload and analyze a supported RFP before generating with this template.",
  INVALID_UPLOAD: "RFP rejected. Use a nonempty UTF-8 .txt file, up to 256 KiB, with a simple filename.",
  IDEMPOTENCY_CONFLICT: "A request already exists with different inputs. Refresh status or create a new proposal.",
};
const stepNames: Record<string, string> = { profiles: "preparing profiles", content: "writing the content", render: "rendering the slides", upload: "saving the files" };
/** Names the step that failed and, for a render failure, the code the renderer returned (saved by workflow 22). */
function failureText(g: { trace: Array<{ failedStage?: string }>; qa: Record<string, unknown> | null }) {
  const failed = [...g.trace].reverse().find((step) => step.failedStage)?.failedStage;
  const renderer = g.qa?.renderer as { code?: string; message?: string } | undefined;
  const reason = renderer?.code ? ` (${renderer.code}${renderer.message ? `: ${renderer.message}` : ""})` : "";
  return `Generation failed while ${(failed && stepNames[failed]) || "running a backend step"}${reason}.`;
}
function problem(cause: unknown) { return cause instanceof Error ? cause.message : "Request failed. Refresh and try again."; }
async function jsonResponse(response: Response) {
  const body = await response.json();
  if (!response.ok) throw Error(messages[body.code] ?? `Request failed (${response.status}). Refresh status before trying again.`);
  return body;
}

export default function ProposalWorkspace({ configured }: { configured: boolean }) {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(configured);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!configured) return;
    const controller = new AbortController();
    fetch("/api/proposals/session", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(jsonResponse).then(body => setAuthenticated(body.authenticated === true))
      .catch(() => { if (!controller.signal.aborted) setError("Sign-in is currently unavailable. Please try again."); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [configured]);
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/proposals/session", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      const body = await response.json();
      if (!response.ok) throw Error(body.code === "INVALID_SIGN_IN" ? "The team password is incorrect." : body.code === "TOO_MANY_ATTEMPTS" ? "Too many attempts. Please try again later." : "Sign-in is currently unavailable. Please try again.");
      setPassword(""); setAuthenticated(body.authenticated === true);
    } catch (cause) { setError(problem(cause)); } finally { setBusy(false); }
  }
  async function signOut() {
    if (busy) return; setBusy(true); setError("");
    try { await jsonResponse(await fetch("/api/proposals/session", { method: "DELETE", credentials: "same-origin" })); setAuthenticated(false); }
    catch { setError("Could not sign out. Please try again."); } finally { setBusy(false); }
  }
  return <main className="proposal-workspace">
    <header className="studio-header"><Link href="/" className="studio-brand" aria-label="OliveBranch home"><OliveMark size={22} /><span>OliveBranch <em>Proposal studio</em></span></Link><nav aria-label="Back"><Link href="/workspace">← Intelligence workspace</Link></nav>
      {authenticated && <button className="proposal-secondary" disabled={busy} onClick={() => void signOut()}>Sign out</button>}</header>
    {error && <p className="proposal-error" role="alert">{error}</p>}
    {!configured ? <section className="proposal-panel" role="status"><h2>Proposal generation unavailable</h2><p>Proposal generation is currently unavailable. Please contact your workspace administrator.</p><button disabled>Accept opportunity and generate</button></section> : checking ? <p role="status">Checking your session…</p> : !authenticated ? <section className="proposal-panel proposal-narrow"><h2>Team access</h2><p>Enter the OliveBranch team password to create and follow proposals.</p><form onSubmit={signIn}><label>Team password<input type="password" autoComplete="current-password" required maxLength={1024} value={password} onChange={event => setPassword(event.target.value)} /></label><button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button></form></section> : <ConnectedWorkspace />}
  </main>;
}

function ConnectedWorkspace() {
  const [form, setForm] = useState<ProposalRequest>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [items, setItems] = useState<Proposal[]>([]);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(true);
  const pending = useRef<{ key: string; request: ProposalRequest; file: File } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const selection = useRef(selected);
  selection.current = selected;
  useEffect(() => { const controller = new AbortController(); abort.current = controller; return () => controller.abort(); }, []);
  const api = useCallback(async (url: string, init: RequestInit = {}) => {
    return fetch(url, { ...init, credentials: "same-origin", cache: "no-store", signal: abort.current?.signal });
  }, []);
  const history = useCallback(async () => {
    const body = await jsonResponse(await api(`/api/proposals?limit=20&offset=${offset}`));
    setItems(body.items);
  }, [api, offset]);
  const refresh = useCallback(async (id: string) => {
    const body: Detail = await jsonResponse(await api(`/api/proposals/workflow?proposalId=${encodeURIComponent(id)}`));
    if (selection.current === id) setDetail(body);
    return body;
  }, [api]);
  useEffect(() => { let active = true; history().catch(cause => { if (active) setError(problem(cause)); }); return () => { active = false; }; }, [history]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    const update = () => refresh(selected).catch(cause => { if (active) setError(problem(cause)); });
    void update();
    const interval = setInterval(() => { if (active && document.visibilityState === "visible") void update(); }, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [selected, refresh]);
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (cause) { if (!abort.current?.signal.aborted) setError(problem(cause)); }
    finally { setBusy(false); }
  }
  async function upload(id: string, rfp: File) {
    await jsonResponse(await api("/api/proposals/rfp", { method: "POST", headers: { "content-type": "text/plain; charset=utf-8", "x-proposal-id": id, "x-rfp-filename": rfp.name, "idempotency-key": `rfp-${id}` }, body: rfp }));
  }
  async function generate(id: string, retry = false, key = `delivery-${id}`) {
    setNotice("Generation requested. Saved backend status appears below; refresh status if the request times out.");
    try { await jsonResponse(await api("/api/proposals/workflow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: retry ? "retry" : "generate", proposalId: id, idempotencyKey: key }) })); }
    finally { await refresh(id); }
  }
  function validFile(rfp: File | null): rfp is File {
    if (!rfp || rfp.size < 1 || rfp.size > 262144 || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\.txt$/i.test(rfp.name)) {
      setError("Choose a nonempty UTF-8 .txt RFP up to 256 KiB with a simple filename."); return false;
    }
    return true;
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending.current && !validFile(file)) return;
    void action(async () => {
      if (!pending.current) pending.current = { key: crypto.randomUUID(), request: { ...form }, file: file! };
      const draft = pending.current;
      const p: Proposal = await jsonResponse(await api("/api/proposals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: "create", input: { idempotencyKey: draft.key, request: draft.request } }) }));
      selection.current = p.id; setSelected(p.id); setCreating(false); setDetail({ proposal: p, generation: null });
      await history(); await upload(p.id, draft.file); await refresh(p.id);
      pending.current = null;
      setNotice("RFP analyzed. Review this opportunity, then accept it below to start generation.");
    });
  }
  async function download(id: string, artifactId: string, kind: "pptx" | "pdf") {
    const response = await api(`/api/proposals/download?proposalId=${encodeURIComponent(id)}&artifactId=${encodeURIComponent(artifactId)}`);
    if (!response.ok) { await jsonResponse(response); return; }
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a"); a.href = url; a.download = `Proposal_${artifactId}.${kind}`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const p = detail?.proposal, g = detail?.generation;
  const warnings = [...(p?.rfpIngestion?.analysis?.warnings ?? []), ...(p?.rfpIngestion?.analysis?.unknowns ?? []), ...(g?.qa?.warnings ?? []), ...(g?.qa?.contentWarnings ?? [])];
  const analyzed = p?.rfpIngestion?.status === "analyzed";
  const step = !p ? 0 : g?.state === "ready" ? 3 : g ? 2 : analyzed ? 1 : 0;
  const steps = ["Upload RFP", "Accept", "Generate", "Review and download"];
  return <>
    {error && <p className="proposal-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="studio-layout">
      <aside className="studio-side" aria-label="Your proposals">
        <button type="button" className="studio-new" disabled={busy} onClick={() => { setCreating(true); setError(""); setNotice(""); }}>+ New proposal</button>
        <div className="proposal-row"><h2>Your proposals</h2><button type="button" className="proposal-icon" aria-label="Refresh history" disabled={busy} onClick={() => void action(history)}>↻</button></div>
        <ul className="proposal-history">{items.map(item => <li key={item.id}><button type="button" disabled={busy} aria-pressed={!creating && selected === item.id} onClick={() => { setDetail(null); setSelected(item.id); setCreating(false); setError(""); setNotice(""); }}><strong>{item.request.title}</strong><small>{item.request.clientName} · {new Date(item.createdAt).toLocaleDateString()}</small></button></li>)}</ul>
        {!items.length && <p className="proposal-empty">No proposals yet. Create your first one.</p>}
        {(offset > 0 || items.length >= 20) && <div className="proposal-row"><button type="button" disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous</button><span>Page {offset / 20 + 1}</span><button type="button" disabled={busy || items.length < 20} onClick={() => setOffset(offset + 20)}>Next</button></div>}
      </aside>
      <div className="studio-main">
      {(creating || !selected) ? <section className="proposal-panel proposal-create"><h1>Create a proposal</h1><p>Name it, add the client and upload the RFP. Qualifications and prices stay open for your review.</p>
        <form onSubmit={submit}>
          <fieldset disabled={busy || Boolean(pending.current)}>
            <label>Proposal title<input required maxLength={120} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
            <label>Target client<input required maxLength={120} value={form.clientName} onChange={e => setForm({ ...form, clientName: e.target.value })} /></label>
            <label>RFP document (.txt, UTF-8, max 256 KiB)<input type="file" accept=".txt,text/plain" required onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
            <details><summary>More options</summary>
              <div className="proposal-grid">
                <label>Bidder<input required maxLength={120} value={form.bidderName} onChange={e => setForm({ ...form, bidderName: e.target.value })} /></label>
                <label>Language<select value={form.language} onChange={e => setForm({ ...form, language: e.target.value as "en" | "fr" })}><option value="en">English</option><option value="fr">French</option></select></label>
                <label>Desired slide count<input type="number" min={1} max={60} required value={form.desiredSlideCount} onChange={e => setForm({ ...form, desiredSlideCount: Number(e.target.value) })} /><small>A target: mandatory requirements may add slides.</small></label>
                <label>Template<select value={form.templateVersion} onChange={e => setForm({ ...form, templateVersion: e.target.value })}><option value="olivesoft-corporate@2.0.1">OliveSoft brand, with logo</option><option value="olivesoft-corporate@2.1.0">Tender answer, full structure (preview)</option><option value="olivesoft-corporate@1.0.0">OliveSoft corporate (legacy)</option></select></label>
              </div>
            </details>
          </fieldset>
          <div className="proposal-actions">
            <button type="submit" disabled={busy}>{busy ? "Submitting…" : pending.current ? "Resume same request" : "Save and analyze RFP"}</button>
            {pending.current && <button type="button" className="proposal-secondary" disabled={busy} onClick={() => { pending.current = null; setNotice("Started a new request. The previous draft remains in history if it was saved."); }}>Start a separate request</button>}
          </div>
        </form>
      </section> : <section className="proposal-detail" aria-busy={!detail}>
        <div className="proposal-row"><h1>{p?.request.title ?? "Loading proposal…"}</h1><button type="button" disabled={busy} onClick={() => void action(async () => { await refresh(selected); })}>Refresh status</button></div>
        {!p && <div className="proposal-skeleton" aria-hidden="true"><span /><span /><span /></div>}
        {p && <>
          <p className="proposal-meta">{p.request.clientName} · {p.request.language === "fr" ? "French" : "English"} · {p.request.desiredSlideCount} slides</p>
          <ol className="proposal-steps" aria-label="Progress">{steps.map((name, i) => <li key={name} data-state={i < step ? "done" : i === step ? "current" : "todo"} aria-current={i === step ? "step" : undefined}><span>{i < step ? "✓" : i + 1}</span>{name}</li>)}</ol>
          <p className="proposal-status" aria-live="polite">RFP: <strong>{p.rfpIngestion?.status ?? "awaiting upload"}</strong> · Generation: <strong>{g ? `${g.state} / ${g.stage}` : "not started"}</strong></p>
          {g?.error && <p role="alert">{failureText(g)} Retry only when available below.</p>}
          <div className="proposal-next">
            {!analyzed && <form onSubmit={e => { e.preventDefault(); if (validFile(file)) void action(async () => { await upload(p.id, file); await refresh(p.id); }); }}><div><h2>Upload the RFP to continue</h2><small>Retry the original file. Use a new proposal for a different RFP.</small></div><label>Resume RFP upload<input type="file" accept=".txt,text/plain" required onChange={e => setFile(e.target.files?.[0] ?? null)} /></label><button disabled={busy}>Upload and analyze</button></form>}
            {!g && analyzed && <><div><h2>RFP analyzed. Ready to generate</h2><p>{warnings.length ? `${warnings.length} item${warnings.length === 1 ? "" : "s"} need your input, listed on the right.` : "No open items."} Generation starts only when you accept.</p></div><button type="button" disabled={busy} onClick={() => void action(() => generate(p.id))}>Accept opportunity and generate</button></>}
            {g?.state === "running" && <div><h2>Generating your proposal</h2><p>This page updates on its own. You can leave it open.</p></div>}
            {g?.retryAllowed && <><div><h2>Generation did not finish</h2><p>Retry runs only when you ask.</p></div><button type="button" disabled={busy} onClick={() => void action(() => generate(p.id, true, g.idempotencyKey))}>Retry failed or expired generation</button></>}
            {g?.state === "ready" && <><div><h2>Your files are ready</h2><p>Your PPTX and PDF are ready to download. Prefer Canva? Upload the PPTX as a new design, then review fonts and layouts.</p></div><div className="proposal-actions">{p.artifacts.filter(a => (a.kind === "pptx" && a.id === g.artifactId) || (a.kind === "pdf" && a.id === g.pdfArtifactId)).map(a => <button type="button" key={a.id} disabled={busy} onClick={() => void action(() => download(p.id, a.id, a.kind as "pptx" | "pdf"))}>Download {a.kind.toUpperCase()} ({Math.ceil(a.sizeBytes / 1024)} KiB)</button>)}</div></>}
          </div>
          <div className="proposal-body">
            <ProposalReviewPanel key={p.id} proposalId={p.id} generationStamp={g?.updatedAt ?? "none"} generationRunning={g?.state === "running"} onSaved={async () => { await refresh(p.id); }} />
            <aside className="proposal-rail" aria-label="Open items">
              {warnings.length > 0 ? <section><h2>Needs your input ({warnings.length})</h2><ul>{warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></section> : <section><h2>Needs your input</h2><p className="proposal-empty">Nothing open right now.</p></section>}
              {(g || warnings.length > 0) && <details><summary>Technical details</summary>
                {g && <><p>Attempt {g.attempts} of 3 · Last update {new Date(g.updatedAt).toLocaleString()}</p><ol>{g.trace.map((step, i) => <li key={`${step.at}-${i}`}>{step.stage}{step.failedStage ? ` (${step.failedStage})` : ""} — {new Date(step.at).toLocaleTimeString()}</li>)}</ol></>}
                {g?.qa && <details><summary>Saved validation report</summary><pre>{JSON.stringify(g.qa, null, 2)}</pre></details>}
              </details>}
              <button type="button" className="proposal-secondary" disabled={busy} onClick={() => { setForm({ ...p.request, title: `${p.request.title.slice(0,100)} — revision` }); pending.current = null; setCreating(true); setNotice("Fields copied for a new proposal. Choose the RFP file, save and analyze, then accept to generate; the current files remain in history."); }}>Prepare a new version</button>
            </aside>
          </div>
        </>}
      </section>}
      </div>
    </div>
  </>;
}
