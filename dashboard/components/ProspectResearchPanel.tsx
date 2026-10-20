import { ArrowUpRight, CircleAlert, RefreshCcw, Search } from "lucide-react";
import type { LeadStage, ProspectCitation, ProspectFact, ProspectResearch } from "@/lib/types";

const basisLabels = { revenue: "revenue", annual_budget: "annual budget", operating_budget: "operating budget" } as const;
const amount = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const day = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : null);

function Cites({ urls, citations }: { urls: string[]; citations: ProspectCitation[] }) {
  const refs = urls.map((url) => ({ url, n: citations.findIndex((c) => c.url === url) + 1 })).filter((r) => r.n > 0);
  return <>{refs.map((r) => <a key={r.url} className="research-cite" href={r.url} target="_blank" rel="noopener noreferrer" aria-label={`Source ${r.n}`}>[{r.n}]</a>)}</>;
}

function Facts({ items, citations, empty }: { items: ProspectFact[]; citations: ProspectCitation[]; empty: string }) {
  if (!items.length) return <span className="research-unknown">{empty}</span>;
  return <ul>{items.map((f) => <li key={f.name}><strong>{f.name}</strong>{f.year ? ` (${f.year})` : ""}{f.detail ? ` · ${f.detail}` : ""} <Cites urls={f.sourceUrls} citations={citations} /></li>)}</ul>;
}

/** Workflow 02 output for one lead: only cited facts, with unknown values and warnings shown as such. */
export default function ProspectResearchPanel({ prospect, organization, stage, refreshing = false, onRefresh }: {
  prospect: ProspectResearch | null | undefined; organization: string; stage: LeadStage; refreshing?: boolean; onRefresh?: () => void;
}) {
  const canRefresh = Boolean(onRefresh) && stage !== "detected";
  const button = onRefresh && <button type="button" className="secondary-button compact" disabled={!canRefresh || refreshing} onClick={onRefresh}>
    <RefreshCcw size={15} /> {refreshing ? "Research queued" : "Refresh research"}</button>;
  if (!prospect) {
    return <div className="panel detail-panel research-panel" data-research-state="none">
      <div className="research-head"><div><span className="eyebrow">PROSPECT RESEARCH</span><h3>No research yet</h3></div>{button}</div>
      <div className="inline-empty"><Search size={20} /> {stage === "detected" ? "Research starts after the opportunity is detected and queued." : "No public research is stored for this buyer yet."}</div>
    </div>;
  }
  const { citations } = prospect;
  const publicNeeds = prospect.needs.filter((n) => n.source === "public"), tenderNeeds = prospect.needs.filter((n) => n.source === "tender");
  const filled = [prospect.sector, prospect.revenue, prospect.projects.length, prospect.partners.length, publicNeeds.length].filter(Boolean).length;
  const state = !citations.length ? "empty" : prospect.partial ? "partial" : "complete";
  return <div className="panel detail-panel research-panel" data-research-state={state}>
    <div className="research-head">
      <div>
        <span className="eyebrow">PROSPECT RESEARCH</span>
        <h3>What public sources say about {prospect.organisation ?? organization}</h3>
        <small>{[day(prospect.retrievedAt) && `Retrieved ${day(prospect.retrievedAt)}`, prospect.toolCalls !== null && `${prospect.toolCalls} tool call${prospect.toolCalls === 1 ? "" : "s"}`,
          `${citations.length} citation${citations.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</small>
      </div>
      {button}
    </div>
    {state !== "complete" && <p className="research-status">{state === "empty" ? "No organisation-specific public source was found. Nothing below is inferred." : `Partial research: ${filled} of 5 fields found.`}</p>}
    <dl className="research-facts">
      <div><dt>Sector</dt><dd>{prospect.sector ?? <span className="research-unknown">Unknown</span>}</dd></div>
      <div><dt>Revenue or budget</dt><dd>{prospect.revenue
        ? <>{prospect.revenue.min === prospect.revenue.max ? amount(prospect.revenue.min) : `${amount(prospect.revenue.min)}–${amount(prospect.revenue.max)}`} {prospect.revenue.currency} · {basisLabels[prospect.revenue.basis]} {prospect.revenue.year} <Cites urls={[prospect.revenue.sourceUrl]} citations={citations} /></>
        : <span className="research-unknown">Unknown: no published figure found</span>}</dd></div>
      <div><dt>Past projects</dt><dd><Facts items={prospect.projects} citations={citations} empty="None found in public sources" /></dd></div>
      <div><dt>Key partners</dt><dd><Facts items={prospect.partners} citations={citations} empty="None found in public sources" /></dd></div>
      <div><dt>Domain needs</dt><dd>{prospect.needs.length ? <ul>
        {publicNeeds.map((n) => <li key={"p" + n.need}>{n.need} <Cites urls={n.sourceUrls} citations={citations} /></li>)}
        {tenderNeeds.map((n) => <li key={"t" + n.need}>{n.need} <span className="research-tag">from the tender</span></li>)}
      </ul> : <span className="research-unknown">Unknown</span>}</dd></div>
    </dl>
    {prospect.warnings.length > 0 && <div className="research-warnings" role="note"><strong><CircleAlert size={15} /> Research warnings</strong><ul>{prospect.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
    {citations.length > 0 && <ol className="research-citations">{citations.map((c, i) => <li key={c.url + i} className="requirement-evidence">
      <strong>[{i + 1}] {c.claim}</strong><span>“{c.excerpt}”</span>
      <a href={c.url} target="_blank" rel="noopener noreferrer">{c.title} <ArrowUpRight size={14} /></a></li>)}</ol>}
  </div>;
}
