export const runtime = "nodejs";

/** Retired: accepting an opportunity now starts its proposal in n8n (15 -> 24); see /api/leads/[id]/proposal. */
export async function POST() {
  return Response.json({ code: "MOVED_TO_ACCEPT", error: "Proposal generation starts automatically when the opportunity is accepted." }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
