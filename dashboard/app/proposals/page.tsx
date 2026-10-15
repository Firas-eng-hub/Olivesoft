import ProposalWorkspace from "@/components/ProposalWorkspace";
import { n8nConfig } from "@/lib/n8n-server";
export const dynamic = "force-dynamic";
export default function ProposalsPage() {
  const configured = Boolean(n8nConfig()) && ["OLIVESOFT_N8N_PROPOSAL_FOUNDATION", "OLIVESOFT_N8N_RFP_INGESTION", "OLIVESOFT_N8N_PROPOSAL_DELIVERY"].every(key => process.env[key] === "1");
  return <ProposalWorkspace configured={configured} />;
}
