"use client";

import type { Job, Lead } from "@/lib/types";
import { ViewEnter } from "@/components/motion";
import LiveProposalPanel, { ProposalFiles } from "./LiveProposalPanel";
import { EvidenceSummary } from "./ProposalRail";
import { proposalStatus } from "./shared";

type Tone = "green" | "amber" | "red" | "muted";

function itemStatus(lead: Lead, live: boolean, running: Job | undefined): { tone: Tone; text: string } {
  const state = lead.proposal?.state;
  if (!(live && (lead.proposal || lead.acceptedAt)) && lead.draft) return { tone: lead.draft.state === "ready" ? "green" : lead.draft.state === "failed" ? "red" : "amber", text: `Draft · ${proposalStatus(lead, lead.draft)}` };
  if (live && (lead.proposal || lead.acceptedAt)) return { tone: state === "ready" ? "green" : state === "failed" ? "red" : "amber", text: proposalStatus(lead) };
  if (running) return { tone: "amber", text: `Generating · ${running.progress}%` };
  return { tone: lead.stage === "proposal_ready" ? "green" : "muted", text: lead.stage === "proposal_ready" ? "Ready to review" : lead.acceptedAt ? "Accepted for generation" : "Ready for decision" };
}

/** The list is grouped by what the person has to do next. */
const groups: Array<{ tone: Tone; title: string }> = [
  { tone: "green", title: "Ready to review" },
  { tone: "red", title: "Needs attention" },
  { tone: "amber", title: "Generating" },
  { tone: "muted", title: "Awaiting your decision" },
];

export default function ProposalsView({ leads, jobs, selected, selectedId, live, password, onSelect, onAccept, onDownload, onDownloadDraft, onDownloadSaved, onRetryProposal, onRetryDraft }: {
  leads: Lead[]; jobs: Job[]; selected: Lead | undefined; selectedId: string; live: boolean; password: string;
  onSelect: (id: string) => void; onAccept: (id: string) => void;
  onDownload: (lead: Lead, kind: "pdf" | "pptx") => void; onDownloadDraft: (lead: Lead, kind: "pdf" | "pptx") => void; onDownloadSaved: (kind: "pdf" | "pptx") => void;
  onRetryProposal: (lead: Lead) => void; onRetryDraft: (lead: Lead) => void;
}) {
  const items = leads.filter((lead) => lead.proposal || lead.draft || lead.acceptedAt || lead.stage === "proposal_ready" || lead.stage === "matched")
    .map((lead) => ({ lead, status: itemStatus(lead, live, jobs.find((job) => job.leadId === lead.id && job.operation === "proposal" && job.state === "running")) }));
  const summary = groups.map((group) => ({ ...group, count: items.filter((item) => item.status.tone === group.tone).length })).filter((group) => group.count > 0)
    .map((group) => `${group.count} ${group.title.toLowerCase()}`).join(" · ");
  const showFocus = selected && (["matched", "proposal_ready"].includes(selected.stage) || selected.proposal || selected.draft);
  const hasProposal = Boolean(selected && live && (selected.proposal || selected.acceptedAt || selected.draft));
  const decision = selected?.stage === "matched" && <section className="pp-card pp-decision">
    <h3>Your decision</h3>
    <p id="pp-accept-note" className="pp-note">{selected.acceptedAt ? "Change the guidance for this proposal and generate it again." : "Accepting starts generation of the proposal. Nothing is sent to the buyer."}</p>
    <button type="button" className="pp-primary" aria-describedby="pp-accept-note" onClick={() => onAccept(selected.id)} disabled={selected.score === null}>{selected.acceptedAt ? "Edit acceptance" : "Accept opportunity"}</button>
  </section>;
  const rail = hasProposal ? <>{selected && <EvidenceSummary lead={selected} />}{decision}</> : <>{decision}{selected && <EvidenceSummary lead={selected} compact />}</>;
  return <ViewEnter>
    <header className="pp-page">
      <h1>Proposals</h1>
      <p>{summary || "Matched opportunities appear here once they are ready for a decision."}</p>
    </header>
    <div className="pp-layout">
      <nav className="pp-list" aria-label="Proposals">
        {items.length === 0 && <p className="pp-note">Nothing to review yet.</p>}
        {groups.map((group) => {
          const rows = items.filter((item) => item.status.tone === group.tone);
          if (!rows.length) return null;
          return <section key={group.tone} aria-label={group.title}>
            <h2>{group.title}<span>{rows.length}</span></h2>
            <div className="proposal-items">
              {rows.map(({ lead, status }) => <button key={lead.id} type="button" className={`proposal-item${selectedId === lead.id ? " selected" : ""}`} aria-current={selectedId === lead.id ? "true" : undefined} onClick={() => onSelect(lead.id)}>
                <span className={`dot dot-${status.tone}`} aria-hidden="true" />
                <span className="proposal-item-copy">
                  <strong>{lead.organization}{lead.draft && !lead.proposal && <span className="draft-badge" title={`Automatic draft · ${proposalStatus(lead, lead.draft)}`}>Draft</span>}</strong>
                  <small>{lead.title}</small>
                  <em className={`tone-text-${status.tone}`}>{status.text}</em>
                </span>
              </button>)}
            </div>
          </section>;
        })}
      </nav>
      <section className="pp-focus" aria-label="Proposal preview">
        {selected && showFocus
          ? live && (selected.proposal || selected.acceptedAt)
            ? <LiveProposalPanel key={`${selected.id}-p`} lead={selected} password={password} onDownload={(kind) => onDownload(selected, kind)} onRetry={() => onRetryProposal(selected)}>{rail}</LiveProposalPanel>
            : live && selected.draft
              ? <LiveProposalPanel key={`${selected.id}-d`} variant="draft" lead={selected} password={password} onDownload={(kind) => onDownloadDraft(selected, kind)} onRetry={() => onRetryDraft(selected)}>{rail}</LiveProposalPanel>
              : <ProposalFiles lead={selected} onDownload={onDownloadSaved}>{rail}</ProposalFiles>
          : <div className="pp-card pp-empty">
            <h2>{items.length ? "Select a proposal" : "No proposals yet"}</h2>
            <p>{items.length ? "Choose one on the left to preview it and see what to check before it goes out." : "Opportunities that fit your profile show up here. Accept one to generate its proposal. Fits above 70% get a first draft on their own."}</p>
          </div>}
      </section>
    </div>
  </ViewEnter>;
}
