# OliveBranch dashboard

Next.js dashboard for the OliveSoft internal bid team. All views display persisted live results; no mock records, simulated jobs, local demo cache, sample downloads, or illustrative proposal covers are loaded.

## Run and deploy

Requires Node.js 20 or newer. Run `npm install` then `npm run dev` from this directory. Use `npm run typecheck` and `npm run build` to verify changes.

On Vercel, set Root Directory to `dashboard` and configure the three server-side values in [`.env.example`](.env.example). Without configuration, or if connection verification fails, the dashboard shows an unavailable screen with a retry button. The configured workspace requires the team password. It never falls back to synthetic data or old browser demo storage.

## Integration

`GET /api/overview` reads the n8n pipeline and durable jobs; detail requests load saved lead records. Opportunities come from the scheduled France, England, and Tunisia collectors. Completed matches strictly above 70% enter the pipeline automatically; explicit manual additions remain visible regardless of score. Intake, review, acceptance, retries, and downloads use protected server routes. Secrets stay on the server.

All scoring, retrieval, workflow decisions, and proposal generation remain in n8n. Proposal previews and downloads use saved generated artifacts. Test fixtures under `tests/` are isolated from the application and are never loaded by frontend routes. See [live integration evidence](../docs/live-overview.md) and [pipeline deployment](../docs/opportunity-discovery/pipeline-deployment.md).
