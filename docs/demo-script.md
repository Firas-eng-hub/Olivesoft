# Demo video script (about 5 minutes)

For the person recording. Every number below comes from the live system on 2026-10-20 and from the committed evidence; check the screen before saying it. Record at 1080p, dashboard in English, one take per scene.

| Time | Scene | What to show | What to say |
|---|---|---|---|
| 0:00–0:25 | Intro | The repository README and the architecture diagram (`docs/ARCHITECTURE.md`, first Mermaid diagram), then the home page (`/`) scrolling through its feature tour; click **Open workspace** (the dashboard is at `/workspace`). | "OliveBranch finds public tenders, researches the buyer, matches each requirement against our CVs, projects and tools, and prepares an editable PowerPoint and PDF proposal. All the logic runs in n8n; the dashboard only shows results and sends explicit actions." |
| 0:25–1:05 | Detection | **Opportunities** page. Point at the sources (TED, BOAMP, Find a Tender, HAICOP), then at one notice held for review (for example no deadline). | "A scan runs every day at 06:00. Four public sources. A notice that is not IT, has no deadline or has no usable requirement is held for review with its reason instead of becoming a lead. Last scan: 50 TED notices, 31 queued, 19 held." |
| 1:05–1:35 | Manual and file intake | **Add opportunity**: paste a title and requirements, then upload a tender PDF. | "A tender can also come from a form or from a PDF or Word file. A scanned PDF is refused with an explicit message rather than guessed." |
| 1:35–2:15 | Pipeline | **Pipeline** page (leads above 70%), then **Opportunities** → open a lower-scoring lead → **Review fit** → **Add to pipeline**. | "Only matches above 70% enter the pipeline automatically. The others stay in Opportunities and can be added with the button. Fit is computed from the requirement matrix, with mandatory requirements counting double." |
| 2:15–3:05 | Research and matching | Open the Austria lead (fit 80%). **Research** tab: sector, revenue range, projects, partners, then click one source. Then the requirement matrix: one supported, one partial, one unknown with its reason. | "An agent with search and page-extraction tools researches the buyer. A fact is kept only if its source was really retrieved and the quoted excerpt is verbatim. Here: public motorway operator, 3.1 billion euro revenue, five projects, five partners, nineteen citations. Each requirement is judged against our documents, with the evidence quote. When the evidence is not enough, the answer is unknown, with the reason." |
| 3:05–3:30 | Knowledge base | **Knowledge** page: the five families and their counts (20 CVs, 15 projects, 6 stacks, 8 clients, 6 tools). | "55 documents in five families. A new version replaces the old one: the old chunks disappear and the search returns the new text." |
| 3:30–4:20 | Proposal | **Accept** with a short guidance note, wait for the **Proposals** page to show ready, open the preview, then download the PPTX and the PDF. Open the PPTX in PowerPoint and click into a text box. | "Accepting starts the generation, and a second click never starts a second one. The deck follows the OliveSoft template: native, editable text. The context slide cites the buyer research. Slides that depend on missing information say 'Requires User Input' instead of inventing." |
| 4:20–4:40 | Edit | In the proposal review panel, edit a slide with one item on a four-item slide. | "If an edit cannot be drawn by the slide layout, the system refuses it with a clear message instead of saving something that fails later." |
| 4:40–5:05 | Quality | `docs/rag-evaluation.md`: the comparison table; `docs/test-report.md`. | "Retrieval finds the right document for all 35 test queries. Matching: 83% of the 24 labelled requirements judged correctly; the judge never calls an unsupported requirement supported. Four retrieval configurations were compared and the default was kept. The test report lists every suite and its result." |
| 5:05–5:20 | Close | The README. | "Everything is in the repository: the n8n workflows, the database migrations, the benchmark, the API reference and the test evidence." |

## Before recording
- Make sure the Netherlands and Austria leads are visible (both have a ready PPTX and PDF).
- Have `docs/rag-evaluation.md` and `docs/test-report.md` open in a second tab.
- Hide any browser bookmarks or passwords.

## Honest limits to say out loud if asked
- The benchmark uses three tenders and 38 queries written by the team.
- The automatic first draft above 70% has been verified on its guards only; no unaccepted lead above 70% existed on the day of recording.
- Scanned PDFs are not read (no OCR).
