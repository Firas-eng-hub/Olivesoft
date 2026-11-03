"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Download, FileText, RotateCcw } from "lucide-react";
import type { Lead } from "@/lib/types";
import OliveMark from "@/components/brand/OliveMark";
import CanvaActions from "./CanvaActions";
import FieldsToComplete from "./FieldsToComplete";
import { proposalStageLabels, proposalStageOrder, proposalStatus, shortDate } from "./shared";

function StageRail({ stage, failed }: { stage: string; failed: boolean }) {
  const current = Math.max(0, proposalStageOrder.indexOf(stage));
  const steps = proposalStageOrder.slice(0, -1);
  return <ol className="stage-rail" aria-label="Generation progress">
    {steps.map((step, index) => {
      const state = index < current ? "done" : index === current ? (failed ? "failed" : "active") : "todo";
      return <li key={step} className={state}><span className="stage-rail-dot">{state === "done" ? <Check size={11} /> : null}</span><span className="stage-rail-label">{proposalStageLabels[step]}</span></li>;
    })}
  </ol>;
}

/** Visible progress for anything that takes more than a moment: spinner, plain words and a moving bar. */
export function Loader({ title, detail }: { title: string; detail?: string }) {
  return <div className="loader" role="status" aria-live="polite">
    <span className="loader-spinner" aria-hidden="true" />
    <div><strong>{title}</strong>{detail && <small>{detail}</small>}</div>
    <span className="loader-bar" aria-hidden="true"><i /></span>
  </div>;
}

/** Real generated proposal (accept flow) or automatic draft (fit above 70%): inline PDF preview, downloads, status, retry. */
export default function LiveProposalPanel({ lead, password, onDownload, onRetry, variant = "accepted" }: { lead: Lead; password: string; onDownload: (kind: "pdf" | "pptx") => void; onRetry: () => void; variant?: "accepted" | "draft" }) {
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
  const kicker = p?.state === "failed" ? "Generation failed" : draft ? "Automatic draft" : "Generating";
  const loading = ready ? !preview.error : p?.state !== "failed";
  const loadingTitle = ready ? "Loading the preview…" : draft ? "Preparing the draft…" : "Generating the proposal…";
  const loadingDetail = ready ? "Fetching the PDF from secure storage. This takes a few seconds." : "This usually takes under a minute. It keeps running if you leave this page.";
  return <div className="panel proposal-preview">
    {ready && preview.url
      ? <iframe className="proposal-pdf" title={`Proposal for ${lead.organization}`} src={preview.url} />
      : <div className={`preview-slide${!ready && p?.state !== "failed" ? " working" : ""}`}>
        <div className="preview-top"><OliveMark size={20} /><span>OliveSoft / Proposal</span></div>
        <div className="preview-body">
          {loading ? <Loader title={loadingTitle} detail={loadingDetail} /> : <span className="eyebrow">{ready ? "Preview unavailable" : kicker}</span>}
          <h3>{lead.organization}</h3>
          <p>{lead.title}</p>
          {!ready && p && <StageRail stage={p.stage} failed={p.state === "failed"} />}
          {!ready && !p && <small>{proposalStatus(lead, p)}</small>}
        </div>
      </div>}
    <div className="preview-actions">
      <div>
        <strong>{draft ? (ready ? "Automatic draft" : "Draft in progress") : ready ? "Generated proposal" : "Proposal in progress"}{draft && <span className="draft-badge">Draft</span>}</strong>
        <span>{draft ? "Default guidance, no acceptance yet · " : ""}{proposalStatus(lead, p)}{p?.language ? ` · ${p.language.toUpperCase()}` : ""}{p?.updatedAt ? ` · ${shortDate(p.updatedAt)}` : ""}</span>
      </div>
      <div className="btn-row">
        {p?.state === "failed" && <button className="btn btn-ghost btn-sm" onClick={onRetry}><RotateCcw size={15} /> Retry</button>}
        <button className="btn btn-ghost btn-sm" disabled={!p?.pdfId} onClick={() => onDownload("pdf")}><Download size={15} /> PDF</button>
        <button className="btn btn-ghost btn-sm" disabled={!p?.pptxId} onClick={() => onDownload("pptx")}><Download size={15} /> PPTX</button>
      </div>
    </div>
    {ready && <CanvaActions leadId={lead.id} password={password} variant={variant} onSynced={reloadFiles} />}
    {ready && <FieldsToComplete fields={p?.fieldsToComplete ?? []} organization={lead.organization} />}
  </div>;
}

export function ProposalFiles({ lead, onDownload }: { lead: Lead; onDownload: (kind: "pdf" | "pptx") => void }) {
  return <div className="panel proposal-empty">
    <span className="empty-icon"><FileText size={24} /></span>
    <h3>{lead.title}</h3>
    <p>{lead.artifacts.length ? "Download the saved files to review this proposal." : "No proposal has been generated yet. Accept the opportunity to start generation."}</p>
    <div className="btn-row">
      <button className="btn btn-ghost btn-sm" disabled={!lead.artifacts.some((item) => item.kind === "pdf")} onClick={() => onDownload("pdf")}><Download size={15} /> PDF</button>
      <button className="btn btn-ghost btn-sm" disabled={!lead.artifacts.some((item) => item.kind === "pptx")} onClick={() => onDownload("pptx")}><Download size={15} /> PPTX</button>
    </div>
  </div>;
}
