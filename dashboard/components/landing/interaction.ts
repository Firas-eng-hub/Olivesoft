"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useReducedMotion, useSpring, type MotionValue } from "motion/react";

const spring = { stiffness: 220, damping: 22, mass: 0.6 };

/** True on devices with a precise pointer (mouse, trackpad) and motion allowed. */
export function useFinePointer() {
  const reduce = useReducedMotion();
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(pointer: fine)");
    const update = () => setFine(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return fine && !reduce;
}

/** Runs `fn` at most once per animation frame with the latest event. */
export function useFrameThrottle<T>(fn: (value: T) => void) {
  const latest = useRef<T | null>(null);
  const frame = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return (value: T) => {
    latest.current = value;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (latest.current !== null) fnRef.current(latest.current);
    });
  };
}

/** Element leans toward the cursor by up to `pull` px and springs back on leave. */
export function useMagnetic(pull = 8) {
  const enabled = useFinePointer();
  const x = useSpring(0, spring);
  const y = useSpring(0, spring);
  const move = useFrameThrottle((point: { cx: number; cy: number; el: HTMLElement }) => {
    const rect = point.el.getBoundingClientRect();
    const dx = (point.cx - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (point.cy - (rect.top + rect.height / 2)) / (rect.height / 2);
    x.set(Math.max(-1, Math.min(1, dx)) * pull);
    y.set(Math.max(-1, Math.min(1, dy)) * pull);
  });
  return {
    style: { x, y } as { x: MotionValue<number>; y: MotionValue<number> },
    handlers: enabled ? {
      onPointerMove: (event: PointerEvent<HTMLElement>) => move({ cx: event.clientX, cy: event.clientY, el: event.currentTarget }),
      onPointerLeave: () => { x.set(0); y.set(0); },
    } : {},
  };
}

/** Perspective tilt toward the cursor; `depth` gives an inner layer a parallax shift. */
export function useTilt(max = 8) {
  const enabled = useFinePointer();
  const rotateX = useSpring(0, spring);
  const rotateY = useSpring(0, spring);
  const shiftX = useSpring(0, spring);
  const shiftY = useSpring(0, spring);
  const move = useFrameThrottle((point: { cx: number; cy: number; el: HTMLElement }) => {
    const rect = point.el.getBoundingClientRect();
    const px = (point.cx - rect.left) / rect.width - 0.5;
    const py = (point.cy - rect.top) / rect.height - 0.5;
    rotateY.set(px * max * 2);
    rotateX.set(-py * max * 2);
    shiftX.set(px * 16);
    shiftY.set(py * 16);
  });
  const reset = () => { rotateX.set(0); rotateY.set(0); shiftX.set(0); shiftY.set(0); };
  return {
    style: { rotateX, rotateY, transformPerspective: 900 },
    layer: { x: shiftX, y: shiftY },
    handlers: enabled ? {
      onPointerMove: (event: PointerEvent<HTMLElement>) => move({ cx: event.clientX, cy: event.clientY, el: event.currentTarget }),
      onPointerLeave: reset,
    } : {},
  };
}
