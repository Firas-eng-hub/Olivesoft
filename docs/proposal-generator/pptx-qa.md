# Phase 6 editable PPTX and QA

Implemented locally; acceptance remains pending. Phase 7 has not started. The existing PptxGenJS 4.0.1 dependency is suitable for native PowerPoint objects; no installed presentation skill fits this deterministic local renderer. Canva tools are available in the development catalog but were not invoked and are not runtime dependencies.

## Artifacts and reproducible checks

- [Representative synthetic RFP deck](phase6/representative-rfp.pptx): 11 slides from the unchanged Phase 4 sourced content fixture, using the Phase 5 template. Requirement IDs, full source references and unknown bidder responses are retained in speaker notes and the [specification](phase6/representative-rfp.spec.json).
- [All-family deck](phase6/all-families.pptx): 15 slides, including editable architecture/process connectors and tables. Synthetic references are explicitly labeled. No real client reference or approved logo is implied.
- [Representative QA report](phase6/representative-rfp.qa.json) and [all-family QA report](phase6/all-families.qa.json): exact artifact SHA-256/size, template ID/version, source-bearing specification sidecars, per-slide warnings, repair history and check limitations.

Run from the repository root:

```bash
node n8n/scripts/export_presentation_renderer.js
node renderer/scripts/generate-design-fixtures.js docs/proposal-generator/phase6
npm test --prefix renderer
python3 renderer/scripts/validate-pptx.py docs/proposal-generator/phase6/all-families.pptx docs/proposal-generator/phase6/representative-rfp.pptx
node --test --test-isolation=none n8n/tests/presentation_design.test.js
```

PPTX packaging includes timestamps, so regenerated binary hashes can differ. Reports must be regenerated with their artifacts. Generated runtime contract/template bytes are reproducible; template registry loading verifies the Phase 5 hash before export.

## Formatting and bounded repair

`renderer/design.js` accepts `PresentationDesignInput`, resolves it with the unchanged Phase 5 contract and exact pinned template, and creates native text, rectangles, connectors, tables and sourced bar charts. Decorative dots remain editable shapes. Source references, requirement IDs and supplied speaker notes are exported as slide notes. The legacy proposal/PDF path remains supported.

The independently deployable renderer contains a generated local `design-runtime.cjs`; it does not depend on sibling repository files at runtime. Business content, sources, brand separation and template decisions remain in the n8n contract. The renderer performs deterministic formatting only.

Preflight uses the existing DejaVu Sans regular/bold font files and fontkit to measure word wrapping and check glyph coverage. DejaVu Sans is an explicit template fallback. It is selected consistently instead of assuming Arial/Aptos are installed. Font files are not embedded into the PPTX. The reports record the requested and actual fonts. Recipient substitution can still change layout.

The formatting repair budget is two passes per element: select the fallback and insert measured line breaks; then enlarge an overflowing text frame vertically into available space, bounded by neighboring text, logo slots, containing cards and slide margins. Text and font sizes remain unchanged. Tables receive measured cell checks; unsupported long tokens, missing glyphs, unavailable logo bytes and unresolved overflow return `failed` with no downloadable file. No content is invented, dropped, summarized or silently shrunk. This is a bounded **preflight** repair, not render-driven repair.

Archive checks verify CRC, expected slide count/order, internal relationship targets, required title/body text (including linked chart labels) and native shape bounds. The independent Python check parses every XML/rels file, resolves internal relationships, checks shape bounds and compares text with the saved specification. It does not prove that PowerPoint opens the file. Existing Phase 5 tests exercise mixed-role logo rejection, sizing, aspect ratio and variant rules; actual approved logo placement is unverified. The renderer fails explicitly for selected logo assets until an approved asset-byte adapter exists.

## Internal workflow and response

Inactive credential-free `21_presentation_render.json` takes the shared envelope with `operation: "render_pptx"` and `input: {design_input: PresentationDesignInput}`. It calls the existing authenticated renderer URL and returns one explicit result in the unchanged envelope. Bind the existing `OliveSoft Proposal Renderer` Header Auth credential on its HTTP node after review; deploy the renderer change before invoking this draft. Import/publication and a hosted execution were not performed.

The existing renderer service selects the new path only when `design_input` is present. Its result contains `status`, proposal ID, template ID/version, slide count, `qa_report` and zero or one base64 PPTX file with digest/size. A QA failure is an explicit result with `status: "failed"` and `files: []`; transport/input/archive failures still reject through the existing handler. `structural-only` must never be treated as visually approved or submission ready. The legacy independently composed PDF is deliberately not returned as a preview of this PPTX.

Local sidecars save template/source/QA metadata beside each artifact. This phase does not upload files, register these sidecars in hosted private Storage or change foundation job states. A future caller must persist both QA and source-bearing specification with its artifact, enforce existing ownership boundaries and withhold visual acceptance while rendering/review is pending. No new dashboard endpoints/components, automatic trigger, Canva integration or email action is added.

## Acceptance limitations and handoff

No PowerPoint, LibreOffice/soffice or other PPTX renderer is installed. `pdftoppm` and `pdftotext` are available but cannot render PPTX. Docker access is denied. Consequently there are no slide previews, contact sheet, full-resolution inspection, rendered-text comparison, secondary-renderer parity or visual rubric scores. The reports explicitly record these as unavailable/not performed. No claim of visual perfection, confirmed opening in PowerPoint, or passed rendered hard gates is made.

The palette/template remain provisional and no approved logos are used. Local structural checks pass for both sample decks. Font substitution and measured overflow have tests; clipping on a recipient platform, visual hierarchy, chart labeling and real logo placement still require rendered review. No auto-generated score substitutes for that review.

Before acceptance: approve tokens/assets or retain the provisional fallback; open both artifacts in PowerPoint/LibreOffice, render every slide, save previews and contact sheets, compare extracted rendered text to the sidecars, inspect full-size slides and record per-slide diagnostics/rubric scores. Repair content/layout issues upstream and cap render/regenerate attempts at two before surfacing unresolved failures. Use a secondary renderer when available. Hosted credential/deployment/storage verification remains open. Phase 7 requires separate authorization.
