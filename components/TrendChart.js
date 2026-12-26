'use client';
import { useEffect, useRef, useState } from 'react';

const aud = (c) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(c / 100);
const METRICS = {
  leads: { label: 'Leads', title: 'Leads added', show: (v) => `${v} lead${v === 1 ? '' : 's'}` },
  jobs: { label: 'Jobs', title: 'Jobs booked', show: (v) => `${v} job${v === 1 ? '' : 's'}` },
  paid: { label: 'Money', title: 'Money received', show: aud },
};
const RANGES = { days: '30 days', weeks: '12 weeks', months: '12 months' };
const H = 210, TOP = 12, BOTTOM = 26;

const day = (d, opts) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-AU', { timeZone: 'UTC', ...opts });
function periodName(date, range) {
  if (range === 'months') return day(date, { month: 'long', year: 'numeric' });
  if (range === 'weeks') return `Week of ${day(date, { day: 'numeric', month: 'short' })}`;
  return day(date, { weekday: 'short', day: 'numeric', month: 'short' });
}
const tick = (date, range) => day(date, range === 'months' ? { month: 'short' } : { day: 'numeric', month: 'short' });

// A round number at or above the tallest bar that halves cleanly, for the scale on the left.
function niceMax(v, money) {
  const least = money ? 10000 : 2;
  if (v <= least) return least;
  const step = 10 ** Math.floor(Math.log10(v));
  const top = [1, 2, 4, 6, 8, 10].find((m) => m * step >= v) * step;
  return top % 2 ? top + 1 : top;
}

// Bar graph with a choice of figure and period. Hover, tap or use the arrow keys to read a bar.
export default function TrendChart() {
  const [metric, setMetric] = useState('leads');
  const [range, setRange] = useState('days');
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [table, setTable] = useState(false);
  const [at, setAt] = useState(null);
  const [width, setWidth] = useState(0);
  const box = useRef(null);

  useEffect(() => {
    let alive = true;
    const load = () => fetch(`/api/stats/trend?range=${range}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((d) => { if (alive) { setData(d); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [range]);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const m = METRICS[metric];
  const points = data?.points || [];
  const shown = data?.range || range; // keep the old graph's labels until the new period arrives
  const total = points.reduce((t, p) => t + p[metric], 0);
  const max = niceMax(Math.max(0, ...points.map((p) => p[metric])), metric === 'paid');
  const left = metric === 'paid' ? 58 : 34;
  const slot = points.length ? Math.max(0, width - left) / points.length : 0;
  const bar = Math.min(24, Math.max(2, slot - 3));
  const y = (v) => TOP + (H - TOP - BOTTOM) * (1 - v / max);
  const every = Math.max(1, Math.ceil(58 / (slot || 58)));
  const active = at != null ? points[at] : null;

  const point = (e) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - left;
    setAt(x < 0 || !slot ? null : Math.min(points.length - 1, Math.floor(x / slot)));
  };
  const key = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move || !points.length) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(points.length - 1, (i ?? points.length - (move < 0 ? 0 : 1)) + move)));
  };

  return (
    <div>
      <div className="row between charthead">
        <div>
          <h2>{m.title}</h2>
          <div className="bignum">{data ? (metric === 'paid' ? aud(total) : total) : '–'} <span className="sub">last {RANGES[shown]}</span></div>
        </div>
        <div className="row">
          <div className="seg" role="group" aria-label="What to show">
            {Object.entries(METRICS).map(([k, v]) => <button key={k} type="button" aria-pressed={k === metric} className={k === metric ? 'on' : ''} onClick={() => setMetric(k)}>{v.label}</button>)}
          </div>
          <div className="seg" role="group" aria-label="Time period">
            {Object.entries(RANGES).map(([k, v]) => <button key={k} type="button" aria-pressed={k === range} className={k === range ? 'on' : ''} onClick={() => { setRange(k); setAt(null); }}>{v}</button>)}
          </div>
          <button type="button" className="btn grey sm" onClick={() => setTable(!table)}>{table ? 'Graph' : 'Table'}</button>
        </div>
      </div>

      {failed && <div className="sub">Couldn’t refresh this graph. Trying again shortly.</div>}

      <div ref={box} className="trend" style={{ minHeight: H }}>
        {table ? (
          <div className="trendtable">
            <table>
              <thead><tr><th>Period</th><th>Leads</th><th>Jobs</th><th>Money</th></tr></thead>
              <tbody>{[...points].reverse().map((p) => <tr key={p.date}><td>{periodName(p.date, shown)}</td><td>{p.leads}</td><td>{p.jobs}</td><td>{aud(p.paid)}</td></tr>)}</tbody>
            </table>
          </div>
        ) : width > 0 && points.length > 0 && (
          <>
            <svg width={width} height={H} tabIndex={0} role="img" aria-label={`${m.title}, last ${RANGES[shown]}: ${m.show(total)} in total. Use the arrow keys to read each bar.`}
                 onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }} onKeyDown={key} onBlur={() => setAt(null)}>
              <defs><linearGradient id="barglow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#18a8c4" /><stop offset="1" stopColor="#1f6feb" /></linearGradient></defs>
              {[0, max / 2, max].map((v) => (
                <g key={v}>
                  <line x1={left} x2={width} y1={y(v)} y2={y(v)} className="gridline" />
                  <text x={left - 8} y={y(v) + 4} textAnchor="end">{metric === 'paid' ? aud(v) : v}</text>
                </g>
              ))}
              {active && <rect x={left + at * slot} y={TOP} width={slot} height={H - TOP - BOTTOM} className="barback" />}
              {points.map((p, i) => {
                const v = p[metric], x = left + i * slot + (slot - bar) / 2, h = y(0) - y(v), r = Math.min(4, h, bar / 2);
                return (
                  <g key={p.date}>
                    {v > 0 && <path key={`${metric}${shown}`} className={`tbar ${at != null && at !== i ? 'dim' : ''}`} style={{ '--i': i }}
                      d={`M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />}
                    {(points.length - 1 - i) % every === 0 && left + i * slot + slot / 2 > left + 14 && (
                      <text x={Math.min(width - 20, left + i * slot + slot / 2)} y={H - 6} textAnchor="middle">{tick(p.date, shown)}</text>
                    )}
                  </g>
                );
              })}
            </svg>
            {active && (
              <div className="tip" role="status" style={{ left: Math.max(70, Math.min(width - 70, left + (at + 0.5) * slot)), top: Math.max(50, y(active[metric])) }}>
                <b>{m.show(active[metric])}</b><br />{periodName(active.date, shown)}
              </div>
            )}
            {total === 0 && <div className="trendempty">Nothing in this period yet</div>}
          </>
        )}
      </div>
    </div>
  );
}
