import { withProposalSession } from "@/lib/proposal-session";
import { n8nConfig } from "@/lib/n8n-server";
import { rfpProxy } from "@/lib/rfp-proxy";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request) {
  const config = process.env.OLIVESOFT_N8N_RFP_INGESTION === "1" ? n8nConfig() : null;
  return withProposalSession(request, authenticated => rfpProxy(authenticated, config));
}
