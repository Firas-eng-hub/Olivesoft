"use client";

import { Activity, Check, ChevronRight, CircleAlert, Clock3, Loader2, RefreshCcw } from "lucide-react";
import type { Job, Lead } from "@/lib/types";
import { jobStateLabels, operationLabels } from "@/lib/copy";
import { ViewEnter } from "@/components/motion";
import { PageHeading, SectionTitle, shortDate } from "./shared";

export default function ActivityView({ jobs, leads, live, onRefresh, onOpen }: { jobs: Job[]; leads: Lead[]; live: boolean; onRefresh: () => void; onOpen: (leadId: string) => void }) {
  const running = jobs.filter((job) => job.state === "running" || job.state === "queued").length;
  const failed = jobs.filter((job) => job.state === "failed").length;
  return <ViewEnter>
    <PageHeading kicker="Workflow monitor" title="Activity" subtitle="Follow every intake, retry and proposal through its latest stage."
      actions={<button className="btn btn-ghost" onClick={onRefresh}><RefreshCcw size={16} /> Refresh activity</button>} />
    <div className="activity-layout">
      <section className="panel activity-panel">
        <SectionTitle eyebrow="Recent events" title="Job activity" action={<span className="count-badge">{jobs.length} jobs</span>} />
        <div className="timeline">
          {jobs.length === 0 && <div className="inline-empty"><Clock3 size={18} /> No durable jobs have been recorded yet.</div>}
          {jobs.map((job, index) => {
            const lead = leads.find((item) => item.id === job.leadId);
            return <button key={job.id} className={`timeline-row job-${job.state}`} onClick={() => onOpen(job.leadId)} disabled={!lead && !live} title={lead || live ? undefined : "Original opportunity no longer exists"} style={{ animationDelay: `${Math.min(index, 14) * 40}ms` }}>
              <span className="timeline-icon">{job.state === "completed" ? <Check size={16} /> : job.state === "failed" ? <CircleAlert size={16} /> : job.state === "running" ? <Loader2 size={16} className="spin" /> : <Clock3 size={16} />}</span>
              <span className="timeline-copy">
                <strong>{operationLabels[job.operation] ?? job.operation}<span className={`pill job-pill job-pill-${job.state}`}>{jobStateLabels[job.state]}</span></strong>
                <small>{lead?.organization ?? job.leadId} · {job.stage}</small>
                {job.state === "running" && <span className="job-progress"><span style={{ width: `${job.progress}%` }} /></span>}
                {job.error && <em>{job.error}</em>}
              </span>
              <span className="timeline-time">{shortDate(job.createdAt)} <ChevronRight size={15} /></span>
            </button>;
          })}
        </div>
      </section>
      <aside className="panel health-card">
        <span className="health-orb"><Activity size={22} /></span>
        <span className="eyebrow">System snapshot</span>
        <h3>Connected to n8n.</h3>
        <p>Leads, jobs, proposals and files are read live from n8n.</p>
        <dl className="health-stats">
          <div><dt>In progress</dt><dd>{running}</dd></div>
          <div><dt>Needs attention</dt><dd className={failed ? "warn" : ""}>{failed}</dd></div>
        </dl>
        <div className="health-status"><span className="live-dot" /> Live reads active</div>
      </aside>
    </div>
  </ViewEnter>;
}
