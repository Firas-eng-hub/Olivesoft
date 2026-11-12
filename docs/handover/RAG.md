# RAG: knowledge ingestion, retrieval and matching

RAG here means: store the company's own documents (CVs, project references, stacks, client portfolios, tools) as vectors, find the passages most relevant to each tender requirement, and have an LLM judge whether those passages prove the company can meet it. Every "supported" or "partial" judgment must quote the passage verbatim.

## Pipeline at a glance

```mermaid
flowchart LR
  U[Upload in Knowledge view] --> A["/api/knowledge/upload<br/>(4 MiB, PDF/DOCX/TXT, magic bytes)"]
  A --> W12[12 knowledge_upload]
  W12 --> S[(Storage olivesoft-knowledge)]
  W12 --> K[(knowledge_documents<br/>new version, state pending)]
  W12 --> W03[03 knowledge_ingestion]
  W03 --> X[Extract text]
  X --> C[Chunk 1500 / 200]
  C --> E[Gemini gemini-embedding-2<br/>768-d]
  E --> Q[(Qdrant olivesoft_knowledge<br/>cosine)]
  Q --> DEL[Delete older versions]
  DEL --> K2[state = indexed]
  T[Tender requirement] --> W04[04 rag_search<br/>top 5, dedup by document]
  Q --> W04
  W04 --> W05[05 DeepSeek judgment<br/>quote verified]
  W05 --> J[(requirement_judgments)]
  J --> F[opportunity_profiles.fit_score]
```

## Ingestion (`12` then `03`)

| Step | Detail | Where |
| --- | --- | --- |
| Accept | Session check; ≤4 MiB; extension and MIME must match; `%PDF-` or `PK` magic bytes; DOCX zip-bomb bounds; ASCII-safe file name | `dashboard/app/api/knowledge/upload/route.ts` |
| Store | Original saved in private bucket `olivesoft-knowledge`; new row in `knowledge_documents` (`doc_id`, `version`, `content_hash`, `asset_type`) | `12_knowledge_upload` |
| Types | UI `cv`, `expertise`, `project`, `client`, `tool`. `expertise` is stored as `stack` | `route.ts`, 03 `TYPE` map |
| Extract | PDF: n8n "Extract from File". TXT: same. DOCX: unzip, then read `word/document.xml` (size-capped) | 03 "Route Supabase file" and the nodes after it |
| Empty or scanned | Throws `No extractable text or invalid category`. **The document stays in its pending state** (R-M1). No OCR | 03 "Chunks + IDs" |
| Chunk | Parses Markdown: `#` title, `##` sections, keyword sections (compétences, certifications, stack). One section per chunk; sections under 400 chars are merged; sections over 1,500 chars are split by line with a 200-char overlap. Each chunk gets a header `[Type] Title — subtitle \| Sections: …` | 03 "Chunks + IDs", config `chunk_size=1500`, `chunk_overlap=200` |
| Point ID | Deterministic 53-bit hash of `doc_id\|version\|path\|chunk_index`, so re-running the same version overwrites rather than duplicates | same node |
| Embed | `gemini-embedding-2`, 768 dimensions; text `title: <header> \| text: <chunk>`; retry on fail | 03 "Gemini embeddings" |
| Store vectors | Qdrant collection `olivesoft_knowledge`, cosine distance. Payload: `document_id`, `asset_type`, `title`, `version`, `chunk_index`, `sections`, `header`, `keywords`, `keywords_norm`, `source='supabase_storage'`, `source_bucket`, `source_path`, `embedding_model`, `synthetic`, `text`. Payload indexes on `asset_type`, `document_id`, `version`, `keywords_norm`, `source` | 03 Qdrant nodes |
| Re-index | Upsert the new version, **then** delete older versions of the same `document_id`, so search never sees an empty gap. The delete is not scoped by `asset_type` (R-M3) | 03 "Qdrant : supprimer anciennes versions" |
| Finish | `UPDATE knowledge_documents SET state='indexed'` only if this is still the latest version | 03 "Mark document indexed" |

**Language:** the corpus is French and English. Gemini embeddings are multilingual, and the benchmark has paired FR/EN queries. Arabic is not evaluated.

**If the embedding provider fails:** the node retries. If it still fails, the execution fails, `10_error_handler` records it, and the document stays un-indexed. The upload itself has already succeeded. Re-upload, or re-run 03, once the provider is back.

## Retrieval (`04_rag_search`)

- **Input:** `{query (4–1000 chars), top_k 5 or 10, asset_type?, strategy dense|balanced|hybrid}`.
- **Process:** embed the query with Gemini, query Qdrant filtered on `source = supabase_storage` (and `asset_type` if given), over-fetch, keep the best chunk per document, and return up to `top_k` documents with excerpts.
- **Production default:** `dense`, top 5. `balanced` and `hybrid` exist for evaluation only. No similarity threshold is applied: a similarity score is not evidence.

## Matching (`05_requirement_matching`)

1. Read the lead's `extracted.requirements` (1–50) and number them `R-01…R-NN`.
2. Run one `04` search per requirement (top 5, all types). A failed search gives that requirement no documents (judged `unknown`), and the job continues.
3. Call "DeepSeek judgment" (60 s timeout, 2 tries) with the prompt in `n8n/scripts/part1_workflows.js` (`JUDGE_PROMPT`). It says documents are untrusted evidence, to judge capability only, and to return `{status, selected_document_ids, quote, note}`. The quote must be an exact excerpt of 20–300 characters from a selected document. It must never infer availability, certifications or outcomes.
4. **Assemble:** every requirement gets a row. A missing or invalid answer, a document ID not in the input, or a quote not found in the document (compared ignoring case and spacing) becomes `unknown`.
5. Save with `persist_requirement_matrix()`. The database CHECK requires supported or partial rows to reference evidence.

The LLM therefore **cannot invent support**. It can only point at text that retrieval returned, and the code checks the quote. It can still be too generous, for example marking an adjacent skill as "partial".

## Fit score (SQL view `opportunity_profiles`)

```text
weight  = 2 if mandatory else 1
support = 1 (supported) | 0.5 (partial) | 0 (unsupported, unknown)
fit     = round(100 × Σ weight×support / Σ weight)
```

- NULL ("insufficient evidence") unless every requirement has a judgment and at least one is not `unknown`.
- `mandatory_gaps` counts mandatory requirements judged unknown or unsupported. Any gap means "review required", whatever the score.
- A lead enters the pipeline automatically only if fit is **> 70**. The label `matches_profile` uses **≥ 70** (R-L1).
- The fit measures **evidence coverage**. It is not a chance of winning.

## Evaluation (what was measured)

Source: `docs/rag-evaluation.md`, `docs/benchmarks/*-2026-10-20.json`, `fixtures/corpus/`.

| Item | Value |
| --- | --- |
| Corpus | 55 synthetic documents: 20 CVs, 15 projects, 6 stacks, 8 client portfolios, 6 tools (66 Qdrant points) |
| Retrieval set | 38 labelled queries: 35 with a known right document, 3 deliberate "no match" |
| Retrieval, dense top 5 | hit@1 1.00 · hit@5 1.00 · MRR 1.00 · recall@5 0.831 · nDCG@5 0.857 |
| Matching set | 3 labelled tenders, 24 requirements |
| Matching, default | accuracy 83.3% · macro-F1 0.786 · unknown rate 4.2% |
| Ablation | `balanced` reached 91.7% on the same 24, but did not meet the agreed promotion rule, so `dense` stays the default |
| Version case | Re-index evidence (`docs/benchmarks/reindex-*.txt`) shows the old version's points removed after the new version was indexed |

**What this does and does not show.** The early "10/10 hit@5 on 10 queries" figure in older docs is superseded. Even the current 38/24 sets are small, were written by the same team that wrote the documents, and use Markdown-structured text that suits the chunker. They show that the pipeline works correctly. They do **not** show the accuracy the client will see on real CVs.

### Recommended stronger evaluation (before go-live)

1. Take 5–10 real past tenders the client has answered, and 30–50 of their real CVs and project sheets (with consent and data protection approval).
2. Have two bid managers label each requirement independently (supported, partial, unsupported or unknown, plus the proving document). Measure their agreement.
3. Measure retrieval (recall@5, nDCG@5) and judgment (per-class precision and recall, especially false "supported").
4. Put the result in `rag_evaluation_runs` and repeat it after every model, chunking or prompt change.
5. Track the "partial for an adjacent skill" error explicitly; it is the known weak spot.

## Operating notes

- **Changing the embedding model or dimension** requires a new Qdrant collection and a full re-index. Never mix models in one collection.
- **Deleting a person's CV (erasure):** there is no UI for it. Delete the Qdrant points (`document_id` filter), the Storage objects (all versions) and the `knowledge_documents` rows. Write it down as a procedure (S-H3).
- **Back up Qdrant** with collection snapshots. Re-indexing from Storage is the fallback, but it costs Gemini calls.
