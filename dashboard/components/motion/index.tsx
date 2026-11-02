"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { animate, motion, MotionConfig, useReducedMotion, type Variants } from "motion/react";

export const ease = [0.22, 1, 0.36, 1] as const;

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user" transition={{ duration: 0.6, ease }}>{children}</MotionConfig>;
}

/** Fades and lifts content in once it scrolls into view. */
export function Reveal({ children, delay = 0, y = 22, className, once = true }: { children: ReactNode; delay?: number; y?: number; className?: string; once?: boolean }) {
  return <motion.div className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once, margin: "-60px" }} transition={{ duration: 0.7, delay, ease }}>{children}</motion.div>;
}

const staggerParent: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } } };
const staggerChild: Variants = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease } } };

/** Parent that reveals StaggerItem children one after another when in view. */
export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div className={className} variants={staggerParent} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-40px" }}>{children}</motion.div>;
}
export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div className={className} variants={staggerChild}>{children}</motion.div>;
}

/** Entrance-only view animation: the new view mounts synchronously, so no DOM lingers from the previous view. */
export function ViewEnter({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <motion.div className={`view ${className}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>{children}</motion.div>;
}

/** Counts from the previous value to the new one. The final value is always what remains rendered. */
export function CountUp({ value, pad = 0, suffix = "", duration = 1.1 }: { value: number; pad?: number; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const format = (n: number) => `${String(Math.round(n)).padStart(pad, "0")}${suffix}`;
    if (reduce) { node.textContent = format(value); previous.current = value; return; }
    const controls = animate(previous.current, value, { duration, ease, onUpdate: (v) => { node.textContent = format(v); } });
    previous.current = value;
    return () => controls.stop();
  }, [value, pad, suffix, duration, reduce]);
  return <span ref={ref} className="count-up">{`${String(value).padStart(pad, "0")}${suffix}`}</span>;
}

/** Pointer-follow glow: sets --mx/--my on the element (at most once per frame); CSS draws the light. */
const pending = new WeakMap<HTMLElement, { x: number; y: number }>();
export function spotlight(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  const target = event.currentTarget;
  const queued = pending.has(target);
  pending.set(target, { x: event.clientX, y: event.clientY });
  if (queued) return;
  requestAnimationFrame(() => {
    const point = pending.get(target);
    pending.delete(target);
    if (!point) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty("--mx", `${point.x - rect.left}px`);
    target.style.setProperty("--my", `${point.y - rect.top}px`);
  });
}

export function Aurora({ intense = false }: { intense?: boolean }) {
  return <div className={`aurora${intense ? " aurora-intense" : ""}`} aria-hidden="true"><span className="aurora-a" /><span className="aurora-b" /><span className="aurora-c" /><span className="grain" /></div>;
}

export function Shimmer({ className = "" }: { className?: string }) {
  return <span className={`shimmer ${className}`} aria-hidden="true" />;
}
