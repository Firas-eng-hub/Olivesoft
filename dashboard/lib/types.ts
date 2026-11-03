export type LeadStage = "detected" | "researched" | "matched" | "proposal_ready" | "failed";
export type MatchStatus = "supported" | "partial" | "unsupported" | "unknown";
export type JobState = "queued" | "running" | "completed" | "failed";
export type ProfileAssessment = "matches_profile" | "review_required" | "low_fit" | "insufficient_evidence";

export interface Evidence {
  id: string;
  title: string;
  source: string;
  url?: string;
  excerpt: string;
  retrievedAt: string;
  assetRef?: string;
}

export interface RequirementMatch {
  id: string;
  label: string;
  mandatory: boolean;
  status: MatchStatus;
  evidenceIds: string[];
  note: string;
}

export interface Artifact {
  id: string;
  kind: "pptx" | "pdf";
  name: string;
}

export interface Job {
  id: string;
  leadId: string;
  operation: "intake" | "proposal" | "retry" | "research" | "draft";
  state: JobState;
  stage: string;
  progress: number;
  createdAt: string;
  error?: string;
}

/** Automatic proposal generated after acceptance (n8n 24 → 17 → 22, migration 017). */
export interface LeadProposal {
  id: string | null;
  state: "queued" | "running" | "ready" | "failed";
  stage: string;
  error: string | null;
  language: "fr" | "en" | null;
  pptxId: string | null;
  pdfId: string | null;
  updatedAt: string | null;
  /** [Fields] a ready tender deck still needs (delivery QA), with the slide and the information expected. */
  fieldsToComplete?: FieldToComplete[];
}

export interface FieldToComplete {
  slide: number | null;
  field: string;
  expected: string;
}

/** One verbatim excerpt from a page a research tool returned (workflow 02). */
export interface ProspectCitation {
  url: string;
  title: string;
  claim: string;
  excerpt: string;
  field: string | null;
  retrievedAt: string | null;
}

/** Sourced revenue or annual budget range; null when no source published it. */
export interface ProspectRevenue {
  min: number;
  max: number;
  currency: string;
  year: number;
  basis: "revenue" | "annual_budget" | "operating_budget";
  sourceUrl: string;
}

export interface ProspectFact {
  name: string;
  detail: string | null;
  year: number | null;
  sourceUrls: string[];
}

export interface ProspectNeed {
  need: string;
  source: "tender" | "public";
  sourceUrls: string[];
}

/** Latest prospect research of a lead, limited to claims backed by a stored citation. */
export interface ProspectResearch {
  organisation: string | null;
  sector: string | null;
  revenue: ProspectRevenue | null;
  projects: ProspectFact[];
  partners: ProspectFact[];
  needs: ProspectNeed[];
  citations: ProspectCitation[];
  partial: boolean;
  warnings: string[];
  retrievedAt: string | null;
  toolCalls: number | null;
}

export interface Lead {
  id: string;
  title: string;
  organization: string;
  sector: string;
  location: string;
  summary: string;
  stage: LeadStage;
  score: number | null;
  pipelineIncluded?: boolean;
  relevanceScore?: number | null;
  assessment?: ProfileAssessment;
  mandatoryGaps?: number;
  sourceUrl?: string;
  acceptedAt?: string | null;
  acceptanceComments?: string;
  acceptancePriorities?: string;
  acceptanceExclusions?: string;
  coverage: number | null;
  deadline: string | null;
  detectedAt: string;
  tags: string[];
  requirements: RequirementMatch[];
  evidence: Evidence[];
  artifacts: Artifact[];
  proposal?: LeadProposal | null;
  /** Automatic first draft (fit above 70%, no click; workflow 07 -> 24, migration 027). */
  draft?: LeadProposal | null;
  prospect?: ProspectResearch | null;
  priority: "High" | "Medium" | "Low";
  source: string;
}

export interface DashboardData {
  leads: Lead[];
  jobs: Job[];
}
