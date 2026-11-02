const monthShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLong = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function niceAxis(max: number) {
  const raw = max / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((multiple) => multiple * magnitude).find((candidate) => candidate >= raw) ?? magnitude * 10;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let value = top; value >= 0; value -= step) ticks.push(Math.round(value * 100) / 100);
  return { top, ticks };
}

/**
 * Opportunities detected per month. Bars keep their DOM identity across period switches and
 * live refreshes, so heights glide to new values instead of the chart re-mounting.
 */
export default function TrendChart({ counts, months, years, currentMonthIndex, onMonth }: {
  counts: number[]; months: number[]; years: number[]; currentMonthIndex: number; onMonth: (year: number, month: number) => void;
}) {
  const now = new Date();
  const axis = niceAxis(Math.max(1, ...counts));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const peak = Math.max(...counts);
  return <div className="trend">
    <div className="trend-plot">
      <div className="trend-grid" aria-hidden="true">{axis.ticks.map((value) => <span key={value} data-label={String(value)} />)}</div>
      {counts.map((count, index) => {
        const year = years[index], month = months[index];
        const isFuture = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth());
        const height = count > 0 ? Math.max(4, (count / axis.top) * 100) : 0;
        const tone = isFuture ? " future" : count === 0 ? " zero" : count === peak ? " peak" : "";
        return <button className={`trend-col${index === currentMonthIndex ? " current" : ""}`} key={index} disabled={isFuture} onClick={() => onMonth(year, month)} aria-label={`${monthLong[month]} ${year}: ${count} opportunit${count === 1 ? "y" : "ies"}`}>
          <span className={`trend-bar${tone}`} style={{ "--h": `${height}%`, "--i": index } as React.CSSProperties}>
            {count > 0 && <span className="trend-value">{count}</span>}
          </span>
          {!isFuture && <span className="trend-tip"><strong>{count}</strong> {monthLong[month]} {year}</span>}
        </button>;
      })}
    </div>
    <div className="trend-months" aria-hidden="true">{counts.map((_, index) => {
      const year = years[index], short = monthShort[months[index]];
      return <span key={index} className={index === currentMonthIndex ? "current" : ""}><span className="month-full">{year !== now.getFullYear() ? `${short} ${String(year).slice(2)}` : short}</span><span className="month-letter">{short[0]}</span></span>;
    })}</div>
    {total < 3 && <p className="trend-low">Little activity detected so far. New notices appear here as discovery runs.</p>}
  </div>;
}
