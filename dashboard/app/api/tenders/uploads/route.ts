import { tenderUpload } from "@/lib/tender-upload";
export const runtime = "nodejs";
export async function POST(request: Request) { return tenderUpload(request, "initiate"); }
