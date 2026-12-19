// Works out which start times each technician has free on a given day,
// and checks that a booking never overlaps another job for the same technician.
import { config } from './config.js';
import { q, one } from './db.js';
import { getSettings } from './settings.js';

export const WEEKDAYS = [
  { n: 1, short: 'Mon' }, { n: 2, short: 'Tue' }, { n: 3, short: 'Wed' }, { n: 4, short: 'Thu' },
  { n: 5, short: 'Fri' }, { n: 6, short: 'Sat' }, { n: 7, short: 'Sun' },
];

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

// Free/taken start times for every active technician (or one) on `date` (YYYY-MM-DD, business timezone).
export async function getAvailability({ date, duration = 120, technicianId = null, excludeBookingId = 0 }) {
  if (!isDate(date)) throw new Error('Bad date');
  const st = await getSettings();
  const step = Math.max(5, parseInt(st.slot_minutes, 10) || 30);
  const buffer = Math.max(0, parseInt(st.buffer_minutes, 10) || 0);
  duration = Math.max(15, Math.min(24 * 60, parseInt(duration, 10) || 120));

  const techs = await q(
    `SELECT id, name, color, work_start, work_end, work_days FROM technicians
      WHERE is_active ${technicianId ? 'AND id = $1' : ''} ORDER BY name`,
    technicianId ? [technicianId] : []
  );

  const slots = await q(
    `WITH t AS (
       SELECT id, work_start, work_end FROM technicians
        WHERE is_active AND $2::int = ANY(string_to_array(work_days, ',')::int[])
          AND ($7::int IS NULL OR id = $7::int)
     ), s AS (
       SELECT t.id AS technician_id, gs AS local_start, (gs AT TIME ZONE $1) AS starts_at
         FROM t, generate_series(($3 || ' ' || t.work_start)::timestamp,
                                 ($3 || ' ' || t.work_end)::timestamp - make_interval(mins => $4),
                                 make_interval(mins => $5)) gs
     )
     SELECT s.technician_id, to_char(s.local_start, 'HH24:MI') AS time, s.starts_at,
            s.starts_at < now() AS past,
            NOT EXISTS (
              SELECT 1 FROM bookings b
               WHERE b.technician_id = s.technician_id AND b.status <> 'cancelled' AND b.id <> $6
                 AND tstzrange(b.starts_at - make_interval(mins => $8),
                               b.starts_at + make_interval(mins => b.duration_minutes + $8))
                     && tstzrange(s.starts_at, s.starts_at + make_interval(mins => $4))
            ) AS free
       FROM s ORDER BY s.technician_id, s.local_start`,
    [config.timezone, isoWeekday(date), date, duration, step, excludeBookingId || 0, technicianId || null, buffer]
  );

  const day = isoWeekday(date);
  return {
    date, duration, step, buffer,
    technicians: techs.map((t) => ({
      id: t.id, name: t.name, color: t.color,
      works: t.work_days.split(',').map(Number).includes(day),
      hours: `${t.work_start}–${t.work_end}`,
      slots: slots.filter((s) => s.technician_id === t.id)
        .map((s) => ({ time: s.time, free: s.free && !s.past, past: s.past })),
    })),
  };
}

function isoWeekday(date) {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return d === 0 ? 7 : d;
}

// Returns the clashing booking (if any) for this technician and time. Strict overlap, no travel buffer.
export async function findClash(db, { technicianId, startsLocal, duration, excludeId = 0 }) {
  if (!technicianId) return null;
  const r = await db.query(
    `SELECT b.id, b.starts_at, b.duration_minutes, c.name AS customer_name
       FROM bookings b JOIN customers c ON c.id = b.customer_id
      WHERE b.technician_id = $1 AND b.status <> 'cancelled' AND b.id <> $2
        AND tstzrange(b.starts_at, b.starts_at + make_interval(mins => b.duration_minutes))
            && tstzrange(($3::timestamp AT TIME ZONE $4), ($3::timestamp AT TIME ZONE $4) + make_interval(mins => $5))
      LIMIT 1`,
    [technicianId, excludeId || 0, startsLocal, config.timezone, duration]
  );
  return r.rows[0] || null;
}

export async function technicianOptions() {
  return q(`SELECT id, name, color, is_active FROM technicians ORDER BY is_active DESC, name`);
}

export { one };
