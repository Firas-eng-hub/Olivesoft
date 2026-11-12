import type { Metadata } from "next";
import Landing from "@/components/landing/Landing";

// Password gated internal tool: keep the home page out of search indexes.
export const metadata: Metadata = {
  title: "OliveBranch — Find the tenders you can win",
  description: "OliveBranch reads public tender sources every morning, scores each notice against your own CVs and references, and drafts an editable proposal once your team says yes.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "OliveBranch — Find the tenders you can win",
    description: "Public tenders found, qualified against your evidence and answered with an editable proposal.",
    type: "website",
  },
};

export default function Home() {
  return <Landing />;
}
