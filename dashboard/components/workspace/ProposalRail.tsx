import type { Lead, MatchStatus } from "@/lib/types";

const order: MatchStatus[] = ["supported", "partial", "unknown", "unsupported"];
const words: Record<MatchStatus, string> = { supported: "supported", partial: "partly supported", unknown: "not assessed", unsupported: "no evidence" };

/** How well the requirements are backed by evidence: one bar, counts, and the requirements to check before sending. */
export function EvidenceSummary({ lead, compact = false }: { lead: Lead; compact?: boolean }) {
  const total = lead.requirements.length;
  if (!total) return <section className="pp-card"><h3>Evidence</h3><p className="pp-note">No requirements have been assessed yet.</p></section>;
  const groups = order.map((status) => ({ status, rows: lead.requirements.filter((item) => item.status === status) }));
  const backed = groups[0].rows.length + groups[1].rows.length;
  const flagged = lead.requirements.filter((item) => item.status === "unknown" || item.status === "unsupported");
  return <section className="pp-card" aria-label="Evidence check">
    <h3>Evidence behind the requirements</h3>
    <p className="pp-figure"><strong>{backed} of {total}</strong> requirements have supporting evidence</p>
    <div className="pp-bar" role="img" aria-label={groups.map((group) => `${group.rows.length} ${words[group.status]}`).join(", ")}>
      {groups.map((group) => group.rows.length > 0 && <span key={group.status} data-status={group.status} style={{ flexGrow: group.rows.length }} />)}
    </div>
    <ul className="pp-legend">{groups.map((group) => <li key={group.status} data-status={group.status}><strong>{group.rows.length}</strong> {words[group.status]}</li>)}</ul>
    {!compact && flagged.length > 0 && <>
      <h4>Check before sending</h4>
      <ul className="pp-flags">{flagged.map((item) => <li key={item.id}>{item.label}{item.mandatory && <small>Mandatory</small>}</li>)}</ul>
    </>}
    {!compact && <p className="pp-note">{lead.evidence.length} linked source{lead.evidence.length === 1 ? "" : "s"}</p>}
  </section>;
}

/** The assessed requirements, used where there is no generated proposal yet: this is what the decision rests on. */
export function RequirementsTable({ lead }: { lead: Lead }) {
  if (!lead.requirements.length) return <div className="pp-card"><h3>Requirements</h3><p className="pp-note">No requirements have been assessed for this opportunity yet.</p></div>;
  return <div className="pp-card pp-table">
    <table>
      <caption>Requirements and the evidence we hold for each</caption>
      <thead><tr><th scope="col">Requirement</th><th scope="col">Status</th><th scope="col" className="num">Sources</th></tr></thead>
      <tbody>{lead.requirements.map((item) => <tr key={item.id}>
        <th scope="row">{item.label}<small>{item.mandatory ? "Mandatory" : "Optional"}{item.note ? ` · ${item.note}` : ""}</small></th>
        <td><span className="pp-status" data-status={item.status}>{words[item.status]}</span></td>
        <td className="num">{item.evidenceIds.length || "–"}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
