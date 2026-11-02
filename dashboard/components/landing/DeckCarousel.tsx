"use client";

import { useState, type KeyboardEvent } from "react";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform, type MotionValue, type PanInfo } from "motion/react";
import { ArrowLeftIcon, ArrowRightIcon, WarningIcon } from "@phosphor-icons/react";

const ease = [0.22, 1, 0.36, 1] as const;
const slides = [
  { title: "Your context", lines: ["What the buyer asked for", "Sources quoted on the slide"] },
  { title: "Our approach", lines: ["Phases mapped to requirements", "Risks and how we handle them"] },
  { title: "Team and references", lines: ["CVs matched to each role", "Projects with the same scope"] },
  { title: "Compliance", lines: ["Every requirement listed", "Supported, partial or unknown"] },
  { title: "Requires User Input", lines: ["Pricing and dates", "Flagged, never guessed"], flag: true },
];
const STEP = 360 / slides.length;
const RADIUS = 300;

function Slide({ index, rotation, onSelect }: { index: number; rotation: MotionValue<number>; onSelect: () => void }) {
  const slide = slides[index];
  // Slides facing away fade back so the front slide reads clearly.
  const opacity = useTransform(rotation, (r) => {
    const angle = (((index * STEP + r) % 360) + 540) % 360 - 180;
    return Math.max(0.15, 1 - Math.abs(angle) / 150);
  });
  return <motion.button type="button" className={`deck-slide${slide.flag ? " flag" : ""}`} onClick={onSelect}
    style={{ transform: `rotateY(${index * STEP}deg) translateZ(${RADIUS}px)`, opacity }} aria-label={`Show slide ${index + 1}: ${slide.title}`}>
    <span className="caption-4 deck-num">{String(index + 1).padStart(2, "0")}</span>
    {slide.flag && <span className="caption-3 deck-flag"><WarningIcon size={12} weight="bold" /> Flagged</span>}
    <span className="heading-6">{slide.title}</span>
    <span className="deck-lines">{slide.lines.map((line) => <span key={line} className="caption-2 lp-muted">{line}</span>)}</span>
    <span className="deck-bars"><i /><i /><i /></span>
  </motion.button>;
}

/** A 3D ring of example slides. Drag, swipe or use the arrow keys; it snaps to the nearest slide. */
export default function DeckCarousel() {
  const reduce = useReducedMotion();
  const rotation = useMotionValue(0);
  const [active, setActive] = useState(0);
  useMotionValueEvent(rotation, "change", (r) => setActive(((Math.round(-r / STEP) % slides.length) + slides.length) % slides.length));
  const go = (target: number) => animate(rotation, target, reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 20 });
  const snap = (velocity = 0) => go(Math.round((rotation.get() + velocity * 0.08) / STEP) * STEP);
  const step = (delta: number) => go(Math.round(rotation.get() / STEP) * STEP - delta * STEP);
  const toSlide = (index: number) => {
    const current = rotation.get();
    let target = -index * STEP;
    while (target - current > 180) target -= 360;
    while (current - target > 180) target += 360;
    go(target);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
  };
  return <section className="lp-section deck" aria-labelledby="deck-title">
    <div className="lp-section-head">
      <span className="caption-3 lp-eyebrow">The proposal</span>
      <h2 id="deck-title" className="heading-3">A deck your team can edit, not a PDF to rewrite</h2>
      <p className="body-3 lp-muted">Native PowerPoint text and a matching PDF, in English or French. Drag the deck to look around.</p>
    </div>
    <motion.div className="deck-viewport" tabIndex={0} role="group" aria-roledescription="carousel" aria-label={`Example slides, ${active + 1} of ${slides.length}: ${slides[active].title}`} onKeyDown={onKey}
      onPan={(_, info: PanInfo) => rotation.set(rotation.get() + info.delta.x * 0.35)} onPanEnd={(_, info: PanInfo) => snap(info.velocity.x * 0.35)}>
      <div className="deck-scene">
        <motion.div className="deck-ring" style={{ rotateY: rotation }}>
          {slides.map((_, index) => <Slide key={index} index={index} rotation={rotation} onSelect={() => toSlide(index)} />)}
        </motion.div>
      </div>
    </motion.div>
    <div className="deck-controls">
      <button type="button" className="deck-arrow" onClick={() => step(-1)} aria-label="Previous slide"><ArrowLeftIcon size={18} weight="bold" /></button>
      <span className="caption-4 lp-muted" aria-hidden="true">{String(active + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}</span>
      <button type="button" className="deck-arrow" onClick={() => step(1)} aria-label="Next slide"><ArrowRightIcon size={18} weight="bold" /></button>
    </div>
  </section>;
}
