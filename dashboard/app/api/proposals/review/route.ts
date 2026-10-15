import { n8nConfig } from "@/lib/n8n-server";
import { proposalWorkflowProxy } from "@/lib/proposal-workflow-proxy";
export const runtime = "nodejs";
export const maxDuration = 60;
function handle(request: Request) {
  return proposalWorkflowProxy(request, process.env.OLIVESOFT_N8N_PROPOSAL_REVIEW === "1" ? n8nConfig() : null, false, fetch, true);
}
export const GET = handle;
export const POST = handle;
