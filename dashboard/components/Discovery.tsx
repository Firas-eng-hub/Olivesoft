"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarClock, Check, CircleAlert, Plus, Radar, RefreshCcw } from "lucide-react";
import { Shimmer, spotlight } from "@/components/motion";
import { Empty, PageHeading } from "@/components/workspace/shared";

export type DiscoveryItem = {
  id: string;
  title: string;
  organization: string;
  summary: string;
  requirements?: string[];
  url: string;
  source: string;
  publishedAt: string | null;
  deadline?: string | null;
  // "request": negotiated procedure, the date is for requests to participate; "tender_earliest": lots differ.
  deadlineKind?: "tender" | "tender_earliest" | "request" | null;
  status?: "needs_review" | "queued" | "expired";
  reviewReason?: string | null;
  leadId?: string | null;
  leadStatus?: string | null;
  fitScore?: number | null;
  assessment?: string;
  mandatoryGaps?: number;
  acceptedAt?: string | null;
  pipelineIncluded?: boolean;
};

// Why a discovered notice was not queued automatically (migration 021 review reasons).
const reviewText: Record<string, string> = {
  NOT_IT: "Not an IT services offer",
  UNKNOWN_BUYER: "Buyer needs review",
  NO_DEADLINE: "No submission deadline found",
  THIN_SOURCE: "Source text too thin",
  NO_REQUIREMENTS: "No requirements extracted",
  INVALID_REQUIREMENTS: "Requirements need review",
};

function assessmentText(item: DiscoveryItem) {
  if (item.status === "expired") return "Deadline passed";
  if (item.status === "needs_review") return reviewText[item.reviewReason ?? ""] ?? "Source needs review";
  if (item.leadStatus === "failed") return "Assessment failed, retry needed";
  if (item.assessment === "matches_profile") return "Matches our profile";
  if (item.assessment === "low_fit") return "Low profile fit";
  if (item.assessment === "review_required") return "Review requirement gaps";
  return item.leadId ? "Assessing profile" : "Awaiting intake";
}

export default function Discovery({ password, onSelect, onOpen, onAddToPipeline }: {
  password: string;
  onSelect: (item: DiscoveryItem) => void;
  onOpen: (id: string) => void;
  onAddToPipeline: (item: DiscoveryItem) => Promise<boolean>;
}) {
  const [items, setItems] = useState<DiscoveryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [addingIds, setAddingIds] = useState<Set<string>>(new Set());

  async function add(item: DiscoveryItem) {
    setAddingIds((current) => new Set(current).add(item.id));
    try {
      if (await onAddToPipeline(item)) setItems((current) => current.map((value) => value.id === item.id ? { ...value, pipelineIncluded: true } : value));
    } finally {
      setAddingIds((current) => { const next = new Set(current); next.delete(item.id); return next; });
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setBusy(true); setError("");
      try {
        const response = await fetch("/api/opportunities", {
          headers: { "x-olivesoft-upload-password": password },
          cache: "no-store", signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load opportunities.");
        if (!Array.isArray(result.items)) throw new Error("Invalid opportunities response.");
        setItems(result.items.filter((item: DiscoveryItem) => item && typeof item.title === "string" && /^https:\/\//.test(item.url)));
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load opportunities.");
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [password, refresh]);

  const shown = items;

  return <div className="discovery-view">
    <PageHeading kicker="Automatic discovery" title="Opportunities" subtitle="New notices are collected on a schedule. Matches above 70% enter the pipeline automatically; add any other one by hand."
      actions={<button className="btn btn-ghost" disabled={busy} onClick={() => setRefresh((value) => value + 1)}><RefreshCcw size={16} className={busy ? "spin" : ""} /> Refresh list</button>} />
    {error && <p className="form-error" role="alert">{error}</p>}
    {busy && !shown.length && <div className="discovery-grid" aria-label="Loading saved opportunities…">{[0, 1, 2].map((key) => <div key={key} className="panel discovery-skeleton"><Shimmer /><Shimmer /><Shimmer /></div>)}</div>}
    {!busy && !error && <p className="discovery-count"><span className="live-dot" /> {shown.length} saved opportunit{shown.length === 1 ? "y" : "ies"} from scheduled discovery</p>}
    {!busy && !error && shown.length === 0 && <div className="panel"><Empty icon={<Radar size={22} />} title="Nothing discovered yet" text="New notices appear here after the next scheduled scan." /></div>}
    {shown.length > 0 && <div className="discovery-grid">{shown.map((item, index) => {
      const fit = item.fitScore === null || item.fitScore === undefined ? null : item.fitScore;
      const deadline = item.deadline ? `${item.deadlineKind === "request" ? "Requests by" : item.deadlineKind === "tender_earliest" ? "First lot due" : "Due"} ${new Date(item.deadline).toLocaleDateString()}` : null;
      return <article className={`panel discovery-card${item.status === "expired" ? " expired" : ""}`} key={item.id} onPointerMove={spotlight} style={{ animationDelay: `${Math.min(index, 12) * 50}ms` }}>
        <div className="discovery-meta"><span className="source-chip">{item.source.toUpperCase()}</span>{item.publishedAt && <span>{new Date(item.publishedAt).toLocaleDateString()}</span>}{deadline && <span className="deadline"><CalendarClock size={13} /> {deadline}</span>}</div>
        <h2>{item.title}</h2>
        <p className="discovery-org">{item.organization}</p>
        <p className="discovery-summary">{item.summary}</p>
        <div className="discovery-fit">
          <div className="fit-meter" aria-hidden="true"><span style={{ width: `${fit ?? 0}%` }} className={fit === null ? "" : fit >= 70 ? "high" : fit >= 50 ? "mid" : "low"} /><i style={{ left: "70%" }} /></div>
          <p><strong>{fit === null ? "Fit pending" : `${fit}% profile fit`}</strong> · {assessmentText(item)}{item.mandatoryGaps ? ` · ${item.mandatoryGaps} mandatory gap${item.mandatoryGaps === 1 ? "" : "s"}` : ""}{item.acceptedAt ? " · Accepted" : ""}</p>
        </div>
        {item.status === "needs_review" && <p className="discovery-warn"><CircleAlert size={14} /> The source lacks enough verified detail for automatic assessment.</p>}
        <div className="discovery-card-actions">
          <button className={`btn ${item.pipelineIncluded ? "btn-done" : "btn-primary"} btn-sm`} disabled={item.pipelineIncluded || item.status === "expired" || addingIds.has(item.id)} title={item.status === "expired" ? "The submission deadline has passed" : undefined} onClick={() => void add(item)}>{item.pipelineIncluded ? <Check size={15} className="pop" /> : <Plus size={15} />}{item.pipelineIncluded ? "In pipeline" : addingIds.has(item.id) ? "Adding…" : "Add to pipeline"}</button>
          {item.leadId ? <button className="btn btn-ghost btn-sm" onClick={() => onOpen(item.leadId!)}>Review fit <ArrowUpRight size={15} /></button> : item.status === "needs_review" ? <button className="btn btn-ghost btn-sm" onClick={() => onSelect(item)}>Complete details <ArrowUpRight size={15} /></button> : null}
          {/^https:\/\//.test(item.url) && <a className="btn btn-link btn-sm" href={item.url} target="_blank" rel="noopener noreferrer">Source <ArrowUpRight size={15} /></a>}
        </div>
      </article>;
    })}</div>}
  </div>;
}
