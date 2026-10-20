"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, Check, CheckCheck,
  ChevronDown, ChevronRight, CircleAlert, CircleCheck, Clock3, Command, Download,
  FilePlus2, FileText, FolderOpen, Gauge, Layers, LayoutDashboard,
  Menu, Minus, Plus, Radar, RefreshCcw, RotateCcw, Search, ShieldCheck, SlidersHorizontal,
  Sparkles, TrendingDown, TrendingUp, X,
} from "lucide-react";
import type { DashboardData, Lead, LeadProposal, LeadStage, MatchStatus } from "@/lib/types";
import Knowledge from "@/components/Knowledge";
import Discovery, { type DiscoveryItem } from "@/components/Discovery";
import AcceptanceDialog, { type AcceptanceGuidance } from "@/components/AcceptanceDialog";
import ProspectResearchPanel from "@/components/ProspectResearchPanel";

type View = "overview" | "discover" | "pipeline" | "lead" | "knowledge" | "proposals" | "activity";
type TenderInput = { title: string; organization: string; summary: string; deadline: string; requirements?: string[]; source?: "manual" | "ted" | "tavily" | "serpapi"; sourceUrl?: string; file?: File | null };
const tenderFileTypes = ["pdf", "docx", "txt"];
const tenderFileMax = 10 * 1024 * 1024;
type FilterStage = "all" | LeadStage;
type TrendPeriod = "rolling" | "year";

const monthShortLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLongLabels = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

function niceAxis(max: number) {
  const raw = max / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((multiple) => multiple * magnitude).find((candidate) => candidate >= raw) ?? magnitude * 10;
  const top = Math.ceil(max / step) * step;
  return [top, top - step, top - 2 * step, top - 3 * step];
}

const stageLabels: Record<LeadStage, string> = {
  detected: "Detected", researched: "Researched", matched: "Matched", proposal_ready: "Proposal ready", failed: "Needs attention",
};

const stageOrder: LeadStage[] = ["detected", "researched", "matched", "proposal_ready"];

function shortDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function relativeDate(value: string) {
  const date = new Date(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function toneForMatch(status: MatchStatus) {
  return status === "supported" ? "green" : status === "partial" ? "amber" : status === "unsupported" ? "red" : "muted";
}

function StatusPill({ stage }: { stage: LeadStage }) {
  return <span className={`status-pill status-${stage}`}><span className="status-dot" />{stageLabels[stage]}</span>;
}

function MatchPill({ status }: { status: MatchStatus }) {
  return <span className={`match-pill match-${toneForMatch(status)}`}>{status === "unknown" ? "Unknown" : status[0].toUpperCase() + status.slice(1)}</span>;
}

function SectionTitle({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="section-title"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{subtitle && <p className="panel-subtitle">{subtitle}</p>}</div>{action}</div>;
}

function Sparkline({ values, color = "#16d4cf" }: { values: number[]; color?: string }) {
  const points = values.map((value, index) => `${index * 16},${40 - value * 0.35}`).join(" ");
  return <svg className="sparkline" viewBox="0 0 112 42" aria-hidden="true"><polyline fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={points} /></svg>;
}

function TrendChart({ counts, months, years, currentMonthIndex, onMonth }: {
  counts: number[]; months: number[]; years: number[]; currentMonthIndex: number; onMonth: (year: number, month: number) => void;
}) {
  const now = new Date();
  const axis = niceAxis(Math.max(1, ...counts));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const cumulative: number[] = [];
  counts.reduce((sum, count, index) => { cumulative[index] = sum + count; return sum + count; }, 0);
  const endIdx = counts.reduce((last, count, index) => (count > 0 ? index : last), -1);
  const points = cumulative.map((value, index) => `${(index / (counts.length - 1)) * 100},${(100 - (value / axis[0]) * 100).toFixed(2)}`).join(" ");
  const endX = (endIdx / (counts.length - 1)) * 100;
  const endY = 100 - (cumulative[endIdx] / axis[0]) * 100;
  const lowData = total < 3;
  return <div className="trend-chart">
    <div className="chart-grid" aria-hidden="true"><span data-label={String(axis[0])} /><span data-label={String(axis[1])} /><span data-label={String(axis[2])} /><span data-label={String(axis[3])} /></div>
    <div className="chart-bars">
      {endIdx > 0 && <svg className="chart-cum" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={points} /></svg>}
      {counts.map((count, index) => {
        const year = years[index];
        const month = months[index];
        const isFuture = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth());
        const monthLabel = monthLongLabels[month];
        return <button className="chart-column" key={`${year}-${month}`} disabled={isFuture} onClick={() => onMonth(year, month)} aria-label={`${monthLabel} ${year} : ${count} appels d'offres`}>
          <span className={`chart-bar${isFuture ? " future" : count === 0 ? " zero" : ""}`} style={{ height: count > 0 ? `${Math.max(6, (count / axis[0]) * 100)}%` : undefined, animationDelay: `${index * 55}ms` }}>
            {count > 0 && <span className="chart-value">{count}</span>}
            {!isFuture && <span className="chart-tooltip">{monthLabel} : {count} tender{count === 1 ? "" : "s"}</span>}
          </span>
        </button>;
      })}
      {endIdx > 0 && <>
        <span className="chart-cum-end" style={{ left: `${endX}%`, top: `${endY.toFixed(2)}%` }} />
        <span className="chart-cum-value" style={{ left: `${endX}%`, top: `${endY.toFixed(2)}%` }}>{cumulative[endIdx]}</span>
      </>}
    </div>
    <div className="chart-months" aria-hidden="true">
      {counts.map((_, index) => {
        const year = years[index];
        const short = monthShortLabels[months[index]];
        const isNow = index === currentMonthIndex;
        return <span className={`chart-month${isNow ? " current" : ""}`} key={`${year}-${months[index]}`}>
          {isNow && <em className="now-tag">AUJ.</em>}
          <span className="month-full">{year !== now.getFullYear() ? `${short} ${String(year).slice(2)}` : short}</span>
          <span className="month-letter">{short[0]}</span>
        </span>;
      })}
    </div>
    {lowData && <p className="chart-low">Peu d'activité détectée. Élargis tes mots-clés ou sources.</p>}
  </div>;
}

function PipelineGraphic({ leads, onStage }: { leads: Lead[]; onStage: (stage: LeadStage) => void }) {
  const counts = stageOrder.map((stage) => leads.filter((lead) => lead.stage === stage).length);
  const icons = [Radar, Search, CheckCheck, FileText];
  return <div className="pipeline-graphic">
    <div className="pipeline-track" aria-hidden="true"><div className="pipeline-track-fill" /></div>
    {stageOrder.map((stage, index) => {
      const Icon = icons[index];
      return <button className="pipeline-step" key={stage} onClick={() => onStage(stage)} aria-label={`View ${stageLabels[stage]} opportunities`}><span className={`pipeline-orb orb-${index}`}><Icon size={20} /></span><span className="pipeline-number">{counts[index].toString().padStart(2, "0")}</span><span className="pipeline-label">{stageLabels[stage]}</span></button>;
    })}
  </div>;
}

function LeadTable({ leads, onOpen, compact = false }: { leads: Lead[]; onOpen: (id: string) => void; compact?: boolean }) {
  if (!leads.length) return <div className="empty-state"><Search size={24} /><strong>No opportunities found</strong><span>Try a different search or filter.</span></div>;
  return <div className="table-scroll"><table className="leads-table"><thead><tr><th>OPPORTUNITY</th><th>STATUS</th><th>FIT SCORE</th><th>DEADLINE</th>{!compact && <th>PRIORITY</th>}<th aria-label="Open" /></tr></thead><tbody>{leads.map((lead, index) => <tr key={lead.id} onClick={() => onOpen(lead.id)} style={{ animationDelay: `${index * 35}ms` }} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(lead.id); } }}><td><div className="lead-cell"><span className={`org-avatar avatar-${index % 5}`}>{initials(lead.organization)}</span><div><strong>{lead.title}</strong><small>{lead.organization} <span className="cell-separator">·</span> {lead.id}</small></div></div></td><td><StatusPill stage={lead.stage} /></td><td>{lead.score === null ? <span className="muted-value">—</span> : <div className="score-cell"><strong>{lead.score}%</strong><span className="score-track"><span style={{ width: `${lead.score}%` }} /></span></div>}</td><td><span className="date-cell">{shortDate(lead.deadline)}</span></td>{!compact && <td><span className={`priority priority-${lead.priority.toLowerCase()}`}><span />{lead.priority}</span></td>}<td><ChevronRight size={16} className="row-chevron" /></td></tr>)}</tbody></table></div>;
}

function StatCard({ icon, label, value, detail, tint, spark, onClick }: { icon: ReactNode; label: string; value: string; detail: string; tint: string; spark: number[]; onClick: () => void }) {
  return <button className="stat-card stat-card-button" onClick={onClick}><div className="stat-top"><span className={`stat-icon tint-${tint}`}>{icon}</span></div><div className="stat-label">{label}</div><div className="stat-bottom"><div><strong className="stat-value">{value}</strong><span className="stat-change">{detail}</span></div><Sparkline values={spark} color={tint === "purple" ? "#25d9ca" : tint === "orange" ? "#f1ad71" : tint === "green" ? "#56d8b1" : "#29bce0"} /></div></button>;
}

function NewTenderModal({ onClose, onCreate, discovery }: { onClose: () => void; onCreate: (input: TenderInput) => Promise<void> | void; discovery?: DiscoveryItem | null }) {
  const [form, setForm] = useState<TenderInput>({ title: discovery?.title.slice(0, 100) ?? "", organization: discovery?.organization === "Review source" ? "" : discovery?.organization.slice(0, 80) ?? "", summary: discovery?.summary.slice(0, 700) ?? "", deadline: discovery?.deadline?.slice(0, 10) ?? "", source: discovery?.source.toLowerCase() as "ted" | "tavily" | "serpapi" | undefined, sourceUrl: discovery?.url });
  const [requirementsText, setRequirementsText] = useState(discovery?.requirements?.join("\n") ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>("button, input, textarea, select, a[href]")).filter((element) => !element.hasAttribute("disabled"));
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || !dialog.contains(active))) { event.preventDefault(); first.focus(); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); previouslyFocused?.focus(); };
  }, []);
  const [touched, setTouched] = useState({ title: false, organization: false, summary: false, requirements: false });
  const invalidTitle = form.title.trim().length < 4;
  const invalidOrganization = form.organization.trim().length < 2;
  // With a tender file, n8n extracts the summary and quoted requirements; both fields become optional.
  const fileKind = file?.name.split(".").pop()?.toLowerCase() ?? "";
  const invalidFile = file !== null && (!tenderFileTypes.includes(fileKind) || file.size === 0 || file.size > tenderFileMax);
  const invalidSummary = file ? form.summary.trim().length > 700 : form.summary.trim().length < 12;
  const requirements = requirementsText.split("\n").map((item) => item.trim()).filter(Boolean);
  const invalidRequirements = !file && requirements.length === 0;
  const invalidDeadline = Boolean(discovery) && (!/^\d{4}-\d{2}-\d{2}$/.test(form.deadline) || form.deadline < new Date().toISOString().slice(0, 10));
  const valid = !invalidTitle && !invalidOrganization && !invalidSummary && !invalidRequirements && !invalidDeadline && !invalidFile;
  const trimNotes = discovery ? [
    discovery.title.length > 100 ? `title trimmed to 100/${discovery.title.length} characters` : "",
    discovery.organization.length > 80 ? `organization trimmed to 80/${discovery.organization.length} characters` : "",
    discovery.summary.length > 700 ? `summary trimmed to 700/${discovery.summary.length} characters` : "",
  ].filter(Boolean).join(" · ") : "";
  async function submit(event: FormEvent) { event.preventDefault(); if (!valid || submitting) return; setSubmitting(true); try { await onCreate({ ...form, requirements, file }); } finally { setSubmitting(false); } }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={dialogRef}><div className="modal-heading"><div><span className="eyebrow">LIVE INTAKE</span><h2 id="modal-title">Add an opportunity</h2><p>{discovery ? "Check the source and correct these fields before submitting." : "Submit this opportunity to the n8n intake workflow."}</p>{trimNotes && <p className="field-note">{trimNotes}</p>}{discovery && <a href={discovery.url} target="_blank" rel="noopener noreferrer">Open original notice <ArrowUpRight size={16} /></a>}</div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div><form onSubmit={submit}><label>Opportunity title<input autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} onBlur={() => setTouched((current) => ({ ...current, title: true }))} placeholder="e.g. Digital Infrastructure Program" maxLength={100} required aria-invalid={touched.title && invalidTitle} aria-describedby={touched.title && invalidTitle ? "tender-title-hint" : undefined} />{touched.title && invalidTitle && <span id="tender-title-hint" className="field-hint">At least 4 characters</span>}</label><div className="modal-grid"><label>Organization<input value={form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} onBlur={() => setTouched((current) => ({ ...current, organization: true }))} placeholder="Organization name" maxLength={80} required aria-invalid={touched.organization && invalidOrganization} aria-describedby={touched.organization && invalidOrganization ? "tender-organization-hint" : undefined} />{touched.organization && invalidOrganization && <span id="tender-organization-hint" className="field-hint">At least 2 characters</span>}</label><label>Deadline<input type="date" value={form.deadline} onChange={(event) => setForm({ ...form, deadline: event.target.value })} required={Boolean(discovery)} aria-invalid={invalidDeadline} aria-describedby="tender-deadline-hint" /><span id="tender-deadline-hint" className="field-hint">{discovery ? "Choose an upcoming deadline from the source" : "Optional"}</span></label></div><label>Brief summary<textarea value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} onBlur={() => setTouched((current) => ({ ...current, summary: true }))} placeholder="What is the organization looking to achieve?" rows={4} maxLength={700} required={!file} aria-invalid={touched.summary && invalidSummary} aria-describedby={touched.summary && invalidSummary ? "tender-summary-hint" : undefined} />{touched.summary && invalidSummary && <span id="tender-summary-hint" className="field-hint">At least 12 characters</span>}</label>{!discovery && <label>Tender file (optional)<span className="file-drop"><input type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={(event) => setFile(event.target.files?.[0] ?? null)} aria-invalid={invalidFile} aria-describedby="tender-file-hint" /></span><span id="tender-file-hint" className={invalidFile ? "field-hint" : "field-note-muted"}>{invalidFile ? "PDF, DOCX or TXT up to 10 MB" : file ? "Summary and requirements will be extracted from the file, with verbatim quotes" : "PDF, DOCX or TXT up to 10 MB; scanned PDFs need OCR first"}</span></label>}<label>Requirements (one per line{file ? ", optional with a file" : ""})<textarea value={requirementsText} onChange={(event) => setRequirementsText(event.target.value)} onBlur={() => setTouched((current) => ({ ...current, requirements: true }))} placeholder="List explicit opportunity requirements" rows={4} maxLength={3000} required={!file} aria-invalid={touched.requirements && invalidRequirements} aria-describedby={touched.requirements && invalidRequirements ? "tender-requirements-hint" : undefined} />{touched.requirements && invalidRequirements && <span id="tender-requirements-hint" className="field-hint">At least one requirement is needed in live mode</span>}</label><div className="modal-footer"><span><ShieldCheck size={16} /> Sent securely through the dashboard server</span><button type="submit" className="primary-button" disabled={!valid || submitting}><Plus size={16} /> {submitting ? "Submitting..." : "Create opportunity"}</button></div></form></div></div>;
}

const proposalStageLabels: Record<string, string> = {
  seeding: "Preparing proposal", rfp: "Analysing the offer", generating: "Starting generation", profiles: "Preparing company profiles",
  content: "Writing content", render: "Rendering slides", upload: "Saving files", ready: "Ready", failed: "Failed",
};
function proposalStatus(lead: Lead, p: LeadProposal | null | undefined = lead.proposal) {
  if (!p) return lead.acceptedAt ? "Starting generation" : "Ready for decision";
  if (p.state === "ready") return "Ready";
  if (p.state === "failed") return `Failed${p.error ? ` · ${p.error}` : ""}`;
  return proposalStageLabels[p.stage] ?? "Generating";
}

/** Real generated proposal (accept flow) or automatic draft (fit above 70%): inline PDF preview, downloads, status, retry. */
function LiveProposalPanel({ lead, password, onDownload, onRetry, variant = "accepted" }: { lead: Lead; password: string; onDownload: (kind: "pdf" | "pptx") => void; onRetry: () => void; variant?: "accepted" | "draft" }) {
  const p = variant === "draft" ? lead.draft : lead.proposal;
  const draft = variant === "draft";
  const ready = p?.state === "ready";
  const [preview, setPreview] = useState<{ url: string | null; error: boolean }>({ url: null, error: false });
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let url: string | null = null;
    fetch(`/api/leads/${encodeURIComponent(lead.id)}/proposal?kind=pdf&disposition=inline${draft ? "&variant=draft" : ""}`, { headers: { "x-olivesoft-upload-password": password }, cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw Error(); url = URL.createObjectURL(await response.blob()); setPreview({ url, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setPreview({ url: null, error: true }); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [lead.id, ready, p?.pdfId, password, draft]);
  return <div className="proposal-preview">
    {ready ? (preview.url ? <iframe className="proposal-pdf" title={`Proposal for ${lead.organization}`} src={preview.url} /> : <div className="preview-slide"><div className="preview-slide-content"><span className="preview-kicker">{preview.error ? "PREVIEW UNAVAILABLE" : "LOADING PREVIEW"}</span><h3>{lead.organization}</h3><p>{lead.title}</p></div></div>)
      : <div className="preview-slide"><div className="preview-topline"><span className="brand-mark small"><span /></span><span>OLIVESOFT / PROPOSAL</span></div><div className="preview-slide-content"><span className="preview-kicker">{p?.state === "failed" ? "GENERATION FAILED" : draft ? "AUTOMATIC DRAFT" : "GENERATING"}</span><h3>{lead.organization}</h3><p>{lead.title}</p><span className="preview-line" /><small>{proposalStatus(lead, p)}</small></div></div>}
    <div className="preview-actions"><div><strong>{draft ? (ready ? "Automatic draft" : "Draft in progress") : ready ? "Generated proposal" : "Proposal in progress"}{draft && <span className="draft-badge">DRAFT</span>}</strong><span>{draft ? "Default guidance, no acceptance yet · " : ""}{proposalStatus(lead, p)}{p?.language ? ` · ${p.language.toUpperCase()}` : ""}{p?.updatedAt ? ` · ${shortDate(p.updatedAt)}` : ""}</span></div>
      <div className="preview-buttons">{p?.state === "failed" && <button className="secondary-button compact" onClick={onRetry}><RotateCcw size={15} /> Retry</button>}<button className="secondary-button compact" disabled={!p?.pdfId} onClick={() => onDownload("pdf")}><Download size={15} /> PDF</button><button className="secondary-button compact" disabled={!p?.pptxId} onClick={() => onDownload("pptx")}><Download size={15} /> PPTX</button></div></div>
  </div>;
}

function ProposalPreview({ lead, onDownload }: { lead: Lead; onDownload: (kind: "pdf" | "pptx") => void }) {
  return <div className="panel proposal-empty"><FileText size={32} /><h3>{lead.title}</h3><p>{lead.artifacts.length ? "Download the saved files to review this proposal." : "No proposal has been generated yet. Accept the opportunity to start generation."}</p><div className="preview-buttons"><button className="secondary-button compact" disabled={!lead.artifacts.some((item) => item.kind === "pdf")} onClick={() => onDownload("pdf")}><Download size={15} /> PDF</button><button className="secondary-button compact" disabled={!lead.artifacts.some((item) => item.kind === "pptx")} onClick={() => onDownload("pptx")}><Download size={15} /> PPTX</button></div></div>;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [view, setView] = useState<View>("overview");
  const [selectedId, setSelectedId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterStage>("all");
  const [showModal, setShowModal] = useState(false);
  const [selectedDiscovery, setSelectedDiscovery] = useState<DiscoveryItem | null>(null);
  const [addAfterReview, setAddAfterReview] = useState(false);
  const [acceptingLeadId, setAcceptingLeadId] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [focusSearch, setFocusSearch] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const intakeKeys = useRef(new Map<string, string>());
  const [detailTab, setDetailTab] = useState<"overview" | "requirements" | "evidence" | "research">("overview");
  // Refresh research: one click queues one job; the button stays disabled until the lead is reloaded.
  const [researchQueued, setResearchQueued] = useState<Set<string>>(() => new Set());
  const [integration, setIntegration] = useState<"checking" | "unavailable" | "locked" | "live">("checking");
  const [workspacePassword, setWorkspacePassword] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const [monthFilter, setMonthFilter] = useState<{ year: number; month: number } | null>(null);
  const [sortByFit, setSortByFit] = useState(false);
  const [trendPeriod, setTrendPeriod] = useState<TrendPeriod>("rolling");

  useEffect(() => {
    fetch("/api/knowledge/status", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("Could not verify the live connection.");
      const status = await response.json();
      if (status.configured === true) setIntegration("locked");
      else { setIntegration("unavailable"); setAccessError("The live workspace is not configured yet."); }
    }).catch(() => { setIntegration("unavailable"); setAccessError("Could not verify the live connection. Please try again."); });
  }, []);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 3500); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => {
    if (integration !== "live" || !data?.jobs.some((job) => job.state === "queued" || job.state === "running")) return;
    const timer = window.setInterval(() => {
      void liveFetch().then((result) => setData(result as DashboardData)).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  // The password and liveFetch closure are current when integration changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integration, data?.jobs, workspacePassword]);
  const allLeads = data?.leads ?? [];
  const leads = allLeads.filter((lead) => lead.pipelineIncluded === true);
  const jobs = data?.jobs ?? [];
  const selected = allLeads.find((lead) => lead.id === selectedId) ?? leads[0];
  useEffect(() => { document.querySelector(".proposal-item.selected")?.scrollIntoView({ block: "nearest" }); }, [selectedId, view]);
  const selectedProposalJob = jobs.find((job) => job.leadId === (selected?.id ?? "") && job.operation === "proposal" && job.state === "running");
  const filtered = useMemo(() => leads.filter((lead) => {
    const text = `${lead.title} ${lead.organization} ${lead.tags.join(" ")} ${lead.id}`.toLowerCase();
    const date = new Date(lead.detectedAt);
    return text.includes(search.toLowerCase()) && (filter === "all" || lead.stage === filter) && (monthFilter === null || (date.getFullYear() === monthFilter.year && date.getMonth() === monthFilter.month));
  }).sort((a, b) => sortByFit ? (b.score ?? -1) - (a.score ?? -1) : new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime()), [leads, search, filter, monthFilter, sortByFit]);
  const readyCount = leads.filter((lead) => lead.stage === "proposal_ready").length;
  const matchedCount = leads.filter((lead) => lead.stage === "matched").length;
  const avgFit = leads.filter((lead) => lead.score !== null).reduce((sum, lead, _, all) => sum + (lead.score ?? 0) / all.length, 0);
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const countTendersIn = (year: number, month: number) => leads.filter((lead) => { const date = new Date(lead.detectedAt); return date.getFullYear() === year && date.getMonth() === month; }).length;
  const monthCounts = Array.from({ length: 12 }, (_, month) => countTendersIn(currentYear, month));
  const previousYearCounts = Array.from({ length: 12 }, (_, month) => countTendersIn(currentYear - 1, month));
  const rollingMonths = Array.from({ length: 12 }, (_, offset) => { const date = new Date(currentYear, currentMonth - (11 - offset), 1); return { year: date.getFullYear(), month: date.getMonth() }; });
  const rollingCounts = rollingMonths.map(({ year, month }) => countTendersIn(year, month));
  const trendSeries = trendPeriod === "rolling"
    ? { counts: rollingCounts, months: rollingMonths.map((item) => item.month), years: rollingMonths.map((item) => item.year), currentMonthIndex: 11 }
    : { counts: monthCounts, months: Array.from({ length: 12 }, (_, month) => month), years: Array.from({ length: 12 }, () => currentYear), currentMonthIndex: currentMonth };
  const trendTotal = trendSeries.counts.reduce((sum, count) => sum + count, 0);
  const trendCaption = trendPeriod === "rolling" ? `${trendTotal} opportunities detected in the last 12 months` : `${trendTotal} opportunities detected in ${currentYear}`;
  const trendDelta = (() => {
    const recent = trendSeries.counts.slice(-6).reduce((sum, count) => sum + count, 0);
    const before = (trendPeriod === "rolling" ? trendSeries.counts.slice(0, 6) : previousYearCounts.slice(Math.max(0, currentMonth - 5), currentMonth + 1)).reduce((sum, count) => sum + count, 0);
    if (before === 0 && recent === 0) return { direction: "flat" as const, value: "0%" };
    if (before === 0) return { direction: "up" as const, value: "New" };
    const change = Math.round(((recent - before) / before) * 100);
    return { direction: change > 0 ? "up" as const : change < 0 ? "down" as const : "flat" as const, value: `${change > 0 ? "+" : ""}${change}%` };
  })();
  const periodOptions: { id: TrendPeriod; label: string }[] = [
    { id: "rolling", label: "Last 12 months" },
    { id: "year", label: String(currentYear) },
  ];

  async function liveFetch(path = "/api/overview", init: RequestInit = {}) {
    const response = await fetch(path, { ...init, headers: { "x-olivesoft-upload-password": workspacePassword, ...init.headers }, cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "n8n request failed.");
    return result;
  }
  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (!workspacePassword || accessBusy) return;
    setAccessBusy(true); setAccessError("");
    try { const result = await liveFetch(); setData(result as DashboardData); setIntegration("live"); }
    catch (cause) { setAccessError(cause instanceof Error ? cause.message : "Could not open workspace."); }
    finally { setAccessBusy(false); }
  }
  async function refreshLive() {
    if (integration !== "live") return;
    try { const result = await liveFetch(); setData(result as DashboardData); setToast({ message: "Opportunities refreshed", tone: "success" }); }
    catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Refresh failed.", tone: "error" }); }
  }
  function navigate(next: View) { setView(next); setMobileNav(false); setSearch(""); setFilter("all"); setMonthFilter(null); setSortByFit(false); }
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); navigateRef.current("pipeline"); setFocusSearch(true); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  useEffect(() => { if (!focusSearch || view !== "pipeline") return; searchInputRef.current?.focus(); setFocusSearch(false); }, [focusSearch, view]);
  const proposalsInProgress = integration === "live" && view === "proposals" && (data?.leads ?? []).some((lead) => [lead.proposal, lead.draft].some((p) => p && ["queued", "running"].includes(p.state)));
  const liveFetchRef = useRef(liveFetch);
  liveFetchRef.current = liveFetch;
  useEffect(() => {
    if (!proposalsInProgress) return;
    // Follow n8n generation status (workflow 24) while a proposal is being produced.
    const timer = window.setInterval(() => { liveFetchRef.current().then((result) => setData(result as DashboardData)).catch(() => undefined); }, 5000);
    return () => window.clearInterval(timer);
  }, [proposalsInProgress]);
  function openStage(stage: LeadStage) { navigate("pipeline"); setFilter(stage); }
  function openMonth(year: number, month: number) { navigate("pipeline"); setMonthFilter({ year, month }); }
  async function openLead(id: string) {
    setSelectedId(id); setDetailTab("overview"); navigate("lead");
    setResearchQueued((current) => { if (!current.has(id)) return current; const next = new Set(current); next.delete(id); return next; });
    if (integration === "live") {
      try { const result = await liveFetch(`/api/overview?id=${encodeURIComponent(id)}`); setData((current) => current ? { ...current, leads: [...current.leads.filter((lead) => lead.id !== id), result.lead as Lead] } : current); }
      catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Could not load opportunity details.", tone: "error" }); }
    }
  }
  async function createTender(input: TenderInput) {
    if (integration === "live" && input.file) {
      try {
        const file = input.file, fingerprint = JSON.stringify({ file: [file.name, file.size, file.lastModified], title: input.title, organization: input.organization, deadline: input.deadline });
        let key = intakeKeys.current.get(fingerprint);
        if (!key) { key = crypto.randomUUID(); intakeKeys.current.set(fingerprint, key); }
        const body = new FormData();
        body.set("file", file); body.set("title", input.title); body.set("organization", input.organization); body.set("summary", input.summary); body.set("deadline", input.deadline);
        const result = await liveFetch("/api/tenders", { method: "POST", headers: { "idempotency-key": key }, body });
        setShowModal(false); setSelectedDiscovery(null); setAddAfterReview(false);
        setData(await liveFetch() as DashboardData);
        setToast({ message: `Tender file queued · ${Number(result.requirements)} quoted requirement${Number(result.requirements) === 1 ? "" : "s"}${result.warnings?.length ? ` · ${result.warnings[0]}` : ""}`, tone: "success" });
        if (result.leadId) void openLead(String(result.leadId));
      } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Tender file intake failed.", tone: "error" }); }
      return;
    }
    if (integration === "live") {
      try {
        const candidateId = selectedDiscovery?.status === "needs_review" ? selectedDiscovery.id : null;
        const fingerprint = JSON.stringify({ candidateId, input });
        let key = intakeKeys.current.get(fingerprint);
        if (!key) { key = crypto.randomUUID(); intakeKeys.current.set(fingerprint, key); }
        const result = await liveFetch(candidateId ? "/api/opportunities/review" : "/api/tenders", {
          method: "POST", headers: { "content-type": "application/json", "idempotency-key": key },
          body: candidateId ? JSON.stringify({ candidateId, input }) : JSON.stringify(input),
        });
        if (addAfterReview && candidateId) {
          await liveFetch("/api/opportunities/pipeline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ candidateId }) });
        }
        setShowModal(false); setSelectedDiscovery(null); setAddAfterReview(false);
        const latest = await liveFetch();
        setData(latest as DashboardData);
        setToast({ message: result.jobId ? `Opportunity queued · job ${String(result.jobId).slice(0, 8)}` : "Opportunity submitted to n8n", tone: "success" });
        if (result.leadId) void openLead(String(result.leadId));
      } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Opportunity intake failed.", tone: "error" }); }
      return;
    }
  }
  async function addToPipeline(item: DiscoveryItem): Promise<boolean> {
    if (!item.leadId) {
      setSelectedDiscovery(item); setAddAfterReview(true); setShowModal(true);
      return false;
    }
    try {
      if (integration === "live") {
        await liveFetch("/api/opportunities/pipeline", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ candidateId: item.id }),
        });
        setData(await liveFetch() as DashboardData);
      } else { return false; }
      setToast({ message: "Opportunity added to pipeline.", tone: "success" });
      return true;
    } catch (cause) {
      setToast({ message: cause instanceof Error ? cause.message : "Could not add opportunity to pipeline.", tone: "error" });
      return false;
    }
  }
  async function acceptOpportunity(lead: Lead, guidance: AcceptanceGuidance): Promise<boolean> {
    if (integration === "live") {
      try {
        const result = await liveFetch("/api/opportunities/accept", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ leadId: lead.id, ...guidance }),
        });
        setData((current) => current ? { ...current, leads: current.leads.map((item) => item.id === lead.id
          ? { ...item, pipelineIncluded: true, acceptedAt: String(result.accepted_at), acceptanceComments: guidance.comments, acceptancePriorities: guidance.priorities, acceptanceExclusions: guidance.exclusions }
          : item) } : current);
        // n8n starts generation itself after acceptance (15 -> 24); the Proposals tab follows its status.
        setData((current) => current ? { ...current, leads: current.leads.map((item) => item.id === lead.id && !item.proposal
          ? { ...item, proposal: { id: null, state: "queued", stage: "seeding", error: null, language: null, pptxId: null, pdfId: null, updatedAt: new Date().toISOString() } }
          : item) } : current);
        setToast({ message: "Opportunity accepted. Its proposal is being generated.", tone: "success" });
        navigate("proposals"); setSelectedId(lead.id);
        return true;
      } catch (cause) {
        setToast({ message: cause instanceof Error ? cause.message : "Could not save acceptance.", tone: "error" });
        return false;
      }
    }
    return false;
  }
  async function retryLead(lead: Lead) {
    if (integration === "live") {
      try {
        const ref = `retry:${lead.id}`;
        let key = intakeKeys.current.get(ref);
        if (!key) { key = crypto.randomUUID(); intakeKeys.current.set(ref, key); }
        const result = await liveFetch("/api/actions/retry", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ leadId: lead.id }) });
        await refreshLive();
        setToast({ message: `Retry queued · job ${String(result.jobId).slice(0, 8)}`, tone: "success" });
      } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Could not queue retry.", tone: "error" }); }
      return;
    }
  }
  async function downloadProposal(lead: Lead, kind: "pdf" | "pptx", variant: "accepted" | "draft" = "accepted") {
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/proposal?kind=${kind}${variant === "draft" ? "&variant=draft" : ""}`, { headers: { "x-olivesoft-upload-password": workspacePassword }, cache: "no-store" });
      if (!response.ok) throw new Error(`${kind.toUpperCase()} is not ready.`);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `OliveSoft_${variant === "draft" ? "Draft" : "Proposal"}_${lead.organization.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 60)}.${kind}`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "File download failed.", tone: "error" }); }
  }
  async function refreshResearch(lead: Lead) {
    if (integration !== "live" || researchQueued.has(lead.id)) return;
    setResearchQueued((current) => new Set(current).add(lead.id));
    try {
      const result = await liveFetch(`/api/leads/${encodeURIComponent(lead.id)}/research`, { method: "POST", headers: { "idempotency-key": crypto.randomUUID() } });
      setToast({ message: result.existing ? `Research already queued · job ${String(result.jobId).slice(0, 8)}` : `Research refresh queued · job ${String(result.jobId).slice(0, 8)}`, tone: "success" });
    } catch (cause) {
      setResearchQueued((current) => { const next = new Set(current); next.delete(lead.id); return next; });
      setToast({ message: cause instanceof Error ? cause.message : "Could not queue the research refresh.", tone: "error" });
    }
  }
  async function retryDraft(lead: Lead) {
    try {
      await liveFetch(`/api/leads/${encodeURIComponent(lead.id)}/draft`, { method: "POST", headers: { "idempotency-key": crypto.randomUUID() } });
      setData((current) => current ? { ...current, leads: current.leads.map((item) => item.id === lead.id && item.draft ? { ...item, draft: { ...item.draft, state: "queued", stage: "seeding", error: null } } : item) } : current);
      setToast({ message: "Draft generation queued again.", tone: "success" });
    } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Could not retry the draft.", tone: "error" }); }
  }
  async function retryProposal(lead: Lead) {
    try {
      await liveFetch(`/api/leads/${encodeURIComponent(lead.id)}/proposal`, { method: "POST" });
      setData((current) => current ? { ...current, leads: current.leads.map((item) => item.id === lead.id && item.proposal ? { ...item, proposal: { ...item.proposal, state: "queued", stage: "seeding", error: null } } : item) } : current);
      setToast({ message: "Proposal generation restarted.", tone: "success" });
    } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Could not restart generation.", tone: "error" }); }
  }
  async function downloadSelected(kind: "pdf" | "pptx") {
    if (integration !== "live") return;
    const artifact = selected?.artifacts.find((item) => item.kind === kind);
    if (!artifact) { setToast({ message: `${kind.toUpperCase()} is not ready.`, tone: "error" }); return; }
    try {
      const response = await fetch(`/api/artifacts/${encodeURIComponent(artifact.id)}`, { headers: { "x-olivesoft-upload-password": workspacePassword }, cache: "no-store" });
      if (!response.ok) throw new Error("File download failed.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = artifact.name;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "File download failed.", tone: "error" }); }
  }

  if (integration === "unavailable") return <div className="workspace-lock"><div className="workspace-lock-card"><span className="eyebrow">OLIVESOFT WORKSPACE</span><h1>Live workspace unavailable.</h1><p role="alert">{accessError}</p><button className="primary-button" onClick={() => window.location.reload()}>Try again <RefreshCcw size={16} /></button></div></div>;
  if (integration === "locked") return <div className="workspace-lock"><div className="workspace-lock-card"><span className="brand-mark"><span /></span><span className="eyebrow">OLIVESOFT LIVE WORKSPACE</span><h1>Open the command center.</h1><p>Enter the team password to load live opportunities from n8n.</p><form onSubmit={unlock}><label htmlFor="workspace-password">Team password</label><input id="workspace-password" type="password" autoFocus value={workspacePassword} onChange={(event) => setWorkspacePassword(event.target.value)} autoComplete="current-password" />{accessError && <span className="knowledge-form-error" role="alert">{accessError}</span>}<button className="primary-button" disabled={!workspacePassword || accessBusy}>{accessBusy ? "Connecting..." : "Open workspace"} <ArrowRight size={16} /></button></form></div></div>;
  if (!data) return <div className="loading-screen"><div className="loading-brand"><span className="brand-mark"><span /></span> OliveSoft</div><span className="loading-ring" /><p>Opening intelligence workspace...</p></div>;

  const navItems: { id: View; label: string; icon: ReactNode; badge?: string }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard size={20} /> },
    { id: "discover", label: "Opportunities", icon: <Search size={20} /> },
    { id: "pipeline", label: "Pipeline", icon: <Radar size={20} />, badge: String(leads.length) },
    { id: "knowledge", label: "Knowledge base", icon: <BookOpen size={20} /> },
    { id: "proposals", label: "Proposals", icon: <FolderOpen size={20} /> },
    { id: "activity", label: "Activity", icon: <Activity size={20} /> },
  ];

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="sidebar-top"><button className="brand" onClick={() => navigate("overview")}><span className="brand-mark"><span /></span><span>Olive<span className="brand-strong">Soft</span><small>INTELLIGENCE</small></span></button><button className="mobile-close icon-button" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={20} /></button></div>
      <div className="sidebar-section-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{navItems.map((item) => <button key={item.id} className={`nav-item ${view === item.id || (view === "lead" && item.id === "pipeline") ? "active" : ""}`} onClick={() => navigate(item.id)}>{item.icon}<span>{item.label}</span>{item.badge && <small title={`${item.badge} opportunities`}>{item.badge}</small>}</button>)}</nav>
      <div className="sidebar-spacer" />
    </aside>
    {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close menu" />}
    <div className="main-area"><header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={20} /></button><span className="breadcrumb">Workspace <ChevronRight size={16} /> <strong>{view === "lead" ? selected?.organization : view === "pipeline" ? "Pipeline" : view === "knowledge" ? "Knowledge base" : view[0].toUpperCase() + view.slice(1)}</strong></span></div><div className="topbar-right"><span className="connection-chip" title={"Connected to the live n8n workspace"}><span /> LIVE N8N</span><button className="header-search" onClick={() => { navigate("pipeline"); setFocusSearch(true); }} aria-label="Search opportunities"><Command size={16} /><span>Search opportunities</span><kbd>⌘ K</kbd></button><button className="top-icon" onClick={() => navigate("activity")} aria-label="Activity"><Bell size={20} />{jobs.some((job) => job.state === "running") && <span />}</button></div></header>
      <main className="content">
        {view === "overview" && <div className="view-enter">
          <div className="page-heading"><div><div className="overline"><span className="overline-pulse" /> INTELLIGENCE WORKSPACE <span className="overline-slash">/</span> LIVE OVERVIEW</div><h1>Command center<span className="heading-dot">.</span></h1><p>A clearer view of every opportunity, from first signal to final proposal.</p></div><div className="overview-heading-actions">{integration === "live" && <button className="secondary-button" onClick={() => void refreshLive()}><RefreshCcw size={16} /> Refresh</button>}<button className="primary-button" onClick={() => setShowModal(true)}><Plus size={20} /> Add opportunity</button></div></div>
          <div className="stats-grid"><StatCard icon={<Layers size={20} />} label="Total opportunities" value={String(leads.length).padStart(2, "0")} detail="View all opportunities" tint="blue" spark={monthCounts.slice(-8)} onClick={() => navigate("pipeline")} /><StatCard icon={<Gauge size={20} />} label="Average fit score" value={leads.some((lead) => lead.score !== null) ? `${Math.round(avgFit)}%` : "—"} detail="View highest fit" tint="purple" spark={monthCounts.slice(-8)} onClick={() => { navigate("pipeline"); setSortByFit(true); }} /><StatCard icon={<CheckCheck size={20} />} label="Matched opportunities" value={String(matchedCount).padStart(2, "0")} detail="Open matched opportunities" tint="green" spark={monthCounts.slice(-8)} onClick={() => openStage("matched")} /><StatCard icon={<FileText size={20} />} label="Proposals ready" value={String(readyCount).padStart(2, "0")} detail="Open ready opportunities" tint="orange" spark={monthCounts.slice(-8)} onClick={() => openStage("proposal_ready")} /></div>
          <div className="overview-grid"><div className="panel trend-panel"><SectionTitle eyebrow="PERFORMANCE" title="Opportunity momentum" subtitle="Appels d'offres détectés par mois" action={<span className="time-select period-select"><select value={trendPeriod} onChange={(event) => setTrendPeriod(event.target.value as TrendPeriod)} aria-label="Chart period">{periodOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select><ChevronDown size={16} /></span>} /><div className="chart-summary"><strong>{trendTotal}</strong><span className={`chart-delta ${trendDelta.direction}`}>{trendDelta.direction === "up" ? <TrendingUp size={16} /> : trendDelta.direction === "down" ? <TrendingDown size={16} /> : <Minus size={16} />}{trendDelta.value}</span><span className="chart-caption">{trendCaption}</span></div><TrendChart counts={trendSeries.counts} months={trendSeries.months} years={trendSeries.years} currentMonthIndex={trendSeries.currentMonthIndex} onMonth={openMonth} /></div><div className="panel pipeline-panel"><SectionTitle eyebrow="WORKFLOW" title="Your pipeline" action={<button className="text-link" onClick={() => navigate("pipeline")}>View all <ArrowUpRight size={16} /></button>} /><p className="panel-description">A real-time view of where each opportunity stands.</p><PipelineGraphic leads={leads} onStage={openStage} /><div className="pipeline-foot"><span><span className="tiny-dot green" /> {readyCount} proposals ready</span><span><span className="tiny-dot amber" /> {matchedCount} awaiting action</span></div></div></div>
          <div className="panel table-panel"><SectionTitle eyebrow="TOP OPPORTUNITIES" title="Recent opportunities" action={<button className="text-link" onClick={() => navigate("pipeline")}>View pipeline <ArrowRight size={16} /></button>} /><LeadTable leads={leads.slice(0, 5)} onOpen={openLead} compact /></div>
        </div>}
        {view === "knowledge" && <Knowledge initialPassword={integration === "live" ? workspacePassword : ""} />}
        {view === "discover" && <Discovery password={workspacePassword} onAddToPipeline={addToPipeline} onSelect={(item) => { setSelectedDiscovery(item); setAddAfterReview(false); setShowModal(true); }} onOpen={(id) => void openLead(id)} />}
        {view === "pipeline" && <div className="view-enter"><div className="page-heading"><div><div className="overline"><span className="overline-pulse" /> OPPORTUNITY INTELLIGENCE</div><h1>Opportunity pipeline<span className="heading-dot">.</span></h1><p>Matches above 70% are added automatically. You can also add opportunities manually.</p></div><button className="primary-button" onClick={() => setShowModal(true)}><Plus size={20} /> Add opportunity</button></div><div className="pipeline-summary"><div><span>ALL OPPORTUNITIES</span><strong>{leads.length.toString().padStart(2, "0")}</strong></div><div><span>IN RESEARCH</span><strong>{leads.filter((lead) => lead.stage === "researched").length.toString().padStart(2, "0")}</strong></div><div><span>READY TO PROPOSE</span><strong>{matchedCount.toString().padStart(2, "0")}</strong></div><div><span>PROPOSALS READY</span><strong>{readyCount.toString().padStart(2, "0")}</strong></div></div><div className="panel pipeline-list-panel"><div className="list-toolbar"><div className="list-title"><span className="eyebrow">PIPELINE BOARD</span><h2>All opportunities <span>{filtered.length}</span></h2></div><div className="list-controls"><div className="search-field"><Search size={16} /><input ref={searchInputRef} aria-label="Search opportunities" placeholder="Search opportunities..." value={search} onChange={(event) => setSearch(event.target.value)} /></div><button className="sort-toggle" aria-pressed={sortByFit} onClick={() => setSortByFit((current) => !current)}>Sort: {sortByFit ? "Fit" : "Recent"}</button></div></div>{(monthFilter !== null || filter !== "all" || search !== "" || sortByFit) && <div className="filter-chips">{monthFilter !== null && <span className="filter-chip">{new Date(monthFilter.year, monthFilter.month).toLocaleString("fr-FR", { month: "short" })} {monthFilter.year}<button onClick={() => setMonthFilter(null)} aria-label="Clear month filter"><X size={16} /></button></span>}{filter !== "all" && <span className="filter-chip">{stageLabels[filter]}<button onClick={() => setFilter("all")} aria-label="Clear stage filter"><X size={16} /></button></span>}{search !== "" && <span className="filter-chip">search: {search}<button onClick={() => setSearch("")} aria-label="Clear search"><X size={16} /></button></span>}{sortByFit && <span className="filter-chip">Sorted by fit<button onClick={() => setSortByFit(false)} aria-label="Clear sort"><X size={16} /></button></span>}<button className="filter-chip-clear" onClick={() => { setMonthFilter(null); setFilter("all"); setSearch(""); setSortByFit(false); }}>Clear all</button></div>}<div className="filter-tabs">{(["all", "detected", "researched", "matched", "proposal_ready", "failed"] as FilterStage[]).map((stage) => <button key={stage} className={filter === stage ? "selected" : ""} onClick={() => setFilter(stage)}>{stage === "all" ? "All opportunities" : stageLabels[stage]}<span>{stage === "all" ? leads.length : leads.filter((lead) => lead.stage === stage).length}</span></button>)}</div><LeadTable leads={filtered} onOpen={openLead} /></div></div>}
        {view === "lead" && selected && <div className="view-enter"><button className="back-link" onClick={() => navigate("pipeline")}><ArrowLeft size={16} /> Back to pipeline</button><div className="detail-head"><div><div className="detail-kicker"><span>{selected.id}</span><span className="detail-divider">/</span><span>{selected.sector}</span></div><h1>{selected.title}<span className="heading-dot">.</span></h1><p>{selected.organization} <span>·</span> {selected.location}</p></div><div className="detail-actions"><StatusPill stage={selected.stage} />{["matched", "proposal_ready"].includes(selected.stage) && selected.score !== null && <button className="primary-button" onClick={() => setAcceptingLeadId(selected.id)}><Check size={16} /> {selected.acceptedAt ? "Edit acceptance" : "Accept opportunity"}</button>}{selected.stage === "failed" && <button className="primary-button" onClick={() => void retryLead(selected)}><RotateCcw size={16} /> Retry intake</button>}{selected.stage === "proposal_ready" && <button className="primary-button" onClick={() => { navigate("proposals"); setSelectedId(selected.id); }}><FileText size={16} /> View proposal</button>}</div></div><div className="detail-metrics"><div><span>FIT SCORE</span><strong>{selected.score === null ? "—" : `${selected.score}%`}</strong><small>{selected.assessment === "matches_profile" ? "Matches our profile" : selected.assessment === "low_fit" ? "Low profile fit" : selected.assessment === "review_required" ? "Review gaps" : "Evidence assessment pending"}</small></div><div><span>REQUIREMENTS SUPPORTED</span><strong>{selected.requirements.length ? `${selected.requirements.filter((item) => ["supported", "partial"].includes(item.status)).length}/${selected.requirements.length}` : "—"}</strong><small>Supported or partial, with evidence</small></div><div><span>SUBMISSION DEADLINE</span><strong>{shortDate(selected.deadline)}</strong><small>{selected.deadline ? new Date(selected.deadline).getFullYear() : "Not provided"}</small></div><div><span>PRIORITY</span><strong>{selected.priority}</strong><small>Bid team review</small></div></div><div className="detail-grid"><div className="detail-main"><div className="detail-tabs"><button className={detailTab === "overview" ? "active" : ""} onClick={() => setDetailTab("overview")}>Overview</button><button className={detailTab === "requirements" ? "active" : ""} onClick={() => setDetailTab("requirements")}>Requirements <span>{selected.requirements.length}</span></button><button className={detailTab === "evidence" ? "active" : ""} onClick={() => setDetailTab("evidence")}>Evidence <span>{selected.evidence.length}</span></button><button className={detailTab === "research" ? "active" : ""} onClick={() => setDetailTab("research")}>Research <span>{selected.prospect?.citations.length ?? 0}</span></button></div>{detailTab === "overview" && <><div className="panel detail-panel"><SectionTitle eyebrow="OPPORTUNITY BRIEF" title="What this opportunity needs" /><p className="summary-text">{selected.summary}</p><div className="tag-list">{selected.tags.map((tag) => <span key={tag}>{tag}</span>)}</div></div><div className="panel detail-panel"><SectionTitle eyebrow="INTELLIGENCE" title="Requirement coverage" action={<button className="text-link" onClick={() => setDetailTab("requirements")}>View matrix <ArrowUpRight size={16} /></button>} />{selected.requirements.length ? <div className="requirement-list">{selected.requirements.slice(0, 4).map((requirement) => <div className="requirement-row" key={requirement.id}><div><span className="req-id">{requirement.id}</span><strong>{requirement.label}</strong></div><MatchPill status={requirement.status} /></div>)}</div> : <div className="inline-empty"><CircleAlert size={20} /> Requirements will appear after n8n detection and matching.</div>}</div></>}{detailTab === "requirements" && <div className="panel detail-panel"><SectionTitle eyebrow="EVIDENCE-LINKED MATRIX" title="Requirement matching" /><p className="panel-description">Assessments come from saved evidence. Review candidate availability and unsupported claims.</p>{selected.requirements.length ? <div className="requirements-full">{selected.requirements.map((requirement) => <div className="requirement-card" key={requirement.id}><div className="requirement-card-top"><div><span className="req-id">{requirement.id}{requirement.mandatory && <span className="mandatory">MANDATORY</span>}</span><h3>{requirement.label}</h3></div><MatchPill status={requirement.status} /></div><p>{requirement.note || "Review sources before making a proposal claim."}</p><span className="evidence-count"><FileText size={16} /> {requirement.evidenceIds.length} linked source{requirement.evidenceIds.length === 1 ? "" : "s"}</span>{requirement.evidenceIds.map((id) => { const evidence = selected.evidence.find((item) => item.id === id); return evidence && <div className="requirement-evidence" key={id}><strong>{evidence.title}</strong><span>{evidence.excerpt}</span>{evidence.url && <a href={evidence.url} target="_blank" rel="noopener noreferrer">Open citation <ArrowUpRight size={14} /></a>}</div>; })}</div>)}</div> : <div className="empty-state"><SlidersHorizontal size={24} /><strong>No matches yet</strong><span>This newly detected opportunity is awaiting the n8n matching workflow.</span></div>}</div>}{detailTab === "research" && <ProspectResearchPanel prospect={selected.prospect} organization={selected.organization} stage={selected.stage} refreshing={researchQueued.has(selected.id)} onRefresh={integration === "live" ? () => void refreshResearch(selected) : undefined} />}{detailTab === "evidence" && <div className="panel detail-panel"><SectionTitle eyebrow="SOURCE RECORD" title="Evidence library" /><p className="panel-description">Every statement should trace back to a source record or internal asset.</p>{selected.evidence.length ? <div className="evidence-list">{selected.evidence.map((item) => <div className="evidence-card" key={item.id}><div className="evidence-icon"><FileText size={20} /></div><div><div className="evidence-title"><strong>{item.title}</strong>{item.assetRef && <span>{item.assetRef}</span>}</div><small>{item.source} · Retrieved {shortDate(item.retrievedAt)} {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">Open citation <ArrowUpRight size={14} /></a>}</small><p>“{item.excerpt}”</p></div></div>)}</div> : <div className="empty-state"><FolderOpen size={24} /><strong>No evidence recorded</strong><span>Research has not supplied source material for this opportunity.</span></div>}</div>}</div><div className="detail-side"><div className="panel side-panel"><span className="eyebrow">WORKFLOW PROGRESS</span><h3>From signal to proposal</h3><div className="stage-list">{stageOrder.map((stage, index) => { const currentIndex = stageOrder.indexOf(selected.stage); const done = currentIndex >= index; return <div key={stage} className={`stage-row ${done ? "done" : ""}`}><span className="stage-icon">{done ? <Check size={16} /> : index + 1}</span><div><strong>{stageLabels[stage]}</strong><small>{["Opportunity captured", "Prospect context", "Evidence matched", "Documents exported"][index]}</small></div></div>; })}</div></div><div className="panel side-panel source-panel"><span className="eyebrow">SOURCE DETAILS</span><dl><div><dt>Source</dt><dd>{selected.source}</dd></div>{selected.sourceUrl && <div><dt>Original notice</dt><dd><a href={selected.sourceUrl} target="_blank" rel="noopener noreferrer">Open source <ArrowUpRight size={14} /></a></dd></div>}{selected.relevanceScore !== undefined && <div><dt>Early relevance</dt><dd>{selected.relevanceScore === null ? "—" : `${selected.relevanceScore}%`}</dd></div>}{selected.acceptedAt && <div><dt>Decision</dt><dd>Accepted</dd></div>}<div><dt>Detected</dt><dd>{relativeDate(selected.detectedAt)}</dd></div><div><dt>Evidence records</dt><dd>{selected.evidence.length}</dd></div><div><dt>Requirement flags</dt><dd>{selected.requirements.filter((item) => item.mandatory && ["unknown", "unsupported"].includes(item.status)).length}</dd></div></dl></div>{selected.stage === "failed" && <div className="attention-card"><CircleAlert size={20} /><strong>Review needed</strong><p>{jobs.find((job) => job.leadId === selected.id && job.state === "failed")?.error ?? "This opportunity needs another review before it can move forward."}</p></div>}</div></div></div>}
        {view === "proposals" && <div className="view-enter"><div className="page-heading"><div><div className="overline"><span className="overline-pulse" /> PROPOSAL STUDIO</div><h1>Proposal workspace<span className="heading-dot">.</span></h1><p>Turn grounded opportunity insights into a confident response.</p></div><span className="studio-badge" title="Opportunities with a generated proposal ready to review"><Sparkles size={16} /> {integration === "live" ? leads.filter((lead) => lead.proposal?.state === "ready").length : readyCount} ready to review</span></div><div className="proposal-layout"><div className="proposal-list panel"><SectionTitle eyebrow="YOUR PROPOSALS" title="Available responses" /><div className="proposal-items">{leads.filter((lead) => lead.proposal || lead.draft || lead.acceptedAt || lead.stage === "proposal_ready" || lead.stage === "matched").map((lead) => { const running = jobs.find((job) => job.leadId === lead.id && job.operation === "proposal" && job.state === "running"); const live = integration === "live" && (lead.proposal || lead.acceptedAt); const state = lead.proposal?.state; return <button key={lead.id} className={`proposal-item ${selectedId === lead.id ? "selected" : ""}`} onClick={() => setSelectedId(lead.id)}><span className={`org-avatar avatar-${leads.indexOf(lead) % 5}`}>{initials(lead.organization)}</span><span><strong>{lead.organization}{lead.draft && !lead.proposal && <span className="draft-badge" title={`Automatic draft · ${proposalStatus(lead, lead.draft)}`}>DRAFT</span>}</strong><small>{lead.title}</small>{!live && lead.draft ? <em className={lead.draft.state === "ready" ? "ready" : ""}><span className={`tiny-dot ${lead.draft.state === "ready" ? "green" : lead.draft.state === "failed" ? "red" : "amber"}`} />Draft · {proposalStatus(lead, lead.draft)}</em> : live ? <em className={state === "ready" ? "ready" : ""}><span className={`tiny-dot ${state === "ready" ? "green" : state === "failed" ? "red" : "amber"}`} />{proposalStatus(lead)}</em> : running ? <em><span className="tiny-dot amber" /> Generating · {running.progress}%</em> : <em className={lead.stage === "proposal_ready" ? "ready" : ""}><span className={`tiny-dot ${lead.stage === "proposal_ready" ? "green" : "muted"}`} />{lead.stage === "proposal_ready" ? "Ready to review" : lead.acceptedAt ? "Accepted for generation" : "Ready for decision"}</em>}</span><ChevronRight size={16} /></button>; })}</div></div><div className="proposal-focus">{selected && (["matched", "proposal_ready"].includes(selected.stage) || selected.proposal || selected.draft) ? <>{integration === "live" && (selected.proposal || selected.acceptedAt) ? <LiveProposalPanel lead={selected} password={workspacePassword} onDownload={(kind) => void downloadProposal(selected, kind)} onRetry={() => void retryProposal(selected)} /> : integration === "live" && selected.draft ? <LiveProposalPanel variant="draft" lead={selected} password={workspacePassword} onDownload={(kind) => void downloadProposal(selected, kind, "draft")} onRetry={() => void retryDraft(selected)} /> : <ProposalPreview lead={selected} onDownload={(kind) => void downloadSelected(kind)} />}<div className="proposal-bottom"><div className="panel proposal-info"><span className="eyebrow">EVIDENCE CHECK</span><h3>Built on what we can prove.</h3><p>{selected.requirements.filter((item) => ["supported", "partial"].includes(item.status)).length} of {selected.requirements.length} assessed requirements are supported by our evidence. Review any unknown or unsupported claims before sending.</p><div className="proposal-info-foot"><span><CircleCheck size={16} /> {selected.evidence.length} linked sources</span><span><CircleAlert size={16} /> {selected.requirements.filter((item) => ["unknown", "unsupported"].includes(item.status)).length} review flags</span></div></div>{selected.stage === "matched" && <button className="generate-card" onClick={() => setAcceptingLeadId(selected.id)} disabled={selected.score === null}><span><Check size={24} /></span><strong>{selected.acceptedAt ? "Edit acceptance" : "Accept opportunity"}</strong><small>Accept this opportunity and generate its proposal</small><ArrowUpRight size={20} /></button>}</div></> : <div className="panel proposal-empty"><FilePlus2 size={32} /><h3>Select a proposal</h3><p>Choose a matched or proposal-ready opportunity to inspect the preview.</p></div>}</div></div></div>}
        {view === "activity" && <div className="view-enter"><div className="page-heading"><div><div className="overline"><span className="overline-pulse" /> WORKFLOW MONITOR</div><h1>Activity center<span className="heading-dot">.</span></h1><p>Follow every intake, retry, and proposal through its latest stage.</p></div><button className="secondary-button" onClick={() => void refreshLive()}><RefreshCcw size={16} /> Refresh activity</button></div><div className="activity-layout"><div className="panel activity-panel"><SectionTitle eyebrow="RECENT EVENTS" title="Job activity" action={<span className="time-select">{jobs.length} jobs</span>} /><div className="activity-list">{jobs.length === 0 && <div className="inline-empty"><Clock3 size={20} /> No durable jobs have been recorded yet.</div>}{jobs.map((job) => { const lead = allLeads.find((item) => item.id === job.leadId); return <button key={job.id} className="activity-row" onClick={() => void openLead(job.leadId)} disabled={!lead && integration !== "live"} title={lead || integration === "live" ? undefined : "Original opportunity no longer exists"}><span className={`activity-icon activity-${job.state}`}>{job.state === "completed" ? <Check size={20} /> : job.state === "failed" ? <CircleAlert size={20} /> : <Clock3 size={20} />}</span><span className="activity-copy"><strong>{job.operation === "proposal" ? "Proposal generation" : job.operation === "retry" ? "Opportunity retry" : "Opportunity intake"}<span className={`job-state job-${job.state}`}>{job.state}</span></strong><small>{lead?.organization ?? job.leadId} · {job.stage}</small>{job.state === "running" && <span className="job-progress"><span style={{ width: `${job.progress}%` }} /></span>}{job.error && <em>{job.error}</em>}</span><span className="activity-time">{shortDate(job.createdAt)} <ChevronRight size={16} /></span></button>; })}</div></div><div className="activity-aside"><div className="panel health-panel"><span className="eyebrow">SYSTEM SNAPSHOT</span><div className="health-icon"><Activity size={24} /></div><h3>Connected to n8n.</h3><p>Lead, durable job, proposal, and artifact records come from n8n.</p><div className="health-status"><span className="tiny-dot green" /> Live reads active <Check size={16} /></div></div><div className="panel note-panel"><span className="eyebrow">INTEGRATION READY</span><h3>Designed for n8n.</h3><p>Lead, job, evidence, match, and artifact views use typed models behind a replaceable adapter.</p><span className="note-code">/webhook/olivesoft/v1</span></div></div></div></div>}
      </main><footer className="main-footer"><span>© 2026 OliveSoft. Intelligence workspace.</span><span><span className="tiny-dot green" /> n8n connected <span className="footer-divider">·</span> Built for better bids</span></footer></div>
    {acceptingLeadId && allLeads.find((item) => item.id === acceptingLeadId) && <AcceptanceDialog lead={allLeads.find((item) => item.id === acceptingLeadId)!} onClose={() => setAcceptingLeadId(null)} onSave={(guidance) => acceptOpportunity(allLeads.find((item) => item.id === acceptingLeadId)!, guidance)} />}
    {showModal && <NewTenderModal onClose={() => { setShowModal(false); setSelectedDiscovery(null); }} onCreate={createTender} discovery={selectedDiscovery} />}
    {toast && <div className={toast.tone === "error" ? "toast toast-error" : "toast"} role={toast.tone === "error" ? "alert" : "status"}>{toast.tone === "error" ? <CircleAlert size={20} /> : <CircleCheck size={20} />}{toast.message}<button onClick={() => setToast(null)} aria-label="Dismiss"><X size={16} /></button></div>}
  </div>;
}
