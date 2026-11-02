import { ChevronRight, Search } from "lucide-react";
import type { Lead } from "@/lib/types";
import { Avatar, Empty, StatusPill, shortDate } from "./shared";

export default function LeadTable({ leads, onOpen, compact = false }: { leads: Lead[]; onOpen: (id: string) => void; compact?: boolean }) {
  if (!leads.length) return <Empty icon={<Search size={22} />} title="No opportunities found" text="Try a different search or filter." />;
  return <div className="table-scroll"><table className="leads-table">
    <thead><tr><th>Opportunity</th><th>Status</th><th>Fit</th><th>Deadline</th>{!compact && <th>Priority</th>}<th aria-label="Open" /></tr></thead>
    <tbody>{leads.map((lead, index) => <tr key={lead.id} onClick={() => onOpen(lead.id)} style={{ animationDelay: `${Math.min(index, 14) * 40}ms` }} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(lead.id); } }}>
      <td><div className="lead-cell"><Avatar name={lead.organization} index={index} /><div><strong>{lead.title}</strong><small>{lead.organization}</small></div></div></td>
      <td><StatusPill stage={lead.stage} /></td>
      <td>{lead.score === null ? <span className="muted">—</span> : <div className="score-cell"><strong>{lead.score}%</strong><span className="score-track"><span style={{ width: `${lead.score}%` }} /></span></div>}</td>
      <td><span className="date-cell">{shortDate(lead.deadline)}</span></td>
      {!compact && <td><span className={`priority priority-${lead.priority.toLowerCase()}`}><span />{lead.priority}</span></td>}
      <td><ChevronRight size={16} className="row-chevron" /></td>
    </tr>)}</tbody>
  </table></div>;
}
