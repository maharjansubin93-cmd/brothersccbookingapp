'use client';
import { useEffect, useState } from 'react';

const fmtDay = (d) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day, 12)).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
};
const fmt12 = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const addDays = (d, n) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day + n, 12)).toISOString().slice(0, 10);
};

// Booking form: service, then date → free times for each technician → click one to book it.
// The server double-checks for clashes when saving, so two people can't grab the same slot.
export default function BookingFields({ services, technicians, d = {}, bookingId = 0, today }) {
  const [serviceId, setServiceId] = useState(String(d.service_id || ''));
  const [price, setPrice] = useState(d.price ?? '');
  const [duration, setDuration] = useState(String(d.duration ?? ''));
  const [date, setDate] = useState(d.date || today);
  const [techId, setTechId] = useState(String(d.technician_id || ''));
  const [time, setTime] = useState(d.time || '');
  const [avail, setAvail] = useState(null);
  const [loading, setLoading] = useState(false);

  const onService = (e) => {
    setServiceId(e.target.value);
    const s = services.find((x) => String(x.id) === e.target.value);
    if (s) { setPrice((s.price_cents / 100).toFixed(2)); setDuration(String(s.duration_minutes)); }
  };

  const dur = parseInt(duration, 10) || 120;
  useEffect(() => {
    if (!date) return;
    let alive = true;
    setLoading(true);
    const p = new URLSearchParams({ date, duration: String(dur), exclude: String(bookingId || 0) });
    fetch(`/api/availability?${p}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (alive) { setAvail(data); setLoading(false); } })
      .catch(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [date, dur, bookingId]);

  const pick = (t, s) => { setTechId(String(t.id)); setTime(s.time); };
  const shown = (avail?.technicians || []).filter((t) => !techId || String(t.id) === techId);
  const chosenTech = technicians.find((t) => String(t.id) === techId);
  const chosenSlot = avail?.technicians.find((t) => String(t.id) === techId)?.slots.find((s) => s.time === time);
  const outsideSlots = techId && time && !chosenSlot;

  return (
    <>
      <div className="fields">
        <div className="field"><label>Service</label>
          <select name="service_id" value={serviceId} onChange={onService}>
            <option value="">— Choose —</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field"><label>How long (minutes)</label>
          <input type="number" name="duration_minutes" min="15" step="15" value={duration} placeholder="120" onChange={(e) => setDuration(e.target.value)} />
        </div>
      </div>

      <div className="picker">
        <div className="row between" style={{ marginBottom: 10 }}>
          <div className="row">
            <button type="button" className="btn grey sm" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">‹</button>
            <input type="date" name="date" value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} style={{ width: 170 }} required />
            <button type="button" className="btn grey sm" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">›</button>
            <strong style={{ marginLeft: 6 }}>{fmtDay(date)}</strong>
          </div>
          <select name="technician_id" value={techId} onChange={(e) => setTechId(e.target.value)} style={{ width: 220 }}>
            <option value="">All technicians / not assigned</option>
            {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}{t.is_active ? '' : ' (inactive)'}</option>)}
          </select>
        </div>

        {!technicians.length && (
          <p className="sub">No technicians yet. An owner can add them in <a href="/settings?tab=technicians">Settings → Technicians</a>. You can still type a time below.</p>
        )}
        {loading && !avail && <p className="sub">Checking free times…</p>}

        <div className="slots">
          {shown.map((t) => {
            const free = t.slots.filter((s) => s.free);
            return (
              <div key={t.id} className="slotrow">
                <div className="slottech"><span className="tdot" style={{ background: t.color }} />{t.name}<span className="sub">{t.works ? t.hours : 'Day off'}</span></div>
                <div className="slotchips">
                  {t.works && !free.length && <span className="sub">Fully booked</span>}
                  {!t.works && <span className="sub">Not working this day</span>}
                  {t.slots.map((s) => (
                    <button key={s.time} type="button" disabled={!s.free}
                      className={`chip ${String(t.id) === techId && s.time === time ? 'on' : ''}`}
                      title={s.past ? 'In the past' : s.free ? `Book ${t.name} at ${fmt12(s.time)}` : 'Taken'}
                      onClick={() => pick(t, s)}>{fmt12(s.time)}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="row" style={{ marginTop: 12, gap: 14 }}>
          <div className="row"><label style={{ margin: 0 }}>Start time</label>
            <input type="time" name="time" value={time} step="300" onChange={(e) => setTime(e.target.value)} style={{ width: 130 }} required />
          </div>
          {time && (
            <span className={`badge ${outsideSlots ? 'amber' : 'teal'}`}>
              {chosenTech ? chosenTech.name : 'Not assigned'} · {fmtDay(date)} · {fmt12(time)}
              {outsideSlots ? ' · outside the suggested times (still checked for clashes)' : ''}
            </span>
          )}
        </div>
        {avail && <p className="sub" style={{ marginTop: 6, marginBottom: 0 }}>
          Showing {avail.step}-minute start times that fit a {avail.duration}-minute job{avail.buffer ? `, with ${avail.buffer} min travel time between jobs` : ''}. Greyed-out times are taken.
        </p>}
      </div>

      <div className="fields" style={{ marginTop: 14 }}>
        <div className="field"><label>Price ($, inc GST)</label><input name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" /></div>
        <div className="field"><label>Address</label><input name="address" defaultValue={d.address || ''} /></div>
      </div>
      <div className="field"><label>Job notes (rooms, pests, stains, access, parking…)</label><textarea name="notes" defaultValue={d.notes || ''} /></div>
    </>
  );
}
