"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useReducedMotion } from "motion/react";
import { markDots, markLeaf } from "@/components/brand/OliveMark";

type Mode = "hero" | "converge";
const COLORS = ["#51e9b8", "#12d9c8", "#13a6da"];
const ALPHAS = [0.35, 0.6, 0.95];
const REPEL = 140;

/** Points that fill the OliveSoft mark (dots plus leaf), in mark units (52 × 58). */
function markPoints(count: number) {
  const points: [number, number][] = [];
  const perDot = 6;
  for (const [cx, cy, r] of markDots) {
    for (let k = 0; k < perDot; k++) {
      const a = (k / perDot) * Math.PI * 2;
      const rr = k === 0 ? 0 : r * 0.65;
      points.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  }
  if (typeof document !== "undefined") {
    const probe = document.createElement("canvas").getContext("2d");
    const path = new Path2D(markLeaf);
    let guard = 0;
    while (points.length < count && probe && guard++ < 20000) {
      const x = 30 + Math.random() * 18, y = 2 + Math.random() * 54;
      if (probe.isPointInPath(path, x, y)) points.push([x, y]);
    }
  }
  return points.slice(0, count);
}

export default function SignalField({ mode, targetRef, className = "" }: { mode: Mode; targetRef: RefObject<HTMLElement | null>; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !host || !ctx) return;

    let width = 0, height = 0, dpr = 1, count = 0;
    let x = new Float32Array(0), y = new Float32Array(0), vx = new Float32Array(0), vy = new Float32Array(0);
    let tx = new Float32Array(0), ty = new Float32Array(0), bucket = new Uint8Array(0), size = new Float32Array(0);
    const pointer = { x: -9999, y: -9999, active: false };
    const pulses: { x: number; y: number; age: number }[] = [];
    let running = false, visible = true, onScreen = true, frame = 0, formed = mode === "hero";
    let target = { x: 0, y: 0, scale: 1 };

    const readTarget = () => {
      const t = targetRef.current?.getBoundingClientRect();
      const c = canvas.getBoundingClientRect();
      if (!t) { target = { x: width / 2, y: height / 2, scale: 3 }; return; }
      const scale = Math.min(t.width / 52, t.height / 58);
      target = { x: t.left - c.left + t.width / 2, y: t.top - c.top + t.height / 2, scale };
    };

    const spawnEdge = (i: number) => {
      const side = Math.floor(Math.random() * 4);
      x[i] = side === 0 ? -10 : side === 1 ? width + 10 : Math.random() * width;
      y[i] = side === 2 ? -10 : side === 3 ? height + 10 : Math.random() * height;
      vx[i] = 0; vy[i] = 0;
    };

    const setup = () => {
      const rect = host.getBoundingClientRect();
      width = rect.width; height = rect.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const area = width * height;
      count = mode === "hero" ? Math.round(Math.min(520, Math.max(160, area / 2600))) : 380;
      x = new Float32Array(count); y = new Float32Array(count); vx = new Float32Array(count); vy = new Float32Array(count);
      tx = new Float32Array(count); ty = new Float32Array(count); bucket = new Uint8Array(count); size = new Float32Array(count);
      readTarget();
      const shape = mode === "converge" ? markPoints(count) : [];
      for (let i = 0; i < count; i++) {
        x[i] = Math.random() * width; y[i] = Math.random() * height;
        bucket[i] = Math.floor(Math.random() * 3) * 3 + Math.floor(Math.random() * 3);
        size[i] = 0.8 + Math.random() * 1.6;
        if (shape[i]) { tx[i] = shape[i][0]; ty[i] = shape[i][1]; bucket[i] = (shape[i][1] < 20 ? 0 : shape[i][1] < 40 ? 1 : 2) * 3 + 2; size[i] = 1.4 + Math.random(); }
      }
    };

    const step = () => {
      readTarget();
      const { x: cx, y: cy, scale } = target;
      for (let p = pulses.length - 1; p >= 0; p--) { pulses[p].age += 1; if (pulses[p].age > 70) pulses.splice(p, 1); }
      for (let i = 0; i < count; i++) {
        let ax = 0, ay = 0;
        if (mode === "hero") {
          // Drift toward the mark with a gentle swirl; absorbed particles respawn at an edge.
          const dx = cx - x[i], dy = cy - y[i];
          const d = Math.hypot(dx, dy) || 1;
          ax += (dx / d) * 0.035 + (-dy / d) * 0.02;
          ay += (dy / d) * 0.035 + (dx / d) * 0.02;
          if (d < 26 * scale * 0.5) spawnEdge(i);
        } else if (formed) {
          const gx = cx + (tx[i] - 26) * scale, gy = cy + (ty[i] - 29) * scale;
          ax += (gx - x[i]) * 0.012; ay += (gy - y[i]) * 0.012;
        }
        if (pointer.active) {
          const dx = x[i] - pointer.x, dy = y[i] - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < REPEL && d > 0.1) { const f = (1 - d / REPEL) * 1.6; ax += (dx / d) * f; ay += (dy / d) * f; }
        }
        for (const pulse of pulses) {
          const dx = x[i] - pulse.x, dy = y[i] - pulse.y;
          const d = Math.hypot(dx, dy) || 1, ring = pulse.age * 9;
          if (Math.abs(d - ring) < 28) { const f = 2.4 * (1 - pulse.age / 70); ax += (dx / d) * f; ay += (dy / d) * f; }
        }
        const damping = mode === "converge" && formed ? 0.86 : 0.95;
        vx[i] = (vx[i] + ax) * damping; vy[i] = (vy[i] + ay) * damping;
        const speed = Math.hypot(vx[i], vy[i]);
        if (speed > 9) { vx[i] *= 9 / speed; vy[i] *= 9 / speed; }
        x[i] += vx[i]; y[i] += vy[i];
        if (mode === "converge" && !formed) { x[i] += Math.sin((frame + i) * 0.01) * 0.3; }
      }
      frame++;
    };

    const draw = () => {
      // Partial clear in the page color leaves short motion trails.
      ctx.globalAlpha = 1;
      ctx.fillStyle = document.documentElement.dataset.theme === "light" ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.28)";
      ctx.fillRect(0, 0, width, height);
      for (let b = 0; b < 9; b++) {
        ctx.beginPath();
        for (let i = 0; i < count; i++) if (bucket[i] === b) { ctx.moveTo(x[i] + size[i], y[i]); ctx.arc(x[i], y[i], size[i], 0, Math.PI * 2); }
        ctx.globalAlpha = ALPHAS[b % 3];
        ctx.fillStyle = COLORS[Math.floor(b / 3)];
        ctx.fill();
      }
      ctx.lineWidth = 1.5;
      for (const pulse of pulses) {
        ctx.globalAlpha = Math.max(0, 0.5 * (1 - pulse.age / 70));
        ctx.strokeStyle = "#12d9c8";
        ctx.beginPath(); ctx.arc(pulse.x, pulse.y, pulse.age * 9, 0, Math.PI * 2); ctx.stroke();
      }
    };

    const loop = () => {
      if (!running) return;
      step(); draw();
      requestAnimationFrame(loop);
    };
    const start = () => { if (running || reduce || !visible || !onScreen) return; running = true; requestAnimationFrame(loop); };
    const stop = () => { running = false; };

    setup();
    if (reduce) {
      // One still frame: the formed mark, or a calm field.
      if (mode === "converge") { formed = true; for (let k = 0; k < 400; k++) step(); }
      ctx.clearRect(0, 0, width, height); draw();
    }

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left; pointer.y = event.clientY - rect.top;
      pointer.active = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= width && pointer.y <= height;
    };
    const onLeave = () => { pointer.active = false; };
    const onUp = (event: PointerEvent) => { if (event.pointerType !== "mouse") pointer.active = false; };
    const onDown = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left, py = event.clientY - rect.top;
      if (px >= 0 && py >= 0 && px <= width && py <= height) pulses.push({ x: px, y: py, age: 0 });
    };
    const resize = new ResizeObserver(() => { setup(); if (reduce) draw(); });
    resize.observe(host);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen && mode === "converge") formed = true;
      if (onScreen) start(); else stop();
    }, { threshold: 0.15 });
    seen.observe(canvas);
    const onVisibility = () => { visible = document.visibilityState === "visible"; if (visible) start(); else stop(); };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => {
      stop(); resize.disconnect(); seen.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mode, targetRef, reduce]);

  return <canvas ref={canvasRef} className={`signal-field ${className}`} aria-hidden="true" />;
}
