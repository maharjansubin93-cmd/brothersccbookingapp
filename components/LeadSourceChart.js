'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

const PERIODS = [
  { days: 0, label: 'Today' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '12 months' },
];

const aud = (c) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(c / 100);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// Live bar chart: how many leads came from each source. Refreshes every 20 seconds.
export default function LeadSourceChart({ initial }) {
  const [days, setDays] = useState(initial?.days ?? 30);
  const [data, setData] = useState(initial);
  const [table, setTable] = useState(false);
  const [tip, setTip] = useState(null);
  const box = useRef(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/stats/sources?days=${days}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (alive && d) setData(d); })
        .catch(() => {});
    if (!initial || days !== initial.days) load();
    const t = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = data?.sources || [];
  const total = data?.total || 0;
  const max = Math.max(1, ...rows.map((r) => r.leads));

  const show = (e, r) => {
    const b = box.current.getBoundingClientRect();
    setTip({ x: e.clientX - b.left, y: e.clientY - b.top, r });
  };

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h2 style={{ marginBottom: 2 }}>Where leads are coming from</h2>
          <div className="row" style={{ gap: 12 }}>
            <span className="sub"><strong style={{ color: 'var(--ink)' }}>{total}</strong> lead{total === 1 ? '' : 's'} · {PERIODS.find((p) => p.days === days)?.label.toLowerCase()}</span>
            <span className="live">Live</span>
          </div>
        </div>
        <div className="row">
          <div className="seg" role="tablist" aria-label="Time period">
            {PERIODS.map((p) => (
              <button key={p.days} type="button" className={p.days === days ? 'on' : ''} onClick={() => setDays(p.days)}>{p.label}</button>
            ))}
          </div>
          <button type="button" className="btn grey sm" onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button>
        </div>
      </div>

      {!rows.length && <div className="empty">No leads in this period yet. They appear here as soon as staff add them.</div>}

      {rows.length > 0 && !table && (
        <div className="srcchart" ref={box} style={{ position: 'relative' }} onMouseLeave={() => setTip(null)}>
          {rows.map((r, i) => (
            <Link key={r.source} href={`/leads?source=${r.source}`} className="srcrow" style={{ '--i': i }} onMouseMove={(e) => show(e, r)}
                 onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(), o = box.current.getBoundingClientRect(); setTip({ x: b.left - o.left + 260, y: b.top - o.top, r }); }}
                 onBlur={() => setTip(null)}
                 aria-label={`${r.label}: ${r.leads} leads, ${r.booked} booked. Open these leads.`}>
              <span className="nm">{r.label}</span>
              <div className="srctrack">
                <div className="srcbar" style={{ width: `calc(${(r.leads / max) * 100}% - 40px)` }} />
                <span className="srcval">{r.leads}</span>
              </div>
            </Link>
          ))}
          {tip && (
            <div className="tip" style={{ left: Math.max(90, Math.min(tip.x, (box.current?.offsetWidth || 400) - 90)), top: tip.y - 8 }}>
              <b>{tip.r.label}</b><br />
              {tip.r.leads} lead{tip.r.leads === 1 ? '' : 's'} · {pct(tip.r.leads, total)}% of all<br />
              {tip.r.booked} booked ({pct(tip.r.booked, tip.r.leads)}%) · {aud(tip.r.paid_cents)} paid<br />Click to see these leads
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && table && (
        <table>
          <thead><tr><th>Source</th><th style={{ textAlign: 'right' }}>Leads</th><th style={{ textAlign: 'right' }}>Share</th><th style={{ textAlign: 'right' }}>Booked</th><th style={{ textAlign: 'right' }}>Paid</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.source}>
                <td>{r.label}</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.leads}</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct(r.leads, total)}%</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.booked} ({pct(r.booked, r.leads)}%)</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{aud(r.paid_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
