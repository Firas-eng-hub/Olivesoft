"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { Activity, ArrowRight, BookOpen, CheckCheck, FileSearch, FileText, LockKeyhole, Presentation, Radar, Search, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import OliveMark, { Wordmark } from "@/components/brand/OliveMark";
import { Aurora, ease, MotionProvider, Reveal, spotlight, Stagger, StaggerItem } from "@/components/motion";
import { DiscoveryViz, KnowledgeViz, MatrixViz, PipelineViz, ResearchViz, StudioViz, ActivityViz } from "./FeatureViz";

function Nav() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (value) => setScrolled(value > 24));
  return <motion.nav className={`landing-nav${scrolled ? " scrolled" : ""}`} initial={{ y: -24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.7, ease }}>
    <Link href="/" className="landing-brand" aria-label="OliveSoft home"><Wordmark size={28} tagline={false} /></Link>
    <div className="landing-links"><a href="#how">How it works</a><a href="#features">Features</a><a href="#trust">Trust</a></div>
    <Link href="/workspace" className="btn btn-primary btn-sm">Open workspace <ArrowRight size={15} /></Link>
  </motion.nav>;
}

const headline = ["From", "first", "signal", "to"];

function HeroMock() {
  return <div className="mock">
    <div className="mock-chrome"><span /><span /><span /><em>Command center</em></div>
    <div className="mock-body">
      <div className="mock-kpis">{[["Opportunities", "24"], ["Average fit", "78%"], ["Proposals ready", "06"]].map(([label, value], index) => <div key={label} style={{ animationDelay: `${0.9 + index * 0.12}s` }}><small>{label}</small><strong>{value}</strong></div>)}</div>
      <div className="mock-chart">{[28, 42, 35, 58, 49, 72, 64, 86, 70, 92].map((height, index) => <span key={index} style={{ height: `${height}%`, animationDelay: `${1.1 + index * 0.06}s` }} />)}</div>
      <div className="mock-rows">{[["Digital infrastructure program", 86, "Proposal ready"], ["Cloud migration services", 74, "Matched"], ["Data platform modernisation", 61, "Researched"]].map(([title, score, stage], index) => <div key={String(title)} className="mock-row" style={{ animationDelay: `${1.4 + index * 0.14}s` }}>
        <span className={`mock-avatar a${index}`} /><span className="mock-title">{title}</span><span className={`mock-pill p${index}`}>{stage}</span><span className="mock-score"><i style={{ width: `${score}%` }} /></span><b>{score}%</b>
      </div>)}</div>
    </div>
    <span className="mock-float f1"><CheckCheck size={14} /> Match 86% · evidence linked</span>
    <span className="mock-float f2"><FileText size={14} /> Proposal.pptx ready</span>
    <span className="mock-float f3"><Radar size={14} /> New notice · TED</span>
    <span className="mock-caption">Illustrative preview</span>
  </div>;
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const rotate = useTransform(scrollYProgress, [0, 1], [14, 0]);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  return <section className="hero" ref={ref}>
    <motion.div className="hero-copy" style={{ opacity: fade }}>
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, ease }}><OliveMark size={58} animate className="hero-mark" /></motion.div>
      <motion.span className="hero-chip" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }}><Sparkles size={14} /> Opportunity intelligence, automated with n8n</motion.span>
      <h1>
        {headline.map((word, index) => <motion.span key={word} className="word" initial={{ opacity: 0, y: 28, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: 0.3 + index * 0.08, duration: 0.7, ease }}>{word}</motion.span>)}
        <motion.span className="word gradient-text" initial={{ opacity: 0, y: 28, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: 0.66, duration: 0.8, ease }}>winning proposal.</motion.span>
      </h1>
      <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85, duration: 0.7 }}>OliveSoft finds public tenders, scores them against your proven experience, researches the buyer and drafts an evidence-backed proposal, with your team in control at every step.</motion.p>
      <motion.div className="hero-ctas" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.7 }}>
        <Link href="/workspace" className="btn btn-primary btn-lg">Open workspace <ArrowRight size={17} /></Link>
        <Link href="/proposals" className="btn btn-ghost btn-lg"><Presentation size={17} /> Proposal studio</Link>
      </motion.div>
    </motion.div>
    <motion.div className="hero-visual" style={{ y, rotateX: rotate }} initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 1.1, ease }}><HeroMock /></motion.div>
  </section>;
}

const steps: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <Radar size={20} />, title: "Discover", text: "Scheduled scans collect public notices from TED, Tavily and SerpApi." },
  { icon: <CheckCheck size={20} />, title: "Qualify & match", text: "Requirements are matched to your evidence. Above 70% fit joins the pipeline." },
  { icon: <Search size={20} />, title: "Research", text: "Buyer context is gathered from public sources, every fact cited." },
  { icon: <UserCheck size={20} />, title: "Accept", text: "Your team decides, adding priorities, comments and exclusions." },
  { icon: <Presentation size={20} />, title: "Generate", text: "A grounded proposal is produced as editable PPTX and PDF." },
];

function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 80%", "end 55%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return <section className="landing-section" id="how">
    <Reveal className="section-head"><span className="kicker"><span className="pulse-dot" />How it works</span><h2>One flow, from notice to <span className="gradient-text">proposal.</span></h2><p>Five steps, each automated in n8n and visible in the workspace.</p></Reveal>
    <div className="steps" ref={ref}>
      <div className="steps-line" aria-hidden="true"><motion.span style={{ scaleX: progress }} /></div>
      {steps.map((step, index) => <motion.div className="step" key={step.title} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ delay: index * 0.1, duration: 0.6, ease }}>
        <span className="step-orb">{step.icon}<em>{String(index + 1).padStart(2, "0")}</em></span>
        <h3>{step.title}</h3><p>{step.text}</p>
      </motion.div>)}
    </div>
  </section>;
}

const features: { key: string; span: string; icon: ReactNode; title: string; text: string; viz: ReactNode }[] = [
  { key: "discovery", span: "span-4", icon: <Radar size={16} />, title: "Opportunity discovery", text: "New notices arrive on a schedule, with source, deadline and an early relevance read.", viz: <DiscoveryViz /> },
  { key: "pipeline", span: "span-2", icon: <CheckCheck size={16} />, title: "Automatic pipeline", text: "Fits above 70% enter on their own. Add any other by hand.", viz: <PipelineViz /> },
  { key: "matrix", span: "span-2", icon: <FileSearch size={16} />, title: "Evidence matrix", text: "Each requirement is marked supported, partial or unknown, with the source attached.", viz: <MatrixViz /> },
  { key: "research", span: "span-2", icon: <Search size={16} />, title: "Prospect research", text: "Sector, budget, projects and partners, only from cited public sources.", viz: <ResearchViz /> },
  { key: "knowledge", span: "span-2", icon: <BookOpen size={16} />, title: "Knowledge base", text: "CVs, references and tools become the evidence that matching relies on.", viz: <KnowledgeViz /> },
  { key: "studio", span: "span-4", icon: <Presentation size={16} />, title: "Proposal studio", text: "Analyse an RFP, review compliance, revise slides and download PPTX and PDF.", viz: <StudioViz /> },
  { key: "activity", span: "span-2", icon: <Activity size={16} />, title: "Activity monitor", text: "Every intake, retry and generation is tracked with its live stage.", viz: <ActivityViz /> },
];

function Features() {
  return <section className="landing-section" id="features">
    <Reveal className="section-head"><span className="kicker"><span className="pulse-dot" />Everything in one workspace</span><h2>Built for bid teams that <span className="gradient-text">win on proof.</span></h2><p>Every feature of the workspace, at a glance.</p></Reveal>
    <Stagger className="bento">{features.map((feature) => <StaggerItem key={feature.key} className={`bento-tile ${feature.span}`}>
      <div className="bento-inner" onPointerMove={spotlight}>
        <div className="bento-viz" aria-hidden="true">{feature.viz}</div>
        <div className="bento-copy"><span className="bento-icon">{feature.icon}</span><h3>{feature.title}</h3><p>{feature.text}</p></div>
      </div>
    </StaggerItem>)}</Stagger>
  </section>;
}

const trust: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <FileSearch size={20} />, title: "Every claim traces to evidence", text: "Requirement matches cite the stored source, so reviewers can check each statement." },
  { icon: <UserCheck size={20} />, title: "People decide, automation executes", text: "A proposal is generated only after a team member accepts the opportunity." },
  { icon: <LockKeyhole size={20} />, title: "Secrets stay server-side", text: "n8n and storage keys never reach the browser. A team password guards live requests." },
];

function Trust() {
  return <section className="landing-section" id="trust">
    <Stagger className="trust">{trust.map((item) => <StaggerItem key={item.title} className="trust-item"><span className="trust-icon">{item.icon}</span><h3>{item.title}</h3><p>{item.text}</p></StaggerItem>)}</Stagger>
  </section>;
}

function FinalCta() {
  return <section className="landing-section">
    <Reveal className="cta-card">
      <OliveMark size={48} />
      <h2>Ready when the next tender lands.</h2>
      <p>Open the live workspace with your team password, or go straight to the proposal studio.</p>
      <div className="hero-ctas"><Link href="/workspace" className="btn btn-primary btn-lg">Open workspace <ArrowRight size={17} /></Link><Link href="/proposals" className="btn btn-ghost btn-lg">Proposal studio</Link></div>
      <span className="cta-note"><ShieldCheck size={14} /> Team access required</span>
    </Reveal>
  </section>;
}

export default function Landing() {
  return <MotionProvider><div className="landing">
    <Aurora intense />
    <Nav />
    <main>
      <Hero />
      <HowItWorks />
      <Features />
      <Trust />
      <FinalCta />
    </main>
    <footer className="landing-footer"><Wordmark size={22} tagline={false} /><span>© {new Date().getFullYear()} OliveSoft. Opportunity intelligence.</span><nav><Link href="/workspace">Workspace</Link><Link href="/proposals">Proposal studio</Link></nav></footer>
  </div></MotionProvider>;
}
