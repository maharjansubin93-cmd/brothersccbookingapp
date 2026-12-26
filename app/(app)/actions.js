'use server';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { q, one } from '@/lib/db';
import { requireUser, requireOwner } from '@/lib/auth';
import { ROLES } from '@/lib/roles';
import { totalFrom } from '@/lib/gst';
import { SESSION_COOKIE } from '@/lib/session';
import { config } from '@/lib/config';
import { dollarsToCents, LEAD_STATUSES, SOURCE_KEYS } from '@/lib/format';
import { sendSms, sendEmail, sendBookingMessage, sendTechnicianMessage, sendQuote, sendInvoiceMessage } from '@/lib/messaging';
import { markPaid } from '@/lib/payments';
import { saveBooking, ClashError } from '@/lib/bookings';
import { saveSettings, deleteSetting } from '@/lib/settings';
import { logActivity, describeChanges } from '@/lib/activity';
import { syncBooking, removeEvent, chooseCalendar, disconnect as disconnectCalendar, listCalendars } from '@/lib/gcal';
import { createInvoice, saveInvoice, markInvoicePaid } from '@/lib/invoices';
import { BUSINESS_FIELDS, clearBusinessCache, getBusiness } from '@/lib/business';
import { REMINDER_HOURS } from '@/lib/templates';
import { addDemoData, removeDemoData } from '@/lib/demo';
import { money, fmtDateTime, sourceLabel, durationLabel } from '@/lib/format';

const s = (fd, k) => String(fd.get(k) ?? '').trim();
const n = (fd, k) => { const v = parseInt(fd.get(k), 10); return Number.isFinite(v) ? v : null; };
const go = (path, type, msg) => redirect(`${path}${path.includes('?') ? '&' : '?'}${type}=${encodeURIComponent(msg)}`);

function summarise(results, what) {
  if (!results.length) return { type: 'err', msg: `No ${what} sent: the customer has no mobile or email on file.` };
  const ok = results.filter((r) => r.ok).map((r) => r.channel.toUpperCase());
  const bad = results.filter((r) => !r.ok).map((r) => `${r.channel.toUpperCase()} failed: ${r.error}`);
  if (bad.length) return { type: 'err', msg: [ok.length ? `Sent by ${ok.join(' & ')}.` : '', ...bad].join(' ') };
  return { type: 'ok', msg: `${what[0].toUpperCase() + what.slice(1)} sent by ${ok.join(' & ')}.` };
}

/* ---------- Session ---------- */

export async function logout() {
  const user = await requireUser();
  await q(`UPDATE users SET signed_out_at = now() WHERE id = $1`, [user.id]);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}

/* ---------- Leads / customers ---------- */

// All the lead + quote fields from the lead form.
async function leadFields(fd, before = null) {
  const { gst } = await getBusiness();
  const quote = s(fd, 'quote_price');
  return {
    name: s(fd, 'name'),
    phone: s(fd, 'phone') || null,
    email: s(fd, 'email') || null,
    address: s(fd, 'address') || null,
    source: SOURCE_KEYS.includes(s(fd, 'source')) ? s(fd, 'source') : null,
    campaign: s(fd, 'campaign') || null,
    service_id: n(fd, 'service_id'),
    quote_cents: quote ? totalFrom(dollarsToCents(quote), gst, before?.quote_cents) : null,
    quote_minutes: n(fd, 'quote_minutes'),
    property_type: s(fd, 'property_type') || null,
    job_details: s(fd, 'job_details') || null,
    access_notes: s(fd, 'access_notes') || null,
    preferred_time: s(fd, 'preferred_time') || null,
    notes: s(fd, 'notes') || null,
    assigned_to: n(fd, 'assigned_to'),
  };
}

export async function createLead(fd) {
  const user = await requireUser();
  const f = await leadFields(fd);
  if (!f.name) go('/leads/new', 'err', 'Name is required');
  if (!f.source) go('/leads/new', 'err', 'Choose where the lead came from');
  const c = await one(
    `INSERT INTO customers (name, phone, email, address, source, campaign, service_id, quote_cents, quote_minutes, property_type,
                            job_details, access_notes, preferred_time, notes, assigned_to, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'new') RETURNING id`,
    [f.name, f.phone, f.email, f.address, f.source, f.campaign, f.service_id, f.quote_cents, f.quote_minutes, f.property_type,
     f.job_details, f.access_notes, f.preferred_time, f.notes, f.assigned_to ?? user.id]
  );
  await logActivity({ customerId: c.id, userId: user.id, action: 'Lead created',
    details: [sourceLabel(f.source), f.quote_cents != null ? `quote ${money(f.quote_cents)}` : ''].filter(Boolean).join(' · ') });
  revalidatePath('/leads');
  const then = s(fd, 'then');
  if (then === 'book') redirect(`/bookings/new?customer=${c.id}&from=lead`);
  if (then === 'quote') {
    const r = summarise(await sendQuote(c.id, ['sms', 'email'], user.id), 'quote');
    await logActivity({ customerId: c.id, userId: user.id, action: r.type === 'ok' ? 'Quote sent' : 'Quote send failed', details: r.msg });
    go(`/leads/${c.id}`, r.type, `Lead saved. ${r.msg}`);
  }
  go(`/leads/${c.id}`, 'ok', 'Lead saved');
}

// Lead fields shown in the activity history when they change.
const LEAD_LOG_FIELDS = [
  ['name', 'Name'], ['phone', 'Mobile'], ['email', 'Email'], ['address', 'Address'],
  ['service_id', 'Service'], ['quote_cents', 'Quoted total', money], ['quote_minutes', 'Estimated time', durationLabel],
  ['property_type', 'Property type'], ['job_details', 'Job details'], ['access_notes', 'Access notes'],
  ['preferred_time', 'Preferred times'], ['source', 'Source', sourceLabel], ['campaign', 'Campaign'],
  ['status', 'Stage'], ['assigned_to', 'Assigned staff'], ['notes', 'Notes'],
];

// The extra buttons on the new lead form.
export async function createLeadAndQuote(fd) { fd.set('then', 'quote'); return createLead(fd); }
export async function createLeadAndBook(fd) { fd.set('then', 'book'); return createLead(fd); }

export async function updateLead(fd) {
  const user = await requireUser();
  const id = n(fd, 'id');
  const before = await one(`SELECT * FROM customers WHERE id = $1`, [id]);
  const f = await leadFields(fd, before);
  if (!f.name) go(`/leads/${id}`, 'err', 'Name is required');
  const status = LEAD_STATUSES.some((x) => x.key === s(fd, 'status')) ? s(fd, 'status') : 'new';
  await q(
    `UPDATE customers SET name=$2, phone=$3, email=$4, address=$5, source=coalesce($6, source), campaign=$7, service_id=$8,
            quote_cents=$9, quote_minutes=$10, property_type=$11, job_details=$12, access_notes=$13, preferred_time=$14,
            notes=$15, assigned_to=$16, status=$17, gclid=$18, updated_at=now()
      WHERE id=$1`,
    [id, f.name, f.phone, f.email, f.address, f.source, f.campaign, f.service_id, f.quote_cents, f.quote_minutes,
     f.property_type, f.job_details, f.access_notes, f.preferred_time, f.notes, f.assigned_to, status, s(fd, 'gclid') || null]
  );
  const after = await one(`SELECT * FROM customers WHERE id = $1`, [id]);
  const names = Object.fromEntries((await q(`SELECT id, name FROM services UNION ALL SELECT -id, name FROM users`)).map((r) => [r.id, r.name]));
  const fields = LEAD_LOG_FIELDS.map(([k, l, fmt]) =>
    k === 'service_id' ? [k, l, (v) => names[v] || v] : k === 'assigned_to' ? [k, l, (v) => names[-v] || v] : [k, l, fmt]);
  const changes = describeChanges(before, after, fields);
  if (changes) await logActivity({ customerId: id, userId: user.id, action: 'Lead details changed', details: changes });
  revalidatePath('/leads');
  go(`/leads/${id}`, 'ok', 'Saved');
}

const chosenChannels = (fd) => (s(fd, 'channels') === 'both' || !s(fd, 'channels') ? ['sms', 'email'] : [s(fd, 'channels')]);

export async function sendQuoteAction(fd) {
  const user = await requireUser();
  const id = n(fd, 'customer_id');
  const c = await one(`SELECT quote_cents FROM customers WHERE id = $1`, [id]);
  if (!c) go('/leads', 'err', 'Lead not found');
  if (!c.quote_cents) go(`/leads/${id}`, 'err', 'Add the quoted price under Lead details first, then send the quote');
  const r = summarise(await sendQuote(id, chosenChannels(fd), user.id), 'quote');
  await logActivity({ customerId: id, userId: user.id, action: r.type === 'ok' ? 'Quote sent' : 'Quote send failed', details: r.msg });
  go(`/leads/${id}`, r.type, r.msg);
}

// "Send booking confirmation" button, on the lead page and the booking page.
export async function sendConfirmationAction(fd) {
  const user = await requireUser();
  const id = n(fd, 'id');
  const back = s(fd, 'back') === 'lead' ? `/leads/${n(fd, 'customer_id')}` : `/bookings/${id}`;
  const r = summarise(await sendBookingMessage(id, 'confirmation', chosenChannels(fd), user.id), 'booking confirmation');
  await logActivity({ bookingId: id, userId: user.id, action: r.type === 'ok' ? 'Booking confirmation sent' : 'Booking confirmation failed', details: r.msg });
  go(back, r.type, r.msg);
}

async function changeStage(user, id, status) {
  if (!LEAD_STATUSES.some((x) => x.key === status)) return false;
  const before = await one(`SELECT status FROM customers WHERE id = $1`, [id]);
  if (!before) return false;
  await q(`UPDATE customers SET status=$2, updated_at=now() WHERE id=$1`, [id, status]);
  if (before.status !== status) {
    const label = (k) => LEAD_STATUSES.find((x) => x.key === k)?.label || k;
    await logActivity({ customerId: id, userId: user.id, action: 'Stage changed', details: `${label(before.status)} → ${label(status)}` });
  }
  return true;
}

export async function setLeadStatus(fd) {
  const user = await requireUser();
  const id = n(fd, 'id');
  await changeStage(user, id, s(fd, 'status'));
  revalidatePath('/leads');
  redirect(s(fd, 'back') || `/leads/${id}`);
}

// Used by the leads board when a card is dragged (or moved from its menu).
export async function moveLead(id, status) {
  const user = await requireUser();
  const ok = Number.isInteger(id) && (await changeStage(user, id, status));
  revalidatePath('/leads');
  return { ok };
}

export async function addNote(fd) {
  const user = await requireUser();
  const id = n(fd, 'customer_id'), body = s(fd, 'body');
  if (body) {
    await q(`INSERT INTO customer_notes (customer_id, user_id, body) VALUES ($1,$2,$3)`, [id, user.id, body]);
    await q(`UPDATE customers SET updated_at = now() WHERE id = $1`, [id]);
  }
  redirect(`/leads/${id}`);
}

export async function deleteLead(fd) {
  await requireOwner();
  await q(`DELETE FROM customers WHERE id = $1`, [n(fd, 'id')]);
  revalidatePath('/leads');
  go('/leads', 'ok', 'Lead deleted');
}

export async function messageCustomer(fd) {
  const user = await requireUser();
  const id = n(fd, 'customer_id'), channel = s(fd, 'channel'), body = s(fd, 'body');
  const c = await one(`SELECT * FROM customers WHERE id = $1`, [id]);
  if (!c || !body) go(`/leads/${id}`, 'err', 'Write a message first');
  let r;
  if (channel === 'email') {
    if (!c.email) go(`/leads/${id}`, 'err', 'No email address on file');
    r = await sendEmail({ customerId: id, to: c.email, subject: s(fd, 'subject') || `Message from ${config.business.name}`, body, userId: user.id });
  } else {
    if (!c.phone) go(`/leads/${id}`, 'err', 'No mobile number on file');
    r = await sendSms({ customerId: id, to: c.phone, body, userId: user.id });
  }
  if (c.status === 'new') await q(`UPDATE customers SET status='contacted', updated_at=now() WHERE id=$1`, [id]);
  await q(`UPDATE messages SET is_read = true WHERE customer_id = $1 AND direction = 'in'`, [id]);
  r.ok ? go(`/leads/${id}`, 'ok', `${channel === 'email' ? 'Email' : 'SMS'} sent`) : go(`/leads/${id}`, 'err', r.error);
}

/* ---------- Bookings ---------- */

async function bookingFields(fd, before = null) {
  const { gst } = await getBusiness();
  const service = n(fd, 'service_id') ? await one(`SELECT * FROM services WHERE id = $1`, [n(fd, 'service_id')]) : null;
  const priceRaw = s(fd, 'price');
  // The time picker fills date + time; "type a time" fills starts_at directly.
  const date = s(fd, 'date'), time = s(fd, 'time');
  const starts = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? `${date}T${time}` : s(fd, 'starts_at');
  return {
    service_id: service?.id || null,
    technician_id: n(fd, 'technician_id'),
    starts_local: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(starts) ? starts : '',
    duration: Math.max(15, n(fd, 'duration_minutes') || service?.duration_minutes || 120),
    // Typed prices and the price list are before GST; the booking keeps the full amount to pay.
    price: totalFrom(priceRaw ? dollarsToCents(priceRaw) : service?.price_cents || 0, gst, before?.price_cents),
    address: s(fd, 'address') || null,
    notes: s(fd, 'notes') || null,
  };
}

// Keeps what was typed in the form when we have to send the person back with an error.
function keep(fd, extra = {}) {
  const p = new URLSearchParams();
  for (const k of ['customer_id', 'service_id', 'technician_id', 'date', 'time', 'duration_minutes', 'price', 'address', 'from']) {
    const v = s(fd, k);
    if (v) p.set(k === 'customer_id' ? 'customer' : k, v);
  }
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  return p.toString();
}

export async function createBooking(fd) {
  const user = await requireUser();
  let customerId = n(fd, 'customer_id');
  const lead = customerId ? await one(`SELECT quote_cents AS price_cents FROM customers WHERE id = $1`, [customerId]) : null;
  const f = await bookingFields(fd, lead); // an unchanged quote keeps its exact total
  if (!f.starts_local) go(`/bookings/new?${keep(fd)}`, 'err', 'Pick a date and a time');
  if (!customerId) {
    const name = s(fd, 'new_name');
    if (!name) go(`/bookings/new?${keep(fd)}`, 'err', 'Choose a customer or enter a new customer name');
    if (!SOURCE_KEYS.includes(s(fd, 'new_source'))) go(`/bookings/new?${keep(fd)}`, 'err', 'Choose where the new customer found us');
  } else if (!f.address) {
    f.address = (await one(`SELECT address FROM customers WHERE id = $1`, [customerId]))?.address || null;
  }

  // Check for a clash before creating a new customer, so a failed booking leaves nothing behind.
  let b;
  try {
    if (!customerId) {
      const c = await one(
        `INSERT INTO customers (name, phone, email, address, source, status, assigned_to) VALUES ($1,$2,$3,$4,$5,'booked',$6) RETURNING id`,
        [s(fd, 'new_name'), s(fd, 'new_phone') || null, s(fd, 'new_email') || null, f.address, s(fd, 'new_source'), user.id]
      );
      customerId = c.id;
      try {
        b = await saveBooking({ ...f, customer_id: customerId, created_by: user.id });
      } catch (e) {
        await q(`DELETE FROM customers WHERE id = $1`, [customerId]);
        customerId = null;
        throw e;
      }
    } else {
      b = await saveBooking({ ...f, customer_id: customerId, created_by: user.id });
    }
  } catch (e) {
    if (e instanceof ClashError) go(`/bookings/new?${keep(fd, { customer: customerId })}`, 'err', e.message);
    throw e;
  }

  await q(`UPDATE customers SET status = CASE WHEN status IN ('completed') THEN status ELSE 'booked' END,
           address = coalesce(address, $2), updated_at = now() WHERE id = $1`, [customerId, f.address]);
  const made = await one(`SELECT b.starts_at, t.name AS tech FROM bookings b LEFT JOIN technicians t ON t.id = b.technician_id WHERE b.id = $1`, [b.id]);
  await logActivity({ customerId, bookingId: b.id, userId: user.id, action: 'Job booked',
    details: `${fmtDateTime(made.starts_at)} · ${made.tech || 'no technician'} · ${money(f.price)}` });
  syncBooking(b.id).catch(() => {}); // copy to Google Calendar in the background

  const notes = ['Booking created'];
  let type = 'ok';
  const channels = ['sms', 'email'].filter((c) => fd.get(`confirm_${c}`));
  if (channels.length) {
    const r = summarise(await sendBookingMessage(b.id, 'confirmation', channels, user.id), 'confirmation');
    notes.push(r.msg);
    if (r.type === 'err') type = 'err';
  }
  if (fd.get('notify_technician') && f.technician_id) {
    const r = await notifyTechnician(b.id, user.id);
    notes.push(r.msg);
    if (!r.ok) type = 'err';
  }
  revalidatePath('/bookings');
  revalidatePath('/leads');
  // Booked from a lead → back to the lead, where "Send booking confirmation" is waiting.
  go(s(fd, 'from') === 'lead' ? `/leads/${customerId}` : `/bookings/${b.id}`, type, notes.join('. '));
}

export async function updateBooking(fd) {
  const user = await requireUser();
  const id = n(fd, 'id');
  const BOOKING_Q = `SELECT b.*, t.name AS tech, s.name AS service FROM bookings b
    LEFT JOIN technicians t ON t.id = b.technician_id LEFT JOIN services s ON s.id = b.service_id WHERE b.id = $1`;
  const before = await one(BOOKING_Q, [id]);
  const f = await bookingFields(fd, before);
  if (!f.starts_local) go(`/bookings/${id}`, 'err', 'Pick a date and a time');
  try {
    await saveBooking({ ...f, id });
  } catch (e) {
    if (e instanceof ClashError) go(`/bookings/${id}`, 'err', e.message);
    throw e;
  }
  const notes = ['Booking updated'];
  let type = 'ok';
  const after = await one(BOOKING_Q, [id]);
  const changed = before && (before.technician_id !== after.technician_id ||
    new Date(before.starts_at).getTime() !== new Date(after.starts_at).getTime());
  const diff = describeChanges(before, after, [
    ['starts_at', 'Time', fmtDateTime], ['tech', 'Technician'], ['service', 'Service'], ['duration_minutes', 'Length', durationLabel],
    ['price_cents', 'Total price', money], ['address', 'Address'], ['notes', 'Job notes'],
  ]);
  if (diff) await logActivity({ customerId: after.customer_id, bookingId: id, userId: user.id, action: 'Booking changed', details: diff });
  syncBooking(id).catch(() => {});
  if (fd.get('notify_technician') && after.technician_id && changed) {
    const r = await notifyTechnician(id, user.id);
    notes.push(r.msg);
    if (!r.ok) type = 'err';
  }
  revalidatePath('/bookings');
  go(`/bookings/${id}`, type, notes.join('. '));
}

// Texts the job details to the booking's technician.
async function notifyTechnician(bookingId, userId) {
  const t = await one(
    `SELECT t.name, t.phone FROM bookings b JOIN technicians t ON t.id = b.technician_id WHERE b.id = $1`, [bookingId]);
  if (!t?.phone) return { ok: false, msg: `${t?.name || 'Technician'} has no mobile number saved, so they weren't texted` };
  const r = await sendTechnicianMessage(bookingId, userId);
  return r.ok ? { ok: true, msg: `Job texted to ${t.name}` } : { ok: false, msg: `Couldn't text ${t.name}: ${r.error}` };
}

export async function notifyTechnicianAction(fd) {
  const user = await requireUser();
  const id = n(fd, 'id');
  const r = await notifyTechnician(id, user.id);
  go(`/bookings/${id}`, r.ok ? 'ok' : 'err', r.msg);
}

export async function setBookingStatus(fd) {
  const user = await requireUser();
  const id = n(fd, 'id'), status = s(fd, 'status');
  if (!['scheduled', 'completed', 'cancelled'].includes(status)) go(`/bookings/${id}`, 'err', 'Unknown status');
  const b = await one(`UPDATE bookings SET status=$2, updated_at=now() WHERE id=$1 RETURNING customer_id, starts_at`, [id, status]);
  if (status === 'completed') await q(`UPDATE customers SET status='completed', updated_at=now() WHERE id=$1`, [b.customer_id]);
  await logActivity({ customerId: b.customer_id, bookingId: id, userId: user.id,
    action: { completed: 'Job marked done', cancelled: 'Booking cancelled', scheduled: 'Booking re-opened' }[status],
    details: fmtDateTime(b.starts_at) });
  syncBooking(id).catch(() => {});
  revalidatePath('/bookings');
  go(`/bookings/${id}`, 'ok', `Marked ${status}`);
}

export async function sendBookingMsg(fd) {
  const user = await requireUser();
  const id = n(fd, 'id'), kind = s(fd, 'kind');
  if (!['confirmation', 'payment_request', ...REMINDER_HOURS.map((h) => `reminder_${h}h`)].includes(kind)) go(`/bookings/${id}`, 'err', 'Unknown message');
  const channels = s(fd, 'channels') === 'both' ? ['sms', 'email'] : [s(fd, 'channels')];
  const label = { confirmation: 'confirmation', payment_request: 'payment request' }[kind] || 'reminder';
  const r = summarise(await sendBookingMessage(id, kind, channels, user.id), label);
  if (r.type === 'ok') await logActivity({ bookingId: id, userId: user.id, action: `${label[0].toUpperCase() + label.slice(1)} sent`, details: r.msg });
  go(`/bookings/${id}`, r.type, r.msg);
}

export async function markBookingPaid(fd) {
  const user = await requireUser();
  const id = n(fd, 'id'), method = s(fd, 'method');
  if (!['card', 'bank_transfer', 'cash'].includes(method)) go(`/bookings/${id}`, 'err', 'Pick a payment method');
  const changed = await markPaid(id, method, { notify: !!fd.get('notify') });
  if (changed) {
    await q(`UPDATE bookings SET updated_at = now() WHERE id = $1`, [id]);
    await logActivity({ bookingId: id, userId: user.id, action: 'Payment received', details: method.replace('_', ' ') });
    syncBooking(id).catch(() => {});
  }
  revalidatePath('/bookings');
  go(`/bookings/${id}`, 'ok', changed ? 'Marked as paid' : 'Already paid');
}

export async function markBookingUnpaid(fd) {
  const user = await requireOwner();
  const id = n(fd, 'id');
  await q(`UPDATE bookings SET payment_status='unpaid', payment_method=NULL, paid_at=NULL, updated_at=now() WHERE id=$1`, [id]);
  await logActivity({ bookingId: id, userId: user.id, action: 'Payment undone', details: 'Marked unpaid again' });
  go(`/bookings/${id}`, 'ok', 'Marked as unpaid');
}

export async function deleteBooking(fd) {
  const user = await requireOwner();
  const id = n(fd, 'id');
  const b = await one(`SELECT customer_id, starts_at FROM bookings WHERE id = $1`, [id]);
  await removeEvent(id);
  await q(`DELETE FROM bookings WHERE id = $1`, [id]);
  if (b) await logActivity({ customerId: b.customer_id, userId: user.id, action: 'Booking deleted', details: fmtDateTime(b.starts_at) });
  revalidatePath('/bookings');
  go('/bookings', 'ok', 'Booking deleted');
}

/* ---------- Messages ---------- */

export async function markAllRead() {
  await requireUser();
  await q(`UPDATE messages SET is_read = true WHERE direction = 'in' AND NOT is_read`);
  revalidatePath('/', 'layout');
  redirect('/messages');
}

/* ---------- Staff ---------- */

// Anything unexpected becomes the lowest level.
const roleFrom = (fd) => ROLES.find((r) => r.key === s(fd, 'role'))?.key || 'staff';

export async function createStaff(fd) {
  await requireOwner();
  const email = s(fd, 'email').toLowerCase(), password = s(fd, 'password');
  if (!s(fd, 'name') || !email) go('/staff', 'err', 'Name and email are required');
  if (password.length < 10) go('/staff', 'err', 'Password must be at least 10 characters');
  const exists = await one(`SELECT id FROM users WHERE email = $1`, [email]);
  if (exists) go('/staff', 'err', 'Someone already uses that email');
  await q(
    `INSERT INTO users (name, email, phone, password_hash, role) VALUES ($1,$2,$3,$4,$5)`,
    [s(fd, 'name'), email, s(fd, 'phone') || null, await bcrypt.hash(password, 12), roleFrom(fd)]
  );
  go('/staff', 'ok', `Added ${s(fd, 'name')}. Give them the email and password to sign in.`);
}

export async function updateStaff(fd) {
  const owner = await requireOwner();
  const id = n(fd, 'id');
  const role = roleFrom(fd);
  const active = s(fd, 'is_active') === 'true';
  if (id === owner.id && (!active || role !== 'admin')) go('/staff', 'err', "You can't remove your own owner access");
  await q(`UPDATE users SET name=$2, phone=$3, role=$4, is_active=$5, signed_out_at = CASE WHEN $5 THEN signed_out_at ELSE now() END WHERE id=$1`,
    [id, s(fd, 'name'), s(fd, 'phone') || null, role, active]);
  const pw = s(fd, 'password');
  if (pw) {
    if (pw.length < 10) go('/staff', 'err', 'New password must be at least 10 characters');
    await q(`UPDATE users SET password_hash=$2, signed_out_at=now() WHERE id=$1`, [id, await bcrypt.hash(pw, 12)]);
    // A reset also lifts any "too many attempts" lock.
    await q(`DELETE FROM login_attempts WHERE NOT ok AND email = (SELECT email FROM users WHERE id = $1)`, [id]);
  }
  go('/staff', 'ok', 'Staff member updated');
}

export async function updateOwnDetails(fd) {
  const user = await requireUser();
  const name = s(fd, 'name'), email = s(fd, 'email').toLowerCase();
  if (!name || !email.includes('@')) go('/account', 'err', 'Name and email are required');
  if (email !== user.email) {
    // The email is the sign-in, so changing it needs the password.
    const row = await one(`SELECT password_hash FROM users WHERE id = $1`, [user.id]);
    if (!(await bcrypt.compare(s(fd, 'current'), row.password_hash))) go('/account', 'err', 'Enter your current password to change your email');
    if (await one(`SELECT 1 FROM users WHERE email = $1 AND id <> $2`, [email, user.id])) go('/account', 'err', 'Someone already uses that email');
  }
  await q(`UPDATE users SET name = $2, phone = $3, email = $4 WHERE id = $1`, [user.id, name, s(fd, 'phone') || null, email]);
  revalidatePath('/', 'layout');
  go('/account', 'ok', 'Your details are saved');
}

export async function changeOwnPassword(fd) {
  const user = await requireUser();
  const row = await one(`SELECT password_hash FROM users WHERE id = $1`, [user.id]);
  if (!(await bcrypt.compare(s(fd, 'current'), row.password_hash))) go('/account', 'err', 'Current password is wrong');
  if (s(fd, 'next').length < 10) go('/account', 'err', 'New password must be at least 10 characters');
  await q(`UPDATE users SET password_hash = $2 WHERE id = $1`, [user.id, await bcrypt.hash(s(fd, 'next'), 12)]);
  go('/account', 'ok', 'Password changed');
}

/* ---------- Settings ---------- */

export async function saveService(fd) {
  await requireOwner();
  const id = n(fd, 'id');
  const vals = [s(fd, 'name'), dollarsToCents(s(fd, 'price')), n(fd, 'duration_minutes') || 120, s(fd, 'is_active') !== 'false',
    String(fd.get('prep_instructions') || '').replace(/\r\n?/g, '\n').trim() || null];
  if (!vals[0]) go('/settings?tab=services', 'err', 'Service name is required');
  if (id) await q(`UPDATE services SET name=$2, price_cents=$3, duration_minutes=$4, is_active=$5, prep_instructions=$6 WHERE id=$1`, [id, ...vals]);
  else await q(`INSERT INTO services (name, price_cents, duration_minutes, is_active, prep_instructions) VALUES ($1,$2,$3,$4,$5)`, vals);
  go('/settings?tab=services', 'ok', 'Service saved');
}

export async function sendTest(fd) {
  const user = await requireOwner();
  const to = s(fd, 'to');
  const r = s(fd, 'channel') === 'email'
    ? await sendEmail({ to, subject: 'Test email', body: `Test email from ${config.business.name}. Email is working.`, kind: 'test', userId: user.id })
    : await sendSms({ to, body: `Test SMS from ${config.business.name}. SMS is working.`, kind: 'test', userId: user.id });
  r.ok ? go('/settings', 'ok', 'Test sent') : go('/settings', 'err', r.error);
}

/* ---------- Technicians ---------- */

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function saveTechnician(fd) {
  await requireOwner();
  const id = n(fd, 'id');
  const name = s(fd, 'name');
  if (!name) go('/settings?tab=technicians', 'err', 'Technician name is required');
  const start = s(fd, 'work_start') || '08:00', end = s(fd, 'work_end') || '17:00';
  if (!HHMM.test(start) || !HHMM.test(end) || start >= end) go('/settings?tab=technicians', 'err', 'Check the working hours (start must be before finish)');
  const days = fd.getAll('work_days').map(String).filter((d) => /^[1-7]$/.test(d)).sort().join(',');
  const color = /^#[0-9a-f]{6}$/i.test(s(fd, 'color')) ? s(fd, 'color') : '#1f6feb';
  const vals = [name, s(fd, 'phone') || null, s(fd, 'email') || null, color, start, end, days || '1,2,3,4,5', s(fd, 'is_active') !== 'false'];
  if (id) {
    await q(`UPDATE technicians SET name=$2, phone=$3, email=$4, color=$5, work_start=$6, work_end=$7, work_days=$8, is_active=$9 WHERE id=$1`, [id, ...vals]);
  } else {
    await q(`INSERT INTO technicians (name, phone, email, color, work_start, work_end, work_days, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, vals);
  }
  revalidatePath('/calendar');
  go('/settings?tab=technicians', 'ok', `${name} saved`);
}

/* ---------- Booking times ---------- */

export async function saveBookingTimes(fd) {
  await requireOwner();
  const slot = n(fd, 'slot_minutes'), buffer = n(fd, 'buffer_minutes');
  if (![15, 20, 30, 45, 60].includes(slot)) go('/settings?tab=times', 'err', 'Pick a start-time gap');
  if (buffer === null || buffer < 0 || buffer > 240) go('/settings?tab=times', 'err', 'Travel time must be 0–240 minutes');
  await saveSettings({ slot_minutes: slot, buffer_minutes: buffer, notify_technician: fd.get('notify_technician') ? 'true' : 'false' });
  go('/settings?tab=times', 'ok', 'Booking times saved');
}

/* ---------- Message templates ---------- */

const TEMPLATE_KEYS = ['quote', 'confirmation', 'reminder_48h', 'reminder_24h', 'reminder_8h', 'reminder_1h', 'payment_request', 'invoice', 'payment_received', 'technician_job'];

export async function saveTemplate(fd) {
  await requireOwner();
  const kind = s(fd, 'kind');
  if (!TEMPLATE_KEYS.includes(kind)) go('/settings?tab=templates', 'err', 'Unknown template');
  const clean = (k) => String(fd.get(k) || '').replace(/\r\n?/g, '\n').trim();
  const sms = clean('sms');
  if (!sms) go(`/settings?tab=templates&t=${kind}`, 'err', 'The SMS text can’t be empty');
  const vals = { [`tpl.${kind}.sms`]: sms.slice(0, 1600) };
  if (fd.has('subject')) vals[`tpl.${kind}.subject`] = clean('subject').slice(0, 200);
  if (fd.has('email')) vals[`tpl.${kind}.email`] = clean('email').slice(0, 10000);
  await saveSettings(vals);
  go(`/settings?tab=templates&t=${kind}`, 'ok', 'Template saved. It’s used from the next message on.');
}

export async function resetTemplate(fd) {
  await requireOwner();
  const kind = s(fd, 'kind');
  if (!TEMPLATE_KEYS.includes(kind)) go('/settings?tab=templates', 'err', 'Unknown template');
  for (const part of ['sms', 'subject', 'email']) await deleteSetting(`tpl.${kind}.${part}`);
  go(`/settings?tab=templates&t=${kind}`, 'ok', 'Back to the original wording');
}

/* ---------- SMS number ---------- */

export async function saveSmsFrom(fd) {
  await requireOwner();
  let from = s(fd, 'sms_from') === '__custom' ? s(fd, 'sms_custom') : s(fd, 'sms_from');
  from = from.replace(/\s+/g, ' ').trim();
  // A phone number, or an alphanumeric sender ID (letters/numbers, max 11 characters).
  if (from && !/^\+?[\d ()-]{8,20}$/.test(from) && !/^[A-Za-z0-9 ]{1,11}$/.test(from)) {
    go('/settings?tab=sms', 'err', 'Enter a phone number, or a sender name of up to 11 letters/numbers');
  }
  await saveSettings({ sms_from: from });
  go('/settings?tab=sms', 'ok', from ? `Texts will be sent from ${from}` : 'Texts will use your TextMagic default number');
}

/* ---------- Business details ---------- */

export async function saveBusiness(fd) {
  const user = await requireOwner();
  const vals = {};
  for (const [k] of BUSINESS_FIELDS) {
    if (k === 'gst_registered') vals[`biz.${k}`] = fd.get(k) ? 'true' : 'false';
    else vals[`biz.${k}`] = String(fd.get(k) ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 1000);
  }
  if (vals['biz.bank_bsb'] && !/^\d{3}-?\d{3}$/.test(vals['biz.bank_bsb'])) go('/settings?tab=business', 'err', 'BSB should be 6 digits, like 062-000');
  if (vals['biz.abn'] && vals['biz.abn'].replace(/\s/g, '').length !== 11) go('/settings?tab=business', 'err', 'ABN should be 11 digits');
  await saveSettings(vals);
  clearBusinessCache();
  await logActivity({ userId: user.id, action: 'Business details updated' });
  go('/settings?tab=business', 'ok', 'Business details saved. They’re used on invoices and messages from now on.');
}

/* ---------- Reminders ---------- */

export async function saveReminders(fd) {
  await requireOwner();
  const hours = fd.getAll('reminder_hours').map(Number).filter((h) => REMINDER_HOURS.includes(h));
  await saveSettings({ reminder_hours: hours.join(',') });
  go('/settings?tab=reminders', 'ok', hours.length ? `Reminders on: ${hours.map((h) => `${h} hr`).join(', ')} before` : 'All automatic reminders are off');
}

/* ---------- Google Calendar ---------- */

export async function chooseCalendarAction(fd) {
  const user = await requireOwner();
  const id = s(fd, 'calendar_id');
  if (!id) go('/settings?tab=calendar', 'err', 'Pick a calendar');
  const cals = await listCalendars().catch(() => []);
  const cal = cals.find((c) => c.id === id);
  await chooseCalendar(id, cal?.name || id);
  await logActivity({ userId: user.id, action: 'Google Calendar chosen', details: cal?.name || id });
  go('/settings?tab=calendar', 'ok', `Bookings will be added to “${cal?.name || id}”. Upcoming bookings are being copied now.`);
}

export async function disconnectCalendarAction() {
  const user = await requireOwner();
  await disconnectCalendar();
  await logActivity({ userId: user.id, action: 'Google Calendar disconnected' });
  go('/settings?tab=calendar', 'ok', 'Google Calendar disconnected. Existing events stay in Google Calendar.');
}

/* ---------- Invoices ---------- */

export async function createInvoiceAction(fd) {
  const user = await requireOwner();
  const customerId = n(fd, 'customer_id');
  if (!customerId) go('/invoices/new', 'err', 'Choose a customer');
  const inv = await createInvoice({ customerId, bookingId: n(fd, 'booking_id'), userId: user.id });
  revalidatePath('/invoices');
  go(`/invoices/${inv.id}`, 'ok', `${inv.number} created. Check the details, then send it.`);
}

export async function saveInvoiceAction(fd) {
  const user = await requireOwner();
  const id = n(fd, 'id');
  const inv = await one(`SELECT * FROM invoices WHERE id = $1`, [id]);
  if (!inv) go('/invoices', 'err', 'Invoice not found');
  if (!['draft', 'sent'].includes(inv.status)) go(`/invoices/${id}`, 'err', 'Paid or void invoices can’t be changed');
  const desc = fd.getAll('item_desc').map(String), qty = fd.getAll('item_qty'), price = fd.getAll('item_price');
  const items = desc.map((d, i) => ({
    description: d.slice(0, 500),
    quantity: Math.max(0, Math.min(9999, parseFloat(qty[i]) || 0)),
    unit_cents: dollarsToCents(price[i]),
  }));
  const date = (k, def) => (/^\d{4}-\d{2}-\d{2}$/.test(s(fd, k)) ? s(fd, k) : def);
  const t = await saveInvoice(inv, {
    bill_to_name: s(fd, 'bill_to_name') || inv.bill_to_name, bill_to_address: s(fd, 'bill_to_address') || null,
    bill_to_email: s(fd, 'bill_to_email') || null, bill_to_phone: s(fd, 'bill_to_phone') || null,
    issue_date: date('issue_date', inv.issue_date), due_date: date('due_date', inv.due_date), notes: s(fd, 'notes') || null,
  }, items);
  if (t.total !== inv.total_cents) {
    await logActivity({ customerId: inv.customer_id, invoiceId: id, userId: user.id, action: 'Invoice changed',
      details: `${inv.number}: total ${money(inv.total_cents)} → ${money(t.total)}` });
  }
  if (fd.get('__send') === '1') {
    const r = summarise(await sendInvoiceMessage(id, chosenChannels(fd), user.id), 'invoice');
    await logActivity({ customerId: inv.customer_id, invoiceId: id, userId: user.id, action: r.type === 'ok' ? 'Invoice sent' : 'Invoice send failed', details: `${inv.number} · ${r.msg}` });
    go(`/invoices/${id}`, r.type, r.msg);
  }
  go(`/invoices/${id}`, 'ok', 'Invoice saved');
}

// "Save & send invoice" button: same as Save, then sends it.
export async function saveAndSendInvoiceAction(fd) {
  fd.set('__send', '1');
  return saveInvoiceAction(fd);
}

export async function markInvoicePaidAction(fd) {
  const user = await requireOwner();
  const id = n(fd, 'id'), method = s(fd, 'method');
  if (!['bank_transfer', 'cash', 'card'].includes(method)) go(`/invoices/${id}`, 'err', 'Pick how it was paid');
  const ok = await markInvoicePaid(id, method, user.id);
  if (ok && fd.get('notify')) {
    const inv = await one(`SELECT booking_id FROM invoices WHERE id = $1`, [id]);
    if (inv?.booking_id) await sendBookingMessage(inv.booking_id, 'payment_received', ['sms', 'email'], user.id);
  }
  revalidatePath('/invoices');
  go(`/invoices/${id}`, 'ok', ok ? 'Marked as paid' : 'Already paid');
}

export async function voidInvoiceAction(fd) {
  const user = await requireOwner();
  const id = n(fd, 'id');
  const inv = await one(`UPDATE invoices SET status='void', updated_at=now() WHERE id=$1 AND status <> 'paid' RETURNING customer_id, number`, [id]);
  if (inv) await logActivity({ customerId: inv.customer_id, invoiceId: id, userId: user.id, action: 'Invoice voided', details: inv.number });
  revalidatePath('/invoices');
  go(`/invoices/${id}`, inv ? 'ok' : 'err', inv ? 'Invoice voided' : 'Paid invoices can’t be voided');
}

/* ---------- Sample data ---------- */

export async function addDemoAction() {
  const user = await requireOwner();
  const r = await addDemoData(user.id);
  revalidatePath('/', 'layout');
  go('/settings', 'ok', `Added ${r.leads} sample leads and ${r.bookings} sample bookings. They're marked "Sample" and never get texts or emails.`);
}

export async function removeDemoAction() {
  await requireOwner();
  const n = await removeDemoData();
  revalidatePath('/', 'layout');
  go('/settings', 'ok', `Removed ${n} sample leads and their bookings, invoices and messages.`);
}
