import type { DashboardData, Evidence, Job, Lead, LeadProposal, LeadStage, ProfileAssessment, ProspectCitation, ProspectFact, ProspectNeed, ProspectResearch, ProspectRevenue, RequirementMatch } from "./types";

type RecordValue = Record<string, unknown>;

function object(value: unknown): RecordValue {
  if (typeof value === "string") {
    try { return object(JSON.parse(value)); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
}

function array(value: unknown): unknown[] {
  if (typeof value === "string") {
    try { return array(JSON.parse(value)); } catch { return []; }
  }
  return Array.isArray(value) ? value : [];
}

function string(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function score(value: unknown): number | null {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n > 0 && n <= 1 ? n * 100 : n)));
}

function percentage(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
}

function stage(value: unknown): LeadStage {
  return ["detected", "researched", "matched", "proposal_ready", "failed"].includes(String(value)) ? value as LeadStage : "detected";
}

function uuid(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

function proposal(value: unknown): LeadProposal | null {
  const row = object(value);
  if (!Object.keys(row).length) return null;
  const state = String(row.state);
  const language = String(row.language);
  return {
    id: uuid(row.proposal_id),
    state: (["queued", "running", "ready", "failed"].includes(state) ? state : "queued") as LeadProposal["state"],
    stage: string(row.stage, "seeding"),
    error: string(row.error) || null,
    language: language === "fr" || language === "en" ? language : null,
    pptxId: uuid(row.pptx_artifact_id),
    pdfId: uuid(row.pdf_artifact_id),
    updatedAt: date(row.updated_at),
    fieldsToComplete: (Array.isArray(row.fields_to_complete) ? row.fields_to_complete : []).slice(0, 200).map(object)
      .filter((f) => typeof f.field === "string" && f.field.length <= 120)
      .map((f) => ({ slide: Number.isInteger(f.slide) ? (f.slide as number) : null, field: String(f.field), expected: string(f.expected).slice(0, 300) })),
  };
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try { return new URL(value).protocol === "https:" ? value : null; } catch { return null; }
}

/**
 * Latest prospect row (workflow 08 lead detail). Only claims backed by a stored https citation with a verbatim
 * excerpt are exposed; anything else is dropped, so the panel never shows an uncited fact.
 */
export function mapProspect(value: unknown): ProspectResearch | null {
  const row = object(value);
  if (!Object.keys(row).length) return null;
  const citations: ProspectCitation[] = [];
  for (const item of array(row.evidence)) {
    const c = object(item), url = httpsUrl(c.url), excerpt = string(c.excerpt), claim = string(c.claim);
    if (!url || excerpt.length < 20 || claim.length < 4) continue;
    if (citations.some((x) => x.url === url && x.excerpt === excerpt)) continue;
    citations.push({ url, title: string(c.title, new URL(url).hostname).slice(0, 200), claim: claim.slice(0, 300), excerpt: excerpt.slice(0, 500),
      field: string(c.field) || null, retrievedAt: date(c.retrieved_at) });
  }
  const cited = new Set(citations.map((c) => c.url));
  const fieldCited = (field: string) => citations.some((c) => c.field === field || c.field === null);
  const urls = (v: unknown) => array(v).map((u) => httpsUrl(u)).filter((u): u is string => Boolean(u && cited.has(u)));
  const facts = (list: unknown, detailKey: string): ProspectFact[] => array(list).flatMap((item) => {
    const f = object(item), name = string(f.name), sourceUrls = urls(f.source_urls);
    if (!name || !sourceUrls.length) return [];
    const year = Number(f.year);
    return [{ name: name.slice(0, 160), detail: string(f[detailKey]) || null, year: Number.isInteger(year) && year > 1900 && year < 2200 ? year : null, sourceUrls }];
  }).slice(0, 5);
  const needs: ProspectNeed[] = array(row.needs).flatMap((item): ProspectNeed[] => {
    if (typeof item === "string") return item.trim() ? [{ need: item.trim().slice(0, 300), source: "tender", sourceUrls: [] }] : [];
    const n = object(item), need = string(n.need ?? n.label ?? n.text);
    if (!need) return [];
    if (string(n.source) === "public") { const sourceUrls = urls(n.source_urls); return sourceUrls.length ? [{ need: need.slice(0, 300), source: "public", sourceUrls }] : []; }
    return [{ need: need.slice(0, 300), source: "tender", sourceUrls: [] }];
  }).slice(0, 12);
  const r = object(row.revenue_range);
  const min = Number(r.min), max = Number(r.max), year = Number(r.year), sourceUrl = httpsUrl(r.source_url);
  const revenue: ProspectRevenue | null = Number.isFinite(min) && Number.isFinite(max) && min > 0 && min <= max && Number.isInteger(year)
    && /^[A-Z]{3}$/.test(String(r.currency)) && ["revenue", "annual_budget", "operating_budget"].includes(String(r.basis)) && sourceUrl && cited.has(sourceUrl)
    ? { min, max, currency: String(r.currency), year, basis: r.basis as ProspectRevenue["basis"], sourceUrl } : null;
  const research = object(row.research), toolCalls = Number(research.tool_calls);
  return {
    organisation: string(row.org_name) || null,
    sector: string(row.sector) && fieldCited("sector") ? string(row.sector).slice(0, 120) : null,
    revenue,
    projects: facts(row.projects, "description"),
    partners: facts(row.partners, "role"),
    needs,
    citations,
    partial: row.partial !== false,
    warnings: array(row.warnings).filter((w): w is string => typeof w === "string" && w.trim().length > 0).map((w) => w.slice(0, 240)).slice(0, 20),
    retrievedAt: date(row.retrieved_at ?? row.created_at),
    toolCalls: Number.isInteger(toolCalls) && toolCalls >= 0 ? toolCalls : null,
  };
}

function date(value: unknown): string | null {
  if (!value) return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function mapLead(value: unknown): Lead {
  const row = object(value);
  const extracted = object(row.extracted);
  const raw = object(row.raw_payload);
  const source = string(row.source, "Unknown source");
  const requirements: RequirementMatch[] = array(extracted.requirements).map((item, index) => {
    const req = object(item);
    return {
      id: string(req.id, `R-${String(index + 1).padStart(2, "0")}`),
      label: typeof item === "string" ? item : string(req.label ?? req.text ?? req.description, "Requirement"),
      // Mandatory only when the extraction says so; matching judgments below carry the stored flag.
      mandatory: typeof item === "object" && item !== null && req.mandatory === true,
      status: "unknown",
      evidenceIds: [],
      note: "Review the matched source documents for support.",
    };
  });
  const judgments = new Map(array(row.judgments).map((item) => {
    const judgment = object(item);
    return [string(judgment.requirement_id), judgment] as const;
  }));
  const evidence: Evidence[] = array(row.matches).map((item, index) => {
    const match = object(item);
    const payload = object(match.evidence ?? match.payload);
    const assetRef = string(match.asset_ref ?? match.document_id ?? payload.document_id);
    return {
      id: String(match.id ?? `match-${index}`),
      title: string(match.title ?? payload.title, assetRef || "Matched document"),
      source: string(payload.asset_type ?? match.asset_type, "Internal knowledge"),
      excerpt: string(payload.text, "Source excerpt unavailable; review before using this claim.").slice(0, 500),
      retrievedAt: date(row.updated_at) ?? new Date(0).toISOString(),
      assetRef: assetRef || undefined,
    };
  });
  for (const [index, item] of array(row.research_evidence).entries()) {
    const citation = object(item);
    const url = string(citation.url);
    if (!url || !string(citation.excerpt)) continue;
    try { if (new URL(url).protocol !== "https:") continue; } catch { continue; }
    evidence.push({
      id: `research-${index}`,
      title: string(citation.title, "Public source"),
      source: "Public research",
      url,
      excerpt: string(citation.excerpt).slice(0, 500),
      retrievedAt: date(citation.retrieved_at) ?? new Date(0).toISOString(),
    });
  }
  const organization = string(extracted.organization ?? extracted.buyer ?? extracted.client ?? raw.organization, "Organization pending");
  for (const requirement of requirements) {
    const judgment = judgments.get(requirement.id);
    if (!judgment) continue;
    const value = String(judgment.status);
    if (["supported", "partial", "unsupported", "unknown"].includes(value)) requirement.status = value as RequirementMatch["status"];
    if (typeof judgment.mandatory === "boolean") requirement.mandatory = judgment.mandatory;
    requirement.evidenceIds = array(judgment.evidence_match_ids).map(String);
    requirement.note = string(judgment.note, requirement.note);
  }
  const coverage = requirements.length && judgments.size === requirements.length
    ? Math.round(100 * requirements.reduce((sum, requirement) => sum + (requirement.status === "supported" ? 1 : requirement.status === "partial" ? 0.5 : 0), 0) / requirements.length)
    : null;
  const tags = array(extracted.tags).filter((item): item is string => typeof item === "string").slice(0, 8);
  const status = stage(row.status);
  return {
    id: String(row.id ?? ""),
    title: string(row.title, "Untitled opportunity"),
    organization,
    sector: string(row.sector ?? extracted.sector, "Unclassified"),
    location: string(extracted.location, "Location pending"),
    summary: string(extracted.summary ?? raw.summary, "Opportunity details are being processed."),
    stage: status,
    score: percentage(row.fit_score),
    pipelineIncluded: row.pipeline_included === true,
    relevanceScore: score(row.relevance_score),
    assessment: (["matches_profile", "review_required", "low_fit", "insufficient_evidence"].includes(String(row.assessment))
      ? String(row.assessment) : "insufficient_evidence") as ProfileAssessment,
    mandatoryGaps: Number(row.mandatory_gaps ?? 0),
    sourceUrl: string(raw.source_url ?? extracted.source_url),
    acceptedAt: date(row.accepted_at),
    acceptanceComments: string(row.acceptance_comments),
    acceptancePriorities: string(row.acceptance_priorities),
    acceptanceExclusions: string(row.acceptance_exclusions),
    coverage,
    deadline: date(row.deadline),
    detectedAt: date(row.created_at) ?? new Date(0).toISOString(),
    tags,
    requirements,
    evidence,
    artifacts: array(row.artifacts).map((value) => {
      const artifact = object(value);
      const kind = string(artifact.kind);
      return { id: string(artifact.id), kind: kind as "pdf" | "pptx", name: `${organization}_Proposal.${kind}` };
    }).filter((artifact) => artifact.id && (artifact.kind === "pdf" || artifact.kind === "pptx")),
    proposal: proposal(row.proposal),
    draft: proposal(row.draft),
    prospect: mapProspect(row.prospect),
    priority: "Medium",
    source,
  };
}

export function mapJobsResponse(value: unknown): Job[] {
  const result = object(value);
  if (!Array.isArray(result.items)) throw new Error("Unexpected n8n jobs response.");
  return result.items.map((value) => {
    const row = object(value);
    const state = String(row.state);
    const operation = String(row.operation);
    const error = object(row.error);
    return {
      id: string(row.id),
      leadId: string(row.lead_id),
      operation: ["proposal", "retry", "research", "draft"].includes(operation) ? operation : "intake",
      state: state === "completed" || state === "succeeded" ? "completed" : state === "failed" ? "failed" : state === "running" ? "running" : "queued",
      stage: string(row.stage, "Queued"),
      progress: state === "completed" || state === "succeeded" ? 100 : 0,
      createdAt: date(row.created_at) ?? new Date(0).toISOString(),
      error: string(error.message ?? error.detail ?? (typeof row.error === "string" ? row.error : undefined)) || undefined,
    } as Job;
  }).filter((job) => job.id);
}

export function mapLeadsResponse(value: unknown, jobs: Job[] = []): DashboardData {
  const result = object(value);
  if (!Array.isArray(result.items)) throw new Error("Unexpected n8n leads response.");
  return { leads: result.items.map(mapLead).filter((lead) => lead.id), jobs };
}
