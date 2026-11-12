import { useId } from "react";

// Exact geometry of public/olivesoft-symbol.svg (viewBox 52×58); only an optional entrance animation is added.
export const markDots: [number, number, number][] = [
  [26, 4, 2.1], [19, 7, 2], [13, 11, 1.8], [9, 16, 1.7],
  [22, 12, 2.2], [16, 16, 2], [10, 22, 2], [5, 27, 1.5],
  [25, 20, 2.3], [18, 23, 2.2], [12, 28, 2.1], [6, 33, 1.7],
  [26, 28, 2.3], [19, 31, 2.2], [13, 36, 2.1], [8, 41, 1.7],
  [25, 36, 2.2], [19, 40, 2], [13, 45, 1.9], [20, 48, 1.7],
  [25, 45, 2], [26, 52, 1.8],
];
export const markLeaf = "M31 3c8 2 14 8 16 17 4 16-4 29-17 35V42c7-4 11-10 12-17-4 5-8 7-12 8v-8c6-2 10-8 10-15-3 4-6 7-10 8V4l1-1Z";

export default function OliveMark({ size = 34, animate = false, breathe = false, className = "" }: { size?: number; animate?: boolean; breathe?: boolean; className?: string }) {
  const id = `olive-${useId().replace(/:/g, "")}`;
  return <svg className={`olive-mark${animate ? " olive-animate" : ""}${breathe ? " olive-breathe" : ""} ${className}`} width={size} height={size * 58 / 52} viewBox="0 0 52 58" fill="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="6" y1="8" x2="44" y2="52" gradientUnits="userSpaceOnUse"><stop stopColor="#51E9B8" /><stop offset=".55" stopColor="#12D9C8" /><stop offset="1" stopColor="#13A6DA" /></linearGradient></defs>
    <g fill={`url(#${id})`}>
      {markDots.map(([cx, cy, r], index) => <circle key={index} cx={cx} cy={cy} r={r} style={animate ? { animationDelay: `${index * 32}ms` } : undefined} />)}
      <path className="olive-leaf" d={markLeaf} />
    </g>
  </svg>;
}

export function Wordmark({ size = 30, animate = false, tagline = true }: { size?: number; animate?: boolean; tagline?: boolean }) {
  return <span className="wordmark"><OliveMark size={size} animate={animate} /><span className="wordmark-text">Olive<strong>Branch</strong>{tagline && <small>Intelligence</small>}</span></span>;
}
