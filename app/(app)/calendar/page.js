import { getBusiness } from '@/lib/business';
import Link from 'next/link';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { config } from '@/lib/config';
import { dayKey, money, priceEx } from '@/lib/format';

// Date helpers on plain YYYY-MM-DD strings (no timezone surprises).
const parse = (d) => { const [y, m, day] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day, 12)); };
const iso = (dt) => dt.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = parse(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const mondayOf = (d) => { const wd = parse(d).getUTCDay() || 7; return addDays(d, 1 - wd); };
const monthStart = (d) => `${d.slice(0, 7)}-01`;
const addMonths = (d, n) => { const x = parse(monthStart(d)); x.setUTCMonth(x.getUTCMonth() + n); return iso(x); };
const monthEnd = (d) => addDays(addMonths(d, 1), -1);
const label = (d, opts) => parse(d).toLocaleDateString('en-AU', { timeZone: 'UTC', ...opts });
const toMins = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
const fmt12 = (mins) => { const h = Math.floor(mins / 60), m = mins % 60; return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
const hhmm = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

export default async function CalendarPage({ searchParams }) {
  // Check the sign-in at the same time as loading the data (faster); nothing is shown unless it passes.
  const auth = requireUser();
  auth.catch(() => {});
  const sp = await searchParams;
  const today = dayKey(new Date());
  const view = ['day', 'week', 'month'].includes(sp.view) ? sp.view : 'week';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date || '') ? sp.date : today;
  const tech = sp.tech === 'none' ? 'none' : parseInt(sp.tech, 10) || null;

  // Month view shows whole weeks (Monday to Sunday) around the month.
  const from = view === 'month' ? mondayOf(monthStart(date)) : view === 'week' ? mondayOf(date) : date;
  const to = view === 'month' ? addDays(mondayOf(monthEnd(date)), 6) : view === 'week' ? addDays(from, 6) : date;
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);

  const [{ gst }, techs, rows] = await Promise.all([
    getBusiness(),
    q(`SELECT id, name, color, work_start, work_end, work_days FROM technicians WHERE is_active ORDER BY name`),
    q(
      `SELECT b.id, b.duration_minutes, b.status, b.payment_status, b.price_cents, b.address, b.technician_id,
              to_char(b.starts_at AT TIME ZONE $1, 'YYYY-MM-DD') AS day,
              (extract(hour FROM b.starts_at AT TIME ZONE $1) * 60 + extract(minute FROM b.starts_at AT TIME ZONE $1))::int AS mins,
              c.name AS customer_name, s.name AS service_name, t.name AS technician_name, t.color
         FROM bookings b JOIN customers c ON c.id = b.customer_id
         LEFT JOIN services s ON s.id = b.service_id LEFT JOIN technicians t ON t.id = b.technician_id
        WHERE b.status <> 'cancelled'
          AND (b.starts_at AT TIME ZONE $1)::date BETWEEN $2::date AND $3::date
          ${tech === 'none' ? 'AND b.technician_id IS NULL' : tech ? 'AND b.technician_id = $4' : ''}
        ORDER BY b.starts_at`,
      [config.timezone, from, to, ...(tech && tech !== 'none' ? [tech] : [])]
    ),
  ]);

  const link = (over) => {
    const p = new URLSearchParams({ view, date, ...(tech ? { tech: String(tech) } : {}), ...over });
    for (const [k, v] of [...p.entries()]) if (v === '') p.delete(k);
    return `/calendar?${p}`;
  };
  const prev = view === 'month' ? addMonths(date, -1) : addDays(date, view === 'week' ? -7 : -1);
  const nextD = view === 'month' ? addMonths(date, 1) : addDays(date, view === 'week' ? 7 : 1);
  const title = view === 'month' ? label(date, { month: 'long', year: 'numeric' })
    : view === 'week'
      ? `${label(from, { day: 'numeric', month: 'short' })} – ${label(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : label(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const user = await auth;
  return (
    <>
      <div className="pagehead">
        <div><h1>Calendar</h1><div className="sub">{title} · {rows.length} job{rows.length === 1 ? '' : 's'}</div></div>
        <div className="row">
          <div className="seg">
            <Link href={link({ view: 'day' })} className={view === 'day' ? 'on' : ''}>Day</Link>
            <Link href={link({ view: 'week' })} className={view === 'week' ? 'on' : ''}>Week</Link>
            <Link href={link({ view: 'month' })} className={view === 'month' ? 'on' : ''}>Month</Link>
          </div>
          <Link className="btn grey sm" href={link({ date: prev })} aria-label="Previous">‹</Link>
          <Link className="btn grey sm" href={link({ date: today })}>Today</Link>
          <Link className="btn grey sm" href={link({ date: nextD })} aria-label="Next">›</Link>
          <form action="/calendar" className="row">
            <input type="hidden" name="view" value={view} />
            {tech && <input type="hidden" name="tech" value={tech} />}
            <input type="date" name="date" defaultValue={date} style={{ width: 160 }} />
            <button className="btn grey sm">Go</button>
          </form>
        </div>
      </div>

      <div className="tabs">
        <Link href={link({ tech: '' })} className={!tech ? 'on' : ''}>All technicians</Link>
        {techs.map((t) => (
          <Link key={t.id} href={link({ tech: String(t.id) })} className={tech === t.id ? 'on' : ''}>
            <span className="tdot" style={{ background: t.color }} />{t.name}
          </Link>
        ))}
        <Link href={link({ tech: 'none' })} className={tech === 'none' ? 'on' : ''}>Not assigned</Link>
      </div>

      {view === 'month' ? (
        <MonthView days={days} rows={rows} month={date.slice(0, 7)} today={today} link={link} tech={tech} showMoney={isOwner(user)} />
      ) : view === 'week' ? (
        <div className="week">
          {days.map((d) => {
            const items = rows.filter((r) => r.day === d);
            return (
              <div key={d} className={`wday ${d === today ? 'today' : ''}`}>
                <Link href={link({ view: 'day', date: d })} className="wdayhead">
                  <span>{label(d, { weekday: 'short' })}</span><strong>{label(d, { day: 'numeric' })}</strong>
                </Link>
                {items.map((b) => <JobCard key={b.id} b={b} />)}
                {!items.length && <div className="sub" style={{ padding: '6px 2px' }}>No jobs</div>}
                <Link className="wadd" href={`/bookings/new?date=${d}${tech && tech !== 'none' ? `&technician_id=${tech}` : ''}`}>+ Book</Link>
              </div>
            );
          })}
        </div>
      ) : (
        <DayView gst={gst} date={date} rows={rows} techs={tech === 'none' ? [] : tech ? techs.filter((t) => t.id === tech) : techs}
                 showUnassigned={!tech || tech === 'none'} />
      )}
    </>
  );
}

function MonthView({ days, rows, month, today, link, tech, showMoney }) {
  const MAX = 3;
  return (
    <div className="month">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="mhead">{d}</div>)}
      {days.map((d) => {
        const items = rows.filter((r) => r.day === d);
        const total = items.reduce((t, b) => t + (b.price_cents || 0), 0);
        return (
          <div key={d} className={`mday ${d.slice(0, 7) !== month ? 'other' : ''} ${d === today ? 'today' : ''}`}>
            <div className="row between">
              <Link href={link({ view: 'day', date: d })} className="mnum">{Number(d.slice(8))}</Link>
              {items.length > 0 && <span className="sub" style={{ fontSize: '.7rem' }}>{items.length}{showMoney ? ` · ${money(total)}` : ''}</span>}
            </div>
            {items.slice(0, MAX).map((b) => (
              <Link key={b.id} href={`/bookings/${b.id}`} className="mjob" title={`${b.customer_name} · ${b.service_name || 'Booking'} · ${b.technician_name || 'No technician'}`}>
                <span className="tdot" style={{ background: b.color || '#9aa3b2' }} />
                <span className="mtime">{fmt12(b.mins)}</span> {b.customer_name}
              </Link>
            ))}
            {items.length > MAX && <Link href={link({ view: 'day', date: d })} className="mmore">+{items.length - MAX} more</Link>}
            <Link href={`/bookings/new?date=${d}${tech && tech !== 'none' ? `&technician_id=${tech}` : ''}`} className="madd" title="Book this day">+</Link>
          </div>
        );
      })}
    </div>
  );
}

function JobCard({ b }) {
  return (
    <Link href={`/bookings/${b.id}`} className="job" style={{ borderLeftColor: b.color || '#9aa3b2' }}>
      <div className="row between"><strong>{fmt12(b.mins)}</strong>{b.payment_status === 'paid' ? <span className="badge green">Paid</span> : null}</div>
      <div className="jobname">{b.customer_name}</div>
      <div className="sub">{b.service_name || 'Booking'}</div>
      <div className="sub">{b.technician_name || <span style={{ color: 'var(--amber)' }}>No technician</span>}</div>
    </Link>
  );
}

function DayView({ gst, date, rows, techs, showUnassigned }) {
  const weekday = parse(date).getUTCDay() || 7;
  const cols = techs.map((t) => ({ ...t, works: t.work_days.split(',').map(Number).includes(weekday) }));
  if (showUnassigned) cols.push({ id: null, name: 'Not assigned', color: '#9aa3b2', works: true, work_start: '00:00', work_end: '23:59' });

  // Timeline from the earliest start to the latest finish (at least 7am–7pm).
  let start = 7 * 60, end = 19 * 60;
  for (const t of techs) { start = Math.min(start, toMins(t.work_start)); end = Math.max(end, toMins(t.work_end)); }
  for (const b of rows) { start = Math.min(start, b.mins); end = Math.max(end, b.mins + b.duration_minutes); }
  start = Math.floor(start / 60) * 60; end = Math.ceil(end / 60) * 60;
  const PX = 1.1; // pixels per minute
  const hours = [];
  for (let m = start; m < end; m += 60) hours.push(m);

  if (!cols.length) return <div className="card empty">No technicians yet. Add them in Settings → Technicians.</div>;

  return (
    <div className="card dayview" style={{ padding: 0 }}>
      <div className="dvhead" style={{ gridTemplateColumns: `64px repeat(${cols.length}, minmax(160px, 1fr))` }}>
        <div />
        {cols.map((c) => (
          <div key={c.id ?? 'none'} className="dvtech"><span className="tdot" style={{ background: c.color }} />{c.name}
            {c.id && <span className="sub">{c.works ? `${c.work_start}–${c.work_end}` : 'Day off'}</span>}</div>
        ))}
      </div>
      <div className="dvbody" style={{ gridTemplateColumns: `64px repeat(${cols.length}, minmax(160px, 1fr))`, height: (end - start) * PX }}>
        <div className="dvtimes">
          {hours.map((m) => <div key={m} style={{ top: (m - start) * PX }}>{fmt12(m)}</div>)}
        </div>
        {cols.map((c) => {
          const jobs = rows.filter((b) => (c.id ? b.technician_id === c.id : !b.technician_id));
          const ws = toMins(c.work_start), we = toMins(c.work_end);
          return (
            <div key={c.id ?? 'none'} className="dvcol">
              {hours.map((m) => <div key={m} className="dvline" style={{ top: (m - start) * PX }} />)}
              {c.id && c.works && <div className="dvwork" style={{ top: (Math.max(ws, start) - start) * PX, height: (Math.min(we, end) - Math.max(ws, start)) * PX }} />}
              {/* Click an empty half-hour to start a booking there */}
              {c.id && c.works && Array.from({ length: Math.max(0, Math.floor((Math.min(we, end) - Math.max(ws, start)) / 30)) }, (_, i) => Math.max(ws, start) + i * 30).map((m) => (
                <Link key={m} className="dvslot" title={`Book ${c.name} at ${fmt12(m)}`}
                  href={`/bookings/new?date=${date}&time=${hhmm(m)}&technician_id=${c.id}`}
                  style={{ top: (m - start) * PX, height: 30 * PX }}><span>+ {fmt12(m)}</span></Link>
              ))}
              {jobs.map((b) => (
                <Link key={b.id} href={`/bookings/${b.id}`} className="dvjob"
                  style={{ top: (b.mins - start) * PX, height: Math.max(26, b.duration_minutes * PX - 3), background: `${b.color || '#9aa3b2'}1f`, borderLeftColor: b.color || '#9aa3b2' }}>
                  <strong>{fmt12(b.mins)} – {fmt12(b.mins + b.duration_minutes)}</strong>
                  <div>{b.customer_name}</div>
                  <div className="sub">{b.service_name || 'Booking'}{b.address ? ` · ${b.address}` : ''}</div>
                  <div className="sub">{priceEx(b.price_cents, gst)}{b.payment_status === 'paid' ? ' · paid' : ''}</div>
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
