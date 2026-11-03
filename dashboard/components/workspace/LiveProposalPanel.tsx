"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Check, Download, RotateCcw } from "lucide-react";
import type { Lead, LeadProposal } from "@/lib/types";
import CanvaActions from "./CanvaActions";
import FieldsToComplete from "./FieldsToComplete";
import { RequirementsTable } from "./ProposalRail";
import { longDate, proposalStageLabels, proposalStageOrder, proposalStatus, shortDate } from "./shared";

/** Generation progress as a plain vertical list: what is done, what is running, what is left. */
function StageList({ stage, failed }: { stage: string; failed: boolean }) {
  const current = Math.max(0, proposalStageOrder.indexOf(stage));
  const steps = proposalStageOrder.slice(0, -1);
  return <ol className="pp-stages" aria-label="Generation progress">
    {steps.map((step, index) => {
      const state = index < current ? "done" : index === current ? (failed ? "failed" : "active") : "todo";
      return <li key={step} data-state={state} aria-current={state === "active" ? "step" : undefined}>
        <span className="pp-stage-mark">{state === "done" ? <Check size={11} aria-hidden="true" /> : null}</span>{proposalStageLabels[step]}
      </li>;
    })}
  </ol>;
}

/** Organisation, tender and status on the left; the files and the one retry on the right. */
export function FocusHead({ lead, p, draft, onDownload, onRetry }: { lead: Lead; p: LeadProposal | null | undefined; draft?: boolean; onDownload: (kind: "pdf" | "pptx") => void; onRetry?: () => void }) {
  const tone = p?.state === "ready" ? "green" : p?.state === "failed" ? "red" : p ? "amber" : "muted";
  const facts = [lead.score !== null ? `Fit ${lead.score}%` : null, lead.deadline ? `Deadline ${longDate(lead.deadline)}` : null, p?.language ? p.language.toUpperCase() : null, p?.updatedAt ? `Updated ${shortDate(p.updatedAt)}` : null].filter(Boolean);
  return <header className="pp-head2">
    <div>
      <h2>{lead.organization}{draft && <span className="draft-badge">Draft</span>}</h2>
      <p className="pp-tender">{lead.title}</p>
      <p className="pp-meta"><span className={`dot dot-${tone}`} aria-hidden="true" /><strong>{draft && p ? `Draft · ${proposalStatus(lead, p)}` : proposalStatus(lead, p)}</strong>{facts.length > 0 && <span>{facts.join(" · ")}</span>}</p>
    </div>
    <div className="btn-row">
      {p?.state === "failed" && onRetry && <button type="button" className="pp-primary" onClick={onRetry}><RotateCcw size={15} /> Retry</button>}
      <button type="button" className="btn btn-ghost btn-sm" disabled={!p?.pdfId} onClick={() => onDownload("pdf")}><Download size={15} /> PDF</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={!p?.pptxId} onClick={() => onDownload("pptx")}><Download size={15} /> PPTX</button>
    </div>
  </header>;
}

/** Real generated proposal (accept flow) or automatic draft (fit above 70%): header, inline PDF preview, and the checks to run before sending. */
export default function LiveProposalPanel({ lead, password, onDownload, onRetry, variant = "accepted", children }: { lead: Lead; password: string; onDownload: (kind: "pdf" | "pptx") => void; onRetry: () => void; variant?: "accepted" | "draft"; children?: ReactNode }) {
  const p = variant === "draft" ? lead.draft : lead.proposal;
  const draft = variant === "draft";
  const ready = p?.state === "ready";
  const [preview, setPreview] = useState<{ url: string | null; error: boolean }>({ url: null, error: false });
  // The lead route resolves the current PDF on every request, so a Canva sync only needs a refetch.
  const [filesVersion, setFilesVersion] = useState(0);
  const reloadFiles = useCallback(() => setFilesVersion((value) => value + 1), []);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let url: string | null = null;
    fetch(`/api/leads/${encodeURIComponent(lead.id)}/proposal?kind=pdf&disposition=inline${draft ? "&variant=draft" : ""}`, { headers: { "x-olivesoft-upload-password": password }, cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw Error(); url = URL.createObjectURL(await response.blob()); setPreview({ url, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setPreview({ url: null, error: true }); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [lead.id, ready, p?.pdfId, password, draft, filesVersion]);
  const failed = p?.state === "failed";
  return <>
    <FocusHead lead={lead} p={p} draft={draft} onDownload={onDownload} onRetry={onRetry} />
    <div className="pp-body">
      <div className="pp-main">
        {ready && preview.url
          ? <iframe className="pp-pdf" title={`Proposal for ${lead.organization}`} src={preview.url} />
          : ready && !preview.error
            ? <div className="pp-skeleton" role="status" aria-live="polite"><strong>Loading the preview</strong><span>Fetching the PDF from secure storage. This takes a few seconds.</span></div>
            : ready
              ? <div className="pp-card pp-notice" role="alert"><h3>Preview unavailable</h3><p>The PDF could not be loaded here. Download it with the PDF button above.</p></div>
              : <div className="pp-card pp-progress" role={failed ? "alert" : "status"} aria-live="polite">
                <h3>{failed ? `Generation stopped while ${(proposalStageLabels[p?.stage ?? ""] ?? "working").toLowerCase()}` : draft ? "Preparing the draft" : "Generating the proposal"}</h3>
                <p>{failed ? `${p?.error ? `${p.error}. ` : ""}Use Retry to run it again. Files from earlier runs are not changed.` : "This usually takes under a minute. It keeps running if you leave this page."}</p>
                {p && <StageList stage={p.stage} failed={failed} />}
              </div>}
      </div>
      <aside className="pp-rail" aria-label="Before you send">
        {ready && <FieldsToComplete fields={p?.fieldsToComplete ?? []} organization={lead.organization} />}
        {children}
        {ready && <CanvaActions leadId={lead.id} password={password} variant={variant} onSynced={reloadFiles} />}
      </aside>
    </div>
  </>;
}

/** An opportunity with no generated proposal: what the decision rests on, and any saved files. */
export function ProposalFiles({ lead, onDownload, children }: { lead: Lead; onDownload: (kind: "pdf" | "pptx") => void; children?: ReactNode }) {
  const pdf = lead.artifacts.some((item) => item.kind === "pdf"), pptx = lead.artifacts.some((item) => item.kind === "pptx");
  const files = { ...({ id: null, state: pdf || pptx ? "ready" : "queued", stage: "", error: null, language: null, pptxId: pptx ? "x" : null, pdfId: pdf ? "x" : null, updatedAt: null } as LeadProposal) };
  return <>
    <FocusHead lead={lead} p={pdf || pptx ? files : null} onDownload={onDownload} />
    <div className="pp-body">
      <div className="pp-main"><RequirementsTable lead={lead} /></div>
      <aside className="pp-rail" aria-label="Decision">{children}</aside>
    </div>
  </>;
}
