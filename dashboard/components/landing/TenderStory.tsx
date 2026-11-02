"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring } from "motion/react";
import { CheckIcon, FilePptIcon, FilePdfIcon, MagnifyingGlassIcon, PresentationChartIcon, QuotesIcon, TargetIcon, UserCheckIcon, BuildingsIcon } from "@phosphor-icons/react";

const ease = [0.22, 1, 0.36, 1] as const;

const stages = [
  { icon: <MagnifyingGlassIcon size={18} />, title: "Detect", text: "Every morning at 06:00, new notices from four public sources are read and checked. Notices without a deadline or usable requirements are held with the reason." },
  { icon: <TargetIcon size={18} />, title: "Qualify", text: "Each requirement is judged against your knowledge base. Mandatory ones count double, and a fit above 70% joins the pipeline on its own." },
  { icon: <BuildingsIcon size={18} />, title: "Research", text: "The buyer is researched on the public web. Every fact that survives carries a quote and the page it came from." },
  { icon: <UserCheckIcon size={18} />, title: "Accept", text: "Someone on your team says yes and adds priorities, comments and exclusions. Nothing is generated before that." },
  { icon: <PresentationChartIcon size={18} />, title: "Generate", text: "An editable PowerPoint and a PDF are drafted from your own evidence, ready for review." },
];

const requirements = [
  { text: "ISO 27001 certified delivery team", status: "Supported", tone: "ok" },
  { text: "Tolling platform references", status: "Partial", tone: "part" },
  { text: "24/7 operations support", status: "Supported", tone: "ok" },
  { text: "German speaking project lead", status: "Unknown", tone: "unknown" },
];
const facts = [
  { label: "Sector", value: "Road infrastructure", cite: 1, className: "fact-a" },
  { label: "Budget", value: "Published yearly", cite: 2, className: "fact-b" },
  { label: "Past projects", value: "5 found", cite: 3, className: "fact-c" },
  { label: "Partners", value: "4 named", cite: 4, className: "fact-d" },
];
const ghosts = ["Office furniture supply", "Cloud migration services", "School catering contract"];
const note = "Lead with the tolling references and keep pricing out of the summary.".split(" ");
const slides = ["Context", "Approach", "Team", "Compliance", "Requires User Input"];
const TICKS = 40;
const FIT = 82;

function useCount(target: number, active: boolean) {
  const [value, setValue] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) { setValue(active ? target : 0); return; }
    const controls = animate(value, active ? target : 0, { duration: 1.1, ease, onUpdate: (v) => setValue(Math.round(v)) });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, target, reduce]);
  return value;
}

/** The tender card in a given stage (0 to 4). Every layer animates only transform and opacity. */
export function StoryCard({ stage }: { stage: number }) {
  const fit = useCount(FIT, stage >= 1);
  const on = (n: number) => stage >= n;
  return <div className="story-stage">
    {ghosts.map((title, index) => <motion.div key={title} className="story-ghost" aria-hidden="true"
      animate={on(1) ? { opacity: 0, x: 0, y: 24, rotate: 0, scale: 0.9 } : { opacity: on(0) ? 0.55 : 0, x: (index - 1) * 56, y: -40 - index * 12, rotate: (index - 1) * 7, scale: 0.94 }}
      transition={{ duration: 0.7, ease }}>
      <span className="caption-3 lp-muted">Notice</span><span className="title-4">{title}</span><span className="caption-5 lp-muted">Not an IT services offer</span>
    </motion.div>)}

    <motion.article className="story-card" animate={{ scale: on(4) ? 0.92 : 1, x: on(4) ? -56 : 0 }} transition={{ duration: 0.7, ease }}>
      <header className="story-card-head">
        <span className="caption-3 story-source">TED</span>
        <span className="caption-5 lp-muted">Due Jan 20</span>
      </header>
      <h3 className="title-2">Motorway tolling platform renewal</h3>
      <p className="caption-2 lp-muted">Public road operator · Austria</p>

      <div className="story-qualify">
        <div className="story-reqs">{requirements.map((row, index) => <motion.div key={row.text} className="story-req"
          animate={on(1) ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }} transition={{ duration: 0.5, delay: on(1) ? 0.1 + index * 0.12 : 0, ease }}>
          <span className="caption-2">{row.text}</span>
          <motion.span className={`caption-3 lp-status ${row.tone}`} animate={on(1) ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }} transition={{ duration: 0.4, delay: on(1) ? 0.4 + index * 0.15 : 0, ease }}>{row.status}</motion.span>
        </motion.div>)}</div>
        <div className="story-ring" role="img" aria-label={`Fit ${FIT}%`}>
          {Array.from({ length: TICKS }, (_, index) => <span key={index} className={`story-tick${index === Math.round(TICKS * 0.7) ? " threshold" : ""}`}
            style={{ transform: `rotate(${(index / TICKS) * 360}deg) translateY(-44px)`, opacity: on(1) && index < Math.round((FIT / 100) * TICKS) ? 1 : 0.18, transitionDelay: on(1) ? `${index * 22}ms` : "0ms" }} />)}
          <span className="story-ring-value"><span className="heading-5">{fit}%</span><span className="caption-5 lp-muted">fit</span></span>
        </div>
      </div>
      <motion.span className="caption-3 story-badge" animate={on(1) ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 8, scale: 0.9 }} transition={{ type: "spring", stiffness: 300, damping: 18, delay: on(1) ? 1.1 : 0 }}>
        <CheckIcon size={12} weight="bold" /> Joins the pipeline
      </motion.span>

      <div className="story-accept">
        <motion.span className="button-sm story-accept-btn" animate={on(3) ? { scale: [1, 0.94, 1] } : { scale: 1 }} transition={{ duration: 0.45, ease }}>
          {on(3) ? <><CheckIcon size={14} weight="bold" /> Accepted</> : "Accept opportunity"}
        </motion.span>
        <p className="caption-2 story-note">{note.map((word, index) => <motion.span key={index} animate={{ opacity: on(3) ? 1 : 0 }} transition={{ duration: 0.3, delay: on(3) ? 0.3 + index * 0.06 : 0 }}>{word} </motion.span>)}</p>
      </div>
    </motion.article>

    {facts.map((fact, index) => <motion.span key={fact.label} className={`story-fact ${fact.className}`}
      animate={on(2) ? { opacity: 1, x: 0, y: 0, scale: 1 } : { opacity: 0, x: index % 2 ? 60 : -60, y: index < 2 ? -30 : 30, scale: 0.8 }}
      transition={{ duration: 0.6, delay: on(2) ? index * 0.12 : 0, ease }}>
      <QuotesIcon size={12} weight="fill" /><span className="caption-4 lp-muted">{fact.label}</span><span className="caption-3">{fact.value}</span><span className="caption-3 story-cite">[{fact.cite}]</span>
    </motion.span>)}

    <div className="story-deck" aria-hidden="true">{slides.map((title, index) => <motion.span key={title} className={`story-slide${index === slides.length - 1 ? " flag" : ""}`}
      animate={on(4) ? { opacity: 1, x: 120 + index * 34, y: -80 + index * 40, rotate: -8 + index * 4 } : { opacity: 0, x: 0, y: 0, rotate: 0 }}
      transition={{ duration: 0.7, delay: on(4) ? index * 0.08 : 0, ease }}>
      <i /><span className="caption-3">{title}</span><i /><i />
    </motion.span>)}</div>
    <motion.div className="story-files" animate={on(4) ? { opacity: 1, y: 0 } : { opacity: 0, y: -24 }} transition={{ duration: 0.6, delay: on(4) ? 0.5 : 0, ease }}>
      <span className="caption-3"><FilePptIcon size={16} weight="fill" /> PPTX</span><span className="caption-3"><FilePdfIcon size={16} weight="fill" /> PDF</span>
    </motion.div>
  </div>;
}

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

function Pinned() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const rail = useSpring(scrollYProgress, { stiffness: 140, damping: 30 });
  const [stage, setStage] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (value) => setStage(Math.min(stages.length - 1, Math.floor(value * stages.length))));
  return <section ref={ref} className="story" id="how" aria-labelledby="story-title">
    <div className="story-sticky">
      <div className="story-copy">
        <span className="caption-3 lp-eyebrow">How it works</span>
        <h2 id="story-title" className="heading-3">Follow one tender, from notice to proposal</h2>
        <ol className="story-rail">
          <motion.span className="story-rail-fill" style={{ scaleY: rail }} aria-hidden="true" />
          {stages.map((item, index) => <li key={item.title} className={index === stage ? "active" : index < stage ? "done" : ""}>
            <span className="story-rail-icon">{item.icon}</span>
            <div><span className="title-3">{item.title}</span>
              <motion.p className="body-6 lp-muted" initial={false} animate={{ opacity: index === stage ? 1 : 0, y: index === stage ? 0 : 8 }} transition={{ duration: 0.5, ease }}>{item.text}</motion.p></div>
          </li>)}
        </ol>
      </div>
      <StoryCard stage={stage} />
    </div>
  </section>;
}

function StackedStage({ index }: { index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setSeen(true); observer.disconnect(); } }, { rootMargin: "-20% 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const item = stages[index];
  return <div className="story-block" ref={ref}>
    <div className="story-block-copy"><span className="story-rail-icon">{item.icon}</span><div><span className="caption-3 lp-muted">Step {index + 1} of 5</span><h3 className="heading-6">{item.title}</h3><p className="body-6 lp-muted">{item.text}</p></div></div>
    <StoryCard stage={seen ? index : -1} />
  </div>;
}

export default function TenderStory() {
  const wide = useWide();
  const reduce = useReducedMotion();
  if (wide && !reduce) return <Pinned />;
  return <section className="lp-section story-stacked" id="how" aria-labelledby="story-title">
    <div className="lp-section-head"><span className="caption-3 lp-eyebrow">How it works</span><h2 id="story-title" className="heading-3">Follow one tender, from notice to proposal</h2></div>
    {stages.map((_, index) => <StackedStage key={index} index={index} />)}
  </section>;
}
