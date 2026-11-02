"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { motion, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { FileTextIcon, MagnifyingGlassIcon, TargetIcon } from "@phosphor-icons/react";
import { markDots, markLeaf } from "@/components/brand/OliveMark";
import { useFinePointer } from "./interaction";

const ease = [0.22, 1, 0.36, 1] as const;
export const MARK_SCALE = 6;
const RADIUS = 150;
const PUSH = 46;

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
const scatter = markDots.map((_, index) => {
  const angle = index * 2.39996;
  const radius = 170 + ((index * 53) % 130);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.8 };
});

type Springs = { x: MotionValue<number>; y: MotionValue<number> };

function Dot({ index, progress, still, register }: { index: number; progress: MotionValue<number>; still: boolean; register: (index: number, springs: Springs) => void }) {
  const [cx, cy, r] = markDots[index];
  const out = scatter[index];
  const driftX = useTransform(progress, [0, 1], [0, still ? 0 : out.x * 0.9]);
  const driftY = useTransform(progress, [0, 1], [0, still ? 0 : out.y * 0.9]);
  const pushX = useSpring(0, { stiffness: 170, damping: 14, mass: 0.5 });
  const pushY = useSpring(0, { stiffness: 170, damping: 14, mass: 0.5 });
  useEffect(() => register(index, { x: pushX, y: pushY }), [index, pushX, pushY, register]);
  const size = r * 2 * MARK_SCALE;
  return <motion.span className="mark-dot-wrap" style={{ left: cx * MARK_SCALE - size / 2, top: cy * MARK_SCALE - size / 2, width: size, height: size, x: driftX, y: driftY }}>
    <motion.span className="mark-dot-push" style={{ x: pushX, y: pushY }}>
      <motion.span className="mark-dot" style={{ background: logoColor(cx, cy) }}
        initial={{ opacity: 0, x: out.x, y: out.y, scale: 0.35 }} animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
        transition={{ duration: 1.3, delay: 0.25 + index * 0.035, ease }} />
    </motion.span>
  </motion.span>;
}

const chips = [
  { label: "New notice", detail: "TED", className: "chip-a", icon: <MagnifyingGlassIcon size={14} weight="bold" /> },
  { label: "Fit 82%", detail: "Matched", className: "chip-b", icon: <TargetIcon size={14} weight="bold" /> },
  { label: "Proposal ready", detail: "PPTX · PDF", className: "chip-c", icon: <FileTextIcon size={14} weight="bold" /> },
];

/** The hero logo: dots fly in, dodge the cursor, and drift apart as the hero scrolls away. */
const MagneticMark = forwardRef<HTMLDivElement, { progress: MotionValue<number> }>(function MagneticMark({ progress }, ref) {
  const reduce = useReducedMotion() ?? false;
  const fine = useFinePointer();
  const stage = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => stage.current as HTMLDivElement);
  const springs = useRef<Springs[]>([]);
  const register = useRef((index: number, value: Springs) => { springs.current[index] = value; }).current;
  const leafOpacity = useTransform(progress, [0, 0.6], [1, reduce ? 1 : 0]);
  const ringRotate = useTransform(progress, [0, 1], [0, reduce ? 0 : 40]);

  useEffect(() => {
    if (!fine) return;
    let frame = 0, px = 0, py = 0;
    const apply = () => {
      frame = 0;
      const node = stage.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const k = rect.width / (52 * MARK_SCALE);
      markDots.forEach(([cx, cy], index) => {
        const spring = springs.current[index];
        if (!spring) return;
        const dx = rect.left + cx * MARK_SCALE * k - px, dy = rect.top + cy * MARK_SCALE * k - py;
        const d = Math.hypot(dx, dy);
        const f = d < RADIUS ? (1 - d / RADIUS) ** 2 * PUSH : 0;
        spring.x.set(d ? (dx / d) * f : 0);
        spring.y.set(d ? (dy / d) * f : 0);
      });
    };
    const onMove = (event: PointerEvent) => { px = event.clientX; py = event.clientY; if (!frame) frame = requestAnimationFrame(apply); };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => { window.removeEventListener("pointermove", onMove); cancelAnimationFrame(frame); };
  }, [fine]);

  return <div className="mark" aria-hidden="true">
    <motion.span className="mark-ring ring-1" style={{ rotate: ringRotate }} />
    <span className="mark-ring ring-2" />
    <div className="mark-stage" ref={stage} style={{ width: 52 * MARK_SCALE, height: 58 * MARK_SCALE }}>
      {markDots.map((_, index) => <Dot key={index} index={index} progress={progress} still={reduce} register={register} />)}
      <motion.svg className="mark-leaf" viewBox="0 0 52 58" style={{ opacity: leafOpacity }}>
        <defs><linearGradient id="lp-leaf" x1="6" y1="8" x2="44" y2="52" gradientUnits="userSpaceOnUse"><stop stopColor="#51E9B8" /><stop offset=".55" stopColor="#12D9C8" /><stop offset="1" stopColor="#13A6DA" /></linearGradient></defs>
        <motion.path d={markLeaf} fill="url(#lp-leaf)" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.9, delay: 1.25, ease }} />
      </motion.svg>
    </div>
    {chips.map((chip, index) => <motion.span key={chip.label} className={`mark-chip-pos ${chip.className}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 1.6 + index * 0.15, ease }}>
      <span className="mark-chip"><span className="mark-chip-icon">{chip.icon}</span><span><span className="title-5">{chip.label}</span><span className="caption-5">{chip.detail}</span></span></span>
    </motion.span>)}
  </div>;
});

export default MagneticMark;
