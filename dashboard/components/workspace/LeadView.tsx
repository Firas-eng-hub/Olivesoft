"use client";

import { motion } from "motion/react";
import { ArrowLeft, ArrowUpRight, Check, CircleAlert, FileText, FolderOpen, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { Job, Lead } from "@/lib/types";
import ProspectResearchPanel from "@/components/ProspectResearchPanel";
import { CountUp, ViewEnter } from "@/components/motion";
import { Empty, MatchPill, SectionTitle, StatusPill, longDate, shortDate, stageLabels, stageOrder } from "./shared";

export type DetailTab = "overview" | "requirements" | "evidence" | "research";
const stageNotes = ["Opportunity captured", "Prospect context", "Evidence matched", "Documents exported"];

function FitRing({ score }: { score: number | null }) {
  const r = 26, c = 2 * Math.PI * r;
  return <span className="fit-ring" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={r} className="fit-ring-track" /><motion.circle cx="32" cy="32" r={r} className="fit-ring-value" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - (score ?? 0) / 100) }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} /></svg></span>;
}

export default function LeadView({ lead, jobs, tab, live, researchQueued, onTab, onBack, onAccept, onRetry, onViewProposal, onRefreshResearch }: {
  lead: Lead; jobs: Job[]; tab: DetailTab; live: boolean; researchQueued: boolean;
  onTab: (tab: DetailTab) => void; onBack: () => void; onAccept: () => void; onRetry: () => void; onViewProposal: () => void; onRefreshResearch: () => void;
}) {
  const supported = lead.requirements.filter((item) => ["supported", "partial"].includes(item.status)).length;
  const currentIndex = stageOrder.indexOf(lead.stage);
  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "requirements", label: "Requirements", count: lead.requirements.length },
    { id: "evidence", label: "Evidence", count: lead.evidence.length },
    { id: "research", label: "Research", count: lead.prospect?.citations.length ?? 0 },
  ];
  return <ViewEnter>
    <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> Back to pipeline</button>
    <section className="lead-hero panel">
      <div className="lead-hero-top">
        <div>
          <span className="kicker">{lead.sector}<span className="kicker-sep">/</span>{lead.source}</span>
          <h1>{lead.title}<span className="accent-dot">.</span></h1>
          <p>{lead.organization} <span className="sep">·</span> {lead.location}</p>
        </div>
        <div className="btn-row">
          <StatusPill stage={lead.stage} />
          {["matched", "proposal_ready"].includes(lead.stage) && lead.score !== null && <button className="btn btn-primary" onClick={onAccept}><Check size={16} /> {lead.acceptedAt ? "Edit acceptance" : "Accept opportunity"}</button>}
          {lead.stage === "failed" && <button className="btn btn-primary" onClick={onRetry}><RotateCcw size={16} /> Retry intake</button>}
          {lead.stage === "proposal_ready" && <button className="btn btn-ghost" onClick={onViewProposal}><FileText size={16} /> View proposal</button>}
        </div>
      </div>
      <ol className="stepper" aria-label="Workflow progress">{stageOrder.map((stage, index) => {
        const done = currentIndex >= index;
        return <li key={stage} className={done ? "done" : ""} style={{ animationDelay: `${index * 120}ms` }}>
          <span className="stepper-dot">{done ? <Check size={13} /> : index + 1}</span>
          <span><strong>{stageLabels[stage]}</strong><small>{stageNotes[index]}</small></span>
        </li>;
      })}</ol>
    </section>
    <div className="metric-grid">
      <div className="metric metric-fit"><FitRing score={lead.score} /><div><span>Fit score</span><strong>{lead.score === null ? "—" : <CountUp value={lead.score} suffix="%" />}</strong><small>{lead.assessment === "matches_profile" ? "Matches our profile" : lead.assessment === "low_fit" ? "Low profile fit" : lead.assessment === "review_required" ? "Review gaps" : "Assessment pending"}</small></div></div>
      <div className="metric"><span>Requirements supported</span><strong>{lead.requirements.length ? <><CountUp value={supported} />/{lead.requirements.length}</> : "—"}</strong><small>Supported or partial, with evidence</small></div>
      <div className="metric"><span>Submission deadline</span><strong>{shortDate(lead.deadline)}</strong><small>{lead.deadline ? new Date(lead.deadline).getFullYear() : "Not provided"}</small></div>
      <div className="metric"><span>Priority</span><strong>{lead.priority}</strong><small>Bid team review</small></div>
    </div>
    <div className="detail-grid">
      <div className="detail-main">
        <div className="tabs" role="tablist">{tabs.map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => onTab(item.id)}>
          {item.label}{item.count !== undefined && <span className="count-badge">{item.count}</span>}
          {tab === item.id && <motion.span layoutId="tab-underline" className="tab-underline" />}
        </button>)}</div>
        <motion.div key={tab} className="tab-content" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          {tab === "overview" && <>
            <section className="panel detail-panel"><SectionTitle eyebrow="Opportunity brief" title="What this opportunity needs" /><p className="summary-text">{lead.summary}</p>{lead.tags.length > 0 && <div className="tag-list">{lead.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}</section>
            <section className="panel detail-panel"><SectionTitle eyebrow="Intelligence" title="Requirement coverage" action={lead.requirements.length > 0 && <button className="text-link" onClick={() => onTab("requirements")}>View matrix <ArrowUpRight size={15} /></button>} />
              {lead.requirements.length ? <div className="requirement-list">{lead.requirements.slice(0, 4).map((requirement) => <div className="requirement-row" key={requirement.id}><div><span className="req-id">{requirement.id}</span><strong>{requirement.label}</strong></div><MatchPill status={requirement.status} /></div>)}</div>
                : <div className="inline-empty"><CircleAlert size={18} /> Requirements appear here once the opportunity has been analysed.</div>}
            </section>
          </>}
          {tab === "requirements" && <section className="panel detail-panel"><SectionTitle eyebrow="Evidence-linked matrix" title="Requirement matching" /><p className="panel-note">Assessments come from saved evidence. Review candidate availability and unsupported claims.</p>
            {lead.requirements.length ? <div className="requirement-cards">{lead.requirements.map((requirement) => <article className="requirement-card" key={requirement.id}>
              <div className="requirement-card-top"><div><span className="req-id">{requirement.id}{requirement.mandatory && <span className="mandatory">Mandatory</span>}</span><h3>{requirement.label}</h3></div><MatchPill status={requirement.status} /></div>
              <p>{requirement.note || "Review sources before making a proposal claim."}</p>
              <span className="evidence-count"><FileText size={14} /> {requirement.evidenceIds.length} linked source{requirement.evidenceIds.length === 1 ? "" : "s"}</span>
              {requirement.evidenceIds.map((id) => { const evidence = lead.evidence.find((item) => item.id === id); return evidence && <div className="requirement-evidence" key={id}><strong>{evidence.title}</strong><span>{evidence.excerpt}</span>{evidence.url && <a href={evidence.url} target="_blank" rel="noopener noreferrer">Open citation <ArrowUpRight size={13} /></a>}</div>; })}
            </article>)}</div> : <Empty icon={<SlidersHorizontal size={22} />} title="No matches yet" text="This opportunity is still being analysed." />}
          </section>}
          {tab === "research" && <ProspectResearchPanel prospect={lead.prospect} organization={lead.organization} stage={lead.stage} refreshing={researchQueued} onRefresh={live ? onRefreshResearch : undefined} />}
          {tab === "evidence" && <section className="panel detail-panel"><SectionTitle eyebrow="Source record" title="Evidence library" /><p className="panel-note">Every statement should trace back to a source record or internal asset.</p>
            {lead.evidence.length ? <div className="evidence-list">{lead.evidence.map((item) => <article className="evidence-card" key={item.id}>
              <span className="evidence-icon"><FileText size={18} /></span>
              <div><div className="evidence-title"><strong>{item.title}</strong>{item.assetRef && <span>{item.assetRef}</span>}</div>
                <small>{item.source} · Retrieved {shortDate(item.retrievedAt)} {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">Open citation <ArrowUpRight size={13} /></a>}</small>
                <p>“{item.excerpt}”</p></div>
            </article>)}</div> : <Empty icon={<FolderOpen size={22} />} title="No evidence recorded" text="Research has not supplied source material for this opportunity." />}
          </section>}
        </motion.div>
      </div>
      <aside className="detail-side">
        <section className="panel side-panel"><span className="eyebrow">Source details</span><dl>
          <div><dt>Source</dt><dd>{lead.source}</dd></div>
          {lead.sourceUrl && /^https:\/\//i.test(lead.sourceUrl) && <div><dt>Original notice</dt><dd><a href={lead.sourceUrl} target="_blank" rel="noopener noreferrer">Open source <ArrowUpRight size={13} /></a></dd></div>}
          {lead.relevanceScore !== undefined && <div><dt>Early relevance</dt><dd>{lead.relevanceScore === null ? "—" : `${lead.relevanceScore}%`}</dd></div>}
          {lead.acceptedAt && <div><dt>Decision</dt><dd>Accepted</dd></div>}
          <div><dt>Detected</dt><dd>{longDate(lead.detectedAt)}</dd></div>
          <div><dt>Evidence records</dt><dd>{lead.evidence.length}</dd></div>
          <div><dt>Requirement flags</dt><dd>{lead.requirements.filter((item) => item.mandatory && ["unknown", "unsupported"].includes(item.status)).length}</dd></div>
          <div><dt>Reference</dt><dd className="mono">{lead.id}</dd></div>
        </dl></section>
        {lead.stage === "failed" && <div className="attention-card"><CircleAlert size={18} /><strong>Review needed</strong><p>{jobs.find((job) => job.leadId === lead.id && job.state === "failed")?.error ?? "This opportunity needs another review before it can move forward."}</p></div>}
      </aside>
    </div>
  </ViewEnter>;
}
