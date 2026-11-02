"use client";

import { ArrowUpRight, Check, ChevronRight, CircleAlert, CircleCheck, FilePlus2, Sparkles } from "lucide-react";
import type { Job, Lead } from "@/lib/types";
import { ViewEnter } from "@/components/motion";
import LiveProposalPanel, { ProposalFiles } from "./LiveProposalPanel";
import { Avatar, Empty, PageHeading, SectionTitle, proposalStatus } from "./shared";

function itemStatus(lead: Lead, live: boolean, running: Job | undefined) {
  const state = lead.proposal?.state;
  if (!(live && (lead.proposal || lead.acceptedAt)) && lead.draft) return { tone: lead.draft.state === "ready" ? "green" : lead.draft.state === "failed" ? "red" : "amber", text: `Draft · ${proposalStatus(lead, lead.draft)}` };
  if (live && (lead.proposal || lead.acceptedAt)) return { tone: state === "ready" ? "green" : state === "failed" ? "red" : "amber", text: proposalStatus(lead) };
  if (running) return { tone: "amber", text: `Generating · ${running.progress}%` };
  return { tone: lead.stage === "proposal_ready" ? "green" : "muted", text: lead.stage === "proposal_ready" ? "Ready to review" : lead.acceptedAt ? "Accepted for generation" : "Ready for decision" };
}

export default function ProposalsView({ leads, jobs, selected, selectedId, live, password, onSelect, onAccept, onDownload, onDownloadDraft, onDownloadSaved, onRetryProposal, onRetryDraft }: {
  leads: Lead[]; jobs: Job[]; selected: Lead | undefined; selectedId: string; live: boolean; password: string;
  onSelect: (id: string) => void; onAccept: (id: string) => void;
  onDownload: (lead: Lead, kind: "pdf" | "pptx") => void; onDownloadDraft: (lead: Lead, kind: "pdf" | "pptx") => void; onDownloadSaved: (kind: "pdf" | "pptx") => void;
  onRetryProposal: (lead: Lead) => void; onRetryDraft: (lead: Lead) => void;
}) {
  const items = leads.filter((lead) => lead.proposal || lead.draft || lead.acceptedAt || lead.stage === "proposal_ready" || lead.stage === "matched");
  const readyCount = live ? leads.filter((lead) => lead.proposal?.state === "ready").length : leads.filter((lead) => lead.stage === "proposal_ready").length;
  const showFocus = selected && (["matched", "proposal_ready"].includes(selected.stage) || selected.proposal || selected.draft);
  return <ViewEnter>
    <PageHeading kicker="Proposal studio" title="Proposals" subtitle="Turn grounded opportunity insights into a confident response."
      actions={<span className="badge-glow" title="Opportunities with a generated proposal ready to review"><Sparkles size={15} /> {readyCount} ready to review</span>} />
    <div className="proposal-layout">
      <section className="panel proposal-list">
        <SectionTitle eyebrow="Your proposals" title="Available responses" />
        <div className="proposal-items">
          {items.length === 0 && <p className="muted small-pad">Matched opportunities appear here once they are ready for a decision.</p>}
          {items.map((lead, index) => {
            const status = itemStatus(lead, live, jobs.find((job) => job.leadId === lead.id && job.operation === "proposal" && job.state === "running"));
            return <button key={lead.id} className={`proposal-item${selectedId === lead.id ? " selected" : ""}`} onClick={() => onSelect(lead.id)} style={{ animationDelay: `${Math.min(index, 10) * 45}ms` }}>
              <Avatar name={lead.organization} index={leads.indexOf(lead)} />
              <span className="proposal-item-copy">
                <strong>{lead.organization}{lead.draft && !lead.proposal && <span className="draft-badge" title={`Automatic draft · ${proposalStatus(lead, lead.draft)}`}>Draft</span>}</strong>
                <small>{lead.title}</small>
                <em className={`tone-text-${status.tone}`}><span className={`dot dot-${status.tone}`} />{status.text}</em>
              </span>
              <ChevronRight size={16} />
            </button>;
          })}
        </div>
      </section>
      <div className="proposal-focus">
        {selected && showFocus ? <>
          {live && (selected.proposal || selected.acceptedAt)
            ? <LiveProposalPanel key={`${selected.id}-p`} lead={selected} password={password} onDownload={(kind) => onDownload(selected, kind)} onRetry={() => onRetryProposal(selected)} />
            : live && selected.draft
              ? <LiveProposalPanel key={`${selected.id}-d`} variant="draft" lead={selected} password={password} onDownload={(kind) => onDownloadDraft(selected, kind)} onRetry={() => onRetryDraft(selected)} />
              : <ProposalFiles lead={selected} onDownload={onDownloadSaved} />}
          <div className="proposal-bottom">
            <section className="panel evidence-check">
              <span className="eyebrow">Evidence check</span>
              <h3>Built on what we can prove.</h3>
              <p>{selected.requirements.filter((item) => ["supported", "partial"].includes(item.status)).length} of {selected.requirements.length} assessed requirements are supported by our evidence. Review any unknown or unsupported claims before sending.</p>
              <div className="evidence-check-foot"><span><CircleCheck size={15} /> {selected.evidence.length} linked sources</span><span><CircleAlert size={15} /> {selected.requirements.filter((item) => ["unknown", "unsupported"].includes(item.status)).length} review flags</span></div>
            </section>
            {selected.stage === "matched" && <button className="generate-card" onClick={() => onAccept(selected.id)} disabled={selected.score === null}>
              <span className="generate-icon"><Check size={22} /></span>
              <strong>{selected.acceptedAt ? "Edit acceptance" : "Accept opportunity"}</strong>
              <small>Accept this opportunity and generate its proposal</small>
              <ArrowUpRight size={18} className="generate-arrow" />
            </button>}
          </div>
        </> : <section className="panel"><Empty icon={<FilePlus2 size={22} />} title="Select a proposal" text="Choose a matched or proposal-ready opportunity to inspect the preview." /></section>}
      </div>
    </div>
  </ViewEnter>;
}
