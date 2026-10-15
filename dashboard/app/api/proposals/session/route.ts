import { proposalAuthConfig, proposalSessionEndpoint } from "@/lib/proposal-session";
export const runtime = "nodejs";
export const maxDuration = 30;
function handle(request: Request) { return proposalSessionEndpoint(request, proposalAuthConfig()); }
export const GET = handle;
export const POST = handle;
export const DELETE = handle;
