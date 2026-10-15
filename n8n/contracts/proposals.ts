/** Versioned handoffs. Phase 5 design contracts are in presentation-design.ts. */
export interface SourceReference {
  id: string; url: string | null; documentId: string | null;
  page: number | null; section: string | null; excerpt: string; retrievedAt: string;
  lineStart?: number; lineEnd?: number;
}
export interface ProposalRequest {
  schemaVersion: 1; title: string; clientName: string; bidderName: string;
  language: "en" | "fr"; desiredSlideCount: number; templateVersion: string;
  instructions: string; rfpArtifactId: string | null;
}
export interface CompanyProfile {
  id: string; role: "client" | "bidder"; name: string; domain: string | null;
  identityVerified: boolean; facts: Array<{ claim: string; sourceIds: string[] }>;
  assets: Array<{ id: string; kind: "logo" | "font" | "guideline"; sourceId: string; rights: string | null; verified: boolean;
    url?: string; status?: "candidate" | "manual-review-required"; provenance?: string;
    bytesBase64?: string | null; contentSha256?: string;
    approvedForUse?: boolean; approvedVariants?: Array<"on-light"|"on-dark">; width?: number; height?: number }>;
  unknowns: string[];
  identityMethod?: "unconfirmed" | "user-confirmed-domain-and-name-excerpt";
  sources?: Array<SourceReference & { role: "client" | "bidder"; authority: string; verification: string; trust: string }>;
  brand?: Array<{ kind: "color" | "font" | "guideline"; value: string; quote: string; url: string; sourceIds: string[]; verified: boolean; verification: string }>;
  fallback?: { mode: "neutral"; logo: null; colors: []; fonts: []; note: string };
  method?: "reviewed-official-excerpts-v1"; researchedAt?: string; warnings?: string[];
}
export interface CompanyResearchRequest {
  proposalId: string; role: "client" | "bidder"; expectedName: string;
  officialUrl: string | null; identityConfirmed: boolean; pages: string[];
  facts: Array<{ url: string; quote: string }>;
  brand: Array<{ url: string; quote: string; kind: "color" | "font" | "guideline"; value: string }>;
  manualLogo: { url: string; pageUrl: string; rights: string; bytesBase64: string } | null;
}
export interface Requirement {
  id: string; text: string; mandatory: boolean | null; sourceIds: string[];
  category: "technical" | "commercial" | "administrative" | "other";
}
export interface RFPAnalysis {
  schemaVersion: 1; sourceArtifactId: string; requirements: Requirement[];
  objectives: string[]; evaluationCriteria: string[]; deliverables: string[];
  deadline: string | null; budget: number | null; sources: SourceReference[]; unknowns: string[];
  method: "conservative-sections-v1";
  dates: string[]; constraints: string[];
  facts: Array<{ kind: "objectives" | "evaluationCriteria" | "dates" | "deliverables" | "constraints"; text: string; sourceIds: string[] }>;
  warnings: string[]; unclassifiedSourceIds: string[]; quarantinedSourceIds: string[];
  responseMapping: RequirementResponseBaseline[];
}
export interface RequirementResponseBaseline {
  requirementId: string; sourceIds: string[]; status: "Requires User Input";
  response: null; slideIds: []; note: string;
}
export interface RFPIngestion {
  artifactId: string; status: "ingesting" | "failed" | "analyzed"; filename: string;
  sha256: string; analysis: RFPAnalysis | null; error: string | null; attempts: number; updatedAt: string;
}
export interface ProposalStrategy {
  schemaVersion: 1; thesis: string; approach: string[]; requirementIds: string[];
  evidenceIds: string[]; assumptions: string[]; unknowns: string[];
  selection?: StrategySelection;
}
export interface SlideContent {
  id: string; purpose: string; title: string; body: string[];
  requirementIds: string[]; sourceIds: string[]; speakerNotes: string | null;
}
export interface PresentationDesign {
  id: string; version: string; format: "16:9" | "4:3"; provisionalBrand: boolean;
  colors: Record<string, string>; fonts: Record<string, string>;
  layouts: Array<{ id: string; family: string; tokens: Record<string, string | number> }>;
  bidderProfileId: string; clientProfileId: string;
}
export interface ComplianceResult {
  requirementId: string; slideIds: string[]; sourceIds: string[];
  status: "Covered" | "Partially Covered" | "Missing" | "Requires User Input"; note: string;
}
export interface GeneratedArtifact {
  id: string; proposalId: string; revision: number; kind: "pptx" | "pdf" | "preview" | "validation" | "rfp";
  bucket: "olivesoft-proposal-private"; path: string; mimeType: string;
  sizeBytes: number; sha256: string; verifiedAt: string | null; templateVersion: string | null;
}
export type ProposalStatus = "draft" | "queued" | "running" | "failed" | "foundation_ready";
export interface WorkflowState {
  jobId: string; state: "queued" | "running" | "completed" | "failed";
  stage: "foundation_pending" | "foundation_running" | "foundation_ready" | "failed";
  attempts: number; checkpoint: Record<string, unknown>; error: { code: string; message: string } | null;
  createdAt: string; updatedAt: string;
}
export interface Proposal {
  id: string; ownerId: string; revision: 1; request: ProposalRequest;
  status: ProposalStatus; createdAt: string; updatedAt: string;
  jobs: WorkflowState[]; artifacts: GeneratedArtifact[];
  rfpIngestion?: RFPIngestion | null;
}
export interface WorkflowEnvelope<I, R> {
  schema_version: 1; job_id: string | null; lead_id: string | null;
  operation: string; input: I; result: R; warnings: string[];
}
export type ProposalOperation = "create" | "get" | "list" | "queue" | "retry";
export interface ProposalCommand { operation: ProposalOperation; input: Record<string, unknown> }

/** Phase 4 agents author an extractive outline using closed evidence references. */
export interface StrategySelection {
  objectiveIds: string[]; actionIds: string[]; requirementIds: string[];
}
export interface WriterSelection {
  slides: Array<{ titleKey: "summary" | "context" | "response" | "approach" | "next"; itemIds: string[] }>;
}
export interface ProposalContent extends SlideContent {
  evidence: Array<{ bodyIndex: number; itemId: string; kind: string; sourceIds: string[]; fullText: string }>;
  responseStatus: "Requires User Input" | null;
}
export interface StructuredProposalContent {
  schemaVersion: 1; method: "bounded-evidence-writing-v1"; strategy: ProposalStrategy;
  slides: ProposalContent[]; sources: SourceReference[]; warnings: string[];
  requirementRepresentation: Array<{ requirementId: string; mandatory: boolean | null; slideIds: string[]; responseStatus: "Requires User Input" }>;
  checks: { mandatoryRepresented: true; allRequirementsRepresented: true; sourceReferencesValid: true; bodyWordLimit: 65; visualQA: "not-performed" };
}
export interface ContentWorkflowState {
  leaseExpiresAt: string | null; leaseExpired: boolean; retryAllowed: boolean;
  jobId: string; proposalId: string; state: "running" | "failed" | "content_ready";
  stage: "strategy" | "writing" | "checking" | "failed" | "content_ready";
  attempts: number; checkpoint: { strategy?: ProposalStrategy; writing?: StructuredProposalContent };
  result: StructuredProposalContent | null; error: string | null;
  trace: Array<{ stage: string; at: string; attempt?: number; failedStage?: string }>;
  updatedAt: string;
}
export interface ContentCommand {
  operation: "run" | "retry" | "get"; proposalId: string; idempotencyKey?: string;
}
