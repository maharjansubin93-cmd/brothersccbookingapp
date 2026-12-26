// Sends SMS / email and records every message against the customer.
import { q, one } from './db.js';
import { textmagicSend, resendSend } from './providers.js';
import { normalisePhone } from './format.js';
import { render, renderQuote } from './templates.js';
import { getBusiness, bankLine } from './business.js';
import { money, fmtDay } from './format.js';
import { getSetting } from './settings.js';
import { config } from './config.js';
import { loadAppUrl } from './appurl.js';
import { isDemoCustomer } from './demo.js';
import { isBlocked } from './blocks.js';

async function log(m) {
  return one(
    `INSERT INTO messages (customer_id, booking_id, channel, direction, kind, to_addr, from_addr, subject, body, status, error, provider_id, sent_by, is_read)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [m.customerId || null, m.bookingId || null, m.channel, m.direction || 'out', m.kind || 'manual',
     m.to || null, m.from || null, m.subject || null, m.body, m.status, m.error || null, m.providerId || null,
     m.userId || null, m.direction === 'in' ? false : true]
  );
}

const DEMO_SKIP = 'Sample customer: not sent';
const BLOCKED_SKIP = 'This number is blocked. Unblock it in Messages to text it';

export async function sendSms({ customerId, bookingId, to, body, kind, userId }) {
  if (await isDemoCustomer(customerId)) {
    await log({ customerId, bookingId, channel: 'sms', kind, to, body, status: 'skipped', error: DEMO_SKIP, userId });
    return { ok: false, error: DEMO_SKIP };
  }
  if (await isBlocked(to)) {
    await log({ customerId, bookingId, channel: 'sms', kind, to: normalisePhone(to), body, status: 'skipped', error: BLOCKED_SKIP, userId });
    return { ok: false, error: BLOCKED_SKIP };
  }
  try {
    const from = (await getSetting('sms_from')) || config.textmagic.from;
    const providerId = await textmagicSend(to, body, from);
    await log({ customerId, bookingId, channel: 'sms', kind, to: normalisePhone(to), body, status: 'sent', providerId, userId });
    return { ok: true };
  } catch (e) {
    await log({ customerId, bookingId, channel: 'sms', kind, to, body, status: 'failed', error: e.message, userId });
    return { ok: false, error: e.message };
  }
}

export async function sendEmail({ customerId, bookingId, to, subject, body, kind, userId }) {
  if (await isDemoCustomer(customerId)) {
    await log({ customerId, bookingId, channel: 'email', kind, to, subject, body, status: 'skipped', error: DEMO_SKIP, userId });
    return { ok: false, error: DEMO_SKIP };
  }
  try {
    const providerId = await resendSend({ to, subject, text: body });
    await log({ customerId, bookingId, channel: 'email', kind, to, subject, body, status: 'sent', providerId, userId });
    return { ok: true };
  } catch (e) {
    await log({ customerId, bookingId, channel: 'email', kind, to, subject, body, status: 'failed', error: e.message, userId });
    return { ok: false, error: e.message };
  }
}

export async function loadBooking(id) {
  return one(
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email, c.gclid, c.source AS customer_source,
            c.job_details, c.property_type, c.preferred_time, c.access_notes, s.prep_instructions,
            s.name AS service_name, t.name AS technician_name, t.phone AS technician_phone, t.color AS technician_color
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN technicians t ON t.id = b.technician_id
      WHERE b.id = $1`,
    [id]
  );
}

// Sends a templated message by SMS and/or email. channels: ['sms','email']
export async function sendBookingMessage(bookingId, kind, channels = ['sms', 'email'], userId = null) {
  await loadAppUrl().catch(() => {});
  const b = await loadBooking(bookingId);
  if (!b) return [];
  const t = await render(kind, b);
  const results = [];
  if (channels.includes('sms') && b.customer_phone) {
    results.push({ channel: 'sms', ...(await sendSms({ customerId: b.customer_id, bookingId: b.id, to: b.customer_phone, body: t.sms, kind, userId })) });
  }
  if (channels.includes('email') && b.customer_email) {
    results.push({ channel: 'email', ...(await sendEmail({ customerId: b.customer_id, bookingId: b.id, to: b.customer_email, subject: t.subject, body: t.email, kind, userId })) });
  }
  // Remember that the customer has been sent their booking confirmation.
  if (kind === 'confirmation' && results.some((r) => r.ok)) {
    await q(`UPDATE bookings SET confirmation_sent_at = now() WHERE id = $1`, [b.id]);
  }
  return results;
}

// Texts the job details to the technician assigned to a booking.
export async function sendTechnicianMessage(bookingId, userId = null) {
  await loadAppUrl().catch(() => {});
  const b = await loadBooking(bookingId);
  if (!b?.technician_phone) return { ok: false, error: 'No technician mobile number' };
  const t = await render('technician_job', b);
  return sendSms({ customerId: b.customer_id, bookingId: b.id, to: b.technician_phone, body: t.sms, kind: 'technician_job', userId });
}

export async function unreadCount() {
  const r = await one(`SELECT count(*)::int AS n FROM messages WHERE direction = 'in' AND NOT is_read`);
  return r?.n || 0;
}

export { q };

// Sends the quote on a lead by SMS and/or email. Marks the lead as quoted when it goes out.
export async function sendQuote(customerId, channels, userId = null) {
  const c = await one(`SELECT c.*, s.name AS service_name FROM customers c LEFT JOIN services s ON s.id = c.service_id WHERE c.id = $1`, [customerId]);
  if (!c) return [];
  const t = await renderQuote(c, c.service_name);
  const results = [];
  if (channels.includes('sms') && c.phone) {
    results.push({ channel: 'sms', ...(await sendSms({ customerId: c.id, to: c.phone, body: t.sms, kind: 'quote', userId })) });
  }
  if (channels.includes('email') && c.email) {
    results.push({ channel: 'email', ...(await sendEmail({ customerId: c.id, to: c.email, subject: t.subject, body: t.email, kind: 'quote', userId })) });
  }
  const sent = results.filter((r) => r.ok).map((r) => r.channel);
  if (sent.length) {
    await q(`UPDATE customers SET quote_sent_at = now(), quote_sent_via = $2, updated_at = now(),
               status = CASE WHEN status IN ('new','contacted') THEN 'quoted' ELSE status END WHERE id = $1`,
      [c.id, sent.join('+')]);
  }
  return results;
}

// Sends an invoice link by SMS and/or email. Marks a draft invoice as "sent".
export async function sendInvoiceMessage(invoiceId, channels, userId = null) {
  await loadAppUrl().catch(() => {});
  const inv = await one(`SELECT * FROM invoices WHERE id = $1`, [invoiceId]);
  if (!inv) return [];
  const biz = await getBusiness();
  const subject = { customer_name: inv.bill_to_name, customer_phone: inv.bill_to_phone, address: inv.bill_to_address };
  const t = await render('invoice', subject, {
    invoice_number: inv.number,
    invoice_link: `${config.appUrl}/invoice/${inv.token}`,
    amount_due: money(inv.total_cents),
    due_date: fmtDay(inv.due_date, { weekday: 'long', day: 'numeric', month: 'long' }),
    bank_details: bankLine(biz, inv.number),
    price: money(inv.total_cents),
    price_details: money(inv.total_cents),
  });
  const results = [];
  if (channels.includes('sms') && inv.bill_to_phone) {
    results.push({ channel: 'sms', ...(await sendSms({ customerId: inv.customer_id, bookingId: inv.booking_id, to: inv.bill_to_phone, body: t.sms, kind: 'invoice', userId })) });
  }
  if (channels.includes('email') && inv.bill_to_email) {
    results.push({ channel: 'email', ...(await sendEmail({ customerId: inv.customer_id, bookingId: inv.booking_id, to: inv.bill_to_email, subject: t.subject, body: t.email, kind: 'invoice', userId })) });
  }
  if (results.some((r) => r.ok)) {
    await q(`UPDATE invoices SET sent_at = now(), status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END, updated_at = now() WHERE id = $1`, [inv.id]);
  }
  return results;
}
