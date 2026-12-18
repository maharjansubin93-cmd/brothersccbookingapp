'use server';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { q, one } from '@/lib/db';
import { requireUser, requireAdmin } from '@/lib/auth';
import { SESSION_COOKIE } from '@/lib/session';
import { config } from '@/lib/config';
import { dollarsToCents, LEAD_STATUSES, SOURCE_KEYS } from '@/lib/format';
import { sendSms, sendEmail, sendBookingMessage } from '@/lib/messaging';
import { markPaid } from '@/lib/payments';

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

export async function createLead(fd) {
  const user = await requireUser();
  const name = s(fd, 'name');
  if (!name) go('/leads?new=1', 'err', 'Name is required');
  const source = s(fd, 'source');
  if (!SOURCE_KEYS.includes(source)) go('/leads?new=1', 'err', 'Choose where the lead came from');
  const c = await one(
    `INSERT INTO customers (name, phone, email, address, source, campaign, status, notes, assigned_to)
     VALUES ($1,$2,$3,$4,$5,$6,'new',$7,$8) RETURNING id`,
    [name, s(fd, 'phone') || null, s(fd, 'email') || null, s(fd, 'address') || null, source, s(fd, 'campaign') || null,
     s(fd, 'notes') || null, user.id]
  );
  redirect(`/leads/${c.id}?ok=${encodeURIComponent('Lead added')}`);
}

export async function updateLead(fd) {
  await requireUser();
  const id = n(fd, 'id');
  const status = LEAD_STATUSES.some((x) => x.key === s(fd, 'status')) ? s(fd, 'status') : 'new';
  const source = SOURCE_KEYS.includes(s(fd, 'source')) ? s(fd, 'source') : 'other';
  await q(
    `UPDATE customers SET name=$2, phone=$3, email=$4, address=$5, source=$6, status=$7, assigned_to=$8, notes=$9,
            campaign=$10, gclid=$11, updated_at=now()
      WHERE id=$1`,
    [id, s(fd, 'name'), s(fd, 'phone') || null, s(fd, 'email') || null, s(fd, 'address') || null,
     source, status, n(fd, 'assigned_to'), s(fd, 'notes') || null, s(fd, 'campaign') || null, s(fd, 'gclid') || null]
  );
  revalidatePath('/leads');
  go(`/leads/${id}`, 'ok', 'Saved');
}

export async function setLeadStatus(fd) {
  await requireUser();
  const id = n(fd, 'id'), status = s(fd, 'status');
  if (LEAD_STATUSES.some((x) => x.key === status)) {
    await q(`UPDATE customers SET status=$2, updated_at=now() WHERE id=$1`, [id, status]);
  }
  revalidatePath('/leads');
  redirect(s(fd, 'back') || `/leads/${id}`);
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
  await requireAdmin();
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

async function bookingFields(fd) {
  const service = n(fd, 'service_id') ? await one(`SELECT * FROM services WHERE id = $1`, [n(fd, 'service_id')]) : null;
  const priceRaw = s(fd, 'price');
  return {
    service_id: service?.id || null,
    staff_id: n(fd, 'staff_id'),
    starts_local: s(fd, 'starts_at'),
    duration: n(fd, 'duration_minutes') || service?.duration_minutes || 120,
    price: priceRaw ? dollarsToCents(priceRaw) : service?.price_cents || 0,
    address: s(fd, 'address') || null,
    notes: s(fd, 'notes') || null,
  };
}

export async function createBooking(fd) {
  const user = await requireUser();
  let customerId = n(fd, 'customer_id');
  if (!customerId) {
    const name = s(fd, 'new_name');
    if (!name) go('/bookings/new', 'err', 'Choose a customer or enter a new customer name');
    if (!SOURCE_KEYS.includes(s(fd, 'new_source'))) go('/bookings/new', 'err', 'Choose where the new customer found us');
    const c = await one(
      `INSERT INTO customers (name, phone, email, address, source, status, assigned_to) VALUES ($1,$2,$3,$4,$5,'booked',$6) RETURNING id`,
      [name, s(fd, 'new_phone') || null, s(fd, 'new_email') || null, s(fd, 'address') || null, s(fd, 'new_source'), user.id]
    );
    customerId = c.id;
  }
  const f = await bookingFields(fd);
  if (!f.starts_local) go(`/bookings/new?customer=${customerId}`, 'err', 'Pick a date and time');
  if (!f.address) {
    const c = await one(`SELECT address FROM customers WHERE id = $1`, [customerId]);
    f.address = c?.address || null;
  }

  const b = await one(
    `INSERT INTO bookings (customer_id, service_id, staff_id, starts_at, duration_minutes, address, price_cents, notes, pay_token, created_by)
     VALUES ($1,$2,$3, ($4::timestamp AT TIME ZONE $5), $6,$7,$8,$9,$10,$11) RETURNING id`,
    [customerId, f.service_id, f.staff_id, f.starts_local, config.timezone, f.duration, f.address, f.price, f.notes,
     crypto.randomBytes(18).toString('base64url'), user.id]
  );
  await q(`UPDATE customers SET status = CASE WHEN status IN ('completed') THEN status ELSE 'booked' END,
           address = coalesce(address, $2), updated_at = now() WHERE id = $1`, [customerId, f.address]);

  const channels = ['sms', 'email'].filter((c) => fd.get(`confirm_${c}`));
  let note = 'Booking created';
  if (channels.length) {
    const r = summarise(await sendBookingMessage(b.id, 'confirmation', channels, user.id), 'confirmation');
    note += `. ${r.msg}`;
    revalidatePath('/bookings');
    go(`/bookings/${b.id}`, r.type, note);
  }
  revalidatePath('/bookings');
  go(`/bookings/${b.id}`, 'ok', note);
}

export async function updateBooking(fd) {
  await requireUser();
  const id = n(fd, 'id');
  const f = await bookingFields(fd);
  const before = await one(`SELECT starts_at FROM bookings WHERE id = $1`, [id]);
  const row = await one(
    `UPDATE bookings SET service_id=$2, staff_id=$3, starts_at=($4::timestamp AT TIME ZONE $5), duration_minutes=$6,
            address=$7, price_cents=$8, notes=$9
      WHERE id=$1 RETURNING starts_at`,
    [id, f.service_id, f.staff_id, f.starts_local, config.timezone, f.duration, f.address, f.price, f.notes]
  );
  // Moved to a new time → reminders should go out again.
  if (before && row && new Date(before.starts_at).getTime() !== new Date(row.starts_at).getTime()) {
    await q(`UPDATE bookings SET reminder_24h_sent_at = NULL, reminder_2h_sent_at = NULL WHERE id = $1`, [id]);
  }
  revalidatePath('/bookings');
  go(`/bookings/${id}`, 'ok', 'Booking updated');
}

export async function setBookingStatus(fd) {
  await requireUser();
  const id = n(fd, 'id'), status = s(fd, 'status');
  if (!['scheduled', 'completed', 'cancelled'].includes(status)) go(`/bookings/${id}`, 'err', 'Unknown status');
  const b = await one(`UPDATE bookings SET status=$2 WHERE id=$1 RETURNING customer_id`, [id, status]);
  if (status === 'completed') await q(`UPDATE customers SET status='completed', updated_at=now() WHERE id=$1`, [b.customer_id]);
  revalidatePath('/bookings');
  go(`/bookings/${id}`, 'ok', `Marked ${status}`);
}

export async function sendBookingMsg(fd) {
  const user = await requireUser();
  const id = n(fd, 'id'), kind = s(fd, 'kind');
  if (!['confirmation', 'reminder_24h', 'payment_request'].includes(kind)) go(`/bookings/${id}`, 'err', 'Unknown message');
  const channels = s(fd, 'channels') === 'both' ? ['sms', 'email'] : [s(fd, 'channels')];
  const label = { confirmation: 'confirmation', reminder_24h: 'reminder', payment_request: 'payment request' }[kind];
  const r = summarise(await sendBookingMessage(id, kind, channels, user.id), label);
  go(`/bookings/${id}`, r.type, r.msg);
}

export async function markBookingPaid(fd) {
  await requireUser();
  const id = n(fd, 'id'), method = s(fd, 'method');
  if (!['card', 'bank_transfer', 'cash'].includes(method)) go(`/bookings/${id}`, 'err', 'Pick a payment method');
  const changed = await markPaid(id, method, { notify: !!fd.get('notify') });
  revalidatePath('/bookings');
  go(`/bookings/${id}`, 'ok', changed ? 'Marked as paid' : 'Already paid');
}

export async function markBookingUnpaid(fd) {
  await requireAdmin();
  const id = n(fd, 'id');
  await q(`UPDATE bookings SET payment_status='unpaid', payment_method=NULL, paid_at=NULL WHERE id=$1`, [id]);
  go(`/bookings/${id}`, 'ok', 'Marked as unpaid');
}

export async function deleteBooking(fd) {
  await requireAdmin();
  await q(`DELETE FROM bookings WHERE id = $1`, [n(fd, 'id')]);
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

export async function createStaff(fd) {
  await requireAdmin();
  const email = s(fd, 'email').toLowerCase(), password = s(fd, 'password');
  if (!s(fd, 'name') || !email) go('/staff', 'err', 'Name and email are required');
  if (password.length < 10) go('/staff', 'err', 'Password must be at least 10 characters');
  const exists = await one(`SELECT id FROM users WHERE email = $1`, [email]);
  if (exists) go('/staff', 'err', 'Someone already uses that email');
  await q(
    `INSERT INTO users (name, email, phone, password_hash, role) VALUES ($1,$2,$3,$4,$5)`,
    [s(fd, 'name'), email, s(fd, 'phone') || null, await bcrypt.hash(password, 12), s(fd, 'role') === 'admin' ? 'admin' : 'staff']
  );
  go('/staff', 'ok', `Added ${s(fd, 'name')}. Give them the email and password to sign in.`);
}

export async function updateStaff(fd) {
  const admin = await requireAdmin();
  const id = n(fd, 'id');
  const role = s(fd, 'role') === 'admin' ? 'admin' : 'staff';
  const active = s(fd, 'is_active') === 'true';
  if (id === admin.id && (!active || role !== 'admin')) go('/staff', 'err', "You can't remove your own admin access");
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

export async function changeOwnPassword(fd) {
  const user = await requireUser();
  const row = await one(`SELECT password_hash FROM users WHERE id = $1`, [user.id]);
  if (!(await bcrypt.compare(s(fd, 'current'), row.password_hash))) go('/staff', 'err', 'Current password is wrong');
  if (s(fd, 'next').length < 10) go('/staff', 'err', 'New password must be at least 10 characters');
  await q(`UPDATE users SET password_hash = $2 WHERE id = $1`, [user.id, await bcrypt.hash(s(fd, 'next'), 12)]);
  go('/staff', 'ok', 'Password changed');
}

/* ---------- Settings ---------- */

export async function saveService(fd) {
  await requireAdmin();
  const id = n(fd, 'id');
  const vals = [s(fd, 'name'), dollarsToCents(s(fd, 'price')), n(fd, 'duration_minutes') || 120, s(fd, 'is_active') !== 'false'];
  if (!vals[0]) go('/settings', 'err', 'Service name is required');
  if (id) await q(`UPDATE services SET name=$2, price_cents=$3, duration_minutes=$4, is_active=$5 WHERE id=$1`, [id, ...vals]);
  else await q(`INSERT INTO services (name, price_cents, duration_minutes, is_active) VALUES ($1,$2,$3,$4)`, vals);
  go('/settings', 'ok', 'Service saved');
}

export async function sendTest(fd) {
  const user = await requireAdmin();
  const to = s(fd, 'to');
  const r = s(fd, 'channel') === 'email'
    ? await sendEmail({ to, subject: 'Test email', body: `Test email from ${config.business.name}. Email is working.`, kind: 'test', userId: user.id })
    : await sendSms({ to, body: `Test SMS from ${config.business.name}. SMS is working.`, kind: 'test', userId: user.id });
  r.ok ? go('/settings', 'ok', 'Test sent') : go('/settings', 'err', r.error);
}
