"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, MotionConfig, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import {
  ArrowRightIcon, BooksIcon, BuildingsIcon, CheckCircleIcon, FileTextIcon, MagnifyingGlassIcon,
  PlusIcon, PresentationChartIcon, QuotesIcon, ShieldCheckIcon, TargetIcon, XIcon,
} from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand/OliveMark";

const ease = [0.22, 1, 0.36, 1] as const;

/* ------------------------------------------------------------------ */
/* Reveal: rise 32px and fade in once, on the base curve.             */
/* ------------------------------------------------------------------ */
function Reveal({ children, className, delay = 0, as = "div" }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "section" | "li" }) {
  const Tag = as === "section" ? motion.section : as === "li" ? motion.li : motion.div;
  return <Tag className={className} initial={{ opacity: 0, y: 32 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.7, delay, ease }}>{children}</Tag>;
}

/* ------------------------------------------------------------------ */
/* Navigation                                                         */
/* ------------------------------------------------------------------ */
const navLinks = [{ href: "#how", label: "How it works" }, { href: "#benefits", label: "Benefits" }, { href: "#faq", label: "FAQ" }];

function Nav() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [open]);
  return <>
    <motion.nav className="lp-nav" aria-label="Main" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
      <Link href="/" className="lp-nav-brand" aria-current="page" aria-label="OliveSoft home"><Wordmark size={24} tagline={false} /></Link>
      <div className="lp-nav-links">{navLinks.map((link) => <a key={link.href} href={link.href} className="title-4">{link.label}</a>)}</div>
      <Link href="/workspace" className="lp-btn lp-btn-primary button-sm lp-nav-cta">Open the workspace</Link>
      <button className={`lp-burger${open ? " open" : ""}`} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="lp-menu" onClick={() => setOpen((value) => !value)}><span /><span /></button>
    </motion.nav>
    <div id="lp-menu" className={`lp-menu${open ? " open" : ""}`} aria-hidden={!open}>
      <ul>
        {[...navLinks, { href: "/workspace", label: "Open the workspace" }, { href: "/proposals", label: "Proposal studio" }].map((link, index) => <li key={link.href} style={{ transitionDelay: open ? `${Math.min(index * 60, 400)}ms` : "0ms" }}>
          <a href={link.href} className="heading-5" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)}>{link.label}</a>
        </li>)}
      </ul>
    </div>
  </>;
}

/* ------------------------------------------------------------------ */
/* Hero mark: the logo's own dots fly in from scattered signals and   */
/* drift apart again as the hero scrolls away.                        */
/* ------------------------------------------------------------------ */
const dots: [number, number, number][] = [
  [26, 4, 2.1], [19, 7, 2], [13, 11, 1.8], [9, 16, 1.7], [22, 12, 2.2], [16, 16, 2], [10, 22, 2], [5, 27, 1.5],
  [25, 20, 2.3], [18, 23, 2.2], [12, 28, 2.1], [6, 33, 1.7], [26, 28, 2.3], [19, 31, 2.2], [13, 36, 2.1], [8, 41, 1.7],
  [25, 36, 2.2], [19, 40, 2], [13, 45, 1.9], [20, 48, 1.7], [25, 45, 2], [26, 52, 1.8],
];
const leaf = "M31 3c8 2 14 8 16 17 4 16-4 29-17 35V42c7-4 11-10 12-17-4 5-8 7-12 8v-8c6-2 10-8 10-15-3 4-6 7-10 8V4l1-1Z";
const SCALE = 6;
const stops: [number, [number, number, number]][] = [[0, [81, 233, 184]], [0.55, [18, 217, 200]], [1, [19, 166, 218]]];
function logoColor(x: number, y: number) {
  // Project onto the logo's gradient axis (6,8) → (44,52), then interpolate its three stops.
  const dx = 38, dy = 44;
  const t = Math.min(1, Math.max(0, ((x - 6) * dx + (y - 8) * dy) / (dx * dx + dy * dy)));
  const i = t <= stops[1][0] ? 0 : 1;
  const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
  const k = (t - t0) / (t1 - t0);
  return `rgb(${c0.map((value, j) => Math.round(value + (c1[j] - value) * k)).join(",")})`;
}
const scatter = dots.map((_, index) => {
  const angle = index * 2.39996; // golden angle keeps the cloud even
  const radius = 170 + ((index * 53) % 130);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.8 };
});

function Dot({ index, progress, still }: { index: number; progress: MotionValue<number>; still: boolean }) {
  const [cx, cy, r] = dots[index];
  const out = scatter[index];
  const driftX = useTransform(progress, [0, 1], [0, still ? 0 : out.x * 0.9]);
  const driftY = useTransform(progress, [0, 1], [0, still ? 0 : out.y * 0.9]);
  const size = r * 2 * SCALE;
  return <motion.span className="mark-dot-wrap" style={{ left: cx * SCALE - size / 2, top: cy * SCALE - size / 2, width: size, height: size, x: driftX, y: driftY }}>
    <motion.span className="mark-dot" style={{ background: logoColor(cx, cy) }}
      initial={{ opacity: 0, x: out.x, y: out.y, scale: 0.35 }} animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      transition={{ duration: 1.3, delay: 0.25 + index * 0.035, ease }} />
  </motion.span>;
}

const chips = [
  { label: "New notice", detail: "TED", className: "chip-a", icon: <MagnifyingGlassIcon size={14} weight="bold" /> },
  { label: "Fit 82%", detail: "Matched", className: "chip-b", icon: <TargetIcon size={14} weight="bold" /> },
  { label: "Proposal ready", detail: "PPTX · PDF", className: "chip-c", icon: <FileTextIcon size={14} weight="bold" /> },
];

function HeroMark({ progress }: { progress: MotionValue<number> }) {
  const reduce = useReducedMotion() ?? false;
  const leafOpacity = useTransform(progress, [0, 0.6], [1, reduce ? 1 : 0]);
  const ringRotate = useTransform(progress, [0, 1], [0, reduce ? 0 : 40]);
  return <div className="mark" aria-hidden="true">
    <motion.span className="mark-ring ring-1" style={{ rotate: ringRotate }} />
    <span className="mark-ring ring-2" />
    <div className="mark-stage" style={{ width: 52 * SCALE, height: 58 * SCALE }}>
      {dots.map((_, index) => <Dot key={index} index={index} progress={progress} still={reduce} />)}
      <motion.svg className="mark-leaf" viewBox="0 0 52 58" style={{ opacity: leafOpacity }}>
        <defs><linearGradient id="lp-leaf" x1="6" y1="8" x2="44" y2="52" gradientUnits="userSpaceOnUse"><stop stopColor="#51E9B8" /><stop offset=".55" stopColor="#12D9C8" /><stop offset="1" stopColor="#13A6DA" /></linearGradient></defs>
        <motion.path d={leaf} fill="url(#lp-leaf)" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.9, delay: 1.25, ease }} />
      </motion.svg>
    </div>
    {chips.map((chip, index) => <motion.span key={chip.label} className={`mark-chip-pos ${chip.className}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 1.6 + index * 0.15, ease }}>
      <span className="mark-chip"><span className="mark-chip-icon">{chip.icon}</span><span><span className="title-5">{chip.label}</span><span className="caption-5">{chip.detail}</span></span></span>
    </motion.span>)}
  </div>;
}

const sources = ["TED", "BOAMP", "Find a Tender", "HAICOP"];

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  return <section className="lp-hero" ref={ref} aria-labelledby="hero-title">
    <div className="lp-hero-copy">
      <motion.h1 id="hero-title" className="heading-1 lp-hero-title" initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>
        Find the tenders you can win.<br />Answer them with proof.
      </motion.h1>
      <motion.p className="body-3 lp-hero-sub" initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.12, ease }}>
        OliveSoft reads public tender sources every morning, scores each notice against your own CVs and references, and drafts an editable proposal once your team says yes.
      </motion.p>
      <motion.div className="lp-hero-actions" initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.24, ease }}>
        <Link href="/workspace" className="lp-btn lp-btn-primary button-lg">Open the workspace <ArrowRightIcon size={18} weight="bold" /></Link>
      </motion.div>
      <motion.div className="lp-proof" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5, ease }}>
        <span className="caption-4">Daily scan of</span>
        <ul>{sources.map((source) => <li key={source} className="caption-3">{source}</li>)}</ul>
      </motion.div>
    </div>
    <HeroMark progress={scrollYProgress} />
  </section>;
}

/* ------------------------------------------------------------------ */
/* Tagline reveal: words light up one at a time past a trigger line.  */
/* ------------------------------------------------------------------ */
const taglineLines = ["Every requirement gets an answer.", "Every answer points to a document", "your team already owns."];

function TaglineReveal() {
  const ref = useRef<HTMLHeadingElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const root = ref.current;
    if (!root || reduce) return;
    const words = Array.from(root.querySelectorAll<HTMLElement>(".tag-word"));
    // Trigger line at 55% of the viewport: words above it are lit, words below are muted.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const above = entry.isIntersecting || entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0);
        entry.target.classList.toggle("lit", above);
      }
    }, { rootMargin: "0px 0px -45% 0px", threshold: 0 });
    words.forEach((word) => observer.observe(word));
    return () => observer.disconnect();
  }, [reduce]);
  let index = 0;
  return <section className="lp-section lp-tagline" aria-label="What OliveSoft promises">
    <h2 ref={ref} className={`heading-2 lp-tagline-text${reduce ? " still" : ""}`}>
      {taglineLines.map((line, lineIndex) => <span key={line} className="tag-line">
        {line.split(" ").map((word) => <span key={`${word}-${index}`} className="tag-word" data-i={index++}>{word} </span>)}
        {lineIndex < taglineLines.length - 1 && <br />}
      </span>)}
    </h2>
  </section>;
}

/* ------------------------------------------------------------------ */
/* Problem to solution                                                */
/* ------------------------------------------------------------------ */
const before = ["Hours spent skimming portals for anything relevant", "Fit judged on instinct and discovered too late", "Proposals rebuilt from old decks, with claims nobody can trace"];
const after = ["Relevant notices arrive scored, every morning", "Each requirement marked supported, partial or unknown, with the quote", "A first deck drafted from your own evidence, ready to edit"];

function Problem() {
  return <section className="lp-section" aria-labelledby="problem-title">
    <Reveal className="lp-section-head">
      <span className="caption-3 lp-eyebrow">The problem</span>
      <h2 id="problem-title" className="heading-3">Stop reading notices that were never a fit.</h2>
    </Reveal>
    <div className="lp-compare">
      <Reveal className="lp-card lp-compare-card">
        <span className="title-4 lp-compare-label">Without OliveSoft</span>
        <ul>{before.map((item) => <li key={item} className="body-6"><span className="lp-mark-x"><XIcon size={12} weight="bold" /></span>{item}</li>)}</ul>
      </Reveal>
      <Reveal className="lp-card lp-compare-card is-after" delay={0.1}>
        <span className="title-4 lp-compare-label">With OliveSoft</span>
        <ul>{after.map((item) => <li key={item} className="body-6"><span className="lp-mark-check"><CheckCircleIcon size={14} weight="fill" /></span>{item}</li>)}</ul>
      </Reveal>
    </div>
  </section>;
}

/* ------------------------------------------------------------------ */
/* Benefits                                                           */
/* ------------------------------------------------------------------ */
const benefits = [
  { icon: <TargetIcon size={20} />, title: "Only tenders worth your time", text: "Each notice is scored against your requirement matrix. A fit above 70% joins the pipeline on its own." },
  { icon: <QuotesIcon size={20} />, title: "Evidence beside every requirement", text: "Supported, partial or unknown, with the exact quote from a CV, project or reference you uploaded." },
  { icon: <BuildingsIcon size={20} />, title: "Buyer context with sources", text: "Sector, revenue or budget, past projects and partners. Every fact carries the page it came from." },
  { icon: <PresentationChartIcon size={20} />, title: "An editable deck, not a PDF dump", text: "Native PowerPoint text you can change, plus a PDF, in English or French." },
];

function Benefits() {
  return <section className="lp-section" id="benefits" aria-labelledby="benefits-title">
    <Reveal className="lp-section-head">
      <span className="caption-3 lp-eyebrow">Benefits</span>
      <h2 id="benefits-title" className="heading-3">What your bid team gets</h2>
    </Reveal>
    <ul className="lp-benefits">{benefits.map((item, index) => <Reveal as="li" key={item.title} className="lp-card lp-benefit" delay={index * 0.08}>
      <span className="lp-icon">{item.icon}</span>
      <h3 className="title-2">{item.title}</h3>
      <p className="body-6 lp-muted">{item.text}</p>
    </Reveal>)}</ul>
  </section>;
}

/* ------------------------------------------------------------------ */
/* A closer look: the evidence matrix                                 */
/* ------------------------------------------------------------------ */
const matrix = [
  { id: "R1", text: "ISO 27001 certified delivery team", status: "Supported", tone: "ok", quote: "Certified under ISO/IEC 27001 since March 2021." },
  { id: "R2", text: "Two references in toll collection", status: "Partial", tone: "part", quote: "One motorway tolling project delivered in 2023." },
  { id: "R3", text: "German speaking project manager", status: "Unknown", tone: "unknown", quote: "No CV in the knowledge base confirms this." },
];

function Evidence() {
  return <section className="lp-section lp-split" aria-labelledby="evidence-title">
    <Reveal className="lp-split-copy">
      <span className="caption-3 lp-eyebrow">A closer look</span>
      <h2 id="evidence-title" className="heading-3">Proof beside every claim</h2>
      <p className="body-3 lp-muted">Each requirement in the tender is checked against the documents in your knowledge base. When the evidence is not there, OliveSoft says unknown and tells you why, instead of guessing.</p>
      <ul className="lp-ticks">
        <li className="body-5"><CheckCircleIcon size={18} weight="fill" /> Mandatory requirements count double in the fit score</li>
        <li className="body-5"><CheckCircleIcon size={18} weight="fill" /> Quotes are taken word for word from your files</li>
      </ul>
    </Reveal>
    <Reveal className="lp-card lp-matrix" delay={0.1}>
      <div className="lp-matrix-head"><span className="title-4">Requirement matrix</span><span className="caption-4 lp-muted">Fit 82%</span></div>
      <ol>{matrix.map((row, index) => <motion.li key={row.id} className="lp-matrix-row" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay: 0.2 + index * 0.15, ease }}>
        <div className="lp-matrix-top"><span className="caption-3 lp-muted">{row.id}</span><span className="title-4">{row.text}</span><span className={`caption-3 lp-status ${row.tone}`}>{row.status}</span></div>
        <p className="caption-2 lp-quote"><QuotesIcon size={14} weight="fill" /> {row.quote}</p>
      </motion.li>)}</ol>
      <span className="caption-5 lp-muted lp-matrix-note">Example</span>
    </Reveal>
  </section>;
}

/* ------------------------------------------------------------------ */
/* How it works                                                       */
/* ------------------------------------------------------------------ */
const steps = [
  { icon: <MagnifyingGlassIcon size={22} />, title: "Detect", text: "Every morning at 06:00, new notices from four public sources are read, checked and saved. Incomplete notices are held with the reason." },
  { icon: <TargetIcon size={22} />, title: "Qualify", text: "Requirements are matched against your knowledge base and the buyer is researched. A fit above 70% joins the pipeline on its own." },
  { icon: <PresentationChartIcon size={22} />, title: "Respond", text: "Accept the opportunity, add your priorities and exclusions, then download an editable PPTX and a PDF." },
];

function Steps() {
  return <section className="lp-section" id="how" aria-labelledby="how-title">
    <Reveal className="lp-section-head">
      <span className="caption-3 lp-eyebrow">How it works</span>
      <h2 id="how-title" className="heading-3">From notice to proposal in three steps</h2>
    </Reveal>
    <ol className="lp-steps">{steps.map((step, index) => <Reveal as="li" key={step.title} className="lp-step" delay={index * 0.12}>
      <span className="lp-step-head"><span className="lp-step-icon">{step.icon}</span><span className="caption-3 lp-muted">Step {index + 1}</span></span>
      <h3 className="heading-5">{step.title}</h3>
      <p className="body-6 lp-muted">{step.text}</p>
    </Reveal>)}</ol>
  </section>;
}

/* ------------------------------------------------------------------ */
/* Facts strip (product facts only, no invented metrics)              */
/* ------------------------------------------------------------------ */
const facts = [
  { value: "4", label: "public tender sources" },
  { value: "70%", label: "fit to join the pipeline" },
  { value: "5", label: "knowledge families" },
  { value: "2", label: "formats, PPTX and PDF" },
  { value: "EN · FR", label: "proposal languages" },
];

function Facts() {
  return <section className="lp-section lp-facts-wrap" aria-label="Product facts">
    <Reveal className="lp-card lp-facts">{facts.map((fact) => <div key={fact.label} className="lp-fact"><span className="heading-4">{fact.value}</span><span className="caption-2 lp-muted">{fact.label}</span></div>)}</Reveal>
  </section>;
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                */
/* ------------------------------------------------------------------ */
const faqs = [
  { q: "Which tender sources does OliveSoft read?", a: "TED, BOAMP, Find a Tender and HAICOP. The scan runs every morning, and notices without a deadline or usable requirements are held for review with the reason." },
  { q: "How is the fit score calculated?", a: "From the requirement matrix. Each requirement is judged against your documents, and mandatory requirements count double." },
  { q: "What happens to notices below 70%?", a: "They stay in Opportunities with their score. Anyone on the team can add one to the pipeline by hand." },
  { q: "Does it ever invent qualifications?", a: "No. When the evidence is missing the answer is unknown, and slides that depend on missing information say Requires User Input." },
  { q: "Can we edit the proposal?", a: "Yes. The PowerPoint uses native, editable text. You can also revise slides in the proposal studio and generate a new version." },
  { q: "Is anything sent to the buyer automatically?", a: "Never. The submission email is a draft, and generation starts only after someone accepts the opportunity." },
  { q: "Which files can we add to the knowledge base?", a: "PDF, DOCX or TXT up to 4 MB each, sorted into CVs, expertise, project references, client portfolios and tools." },
  { q: "Can we add a tender by hand?", a: "Yes, with a short form or a PDF, DOCX or TXT file up to 10 MB. Scanned PDFs need OCR first." },
  { q: "Who can open the workspace?", a: "Your team, with the shared team password. Service keys stay on the server and never reach the browser." },
];

function Faq() {
  return <section className="lp-section lp-faq-wrap" id="faq" aria-labelledby="faq-title">
    <Reveal className="lp-section-head">
      <span className="caption-3 lp-eyebrow">FAQ</span>
      <h2 id="faq-title" className="heading-3">Questions bid teams ask first</h2>
    </Reveal>
    <div className="lp-faq">{faqs.map((item) => <details key={item.q} className="lp-faq-item">
      <summary className="title-3">{item.q}<span className="lp-faq-icon"><PlusIcon size={16} weight="bold" /></span></summary>
      <p className="body-6 lp-muted">{item.a}</p>
    </details>)}</div>
  </section>;
}

/* ------------------------------------------------------------------ */
/* Risk reversal and final CTA                                        */
/* ------------------------------------------------------------------ */
function Assurance() {
  return <section className="lp-section" aria-labelledby="assurance-title">
    <Reveal className="lp-card lp-assurance">
      <span className="lp-icon lp-icon-lg"><ShieldCheckIcon size={26} /></span>
      <div>
        <h2 id="assurance-title" className="heading-5">Nothing leaves without your approval</h2>
        <p className="body-6 lp-muted">Generation starts only when someone on your team accepts an opportunity. Submission emails stay drafts, and missing facts are flagged instead of guessed.</p>
      </div>
    </Reveal>
  </section>;
}

function FinalCta() {
  return <section className="lp-section lp-final" aria-labelledby="final-title">
    <Reveal className="lp-final-inner">
      <h2 id="final-title" className="heading-2">Your next tender is<br />already published.</h2>
      <p className="body-3 lp-muted">Open the workspace with your team password and see this morning&apos;s notices.</p>
      <Link href="/workspace" className="lp-btn lp-btn-primary button-lg">Open the workspace <ArrowRightIcon size={18} weight="bold" /></Link>
      <Link href="/proposals" className="lp-link body-5"><BooksIcon size={16} /> Or go to the proposal studio</Link>
    </Reveal>
  </section>;
}

export default function Landing() {
  return <MotionConfig reducedMotion="user">
    <div className="lp">
      <a className="lp-skip" href="#main">Skip to content</a>
      <Nav />
      <main id="main">
        <Hero />
        <Problem />
        <TaglineReveal />
        <Benefits />
        <Evidence />
        <Steps />
        <Facts />
        <Faq />
        <Assurance />
        <FinalCta />
      </main>
      <footer className="lp-footer">
        <Wordmark size={20} tagline={false} />
        <nav aria-label="Footer"><Link href="/workspace" className="body-6">Workspace</Link><Link href="/proposals" className="body-6">Proposal studio</Link><a href="#faq" className="body-6">FAQ</a></nav>
        <span className="caption-5 lp-muted">© {new Date().getFullYear()} OliveSoft</span>
      </footer>
    </div>
  </MotionConfig>;
}

