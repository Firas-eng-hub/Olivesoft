"use client";

import type { RefObject } from "react";
import { motion } from "motion/react";
import { ArrowDownWideNarrow, Plus, Search, X } from "lucide-react";
import type { Lead } from "@/lib/types";
import { ViewEnter } from "@/components/motion";
import LeadTable from "./LeadTable";
import { PageHeading, stageLabels, type FilterStage } from "./shared";

const stages: FilterStage[] = ["all", "detected", "researched", "matched", "proposal_ready", "failed"];

export default function PipelineView({ leads, filtered, filter, search, sortByFit, monthFilter, searchRef, onFilter, onSearch, onSort, onClearMonth, onClearAll, onAdd, onOpen }: {
  leads: Lead[]; filtered: Lead[]; filter: FilterStage; search: string; sortByFit: boolean; monthFilter: { year: number; month: number } | null;
  searchRef: RefObject<HTMLInputElement | null>;
  onFilter: (stage: FilterStage) => void; onSearch: (value: string) => void; onSort: (value: boolean) => void; onClearMonth: () => void; onClearAll: () => void; onAdd: () => void; onOpen: (id: string) => void;
}) {
  const hasFilters = monthFilter !== null || filter !== "all" || search !== "" || sortByFit;
  return <ViewEnter>
    <PageHeading kicker="Opportunity intelligence" title="Pipeline" subtitle="Matches above 70% join automatically. Add any other opportunity by hand."
      actions={<button className="btn btn-primary" onClick={onAdd}><Plus size={18} /> Add opportunity</button>} />
    <section className="panel pipeline-list-panel">
      <div className="stage-tabs" role="group" aria-label="Filter by stage">{stages.map((stage) => {
        const count = stage === "all" ? leads.length : leads.filter((lead) => lead.stage === stage).length;
        return <button key={stage} aria-pressed={filter === stage} className={`stage-tab${stage === "failed" && count ? " warn" : ""}`} onClick={() => onFilter(stage)}>
          {filter === stage && <motion.span layoutId="stage-pill" className="stage-pill" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
          <span className="stage-tab-label">{stage === "all" ? "All" : stageLabels[stage]}</span><span className="stage-tab-count">{count}</span>
        </button>;
      })}</div>
      <div className="list-toolbar">
        <h2>{filter === "all" ? "All opportunities" : stageLabels[filter]} <span className="count-badge">{filtered.length}</span></h2>
        <div className="list-controls">
          <label className="search-field"><Search size={15} /><input ref={searchRef} aria-label="Search opportunities" placeholder="Search opportunities..." value={search} onChange={(event) => onSearch(event.target.value)} /></label>
          <button className="btn btn-ghost btn-sm" aria-pressed={sortByFit} onClick={() => onSort(!sortByFit)}><ArrowDownWideNarrow size={15} /> Sort: {sortByFit ? "Fit" : "Recent"}</button>
        </div>
      </div>
      {hasFilters && <div className="chips">
        {monthFilter !== null && <span className="chip">{new Date(monthFilter.year, monthFilter.month).toLocaleString("en-US", { month: "short" })} {monthFilter.year}<button onClick={onClearMonth} aria-label="Clear month filter"><X size={13} /></button></span>}
        {filter !== "all" && <span className="chip">{stageLabels[filter]}<button onClick={() => onFilter("all")} aria-label="Clear stage filter"><X size={13} /></button></span>}
        {search !== "" && <span className="chip">Search: {search}<button onClick={() => onSearch("")} aria-label="Clear search"><X size={13} /></button></span>}
        {sortByFit && <span className="chip">Sorted by fit<button onClick={() => onSort(false)} aria-label="Clear sort"><X size={13} /></button></span>}
        <button className="chip-clear" onClick={onClearAll}>Clear all</button>
      </div>}
      <LeadTable key={`${filter}-${sortByFit}-${monthFilter?.month ?? ""}`} leads={filtered} onOpen={onOpen} />
    </section>
  </ViewEnter>;
}
