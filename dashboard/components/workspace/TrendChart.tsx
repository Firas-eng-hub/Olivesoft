const monthShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLong = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function niceAxis(max: number) {
  const raw = max / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((multiple) => multiple * magnitude).find((candidate) => candidate >= raw) ?? magnitude * 10;
  const top = Math.ceil(max / step) * step;
  return [top, top - step, top - 2 * step, top - 3 * step];
}

/** Monthly detected opportunities (bars) with the running total (line). Clicking a month filters the pipeline. */
export default function TrendChart({ counts, months, years, currentMonthIndex, onMonth }: {
  counts: number[]; months: number[]; years: number[]; currentMonthIndex: number; onMonth: (year: number, month: number) => void;
}) {
  const now = new Date();
  const axis = niceAxis(Math.max(1, ...counts));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const cumulative: number[] = [];
  counts.reduce((sum, count, index) => { cumulative[index] = sum + count; return sum + count; }, 0);
  const lineAxis = niceAxis(Math.max(1, cumulative[cumulative.length - 1] ?? 1))[0];
  const endIdx = counts.reduce((last, count, index) => (count > 0 ? index : last), -1);
  const x = (index: number) => ((index + 0.5) / counts.length) * 100;
  const y = (value: number) => 100 - (value / lineAxis) * 100;
  const points = cumulative.slice(0, endIdx + 1).map((value, index) => `${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
  return <div className="trend" key={`${years[0]}-${months[0]}`}>
    <div className="trend-plot">
      <div className="trend-grid" aria-hidden="true">{axis.map((value) => <span key={value} data-label={String(value)} />)}</div>
      {endIdx > 0 && <svg className="trend-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#12d9c8" stopOpacity=".22" /><stop offset="1" stopColor="#12d9c8" stopOpacity="0" /></linearGradient></defs>
        <polygon className="trend-area" points={`${x(0)},100 ${points} ${x(endIdx)},100`} fill="url(#trend-fill)" />
        <polyline className="trend-path" points={points} pathLength={1} />
      </svg>}
      {counts.map((count, index) => {
        const year = years[index], month = months[index];
        const isFuture = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth());
        return <button className="trend-col" key={`${year}-${month}`} disabled={isFuture} onClick={() => onMonth(year, month)} aria-label={`${monthLong[month]} ${year}: ${count} opportunit${count === 1 ? "y" : "ies"}`}>
          <span className={`trend-bar${isFuture ? " future" : count === 0 ? " zero" : ""}`} style={{ height: count > 0 ? `${Math.max(6, (count / axis[0]) * 100)}%` : undefined, animationDelay: `${index * 50}ms` }}>
            {count > 0 && <span className="trend-value">{count}</span>}
          </span>
          {!isFuture && <span className="trend-tip">{monthLong[month]} · {count}</span>}
        </button>;
      })}
      {endIdx > 0 && <span className="trend-end" style={{ left: `${x(endIdx)}%`, top: `${y(cumulative[endIdx])}%` }}><em>{cumulative[endIdx]}</em></span>}
    </div>
    <div className="trend-months" aria-hidden="true">{counts.map((_, index) => {
      const year = years[index], short = monthShort[months[index]];
      return <span key={`${year}-${months[index]}`} className={index === currentMonthIndex ? "current" : ""}><span className="month-full">{year !== now.getFullYear() ? `${short} ${String(year).slice(2)}` : short}</span><span className="month-letter">{short[0]}</span></span>;
    })}</div>
    {total < 3 && <p className="trend-low">Little activity detected so far. New notices appear here as discovery runs.</p>}
  </div>;
}
