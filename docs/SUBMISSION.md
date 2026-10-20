# Phase 2 submission index

| Requirement | Where it is |
|---|---|
| GitHub repository link | https://github.com/Firas-eng-hub/Olivesoft (n8n workflows in `n8n/workflows/`, RAG ingestion and search in workflows 03 and 04, database migrations in `db/migrations/`, dashboard in `dashboard/`, renderer in `renderer/`). OliveSoft's mentors (Khalil Masmoudi, Bilel Djemel) must be added as collaborators by the repository owner in GitHub: Settings → Collaborators. |
| RAG benchmark | [docs/rag-evaluation.md](rag-evaluation.md): retrieval metrics, the four-configuration comparison, requirement-matching result and the decisions taken. Raw results: [docs/benchmarks/](benchmarks/). Generators and scorers: `n8n/scripts/rag_benchmark.js`, `n8n/scripts/match_benchmark.js`, `n8n/contracts/match-metrics.js`. Labelled data: `fixtures/corpus/labels/`. |
| Evaluation report | [docs/rag-evaluation.md](rag-evaluation.md) (retrieval and matching), [docs/test-evidence/2026-10-20/research-backfill.md](test-evidence/2026-10-20/research-backfill.md) (prospect research fill rates) and [docs/test-evidence/2026-10-20/live-rollout.md](test-evidence/2026-10-20/live-rollout.md) (what runs live). |
| Test suite execution results | [docs/test-report.md](test-report.md) (suites, commands, counts, known limits) and the raw logs in [docs/test-evidence/2026-10-20/](test-evidence/2026-10-20/). |
| Integration and API workflow documentation | [docs/api-reference.md](api-reference.md) (every webhook, dashboard route, request/response, error codes) and [docs/ARCHITECTURE.md](ARCHITECTURE.md) (component and data-pipeline diagrams, workflow table, strategies, security model). |
| Phase 1 deliverables kept for reference | Architecture diagram and data pipeline: [docs/ARCHITECTURE.md](ARCHITECTURE.md). Demo script: [docs/demo-script.md](demo-script.md). |

Headline numbers (2026-10-20, final index of 55 documents): retrieval hit@1 1.00, hit@5 1.00, MRR 1.00, recall@5 0.83, nDCG@5 0.86 on 35 labelled and 3 no-match queries; requirement matching accuracy 83.3% and macro-F1 0.79 on 24 labelled requirements; prospect research on 20 leads: sector 95%, cited fact 95%, revenue range 35%, no uncited claim. These come from small, team-written fixtures; see the limits in each document.
