import { n8nConfig } from "@/lib/n8n-server";
import { proposalWorkflowProxy } from "@/lib/proposal-workflow-proxy";
export const runtime = "nodejs";
export const maxDuration = 60;
export function GET(request: Request) {
  return proposalWorkflowProxy(request, process.env.OLIVESOFT_N8N_PROPOSAL_DELIVERY === "1" ? n8nConfig() : null, true);
}
