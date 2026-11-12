"use client";

import { useEffect, useRef, useState } from "react";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckIcon, WarningIcon } from "@phosphor-icons/react";

type Status = "supported" | "partial" | "unknown";
const order: Status[] = ["supported", "partial", "unknown"];
const labels: Record<Status, string> = { supported: "Supported", partial: "Partial", unknown: "Unknown" };
const value: Record<Status, number> = { supported: 1, partial: 0.5, unknown: 0 };
const ease = [0.22, 1, 0.36, 1] as const;
const TICKS = 40;

const initial: { text: string; mandatory: boolean; status: Status }[] = [
  { text: "ISO 27001 certified delivery team", mandatory: true, status: "supported" },
  { text: "Three public sector references", mandatory: true, status: "partial" },
  { text: "Cloud hosting within the EU", mandatory: false, status: "supported" },
  { text: "24/7 operations support", mandatory: false, status: "partial" },
  { text: "Accessibility audit experience", mandatory: false, status: "unknown" },
  { text: "German speaking project lead", mandatory: false, status: "unknown" },
];

/**
 * The real assessment rule (docs/opportunities.md): mandatory requirements count twice,
 * supported 1, partial 0.5, unsupported or unknown 0. An all unknown matrix has no score.
 */
export function fitScore(rows: { mandatory: boolean; status: Status }[]) {
  if (rows.every((row) => row.status === "unknown")) return null;
  const weight = (row: { mandatory: boolean }) => (row.mandatory ? 2 : 1);
  const total = rows.reduce((sum, row) => sum + weight(row), 0);
  const earned = rows.reduce((sum, row) => sum + weight(row) * value[row.status], 0);
  return Math.round((earned / total) * 100);
}

const burst = Array.from({ length: 14 }, (_, index) => {
  const angle = (index / 14) * Math.PI * 2;
  return { x: Math.cos(angle) * (70 + (index % 3) * 18), y: Math.sin(angle) * (70 + (index % 3) * 18) };
});

export default function FitSimulator() {
  const [rows, setRows] = useState(initial);
  const score = fitScore(rows);
  const joins = score !== null && score > 70;
  const mandatoryGap = rows.some((row) => row.mandatory && row.status === "unknown");
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(score ?? 0);
  const shownRef = useRef(shown);
  const [bursts, setBursts] = useState(0);
  const wasJoining = useRef(joins);

  useEffect(() => {
    const target = score ?? 0;
    if (reduce) { setShown(target); shownRef.current = target; return; }
    const controls = animate(shownRef.current, target, { duration: 0.6, ease, onUpdate: (v) => { shownRef.current = v; setShown(Math.round(v)); } });
    return () => controls.stop();
  }, [score, reduce]);
  useEffect(() => {
    if (joins && !wasJoining.current) setBursts((count) => count + 1);
    wasJoining.current = joins;
  }, [joins]);

  const cycle = (index: number) => setRows((current) => current.map((row, i) => i === index ? { ...row, status: order[(order.indexOf(row.status) + 1) % order.length] } : row));
  const lit = Math.round(((score ?? 0) / 100) * TICKS);

  return <section className="lp-section sim" id="scoring" aria-labelledby="sim-title">
    <div className="lp-section-head">
      <span className="caption-3 lp-eyebrow">Try the scoring</span>
      <h2 id="sim-title" className="heading-3">Click the evidence and watch the fit change</h2>
      <p className="body-3 lp-muted">This is the rule OliveBranch applies. Mandatory requirements count twice, a partial match counts half, and only a fit above 70% joins the pipeline on its own.</p>
    </div>
    <div className="sim-grid">
      <ul className="sim-rows">{rows.map((row, index) => <li key={row.text} className="lp-card sim-row">
        <div><span className="title-4">{row.text}</span>{row.mandatory && <span className="caption-3 sim-mandatory">Mandatory · counts twice</span>}</div>
        <button type="button" className={`sim-chip ${row.status}`} aria-label={`${row.text}: ${labels[row.status]}. Click to change.`} onClick={() => cycle(index)}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={row.status} className="caption-3" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.3, ease }}>{labels[row.status]}</motion.span>
          </AnimatePresence>
        </button>
      </li>)}</ul>

      <div className="lp-card sim-result">
        <div className="sim-ring" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, index) => <span key={index} className={`sim-tick${index === Math.round(TICKS * 0.7) ? " threshold" : ""}${index < lit ? " on" : ""}`}
            style={{ transform: `rotate(${(index / TICKS) * 360}deg) translateY(-108px)` }} />)}
          <AnimatePresence>{joins && !reduce && <motion.span key={bursts} className="sim-burst" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.2, ease }}>
            {burst.map((point, index) => <motion.i key={index} initial={{ x: 0, y: 0, scale: 1 }} animate={{ x: point.x, y: point.y, scale: 0.2 }} transition={{ duration: 1, ease }} />)}
          </motion.span>}</AnimatePresence>
          <div className="sim-value"><span className="heading-1">{score === null ? "—" : `${shown}%`}</span><span className="caption-4 lp-muted">profile fit</span></div>
        </div>
        <div className="sim-verdict" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={score === null ? "none" : joins ? (mandatoryGap ? "gap" : "join") : "stay"} className={`caption-3 sim-badge ${score === null ? "none" : joins ? (mandatoryGap ? "gap" : "join") : "stay"}`}
              initial={{ opacity: 0, y: 12, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12 }} transition={{ type: "spring", stiffness: 320, damping: 22 }}>
              {score === null ? "No score: every requirement is unknown" : joins ? (mandatoryGap ? <><WarningIcon size={14} weight="bold" /> Joins the pipeline, review gaps first</> : <><CheckIcon size={14} weight="bold" /> Joins the pipeline</>) : "Stays in Opportunities, add by hand"}
            </motion.span>
          </AnimatePresence>
          <span className="caption-5 lp-muted">Threshold: above 70%</span>
        </div>
        <button type="button" className="lp-link body-5 sim-reset" onClick={() => setRows(initial)}>Reset example</button>
      </div>
    </div>
  </section>;
}
