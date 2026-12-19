// The activity history on each lead: what changed, when, and which staff member did it.
import { q } from './db.js';

export async function logActivity({ customerId = null, bookingId = null, invoiceId = null, userId = null, action, details = null }) {
  try {
    if (!customerId && bookingId) {
      const r = await q(`SELECT customer_id FROM bookings WHERE id = $1`, [bookingId]);
      customerId = r[0]?.customer_id || null;
    }
    await q(
      `INSERT INTO activity_log (customer_id, booking_id, invoice_id, user_id, action, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [customerId, bookingId, invoiceId, userId, action, details ? String(details).slice(0, 2000) : null]
    );
  } catch (e) {
    console.error('[activity] could not record:', e.message); // never block the real action
  }
}

// "Price: $220.00 → $260.00; Technician: none → Ben" for the fields that changed.
export function describeChanges(before, after, fields) {
  const out = [];
  for (const [key, label, fmt = (v) => v] of fields) {
    const a = before?.[key] ?? null, b = after?.[key] ?? null;
    const same = a instanceof Date || b instanceof Date ? new Date(a || 0).getTime() === new Date(b || 0).getTime() : String(a ?? '') === String(b ?? '');
    if (!same) {
      const show = (v) => (v === null || v === undefined || v === '' ? 'empty' : String(fmt(v)).slice(0, 80));
      out.push(`${label}: ${show(a)} → ${show(b)}`);
    }
  }
  return out.join('; ');
}

export async function activityFor(customerId) {
  return q(
    `SELECT a.*, u.name AS user_name FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.customer_id = $1 ORDER BY a.created_at DESC LIMIT 200`,
    [customerId]
  );
}
