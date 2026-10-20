import type { DashboardData, Evidence, Job, Lead, LeadProposal, LeadStage, ProfileAssessment, RequirementMatch } from "./types";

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
      return { id: string(artifact.id), kind: kind as "pdf" | "pptx", name: `${organization}_Proposal.${kind}`, demo: false };
    }).filter((artifact) => artifact.id && (artifact.kind === "pdf" || artifact.kind === "pptx")),
    proposal: proposal(row.proposal),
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
      operation: operation === "proposal" || operation === "retry" ? operation : "intake",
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
