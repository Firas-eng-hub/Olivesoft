# OliveSoft

OliveSoft is an RFP intelligence project. The target workflow is tender detection → prospect research → requirement matching → evidence-backed proposal generation, with business logic in n8n.

## Dashboard demo

The interactive frontend is in [dashboard/](dashboard/README.md). Its live mode connects authenticated tender, discovery, overview, and Knowledge base routes to n8n; demo mode still uses synthetic data and sample downloads. TED and Tavily discovery results can be reviewed before manual intake, with SerpApi as a tested fallback when Tavily fails. Proposal generation runs in workspace mode behind the team password (no per-user accounts yet); see [the v2 execution plan](docs/proposal-generator/execution-plan-v2.md) for what is done and what remains. See [Truth.md](Truth.md#mvp-implementation-remaining-2026-09-28) for the MVP implementation checklist.

```bash
cd dashboard
npm install
npm run dev
```

Open `http://localhost:3000`. See [plan.md](plan.md) and [Truth.md](Truth.md) for the workflow architecture and acceptance gates.
