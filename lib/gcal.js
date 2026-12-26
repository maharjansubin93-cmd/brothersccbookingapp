// Google Calendar sync: every booking is copied into one Google Calendar and kept up to date.
// Connect it on Settings → Google Calendar. Uses the same Google Cloud OAuth client as
// "Sign in with Google" (GOOGLE_LOGIN_CLIENT_ID / GOOGLE_LOGIN_CLIENT_SECRET).
import { config } from './config.js';
import { q, one } from './db.js';
import { getSettings, saveSettings, deleteSetting } from './settings.js';
import { loadAppUrl } from './appurl.js';
import { money, displayPhone, bookingRef } from './format.js';

export const GCAL_SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

export const gcalClient = () => ({
  id: process.env.GOOGLE_CALENDAR_CLIENT_ID || process.env.GOOGLE_LOGIN_CLIENT_ID || '',
  secret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET || process.env.GOOGLE_LOGIN_CLIENT_SECRET || '',
});
export const gcalConfigured = () => !!(gcalClient().id && gcalClient().secret);

export async function gcalState() {
  const st = await getSettings('gcal.');
  return {
    connected: !!st['gcal.refresh_token'],
    email: st['gcal.email'] || '',
    calendarId: st['gcal.calendar_id'] || '',
    calendarName: st['gcal.calendar_name'] || '',
    error: st['gcal.error'] || '',
  };
}

async function accessToken() {
  const g = globalThis;
  if (g.__gcalToken && g.__gcalToken.expires > Date.now() + 60_000) return g.__gcalToken.value;
  const st = await getSettings('gcal.');
  if (!st['gcal.refresh_token']) throw new Error('Google Calendar is not connected');
  const { id, secret } = gcalClient();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: st['gcal.refresh_token'] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === 'invalid_grant') {
      await saveSettings({ 'gcal.error': 'Google access was removed or expired. Please connect Google Calendar again.' });
      await deleteSetting('gcal.refresh_token');
    }
    throw new Error(`Google sign-in: ${data.error_description || data.error || res.status}`);
  }
  g.__gcalToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return g.__gcalToken.value;
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Google Calendar ${res.status}: ${data.error?.message || 'request failed'}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Called after the Google sign-in step on Settings → Google Calendar.
export async function saveConnection({ refreshToken, email }) {
  globalThis.__gcalToken = null;
  await saveSettings({ 'gcal.refresh_token': refreshToken, 'gcal.email': email || '', 'gcal.error': '' });
}

export async function disconnect() {
  globalThis.__gcalToken = null;
  for (const k of ['gcal.refresh_token', 'gcal.email', 'gcal.calendar_id', 'gcal.calendar_name', 'gcal.error']) await deleteSetting(k);
  await q(`UPDATE bookings SET gcal_event_id = NULL, gcal_synced_at = NULL, gcal_error = NULL`);
}

export async function listCalendars() {
  const data = await api('users/me/calendarList?minAccessRole=writer');
  return (data.items || []).map((c) => ({ id: c.id, name: c.summaryOverride || c.summary, primary: !!c.primary, color: c.backgroundColor }));
}

export async function chooseCalendar(id, name) {
  await saveSettings({ 'gcal.calendar_id': id, 'gcal.calendar_name': name || id, 'gcal.error': '' });
  // Moving to another calendar: forget old event links so everything is created fresh there.
  await q(`UPDATE bookings SET gcal_event_id = NULL, gcal_synced_at = NULL, gcal_error = NULL`);
}

function eventFor(b) {
  const start = new Date(b.starts_at);
  const end = new Date(start.getTime() + b.duration_minutes * 60_000);
  const lines = [
    `Customer: ${b.customer_name}${b.customer_phone ? ` · ${displayPhone(b.customer_phone)}` : ''}`,
    `Service: ${b.service_name || 'Booking'}`,
    `Technician: ${b.technician_name || 'not assigned'}`,
    `Price: ${money(b.price_cents)} total · ${b.payment_status === 'paid' ? 'PAID' : 'unpaid'}`,
    b.job_details && `Job details: ${b.job_details}`,
    b.access_notes && `Access: ${b.access_notes}`,
    b.notes && `Notes: ${b.notes}`,
    '',
    `Booking ${bookingRef(b.id)}: ${config.appUrl}/bookings/${b.id}`,
  ].filter((x) => x !== null && x !== undefined && x !== false);
  return {
    summary: `${b.service_name || 'Booking'} – ${b.customer_name}${b.technician_name ? ` (${b.technician_name})` : ''}`,
    location: b.address || undefined,
    description: lines.join('\n'),
    start: { dateTime: start.toISOString(), timeZone: config.timezone },
    end: { dateTime: end.toISOString(), timeZone: config.timezone },
    extendedProperties: { private: { bookingId: String(b.id) } },
  };
}

// Creates, updates or removes the Google Calendar event for one booking. Never throws.
export async function syncBooking(bookingId) {
  try {
    const st = await gcalState();
    if (!st.connected || !st.calendarId || !gcalConfigured()) return { skipped: true };
    await loadAppUrl().catch(() => {});
    const b = await one(
      `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.job_details, c.access_notes, c.is_demo,
              s.name AS service_name, t.name AS technician_name
         FROM bookings b JOIN customers c ON c.id = b.customer_id
         LEFT JOIN services s ON s.id = b.service_id LEFT JOIN technicians t ON t.id = b.technician_id
        WHERE b.id = $1`, [bookingId]);
    if (!b || b.is_demo) return { skipped: true }; // sample bookings stay out of Google Calendar
    const cal = encodeURIComponent(st.calendarId);

    if (b.status === 'cancelled') {
      if (b.gcal_event_id) {
        await api(`calendars/${cal}/events/${encodeURIComponent(b.gcal_event_id)}`, { method: 'DELETE' })
          .catch((e) => { if (e.status !== 404 && e.status !== 410) throw e; });
      }
      await q(`UPDATE bookings SET gcal_event_id = NULL, gcal_synced_at = now(), gcal_error = NULL WHERE id = $1`, [b.id]);
      return { deleted: true };
    }

    let ev;
    if (b.gcal_event_id) {
      ev = await api(`calendars/${cal}/events/${encodeURIComponent(b.gcal_event_id)}`, { method: 'PUT', body: eventFor(b) })
        .catch((e) => { if (e.status === 404 || e.status === 410) return null; throw e; });
    }
    if (!ev) ev = await api(`calendars/${cal}/events`, { method: 'POST', body: eventFor(b) });
    await q(`UPDATE bookings SET gcal_event_id = $2, gcal_synced_at = now(), gcal_error = NULL WHERE id = $1`, [b.id, ev.id]);
    return { synced: true };
  } catch (e) {
    await q(`UPDATE bookings SET gcal_error = $2 WHERE id = $1`, [bookingId, e.message.slice(0, 300)]).catch(() => {});
    return { error: e.message };
  }
}

// Removes a booking's event before the booking itself is deleted.
export async function removeEvent(bookingId) {
  try {
    const st = await gcalState();
    const b = await one(`SELECT gcal_event_id FROM bookings WHERE id = $1`, [bookingId]);
    if (!st.connected || !st.calendarId || !b?.gcal_event_id) return;
    await api(`calendars/${encodeURIComponent(st.calendarId)}/events/${encodeURIComponent(b.gcal_event_id)}`, { method: 'DELETE' });
  } catch { /* already gone */ }
}

// Background job: catches up on anything new, changed, or that failed last time.
export async function syncPendingBookings() {
  const st = await gcalState();
  if (!st.connected || !st.calendarId || !gcalConfigured()) return { skipped: true };
  const rows = await q(
    `SELECT b.id FROM bookings b JOIN customers c ON c.id = b.customer_id
      WHERE NOT c.is_demo AND (b.gcal_synced_at IS NULL OR b.updated_at > b.gcal_synced_at)
        AND (b.status <> 'cancelled' OR b.gcal_event_id IS NOT NULL)
        AND b.starts_at > now() - interval '30 days'
      ORDER BY b.starts_at LIMIT 25`
  );
  let synced = 0, failed = 0;
  for (const r of rows) {
    const res = await syncBooking(r.id);
    if (res.error) failed++; else synced++;
  }
  return { synced, failed };
}
