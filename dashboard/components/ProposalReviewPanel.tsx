"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComplianceResult, SourceReference } from "../../n8n/contracts/proposals";

type Review = {
  version: string; artifactId: string | null;
  matrix: Array<ComplianceResult & { text: string; mandatory: boolean | null }>;
  issues: Array<{ code: string; slideIds: string[]; note: string }>;
  sources: SourceReference[];
  slides: Array<{ id: string; title: string; body: string[]; editable: boolean }>;
  email: { subject: string; text: string; warnings: string[] };
};
export default function ProposalReviewPanel({ proposalId, generationStamp, generationRunning, onSaved }: {
  proposalId: string; generationStamp: string; generationRunning: boolean; onSaved: () => Promise<void>;
}) {
  const [report, setReport] = useState<Review | null>(null);
  const [edit, setEdit] = useState<{ slideId: string; title: string; body: string; version: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  const loadSequence = useRef(0);
  useEffect(() => { controller.current = new AbortController(); return () => controller.current?.abort(); }, []);
  const request = useCallback(async (body?: object) => {
    const r = await fetch(body ? "/api/proposals/review" : `/api/proposals/review?proposalId=${proposalId}`, {
      method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "content-type": "application/json" } : {},
      ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store", signal: controller.current?.signal,
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.code === "NOT_CONFIGURED" ? "Review is temporarily unavailable." : result.code === "CONTENT_NOT_READY" ? "Review will be available when content is ready." : result.code === "REVISION_LAYOUT_CAPACITY" ? `A ${result.family} slide takes ${result.min === result.max ? result.min : `${result.min} to ${result.max}`} item${result.max === 1 ? "" : "s"}, one per line. Adjust the text and save again.` : `Review unavailable (${result.code ?? r.status}). Refresh before retrying.`);
    return result;
  }, [proposalId]);
  const refresh = useCallback(async () => { const sequence = ++loadSequence.current; setReport(null); const next: Review = await request(); if (sequence === loadSequence.current) setReport(next); }, [request]);
  useEffect(() => {
    let active = true;
    const sequence = ++loadSequence.current;
    setReport(null);
    request().then(next => { if (active && sequence === loadSequence.current) { setReport(next); setError(""); } }).catch(cause => { if (active && sequence === loadSequence.current) setError(cause.message); });
    return () => { active = false; };
  }, [request, generationStamp]);
  async function work(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); } catch (cause) { if (!controller.current?.signal.aborted) setError(cause instanceof Error ? cause.message : "Review request failed."); }
    finally { setBusy(false); }
  }
  const [tab, setTab] = useState<"slides" | "compliance" | "email">("slides");
  const coverage = (["Covered", "Partially Covered", "Requires User Input", "Missing"] as const).map(status => [status === "Requires User Input" ? "need your input" : status.toLowerCase(), report?.matrix.filter(row => row.status === status).length ?? 0] as const);
  const tabs = [["slides", "Edit slides"], ["compliance", "Compliance"], ["email", "Email draft"]] as const;
  return <section aria-label="Email, compliance and revisions">
    <div className="proposal-row"><h3>Review and refine</h3><button type="button" disabled={busy} onClick={() => void work(refresh)}>Refresh compliance and email only</button></div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {report && <>
      <div className="proposal-tabs" role="tablist" aria-label="Review sections">{tabs.map(([id, label]) => <button type="button" role="tab" key={id} id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)}>{label}{id === "compliance" && report.issues.length > 0 ? ` (${report.issues.length})` : ""}</button>)}</div>
      {tab === "compliance" && <div role="tabpanel" id="panel-compliance" aria-labelledby="tab-compliance">
        <div className="coverage" role="img" aria-label={coverage.map(([label, n]) => `${n} ${label}`).join(", ")}>
          <div className="coverage-bar">{coverage.map(([label, n], i) => n > 0 && <span key={label} data-kind={i} style={{ flexGrow: n }} />)}</div>
          <ul>{coverage.map(([label, n], i) => <li key={label} data-kind={i}><strong>{n}</strong> {label}</li>)}</ul>
        </div>
        <p>Every extracted requirement is listed below. Coverage needs a human assessment of bidder evidence; source extraction can miss requirements.</p>
        <div style={{ overflowX: "auto" }}><table><caption>Requirements compliance matrix</caption><thead><tr><th scope="col">Requirement</th><th scope="col">Status</th><th scope="col">Slides and source</th></tr></thead><tbody>
          {report.matrix.map(row => <tr key={row.requirementId}><th scope="row">{row.requirementId}: {row.text}<small>{row.mandatory === true ? "Mandatory" : row.mandatory === null ? "Mandatory status unknown" : "Optional"}</small></th><td>{row.status}<p>{row.note}</p></td><td>{row.slideIds.map(id => <div key={id}><button type="button" className="proposal-link" onClick={() => { setTab("slides"); setTimeout(() => document.getElementById(`review-${id}`)?.scrollIntoView({ block: "center" }), 0); }}>{id}</button></div>)}{row.sourceIds.map(id => { const source = report.sources.find(s => s.id === id); return <details key={id}><summary>{id}{source?.lineStart ? ` · lines ${source.lineStart}–${source.lineEnd}` : ""}</summary><p>{source?.excerpt ?? "Source unavailable"}</p></details>; })}</td></tr>)}
        </tbody></table></div>
        <details><summary>Content gaps and consistency issues ({report.issues.length})</summary><ul>{report.issues.map((issue, i) => <li key={i}>{issue.note} {issue.slideIds.join(", ")}</li>)}</ul></details>
      </div>}
      {tab === "email" && <div role="tabpanel" id="panel-email" aria-labelledby="tab-email">
        <label>Subject<input readOnly value={report.email.subject} /></label><label>Email text<textarea readOnly rows={12} value={report.email.text} /></label>
        <ul>{report.email.warnings.map(w => <li key={w}>{w}</li>)}</ul><p>{report.artifactId ? `Current PPTX reference: ${report.artifactId}` : "Regenerate the PPTX before using this email."} Sending or tender submission requires separate explicit authorization.</p>
      </div>}
      {tab === "slides" && <div role="tabpanel" id="panel-slides" aria-labelledby="tab-slides"><p>Save a specific slide, then use Generate Proposal to regenerate PPTX and PDF. Unchanged content and source analysis are reused. Your text remains marked as unverified.</p>
        {report.slides.map(slide => <div id={`review-${slide.id}`} key={slide.id}><div className="proposal-row"><h4>{slide.id}: {slide.title}</h4><button type="button" disabled={busy || generationRunning || !slide.editable} onClick={() => setEdit({ slideId: slide.id, title: slide.title, body: slide.body.join("\n"), version: report.version, key: crypto.randomUUID() })}>Edit {slide.id}</button></div><ul>{slide.body.map((line, i) => <li key={i}>{line}</li>)}</ul></div>)}
        {edit && <form onSubmit={e => { e.preventDefault(); void work(async () => {
          await request({ operation: "revise", proposalId, expectedVersion: edit.version, idempotencyKey: edit.key, slideId: edit.slideId, title: edit.title, body: edit.body.split("\n").filter(s => s.trim()) });
          setEdit(null); setReport(null); setNotice("Revision saved. Generate Proposal to replace the current PPTX and PDF. Earlier files remain in revision history.");
          await onSaved(); await refresh();
        }); }}><fieldset disabled={busy || generationRunning}><legend>Edit {edit.slideId}</legend><label>Slide title<input required maxLength={120} value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} /></label><label>Body, one item per line, up to 5 items and 65 words<textarea required rows={6} value={edit.body} onChange={e => setEdit({ ...edit, body: e.target.value })} /></label><div className="proposal-actions"><button>Save selected slide revision</button><button type="button" onClick={() => setEdit(null)}>Cancel</button></div></fieldset></form>}
      </div>}
    </>}
  </section>;
}
