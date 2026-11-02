import type { ReactNode } from "react";
import type { Lead, LeadProposal, LeadStage, MatchStatus } from "@/lib/types";

export type View = "overview" | "discover" | "pipeline" | "lead" | "knowledge" | "proposals" | "activity";
export type FilterStage = "all" | LeadStage;
export type TrendPeriod = "rolling" | "year";

export const stageLabels: Record<LeadStage, string> = {
  detected: "Detected", researched: "Researched", matched: "Matched", proposal_ready: "Proposal ready", failed: "Needs attention",
};
export const stageOrder: LeadStage[] = ["detected", "researched", "matched", "proposal_ready"];

export function shortDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
export function longDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
export function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}
function toneForMatch(status: MatchStatus) {
  return status === "supported" ? "green" : status === "partial" ? "amber" : status === "unsupported" ? "red" : "muted";
}

export function StatusPill({ stage }: { stage: LeadStage }) {
  return <span className={`pill status-${stage}`}><span className="pill-dot" />{stageLabels[stage]}</span>;
}
export function MatchPill({ status }: { status: MatchStatus }) {
  return <span className={`pill tone-${toneForMatch(status)}`}>{status === "unknown" ? "Unknown" : status[0].toUpperCase() + status.slice(1)}</span>;
}

export function PageHeading({ kicker, title, subtitle, actions }: { kicker: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return <header className="page-head">
    <div><span className="kicker"><span className="pulse-dot" />{kicker}</span><h1>{title}<span className="accent-dot">.</span></h1>{subtitle && <p>{subtitle}</p>}</div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}

export function SectionTitle({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return <div className="section-title"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>{action}</div>;
}

export function Avatar({ name, index }: { name: string; index: number }) {
  return <span className={`avatar avatar-${index % 5}`}>{initials(name)}</span>;
}

export const proposalStageLabels: Record<string, string> = {
  seeding: "Preparing proposal", rfp: "Analysing the offer", generating: "Starting generation", profiles: "Preparing company profiles",
  content: "Writing content", render: "Rendering slides", upload: "Saving files", ready: "Ready", failed: "Failed",
};
export const proposalStageOrder = ["seeding", "rfp", "generating", "profiles", "content", "render", "upload", "ready"];

export function proposalStatus(lead: Lead, p: LeadProposal | null | undefined = lead.proposal) {
  if (!p) return lead.acceptedAt ? "Starting generation" : "Ready for decision";
  if (p.state === "ready") return "Ready";
  if (p.state === "failed") return `Failed${p.error ? ` · ${p.error}` : ""}`;
  return proposalStageLabels[p.stage] ?? "Generating";
}

export function Empty({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <div className="empty"><span className="empty-icon">{icon}</span><strong>{title}</strong><span>{text}</span></div>;
}
