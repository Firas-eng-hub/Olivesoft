"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { uploadTender } from "@/lib/tender-upload-client";
import type { DashboardData, Lead, LeadStage } from "@/lib/types";
import Knowledge from "@/components/Knowledge";
import Discovery, { type DiscoveryItem } from "@/components/Discovery";
import AcceptanceDialog, { type AcceptanceGuidance } from "@/components/AcceptanceDialog";
import { Aurora, MotionProvider, ViewEnter } from "@/components/motion";
import { LoadingScreen, LockScreen, Sidebar, Topbar, UnavailableScreen, viewTitles } from "@/components/workspace/Shell";
import NewTenderModal, { type TenderInput } from "@/components/workspace/NewTenderModal";
import OverviewView from "@/components/workspace/OverviewView";
import PipelineView from "@/components/workspace/PipelineView";
import LeadView, { type DetailTab } from "@/components/workspace/LeadView";
import ProposalsView from "@/components/workspace/ProposalsView";
import ActivityView from "@/components/workspace/ActivityView";
import type { FilterStage, TrendPeriod, View } from "@/components/workspace/shared";

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [view, setView] = useState<View>("overview");
  const [selectedId, setSelectedId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterStage>("all");
  const [showModal, setShowModal] = useState(false);
  const [selectedDiscovery, setSelectedDiscovery] = useState<DiscoveryItem | null>(null);
  const [addAfterReview, setAddAfterReview] = useState(false);
  const [accepting, setAccepting] = useState<Lead | null>(null);
  const [details, setDetails] = useState<Record<string, Lead | null>>({});
  const pendingReads = useRef(new Map<string, { epoch: number; promise: Promise<unknown> }>());
  const readEpoch = useRef(0);
  const detailVersions = useRef(new Map<string, number>());
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [focusSearch, setFocusSearch] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const intakeKeys = useRef(new Map<string, string>());
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  // Refresh research: one click queues one job; the button stays disabled until the lead is reloaded.
  const researchSnapshots = useRef(new Map<string, string>());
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
      if (status.configured === true) {
        // A valid sign-in cookie (12 h) skips the lock screen after a reload.
        const session = await fetch("/api/proposals/session", { credentials: "same-origin", cache: "no-store" }).then((value) => value.json()).catch(() => null);
        if (session?.authenticated === true) {
          try { setData(await liveFetch() as DashboardData); setIntegration("live"); return; } catch { /* fall through to the lock screen */ }
        }
        setIntegration("locked");
      } else { setIntegration("unavailable"); setAccessError("The workspace is temporarily unavailable. Please try again shortly."); }
    }).catch(() => { setIntegration("unavailable"); setAccessError("Could not verify the live connection. Please try again."); });
  }, []);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 3500); return () => window.clearTimeout(timer); }, [toast]);
  const allLeads = data?.leads ?? [];
  const leads = allLeads.filter((lead) => lead.pipelineIncluded === true);
  const jobs = data?.jobs ?? [];
  const selected = selectedId
    ? (Object.hasOwn(details, selectedId) ? details[selectedId] ?? undefined : allLeads.find((lead) => lead.id === selectedId))
    : leads[0];
  const acceptingAvailable = !!accepting && (Object.hasOwn(details, accepting.id)
    ? details[accepting.id] !== null : allLeads.some((lead) => lead.id === accepting.id));
  function setAcceptingLeadId(id: string | null) {
    setAccepting(id ? details[id] ?? allLeads.find((lead) => lead.id === id) ?? null : null);
  }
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
  const trendDelta = (() => {
    const recent = trendSeries.counts.slice(-6).reduce((sum, count) => sum + count, 0);
    const before = (trendPeriod === "rolling" ? trendSeries.counts.slice(0, 6) : previousYearCounts.slice(Math.max(0, currentMonth - 5), currentMonth + 1)).reduce((sum, count) => sum + count, 0);
    if (before === 0 && recent === 0) return { direction: "flat" as const, value: "0%" };
    if (before === 0) return { direction: "up" as const, value: "New" };
    const change = Math.round(((recent - before) / before) * 100);
    return { direction: change > 0 ? "up" as const : change < 0 ? "down" as const : "flat" as const, value: `${change > 0 ? "+" : ""}${change}%` };
  })();

  async function liveFetch(path = "/api/overview", init: RequestInit = {}) {
    if (init.method && init.method !== "GET") readEpoch.current++;
    const response = await fetch(path, { ...init, credentials: "same-origin", cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Request failed. Please try again."), { code: result.code });
    return result;
  }
  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (!workspacePassword || accessBusy) return;
    setAccessBusy(true); setAccessError("");
    try {
      const signIn = await fetch("/api/proposals/session", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: workspacePassword }) });
      if (!signIn.ok) {
        const { code } = await signIn.json().catch(() => ({ code: "" }));
        throw new Error(code === "INVALID_SIGN_IN" ? "The team password is incorrect." : code === "TOO_MANY_ATTEMPTS" ? "Too many attempts. Please try again later." : "Sign-in is currently unavailable. Please try again.");
      }
      setWorkspacePassword("");
      const result = await liveFetch(); setData(result as DashboardData); setIntegration("live");
    }
    catch (cause) { setAccessError(cause instanceof Error ? cause.message : "Could not open workspace."); }
    finally { setAccessBusy(false); }
  }
  async function refreshLive() {
    if (integration !== "live") return;
    try { await refreshRef.current(); setToast({ message: "Opportunities refreshed", tone: "success" }); }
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
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  refreshRef.current = async () => {
    await refreshOverview();
    for (const id of new Set([selectedId, accepting?.id].filter((id): id is string => !!id))) await refreshDetail(id);
  };
  useEffect(() => {
    if (integration !== "live") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    async function tick() {
      if (stopped || running || document.hidden) return;
      running = true;
      try { await refreshRef.current(); } catch { /* Preserve the last list on transient polling failures. */ }
      finally { running = false; if (!stopped) timer = setTimeout(() => void tick(), 5000); }
    }
    function visibility() {
      clearTimeout(timer);
      if (document.hidden) { readEpoch.current++; return; }
      void tick();
    }
    timer = setTimeout(() => void tick(), 5000);
    document.addEventListener("visibilitychange", visibility);
    return () => { stopped = true; readEpoch.current++; clearTimeout(timer); document.removeEventListener("visibilitychange", visibility); };
  }, [integration]);
  useEffect(() => {
    if (integration === "live" && selectedId) void refreshDetail(selectedId);
  // Detail identity is independent of pipeline membership.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integration, selectedId]);
  function openStage(stage: LeadStage) { navigate("pipeline"); setFilter(stage); }
  function openMonth(year: number, month: number) { navigate("pipeline"); setMonthFilter({ year, month }); }
  async function openLead(id: string) {
    setSelectedId(id); setDetailTab("overview"); navigate("lead");
  }
  async function readOnce(path: string) {
    const existing = pendingReads.current.get(path);
    if (existing) {
      if (existing.epoch === readEpoch.current) return existing.promise;
      await existing.promise.catch(() => undefined);
      return readOnce(path);
    }
    const pending = liveFetch(path).finally(() => pendingReads.current.delete(path));
    pendingReads.current.set(path, { epoch: readEpoch.current, promise: pending });
    return pending;
  }
  async function refreshOverview() {
    const epoch = readEpoch.current;
    const result = await readOnce("/api/overview");
    if (epoch === readEpoch.current) setData(result as DashboardData);
  }
  async function refreshDetail(id: string) {
    const epoch = readEpoch.current;
    const version = (detailVersions.current.get(id) ?? 0) + 1;
    detailVersions.current.set(id, version);
    try {
      const result = await readOnce(`/api/overview?id=${encodeURIComponent(id)}`) as { lead?: Lead };
      if (epoch !== readEpoch.current || version !== detailVersions.current.get(id)) return;
      const next = result.lead?.id === id ? result.lead : null;
      setDetails((current) => ({ ...current, [id]: next }));
      if (next && researchSnapshots.current.has(id) && researchSnapshots.current.get(id) !== JSON.stringify(next.prospect ?? null)) {
        researchSnapshots.current.delete(id);
        setResearchQueued((current) => { const updated = new Set(current); updated.delete(id); return updated; });
      }
    } catch {
      if (epoch === readEpoch.current && version === detailVersions.current.get(id))
        setDetails((current) => ({ ...current, [id]: null }));
    }
  }

  async function createTender(input: TenderInput) {
    if (integration === "live" && input.file) {
      const file = input.file, fingerprint = JSON.stringify({ file: [file.name, file.size, file.lastModified], title: input.title, organization: input.organization, summary: input.summary, deadline: input.deadline });
      try {
        let key = intakeKeys.current.get(fingerprint);
        if (!key) { key = crypto.randomUUID(); intakeKeys.current.set(fingerprint, key); }
        const result = await uploadTender(file, { title: input.title, organization: input.organization, summary: input.summary, deadline: input.deadline }, key, liveFetch);
        setShowModal(false); setSelectedDiscovery(null); setAddAfterReview(false);
        await refreshOverview();
        const warnings = Array.isArray(result.warnings) ? result.warnings : [];
        setToast({ message: `Tender file queued · ${Number(result.requirements)} quoted requirement${Number(result.requirements) === 1 ? "" : "s"}${warnings.length ? ` · ${warnings[0]}` : ""}`, tone: "success" });
        if (result.leadId) void openLead(String(result.leadId));
      } catch (cause) {
        if (cause && typeof cause === "object" && "code" in cause && cause.code === "UPLOAD_EXPIRED") intakeKeys.current.delete(fingerprint);
        setToast({ message: cause instanceof Error ? cause.message : "Tender file intake failed.", tone: "error" });
      }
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
        await refreshOverview();
        setToast({ message: result.jobId ? "Opportunity queued for analysis" : "Opportunity submitted", tone: "success" });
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
        await refreshOverview();
      } else { return false; }
      setToast({ message: "Opportunity added to pipeline.", tone: "success" });
      return true;
    } catch (cause) {
      setToast({ message: cause instanceof Error ? cause.message : "Could not add opportunity to pipeline.", tone: "error" });
      return false;
    }
  }
  async function acceptOpportunity(lead: Lead, guidance: AcceptanceGuidance): Promise<boolean> {
    if (integration === "live" && acceptingAvailable && accepting?.id === lead.id) {
      try {
        readEpoch.current++;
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
        await refreshOverview(); await refreshDetail(lead.id);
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
        setToast({ message: "Retry queued", tone: "success" });
      } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "Could not queue retry.", tone: "error" }); }
      return;
    }
  }
  async function downloadProposal(lead: Lead, kind: "pdf" | "pptx", variant: "accepted" | "draft" = "accepted") {
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/proposal?kind=${kind}${variant === "draft" ? "&variant=draft" : ""}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(`${kind.toUpperCase()} is not ready.`);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `OliveSoft_${variant === "draft" ? "Draft" : "Proposal"}_${lead.organization.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 60)}.${kind}`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "File download failed.", tone: "error" }); }
  }
  async function refreshResearch(lead: Lead) {
    if (integration !== "live" || researchQueued.has(lead.id)) return;
    researchSnapshots.current.set(lead.id, JSON.stringify(lead.prospect ?? null));
    setResearchQueued((current) => new Set(current).add(lead.id));
    try {
      const result = await liveFetch(`/api/leads/${encodeURIComponent(lead.id)}/research`, { method: "POST", headers: { "idempotency-key": crypto.randomUUID() } });
      setToast({ message: result.existing ? "Research is already queued" : "Research refresh queued", tone: "success" });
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
      const response = await fetch(`/api/artifacts/${encodeURIComponent(artifact.id)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("File download failed.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = artifact.name;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setToast({ message: cause instanceof Error ? cause.message : "File download failed.", tone: "error" }); }
  }

  if (integration === "unavailable") return <MotionProvider><UnavailableScreen error={accessError} /></MotionProvider>;
  if (integration === "locked") return <MotionProvider><LockScreen password={workspacePassword} error={accessError} busy={accessBusy} onPassword={setWorkspacePassword} onSubmit={unlock} /></MotionProvider>;
  if (!data) return <MotionProvider><LoadingScreen /></MotionProvider>;

  const live = integration === "live";
  const title = view === "lead" ? selected?.organization ?? viewTitles.lead : viewTitles[view];

  return <MotionProvider><div className="app-shell">
    <Aurora />
    <Sidebar view={view} open={mobileNav} pipelineCount={leads.length} onNavigate={navigate} onClose={() => setMobileNav(false)} />
    {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close menu" />}
    <div className="main-area">
      <Topbar view={view} title={title} onMenu={() => setMobileNav(true)} onSearch={() => { navigate("pipeline"); setFocusSearch(true); }} />
      <main className="content">
        {view === "overview" && <OverviewView leads={leads} live={live} avgFit={avgFit} matchedCount={matchedCount} readyCount={readyCount}
          trendPeriod={trendPeriod} currentYear={currentYear} trendSeries={trendSeries} trendTotal={trendTotal} trendDelta={trendDelta}
          onPeriod={setTrendPeriod} onRefresh={() => void refreshLive()} onAdd={() => setShowModal(true)} onNavigatePipeline={() => navigate("pipeline")}
          onSortByFit={() => { navigate("pipeline"); setSortByFit(true); }} onStage={openStage} onMonth={openMonth} onOpen={(id) => void openLead(id)} />}
        {view === "knowledge" && <ViewEnter><Knowledge /></ViewEnter>}
        {view === "discover" && <ViewEnter><Discovery onAddToPipeline={addToPipeline} onSelect={(item) => { setSelectedDiscovery(item); setAddAfterReview(false); setShowModal(true); }} onOpen={(id) => void openLead(id)} /></ViewEnter>}
        {view === "pipeline" && <PipelineView leads={leads} filtered={filtered} filter={filter} search={search} sortByFit={sortByFit} monthFilter={monthFilter} searchRef={searchInputRef}
          onFilter={setFilter} onSearch={setSearch} onSort={setSortByFit} onClearMonth={() => setMonthFilter(null)}
          onClearAll={() => { setMonthFilter(null); setFilter("all"); setSearch(""); setSortByFit(false); }} onAdd={() => setShowModal(true)} onOpen={(id) => void openLead(id)} />}
        {view === "lead" && !selected && <section className="panel" role="status"><h2>Opportunity unavailable</h2><p>The selected opportunity could not be loaded.</p><button className="btn" onClick={() => void refreshDetail(selectedId)}>Retry details</button></section>}
        {view === "lead" && selected && <LeadView key={selected.id} lead={selected} jobs={jobs} tab={detailTab} live={live} researchQueued={researchQueued.has(selected.id)}
          onTab={setDetailTab} onBack={() => navigate("pipeline")} onAccept={() => setAcceptingLeadId(selected.id)} onRetry={() => void retryLead(selected)}
          onViewProposal={() => { navigate("proposals"); setSelectedId(selected.id); }} onRefreshResearch={() => void refreshResearch(selected)} />}
        {view === "proposals" && <ProposalsView leads={leads} jobs={jobs} selected={selected} selectedId={selectedId} live={live}
          onSelect={setSelectedId} onAccept={setAcceptingLeadId}
          onDownload={(lead, kind) => void downloadProposal(lead, kind)} onDownloadDraft={(lead, kind) => void downloadProposal(lead, kind, "draft")} onDownloadSaved={(kind) => void downloadSelected(kind)}
          onRetryProposal={(lead) => void retryProposal(lead)} onRetryDraft={(lead) => void retryDraft(lead)} />}
        {view === "activity" && <ActivityView jobs={jobs} leads={allLeads} live={live} onRefresh={() => void refreshLive()} onOpen={(id) => void openLead(id)} />}
      </main>
      <footer className="main-footer"><span>© {currentYear} OliveBranch</span></footer>
    </div>
    {accepting && <AcceptanceDialog key={accepting.id} lead={accepting} available={acceptingAvailable} onClose={() => setAcceptingLeadId(null)} onSave={(guidance) => acceptOpportunity(accepting, guidance)} />}
    {showModal && <NewTenderModal onClose={() => { setShowModal(false); setSelectedDiscovery(null); }} onCreate={createTender} discovery={selectedDiscovery} />}
    {toast && <div key={toast.message} className={`toast${toast.tone === "error" ? " toast-error" : ""}`} role={toast.tone === "error" ? "alert" : "status"}>{toast.tone === "error" ? <CircleAlert size={18} /> : <CircleCheck size={18} />}<span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss"><X size={15} /></button></div>}
  </div></MotionProvider>;
}
