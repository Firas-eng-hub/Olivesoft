import Link from "next/link";
import OliveMark from "@/components/brand/OliveMark";

export default function NotFound() {
  return <div className="lp">
    <main className="lp-404">
      <div>
        <OliveMark size={56} />
        <span className="caption-3 lp-eyebrow">Error 404</span>
        <h1 className="heading-3">This page does not exist.</h1>
        <p className="body-3 lp-muted">The link may be outdated. Head back to the home page or open the workspace.</p>
        <div className="lp-hero-actions">
          <Link href="/" className="lp-btn lp-btn-primary button-md">Back to home</Link>
          <Link href="/workspace" className="lp-link body-5">Open the workspace</Link>
        </div>
      </div>
    </main>
  </div>;
}
