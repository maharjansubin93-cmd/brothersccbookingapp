// Sends booked/paid jobs back to Google Ads as offline click conversions,
// so Google learns which clicks turn into real jobs.
// Leads entered by hand usually have no click ID (gclid). For those marked "Google Ads",
// we send the customer's email/phone, SHA-256 hashed, so Google can match them
// ("enhanced conversions for leads"; switch it on in Google Ads → Goals → Settings).
import crypto from 'node:crypto';
import { config, integrations } from './config.js';
import { q } from './db.js';
import { bookingRef, normalisePhone } from './format.js';

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

function hashedIdentifiers(email, phone) {
  const ids = [];
  if (email) {
    let e = String(email).trim().toLowerCase();
    const [user, domain] = e.split('@');
    if (domain === 'gmail.com' || domain === 'googlemail.com') e = `${user.replace(/\./g, '')}@${domain}`;
    if (e.includes('@')) ids.push({ hashedEmail: sha256(e) });
  }
  const p = normalisePhone(phone);
  if (p && p.length >= 10) ids.push({ hashedPhoneNumber: sha256('+' + p) });
  return ids;
}

let cachedToken = null;

async function accessToken() {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const g = config.googleAds;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token', client_id: g.clientId, client_secret: g.clientSecret, refresh_token: g.refreshToken,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Google OAuth: ${data.error_description || data.error}`);
  cachedToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return cachedToken.value;
}

function gadsTime(d) {
  // "yyyy-mm-dd hh:mm:ss+00:00" in UTC
  return new Date(d).toISOString().replace('T', ' ').slice(0, 19) + '+00:00';
}

export async function uploadPendingConversions() {
  if (!integrations.googleAds()) return { skipped: true };
  const g = config.googleAds;
  const paidOnly = g.trigger !== 'booked';

  const rows = await q(
    `SELECT b.id, b.price_cents, b.created_at, b.paid_at, c.gclid, c.email, c.phone
       FROM bookings b JOIN customers c ON c.id = b.customer_id
      WHERE NOT c.is_demo AND ((c.gclid IS NOT NULL AND c.gclid <> '')
             OR (c.source = 'google_ads' AND (c.email IS NOT NULL OR c.phone IS NOT NULL)))
        AND b.gads_uploaded_at IS NULL AND b.status <> 'cancelled'
        AND (b.gads_error IS NULL OR b.created_at > now() - interval '3 days')
        ${paidOnly ? `AND b.payment_status = 'paid'` : ''}
      ORDER BY b.id LIMIT 50`
  );
  if (!rows.length) return { uploaded: 0 };

  const conversionAction = `customers/${g.customerId}/conversionActions/${g.conversionActionId}`;
  const conversions = rows.map((r) => ({
    ...(r.gclid ? { gclid: r.gclid } : { userIdentifiers: hashedIdentifiers(r.email, r.phone) }),
    conversionAction,
    conversionDateTime: gadsTime(paidOnly ? r.paid_at : r.created_at),
    conversionValue: r.price_cents / 100,
    currencyCode: config.currency,
    orderId: bookingRef(r.id), // stops the same job being counted twice
  }));

  const headers = {
    Authorization: `Bearer ${await accessToken()}`,
    'developer-token': g.developerToken,
    'Content-Type': 'application/json',
  };
  if (g.loginCustomerId) headers['login-customer-id'] = g.loginCustomerId;

  const res = await fetch(
    `https://googleads.googleapis.com/${g.apiVersion}/customers/${g.customerId}:uploadClickConversions`,
    { method: 'POST', headers, body: JSON.stringify({ conversions, partialFailure: true }) }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    await q(`UPDATE bookings SET gads_error = $2 WHERE id = ANY($1)`, [rows.map((r) => r.id), msg.slice(0, 500)]);
    throw new Error(`Google Ads upload failed: ${msg}`);
  }

  // With partial failure, results[i] is empty ({}) for rows that failed.
  const results = data.results || [];
  const okIds = [], bad = [];
  rows.forEach((r, i) => (results[i] && Object.keys(results[i]).length ? okIds : bad).push(r.id));
  if (okIds.length) await q(`UPDATE bookings SET gads_uploaded_at = now(), gads_error = NULL WHERE id = ANY($1)`, [okIds]);
  if (bad.length) {
    const msg = (data.partialFailureError?.message || 'Rejected by Google Ads').slice(0, 500);
    await q(`UPDATE bookings SET gads_error = $2 WHERE id = ANY($1)`, [bad, msg]);
  }
  return { uploaded: okIds.length, failed: bad.length };
}
