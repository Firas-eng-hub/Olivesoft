# Phase 5 corporate design specification

Implemented locally on 2026-10-15; awaiting review. This implements [plan.md Phase 5 and Appendix A](../../plan.md) only. No PPTX/PDF, preview, renderer invocation, deployment, artifact upload or job state transition occurs. `design_spec_ready` describes a returned specification, not a persisted proposal status or a generated artifact.

The template is OliveSoft-inspired and **provisional**. The confirmed bidder identity does not approve the palette, font choices, usage rules or assets. The [Phase 3 source registry](olivesoft-source-registry.json) records a genuine retrieved logo, with reuse approval unavailable; that asset remains inactive. No logo is redrawn or substituted. The sample cover consequently omits logos and records why.

## Inspected capabilities and reuse

Inspected the installed skill catalog and local skill locations, available tool metadata, [Phase 0 capability report](architecture.md), [Phase 4 pipeline](content-pipeline.md), `n8n/contracts/proposals.ts`, the sourced outline fixture, existing dashboard components/styles/symbol, demo fixture script, and renderer source/dependencies. Installed raster-image, video and native cloud Slides skills do not supply a suitable local structured-design workflow; no presentation-design skill was applied. Available Canva tools were not called. Google Slides and website/raster generation would add unnecessary external work to this phase. The existing PptxGenJS 4.0.1 formatter remains the future deterministic rendering boundary; its hardcoded colors and small type are not adopted here. Existing dashboard symbols are not evidence of approved corporate logo reuse.

Reuse `SlideContent`, `CompanyProfile`, `SourceReference` and the shared n8n envelope. Keep design logic in an import-free n8n contract. Preserve the legacy renderer, dashboard, content workflow and generation triggers. There are no new npm dependencies, migrations or production endpoints.

## Persistent versioned templates

The authoritative template store is the repository: [registry.json](../../n8n/templates/registry.json) pins `olivesoft-corporate@1.0.0` to [the JSON template](../../n8n/templates/olivesoft/1.0.0.json) and its SHA-256. The development loader checks the registry, exact ID/version, safe path and byte hash. There is no `latest` alias or untrusted file path. Versioned files are authored configuration, not per-proposal content.

Published versions must be retained unchanged: copy to a new semantic version, edit tokens/layouts, add the new hash/registry entry, validate, review, and regenerate the sub-workflow with that explicit version. Git review enforces this append-only convention; the hash detects mismatched files, not a malicious simultaneous registry edit. There is no runtime template editor, database template table or automatic migration to new versions. The exporter currently pins 1.0.0; selecting another reviewed version requires updating that pin explicitly.

The template contains:

- Appendix A's eight proposed color tokens, clearly marked unofficial; light/dark surface pairs pass normal-text contrast >=4.5:1. Bright mint is decorative/data color, never essential text on paper. Tables use white header text on royal navy.
- Arial for headings/body, configured Aptos and DejaVu Sans fallbacks; no font files are added. Titles 34 pt, cover 48 pt, divider 42 pt, body 20 pt, tables 18 pt, captions 14 pt. One primary family by default, at most two primary families. Font availability/substitution is untested until Phase 6.
- 13.333 × 7.5-inch widescreen, 0.65-inch margins, spacing/padding/grid tokens, explicit inch frames and normalized layout slots. Header, footer, annotation and separate logo slots are inspectable. Body text is left-aligned and sentence-case title review is flagged.
- Flat surfaces, restrained hero-only data-flow motif in a separate region, no heavy shadows or bright patterns behind paragraphs. Native-editable element intent for text, shapes, connectors, tables and charts.
- Standard body limit 65 words and five main items; explicitly warned structured/dense layouts allow up to 150 words. Six process steps are intentional and flagged. Capacity violations require splitting/simplifying; nothing is silently omitted, truncated or shrunk. Geometry and one-line minimum frame/row heights are checked, but text wrapping needs a renderer.

Changes to margins, frame sizes and slot geometry must remain coherent and pass validation together. Editing a spacing token does not automatically redesign all explicit layout slots. The format is configurable as a versioned contract; this implementation deliberately accepts only the default 16:9 format. An authorized alternative tender format needs a separately tested layout version.

## Separation and branding precedence

1. Select the exact base template ID/version.
2. Optionally apply a **bidder** override for known color keys and heading/body font names. Overrides carry bidder profile ID and provisional status and are saved in the specification. Contrast and typeface rules are revalidated. This is explicit caller configuration, not inferred from website CSS or profile facts.
3. The client profile supplies separate identity and optional approved logo placement. It cannot overwrite the bidder's palette, fonts or identity. No profile brand claims are automatically promoted to design approval.
4. Bind proposal content to layout slots unchanged. Sources, requirement IDs, evidence, notes, response status and structured data stay in each specification's `content` snapshot. Nothing in design establishes qualification, compliance, factual truth or permission independently.

All actual logo uses require a verified identity, matching role/profile, a verified registry asset, explicit reuse approval, rights text, role-bound source, approved light/dark variants, checksum and matching intrinsic dimensions. Phase 3 assets lack these approvals and cannot be activated automatically. The selected variant must be `on-light` or `on-dark` as appropriate. Fit is contain-only, with preserved aspect ratio, 0.10-inch clear space and minimum dimensions of 0.70 × 0.18 inch. Undersized/extreme-aspect logos fail. Cropping, recoloring and stretching are forbidden. These are proposed layout rules, not verified OliveSoft brand-manual rules. Logo approval metadata is a trusted caller/registry input, not an authorization endpoint; only a future authenticated owner action may supply it. Tests use synthetic metadata and no real logo bytes.

## Contracts and deterministic layout resolution

[presentation-design.ts](../../n8n/contracts/presentation-design.ts) defines `CorporateTemplate`, `BrandOverride`, `SlideStructure`, `LogoChoice`, `PresentationDesignInput`, `SlideSpecification` and `PresentationSpecification`. [presentation-design.js](../../n8n/contracts/presentation-design.js) validates and resolves them without npm imports or I/O. The Phase 1 `PresentationDesign` interface remains its original coarse metadata handoff; the new complete output is `PresentationSpecification`.

The input separates `template`, `proposal`, `profiles`, `bidderBrand`, `logos`, `slides` and `sources`. Body positions are zero-based. Structured data references existing body indices rather than generating new business content:

```json
{
  "id": "architecture-example",
  "purpose": "architecture",
  "title": "Validate integration boundaries before implementation",
  "body": ["Source boundary — illustrative", "Data layer — illustrative"],
  "sourceIds": ["fixture-design-source"],
  "requirementIds": [],
  "speakerNotes": "Synthetic design example only.",
  "structure": {
    "type": "diagram",
    "conceptual": true,
    "edges": [{"from": 0, "to": 1}]
  }
}
```

This becomes `architecture-v1`, with native shape/text specifications for both body items, an orthogonal connector between their ports, and a visible conceptual caption. Every slide returns explicit geometry, resolved colors/fonts, body bindings, logo placements or omissions, diagnostics and the unchanged content snapshot. `visualQA`, text overflow and font fallback explicitly say they were not rendered/inspected. No quality score is invented.

| Semantic family | Composition and data contract | Demonstration slide |
| --- | --- | --- |
| Cover | Navy hero, large headline, subtitle/tender metadata, isolated motif | `design-1` |
| Executive | Thesis above three outcome cards; exactly four body items | `design-2` |
| Client context | Before-state and impact regions, one or two items | `design-3` |
| Solution | Two to four modular pillars | `design-4` |
| Architecture | Up to six native nodes; explicit edges; conceptual or source-backed literal status | `design-5` |
| Methodology | Three to six steps and explicit connectors | `design-6` |
| Timeline | Two to five phase rows; every phase estimated, committed or undated | `design-7` |
| Deliverables | Four columns: scope, owner, phase, acceptance; complete rows | `design-8` |
| Benefits / KPIs | Qualitative cards by default; optional sourced native bar-chart contract | `design-9` |
| Risk | Four columns: risk, supplied assessment, mitigation, owner | `design-10` |
| Governance | Role cards without fabricated people or photos | `design-11` |
| Reference | Source and explicit reuse permission required; synthetic example only | `design-12` |
| Divider | Navy hero variant, section headline, restrained motif | `design-13` |
| Closing | Primary next action plus supporting steps; no unapproved contact supplied | `design-14` |
| Appendix / compliance | Three-column table or bounded prose; pending response retained | `design-15` |

Tables are complete row-major body arrays: `structure: {"type":"table"}`. Appendix prose stays prose unless an explicit table structure is supplied. Timeline status labels distinguish estimates from commitments; committed items require sources. Dates are supplied content, never calculated by this resolver. Risk scores, people, benefits and references are never invented. Conceptual diagrams receive a visible label; literal diagrams require a source. Charts accept only finite nonnegative supplied bar values with source IDs and explicit units; unknown metrics stay qualitative. Citation membership checks do not verify that a numeric value matches a source: that remains the content/evidence reviewer's responsibility. Final closing/contact content likewise must already be approved in the upstream content handoff.

Phase 4 purposes `summary`, `response`, `approach`, `next`, and `context` are supported. Four-item summaries use executive; smaller summaries/general approaches use context or appendix prose according to capacity. Responses use appendix prose; next steps use closing. A generic approach becomes a process diagram only with explicit diagram structure. Unknown purposes and unsupported structures fail rather than silently disappear. Repeated layouts, excessive dark slides, dense material and title issues produce review warnings. Hard contract errors throw stable codes such as `ESSENTIAL_CONTRAST`, `CONTENT_DENSITY_SPLIT_REQUIRED`, `UNAPPROVED_OR_MIXED_LOGO` and `INVALID_DESIGN_SOURCE`.

## Samples and workflow

Review [all-families.input.json](../../n8n/tests/fixtures/design/all-families.input.json) and [all-families.spec.json](../../n8n/tests/fixtures/design/all-families.spec.json) for all 15 families, including all seven specifically required samples: cover, executive, architecture, timeline, table, risk and closing. The bidder is OliveSoft; the buyer, tender content and permission-granted reference text are explicitly synthetic. No client evidence, qualifications, logo rights, staff or measurements are claimed.

[separate-brand.input.json](../../n8n/tests/fixtures/design/separate-brand.input.json) and [separate-brand.spec.json](../../n8n/tests/fixtures/design/separate-brand.spec.json) demonstrate a second synthetic proposal with separate client/bidder IDs, content, a provisional bidder palette/font override, French table headings and the same base version. These are structured JSON examples, not slide images or decks. The optional chart path is exercised by a synthetic numeric contract test; the demonstration uses qualitative KPIs to avoid fictional business numbers.

[20_presentation_design.json](../../n8n/workflows/20_presentation_design.json) is an inactive two-node Execute Workflow Trigger → Code sub-workflow. Its code embeds the pinned template and import-free resolver. It requires one shared envelope with `operation: "resolve_design"` and returns one explicit `result`, preserving input, job/lead identity and upstream warnings. No credentials, webhook, network call, scheduler, model, persistence call or renderer node exists. Invalid contracts stop the node; a future authorized caller must surface that failure rather than mark rendering complete. The workflow has not been imported or run on hosted n8n and is not wired into workflow 19 or the legacy generator. Only trusted owner-authenticated callers may eventually supply private profile/content snapshots; this internal sub-workflow is not an access-control boundary.

## Verification and review limits

```bash
node n8n/scripts/generate_design_samples.js
node n8n/scripts/export_presentation_design.js
node --test --test-isolation=none n8n/tests/presentation_design.test.js
./dashboard/node_modules/.bin/tsc --noEmit --skipLibCheck --target ES2022 n8n/contracts/proposals.ts n8n/contracts/presentation-design.ts
git diff --check
```

Nine focused tests pass: version/hash resolution; all-family sample equality and preserved content; independent two-proposal brands; contrasts/type minima/geometry; approved synthetic logo variants/sizing and role/rights/checksum denials; rejected dense/invalid structures; sourced chart data; unchanged Phase 4 outline with requirement references; and execution of the actual exported Code node/shared envelope plus byte-identical regeneration. The combined Phase 1–5 and dashboard proxy suite passes 39/39. Existing opportunity scan assertions and isolated TypeScript contract compilation pass. The first regeneration test used a subprocess forbidden by the local runner (`EPERM`); it now loads the development exporter directly and compares bytes. Initial seed geometry also exposed a footer outside the bottom margin, which was corrected before the passing checks.

No dashboard file or SQL was edited; no dashboard build or database test is necessary for this pure contract/configuration phase. Existing renderer tests were deliberately not invoked because they generate PPTX/PDF. No actual font substitution, text wrapping/clipping, slide rendering, human visual review, chart appearance or genuine logo-placement image check is claimed. Phase 6 must implement and enforce Appendix A's rendered hard failures, per-slide warnings, contact sheet/full-size review, text comparison, bounded repair and reviewer rubric, with renderer availability recorded. Persist the selected template version, resolved tokens, sources and diagnostics alongside any future artifact. No implementation of those Phase 6 steps has begun.

Review the provisional palette/type/grid, all layouts, logo omission/rules and sample specs; resolve approved assets or explicitly retain omission. Acceptance checkboxes remain open until user/peer review. Stop here for Phase 5 approval and separate authorization before Phase 6.
