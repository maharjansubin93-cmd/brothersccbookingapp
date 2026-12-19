// Sends SMS / email and records every message against the customer.
import { q, one } from './db.js';
import { textmagicSend, resendSend } from './providers.js';
import { normalisePhone } from './format.js';
import * as T from './templates.js';
import { loadAppUrl } from './appurl.js';

async function log(m) {
  return one(
    `INSERT INTO messages (customer_id, booking_id, channel, direction, kind, to_addr, from_addr, subject, body, status, error, provider_id, sent_by, is_read)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [m.customerId || null, m.bookingId || null, m.channel, m.direction || 'out', m.kind || 'manual',
     m.to || null, m.from || null, m.subject || null, m.body, m.status, m.error || null, m.providerId || null,
     m.userId || null, m.direction === 'in' ? false : true]
  );
}

export async function sendSms({ customerId, bookingId, to, body, kind, userId }) {
  try {
    const providerId = await textmagicSend(to, body);
    await log({ customerId, bookingId, channel: 'sms', kind, to: normalisePhone(to), body, status: 'sent', providerId, userId });
    return { ok: true };
  } catch (e) {
    await log({ customerId, bookingId, channel: 'sms', kind, to, body, status: 'failed', error: e.message, userId });
    return { ok: false, error: e.message };
  }
}

export async function sendEmail({ customerId, bookingId, to, subject, body, kind, userId }) {
  try {
    const providerId = await resendSend({ to, subject, text: body });
    await log({ customerId, bookingId, channel: 'email', kind, to, subject, body, status: 'sent', providerId, userId });
    return { ok: true };
  } catch (e) {
    await log({ customerId, bookingId, channel: 'email', kind, to, subject, body, status: 'failed', error: e.message, userId });
    return { ok: false, error: e.message };
  }
}

export async function logInbound({ customerId, from, to, body, providerId }) {
  return log({ customerId, channel: 'sms', direction: 'in', kind: 'reply', from, to, body, status: 'received', providerId });
}

export async function loadBooking(id) {
  return one(
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email, c.gclid, c.source AS customer_source,
            s.name AS service_name, u.name AS staff_name
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.staff_id
      WHERE b.id = $1`,
    [id]
  );
}

const TEMPLATES = {
  confirmation: (b) => T.confirmation(b),
  reminder_24h: (b) => T.reminder(b, 24),
  reminder_2h: (b) => T.reminder(b, 2),
  payment_request: (b) => T.paymentRequest(b),
  payment_received: (b) => T.paymentReceived(b),
};

// Sends a templated message by SMS and/or email. channels: ['sms','email']
export async function sendBookingMessage(bookingId, kind, channels = ['sms', 'email'], userId = null) {
  await loadAppUrl().catch(() => {});
  const b = await loadBooking(bookingId);
  if (!b) return [];
  const t = TEMPLATES[kind](b);
  const results = [];
  if (channels.includes('sms') && b.customer_phone) {
    results.push({ channel: 'sms', ...(await sendSms({ customerId: b.customer_id, bookingId: b.id, to: b.customer_phone, body: t.sms, kind, userId })) });
  }
  if (channels.includes('email') && b.customer_email) {
    results.push({ channel: 'email', ...(await sendEmail({ customerId: b.customer_id, bookingId: b.id, to: b.customer_email, subject: t.subject, body: t.email, kind, userId })) });
  }
  return results;
}

export async function unreadCount() {
  const r = await one(`SELECT count(*)::int AS n FROM messages WHERE direction = 'in' AND NOT is_read`);
  return r?.n || 0;
}

export { q };
