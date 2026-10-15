import { withProposalSession } from "@/lib/proposal-session";
import { n8nConfig } from "@/lib/n8n-server";
import { proposalProxy } from "@/lib/proposal-proxy";

export const runtime = "nodejs";

function handle(request: Request) {
  const config = process.env.OLIVESOFT_N8N_PROPOSAL_FOUNDATION === "1" ? n8nConfig() : null;
  return withProposalSession(request, authenticated => proposalProxy(authenticated, config));
}
export const GET = handle;
export const POST = handle;
