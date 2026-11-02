"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight, CheckCheck, FileText, Gauge, Layers, Minus, Plus, Radar, RefreshCcw, Search, TrendingDown, TrendingUp } from "lucide-react";
import type { Lead, LeadStage } from "@/lib/types";
import { CountUp, spotlight, ViewEnter } from "@/components/motion";
import LeadTable from "./LeadTable";
import TrendChart from "./TrendChart";
import { PageHeading, SectionTitle, stageLabels, stageOrder, type TrendPeriod } from "./shared";

export type TrendSeries = { counts: number[]; months: number[]; years: number[]; currentMonthIndex: number };
export type TrendDelta = { direction: "up" | "down" | "flat"; value: string };

function Kpi({ icon, label, value, pad = 2, suffix = "", empty, hint, tone, index, onClick }: { icon: ReactNode; label: string; value: number; pad?: number; suffix?: string; empty?: boolean; hint: string; tone: string; index: number; onClick: () => void }) {
  return <motion.button className={`kpi tone-${tone}`} onClick={onClick} onPointerMove={spotlight} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * index, duration: 0.55 }}>
    <span className="kpi-icon">{icon}</span>
    <span className="kpi-label">{label}</span>
    <strong className="kpi-value">{empty ? "—" : <CountUp value={value} pad={pad} suffix={suffix} />}</strong>
    <span className="kpi-hint">{hint} <ArrowRight size={13} /></span>
  </motion.button>;
}

function PipelineFlow({ leads, onStage }: { leads: Lead[]; onStage: (stage: LeadStage) => void }) {
  const counts = stageOrder.map((stage) => leads.filter((lead) => lead.stage === stage).length);
  const icons = [Radar, Search, CheckCheck, FileText];
  return <div className="flow">
    <div className="flow-track" aria-hidden="true"><span /></div>
    {stageOrder.map((stage, index) => {
      const Icon = icons[index];
      return <button className="flow-step" key={stage} onClick={() => onStage(stage)} aria-label={`View ${stageLabels[stage]} opportunities`} style={{ animationDelay: `${index * 90}ms` }}>
        <span className={`flow-orb orb-${index}`}><Icon size={18} /></span>
        <strong><CountUp value={counts[index]} pad={2} /></strong>
        <span>{stageLabels[stage]}</span>
      </button>;
    })}
  </div>;
}

export default function OverviewView({ leads, live, avgFit, matchedCount, readyCount, trendPeriod, currentYear, trendSeries, trendTotal, trendDelta, onPeriod, onRefresh, onAdd, onNavigatePipeline, onSortByFit, onStage, onMonth, onOpen }: {
  leads: Lead[]; live: boolean; avgFit: number; matchedCount: number; readyCount: number;
  trendPeriod: TrendPeriod; currentYear: number; trendSeries: TrendSeries; trendTotal: number; trendDelta: TrendDelta;
  onPeriod: (period: TrendPeriod) => void; onRefresh: () => void; onAdd: () => void; onNavigatePipeline: () => void; onSortByFit: () => void;
  onStage: (stage: LeadStage) => void; onMonth: (year: number, month: number) => void; onOpen: (id: string) => void;
}) {
  const hasScores = leads.some((lead) => lead.score !== null);
  return <ViewEnter>
    <PageHeading kicker="Live overview" title="Command center" subtitle="Every opportunity, from first signal to final proposal."
      actions={<>{live && <button className="btn btn-ghost" onClick={onRefresh}><RefreshCcw size={16} /> Refresh</button>}<button className="btn btn-primary" onClick={onAdd}><Plus size={18} /> Add opportunity</button></>} />
    <div className="kpi-grid">
      <Kpi index={0} icon={<Layers size={18} />} label="Opportunities" value={leads.length} hint="View pipeline" tone="sky" onClick={onNavigatePipeline} />
      <Kpi index={1} icon={<Gauge size={18} />} label="Average fit" value={Math.round(avgFit)} pad={0} suffix="%" empty={!hasScores} hint="Highest fit first" tone="teal" onClick={onSortByFit} />
      <Kpi index={2} icon={<CheckCheck size={18} />} label="Matched" value={matchedCount} hint="Awaiting decision" tone="mint" onClick={() => onStage("matched")} />
      <Kpi index={3} icon={<FileText size={18} />} label="Proposals ready" value={readyCount} hint="Open ready" tone="amber" onClick={() => onStage("proposal_ready")} />
    </div>
    <div className="overview-grid">
      <section className="panel trend-panel">
        <SectionTitle eyebrow="Momentum" title="Opportunities detected per month" action={<div className="segmented" role="group" aria-label="Chart period">
          {([{ id: "rolling", label: "12 months" }, { id: "year", label: String(currentYear) }] as { id: TrendPeriod; label: string }[]).map((option) => <button key={option.id} aria-pressed={trendPeriod === option.id} onClick={() => onPeriod(option.id)}>
            {trendPeriod === option.id && <motion.span layoutId="period-pill" className="segmented-pill" />}<span>{option.label}</span>
          </button>)}
        </div>} />
        <div className="trend-summary">
          <strong><CountUp value={trendTotal} /></strong>
          <span className={`delta delta-${trendDelta.direction}`}>{trendDelta.direction === "up" ? <TrendingUp size={14} /> : trendDelta.direction === "down" ? <TrendingDown size={14} /> : <Minus size={14} />}{trendDelta.value}</span>
          <span className="muted">{trendPeriod === "rolling" ? "in the last 12 months" : `in ${currentYear}`}</span>
          <span className="delta-note">{trendPeriod === "rolling" ? "Last 6 months vs. the 6 before" : "Last 6 months vs. a year earlier"}</span>
        </div>
        <TrendChart {...trendSeries} onMonth={onMonth} />
      </section>
      <section className="panel flow-panel">
        <SectionTitle eyebrow="Workflow" title="Your pipeline" action={<button className="text-link" onClick={onNavigatePipeline}>View all <ArrowUpRight size={15} /></button>} />
        <PipelineFlow leads={leads} onStage={onStage} />
        <div className="flow-foot"><span><span className="dot dot-green" /> {readyCount} proposal{readyCount === 1 ? "" : "s"} ready</span><span><span className="dot dot-amber" /> {matchedCount} awaiting a decision</span></div>
      </section>
    </div>
    <section className="panel table-panel">
      <SectionTitle eyebrow="Latest" title="Recent opportunities" action={<button className="text-link" onClick={onNavigatePipeline}>View pipeline <ArrowRight size={15} /></button>} />
      <LeadTable leads={leads.slice(0, 5)} onOpen={onOpen} compact />
    </section>
  </ViewEnter>;
}
