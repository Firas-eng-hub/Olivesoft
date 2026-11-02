"use client";

import { useRef } from "react";
import { motion, useAnimationFrame, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from "motion/react";

const items = ["TED", "BOAMP", "Find a Tender", "HAICOP", "Detected", "Matched", "Proposal ready"];

/** Endless strip whose speed and skew follow scroll velocity; pauses while hovered. */
export default function Marquee() {
  const reduce = useReducedMotion();
  const base = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(velocity, [-2000, 0, 2000], [-4, 0, 4], { clamp: false });
  const skew = useTransform(velocity, [-2000, 0, 2000], [6, 0, -6]);
  const paused = useRef(false);
  const direction = useRef(1);
  const trackWidth = useRef(0);
  const track = useRef<HTMLDivElement>(null);

  useAnimationFrame((_, delta) => {
    if (reduce || paused.current) return;
    if (!trackWidth.current && track.current) trackWidth.current = track.current.scrollWidth / 2;
    const width = trackWidth.current || 1;
    const b = boost.get();
    if (b < 0) direction.current = -1; else if (b > 0) direction.current = 1;
    let next = base.get() - direction.current * (40 + Math.abs(b) * 60) * (delta / 1000);
    if (next <= -width) next += width;
    if (next > 0) next -= width;
    base.set(next);
  });

  const row = [...items, ...items];
  return <section className="lp-marquee" aria-label="Sources and stages" onPointerEnter={() => { paused.current = true; }} onPointerLeave={() => { paused.current = false; }}>
    <motion.div ref={track} className="lp-marquee-track" style={{ x: base, skewX: reduce ? 0 : skew }}>
      {[...row, ...row].map((item, index) => <span key={index} className="heading-4 lp-marquee-item" aria-hidden={index >= items.length}>{item}<span className="lp-marquee-dot" /></span>)}
    </motion.div>
  </section>;
}
