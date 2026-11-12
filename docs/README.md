# OliveBranch documentation

Start with the [complete system and feature guide](current-system.md). It describes the application after pulling latest main (`9b1ea2e`) on **2026-11-04**, checks what the current app actually calls, and separates publication metadata from recorded live success and unfinished work.

## Current implementation

| Read | Purpose |
| --- | --- |
| [Complete system and feature guide](current-system.md) | Every user-facing area, feature usage, architecture, processing, setup, evidence, limitations and troubleshooting |
| [Architecture](ARCHITECTURE.md) | Components, pipeline diagrams, workflow responsibilities and historical IDs |
| [API reference](api-reference.md) | All 25 dashboard route files / 32 HTTP operations and 31 workflow webhook nodes |
| [Frontend guide](frontend.md) | Routes, components, styling, interaction, accessibility and extension conventions |
| [Integration overview](live-overview.md) | Server-side settings, endpoint bindings and dated production history |
| [Knowledge integration](supabase-knowledge.md) | Storage, ingestion, embedding and indexing contracts/history |
| [November 4 workflow observations](test-evidence/2026-11-04-documentation/workflow-observations.json) | Read-only visible n8n inventory and selected published-graph metadata; no executions |

## Discovery, research and evidence

| Read | Purpose |
| --- | --- |
| [Opportunities and country adapters](opportunities.md) | Scheduled source rules, bounds and rollout history |
| [Pipeline deployment](opportunity-discovery/pipeline-deployment.md) | Membership, manual addition and deployment observations |
| [Mock cleanup](opportunity-discovery/mock-cleanup.md) | Removing prior synthetic data from normal product views |
| [Part 1 review](part1-review.md), [pipeline rollout](pipeline-rollout.md) | Earlier pipeline repair and durable-job contracts |
| [RAG evaluation](rag-evaluation.md) | Retrieval, matching, ablations and reindexing proof; dated synthetic labels |

## Proposal subsystem

These files retain their original phase boundaries. Initial statements such as “not deployed,” individual Supabase authentication, template 1.0.0, or GLM-only generation can be superseded. Use the current guide's [generation](current-system.md#8-drafts-acceptance-and-generation), [studio](current-system.md#9-proposal-studio-and-review), [templates](current-system.md#10-templates-rendering-and-incomplete-fields), and [Canva](current-system.md#11-canva-editing) sections to interpret present use.

| Read | Purpose |
| --- | --- |
| [Subsystem architecture](proposal-generator/architecture.md), [execution plan](proposal-generator/execution-plan-v2.md) | Original capability decisions and phased plan |
| [Foundation](proposal-generator/foundation.md) | Proposal records, command keys and lease contracts |
| [RFP ingestion](proposal-generator/rfp-ingestion.md) | Source analysis, artifacts and conservative extraction |
| [Company research](proposal-generator/company-research.md) | Confirmed client/bidder identity, page excerpts and brand separation |
| [Content pipeline](proposal-generator/content-pipeline.md) | Original strategy/writing contracts and persistence |
| [Writing quality](proposal-generator/writing-quality.md) | Later authoring diagnostics, bounded revisions and recorded quality failures/fixes |
| [Design system](proposal-generator/design-system.md) | Layout families, tokens, source/brand rules and versioned specifications |
| [PPTX QA](proposal-generator/pptx-qa.md) | Editable output, archive/preflight checks and native visual-review limits |
| [Application UI](proposal-generator/application-ui.md) | Original studio/delivery contract and deployment history |
| [Email, compliance and revisions](proposal-generator/email-compliance-revisions.md) | Review matrix, draft-only email and selected-slide revision semantics |
| [Canva](proposal-generator/canva.md) | External editor round trip, edit detection, revision storage and open acceptance scenarios |
| [Live baseline](proposal-generator/live-baseline.md) | Dated deployed-system observations |
| [Renderer setup](../renderer/README.md) | Separate JavaScript formatting service and server credential binding |
| [Light-mode plan](plan-light-mode.md) | Theme implementation and verification scope |

## Verification, operations and project records

| Read | Purpose |
| --- | --- |
| [Current evidence summary](current-system.md#16-testing-and-evidence) | Dated results and commands; avoids combining different tested trees |
| [Original test report](test-report.md) | Detailed October 20 methodology; its old regeneration failure is superseded locally |
| [November 2 CI prerequisite evidence](test-evidence/2026-11-02-ci-prerequisites/verification.json) | Latest reviewed-in-this-pass complete eleven-suite database record; not a fresh run |
| [Recovery and rollout](remediation/recovery-and-rollout.md) | Prepared access/upload/security work, recovery limitations and release gates |
| [Demo script](demo-script.md), [submission map](SUBMISSION.md) | Evaluator walkthrough and required artifacts |
| [Project README](../README.md), [dashboard README](../dashboard/README.md) | Short setup and entry points |
| [Plan](../plan.md) | Target architecture and acceptance criteria |
| [Truth](../Truth.md) | Progress ledger, unchecked review gates and dated session log |

Current documentation does not assert a fresh authenticated hosted UI check, a new production database inventory, a completed automatic first draft, native PowerPoint visual acceptance, or release sign-off. The guide identifies the observed upload-publication gap and newer-template graph drift explicitly.
