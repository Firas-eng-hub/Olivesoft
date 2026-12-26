import { Reveal } from "./Reveal";

/* Product demo. preload="none" keeps the 18 MB file off the network until someone presses play. */
export default function DemoVideo() {
  return <section className="lp-section" id="demo" aria-labelledby="demo-title">
    <Reveal className="lp-section-head">
      <span className="caption-3 lp-eyebrow">Demo</span>
      <h2 id="demo-title" className="heading-3">See one tender become a proposal</h2>
    </Reveal>
    <Reveal>
      <figure className="lp-demo">
        <video className="lp-demo-video" controls playsInline preload="none" width={1920} height={1080} poster="/demo/olivebranch-demo-poster.jpg" aria-label="OliveBranch demo, from signing in to an editable proposal">
          <source src="/demo/olivebranch-demo.mp4" type="video/mp4" />
          <a href="/demo/olivebranch-demo.mp4">Download the demo video</a>
        </video>
        <figcaption className="caption-2 lp-muted">Recorded before the product was renamed, so the video says OliveSoft.</figcaption>
      </figure>
    </Reveal>
  </section>;
}
