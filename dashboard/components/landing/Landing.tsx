"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, MotionConfig, useInView, useReducedMotion, useScroll } from "motion/react";
import { ArrowRightIcon, BooksIcon, BuildingsIcon, PlusIcon, PresentationChartIcon, QuotesIcon, ShieldCheckIcon, TargetIcon } from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand/OliveMark";
import SignalField from "./SignalField";
import MagneticMark from "./MagneticMark";
import Marquee from "./Marquee";
import TenderStory from "./TenderStory";
import FitSimulator from "./FitSimulator";
import DeckCarousel from "./DeckCarousel";
import { useMagnetic, useTilt } from "./interaction";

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
const navLinks = [{ href: "#how", label: "How it works" }, { href: "#scoring", label: "Try the scoring" }, { href: "#faq", label: "FAQ" }];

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
      <Link href="/" className="lp-nav-brand" aria-current="page" aria-label="OliveBranch home"><Wordmark size={24} tagline={false} /></Link>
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
/* Hero: particle field, magnetic mark, masked headline, magnetic CTA */
/* ------------------------------------------------------------------ */
const headline = [["Find", "the", "tenders", "you", "can", "win."], ["Answer", "them", "with", "proof."]];
const sources = ["TED", "BOAMP", "Find a Tender", "HAICOP"];

function MagneticCta({ href, children, size = "button-lg" }: { href: string; children: ReactNode; size?: string }) {
  const magnet = useMagnetic(8);
  return <motion.span className="lp-magnet" style={magnet.style} {...magnet.handlers}>
    <Link href={href} className={`lp-btn lp-btn-primary ${size}`}>{children}</Link>
  </motion.span>;
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  let word = 0;
  return <section className="lp-hero-wrap" ref={ref} aria-labelledby="hero-title">
    <SignalField mode="hero" targetRef={mark} />
    <div className="lp-hero">
      <div className="lp-hero-copy">
        <h1 id="hero-title" className="heading-1 lp-hero-title">
          {headline.map((line, lineIndex) => <span key={lineIndex} className="lp-hero-line">{line.map((text, position) => {
            const delay = 0.1 + word++ * 0.06;
            // Left to right tone from the text color to the muted color along each line.
            const mix = Math.round(100 * (line.length > 1 ? position / (line.length - 1) : 0));
            return <span key={text} className="lp-word-mask"><motion.span className="lp-word" style={{ color: `color-mix(in srgb, var(--lp-muted) ${mix}%, var(--lp-text))` }} initial={{ y: "110%" }} animate={{ y: "0%" }} transition={{ duration: 0.9, delay, ease }}>{text}</motion.span></span>;
          })}{lineIndex === 0 && <br />}</span>)}
        </h1>
        <motion.p className="body-3 lp-hero-sub" initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.7, ease }}>
          OliveBranch reads public tender sources every morning, scores each notice against your own CVs and references, and drafts an editable proposal once your team says yes.
        </motion.p>
        <motion.div className="lp-hero-actions" initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.85, ease }}>
          <MagneticCta href="/workspace">Open the workspace <ArrowRightIcon size={18} weight="bold" /></MagneticCta>
        </motion.div>
        <motion.div className="lp-proof" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 1.1, ease }}>
          <span className="caption-4">Daily scan of</span>
          <ul>{sources.map((source) => <li key={source} className="caption-3">{source}</li>)}</ul>
        </motion.div>
        <motion.span className="caption-5 lp-muted lp-hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 2.2, ease }}>Move your cursor through the signals, or click to send a pulse.</motion.span>
      </div>
      <MagneticMark ref={mark} progress={scrollYProgress} />
    </div>
  </section>;
}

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
  return <section className="lp-section lp-tagline" aria-label="What OliveBranch promises">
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
/* Benefits: perspective tilt cards with a parallax icon layer        */
/* ------------------------------------------------------------------ */
const benefits = [
  { icon: <TargetIcon size={22} />, title: "Only tenders worth your time", text: "Each notice is scored against your requirement matrix. A fit above 70% joins the pipeline on its own." },
  { icon: <QuotesIcon size={22} />, title: "Evidence beside every requirement", text: "Supported, partial or unknown, with the exact quote from a CV, project or reference you uploaded." },
  { icon: <BuildingsIcon size={22} />, title: "Buyer context with sources", text: "Sector, revenue or budget, past projects and partners. Every fact carries the page it came from." },
  { icon: <PresentationChartIcon size={22} />, title: "An editable deck, not a PDF dump", text: "Native PowerPoint text you can change, plus a PDF, in English or French." },
];

function TiltCard({ item, index }: { item: typeof benefits[number]; index: number }) {
  const tilt = useTilt(7);
  return <Reveal as="li" className="lp-tilt-wrap" delay={index * 0.08}>
    <motion.div className="lp-card lp-benefit" style={tilt.style} {...tilt.handlers}>
      <motion.span className="lp-icon" style={tilt.layer}>{item.icon}</motion.span>
      <h3 className="title-2">{item.title}</h3>
      <p className="body-6 lp-muted">{item.text}</p>
    </motion.div>
  </Reveal>;
}

function Benefits() {
  return <section className="lp-section" id="benefits" aria-labelledby="benefits-title">
    <Reveal className="lp-section-head">
      <span className="caption-3 lp-eyebrow">Benefits</span>
      <h2 id="benefits-title" className="heading-3">What your bid team gets</h2>
    </Reveal>
    <ul className="lp-benefits">{benefits.map((item, index) => <TiltCard key={item.title} item={item} index={index} />)}</ul>
  </section>;
}

/* ------------------------------------------------------------------ */
/* Facts strip: numbers count up the first time they are seen          */
/* ------------------------------------------------------------------ */
const facts = [
  { value: 4, label: "public tender sources" },
  { value: 70, suffix: "%", label: "fit to join the pipeline" },
  { value: 5, label: "knowledge families" },
  { value: 2, label: "formats, PPTX and PDF" },
  { text: "EN · FR", label: "proposal languages" },
];

function Count({ value, suffix = "" }: { value: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "-60px" });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (!seen) return;
    if (reduce) { setShown(value); return; }
    const controls = animate(0, value, { duration: 1.4, ease, onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [seen, value, reduce]);
  return <span ref={ref} className="heading-4">{shown}{suffix}</span>;
}

function Facts() {
  return <section className="lp-section lp-facts-wrap" aria-label="Product facts">
    <Reveal className="lp-card lp-facts">{facts.map((fact) => <div key={fact.label} className="lp-fact">
      {fact.text ? <span className="heading-4">{fact.text}</span> : <Count value={fact.value ?? 0} suffix={fact.suffix} />}
      <span className="caption-2 lp-muted">{fact.label}</span>
    </div>)}</Reveal>
  </section>;
}

const faqs = [
  { q: "Which tender sources does OliveBranch read?", a: "TED, BOAMP, Find a Tender and HAICOP. The scan runs every morning, and notices without a deadline or usable requirements are held for review with the reason." },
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
  const mark = useRef<HTMLDivElement>(null);
  return <section className="lp-final-wrap" aria-labelledby="final-title">
    <SignalField mode="converge" targetRef={mark} />
    <Reveal className="lp-final-inner">
      <div className="lp-final-mark" ref={mark} aria-hidden="true" />
      <h2 id="final-title" className="heading-2">Your next tender is<br />already published.</h2>
      <p className="body-3 lp-muted">Open the workspace with your team password and see this morning&apos;s notices.</p>
      <MagneticCta href="/workspace">Open the workspace <ArrowRightIcon size={18} weight="bold" /></MagneticCta>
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
        <Marquee />
        <TenderStory />
        <TaglineReveal />
        <FitSimulator />
        <Benefits />
        <DeckCarousel />
        <Facts />
        <Faq />
        <Assurance />
        <FinalCta />
      </main>
      <footer className="lp-footer">
        <Wordmark size={20} tagline={false} />
        <nav aria-label="Footer"><Link href="/workspace" className="body-6">Workspace</Link><Link href="/proposals" className="body-6">Proposal studio</Link><a href="#faq" className="body-6">FAQ</a></nav>
        <span className="caption-5 lp-muted">© {new Date().getFullYear()} OliveBranch</span>
      </footer>
    </div>
  </MotionConfig>;
}
