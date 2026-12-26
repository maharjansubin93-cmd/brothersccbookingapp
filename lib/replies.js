// Customers' text replies. The app collects them from TextMagic itself, using the same key it
// sends with, so nothing extra has to be set up. The callback (app/api/webhooks/textmagic) is an
// optional way to get them a few seconds sooner; both end up in saveReply(), which skips repeats.
import { integrations } from './config.js';
import { pool, q, one } from './db.js';
import { normalisePhone, displayPhone } from './format.js';
import { textmagicReplies, textmagicSent } from './providers.js';

const PER_PAGE = 100;
const MAX_PAGES = 10;
const MIN_GAP = 2500; // several people on Messages share one check
const AFTER_ERROR = 30_000; // give TextMagic a rest when it refuses
const g = globalThis;
g.__seenReplies ??= new Set(); // replies already dealt with, so most checks don't touch the database

// Saves one reply against its customer; an unknown number becomes a new lead.
// `others`: ids known to be different texts, so two identical replies ("Yes", "Yes") are both kept.
export async function saveReply({ id, sender, receiver, text, time }, others = []) {
  const from = normalisePhone(sender);
  const body = String(text || '').trim();
  if (!from || !body) return false;
  const providerId = id ? String(id) : null;
  const sent = time && !Number.isNaN(new Date(time).getTime()) ? new Date(time) : new Date();

  const db = await pool().connect();
  try {
    await db.query('BEGIN');
    // One at a time, so the callback and the regular check can't both save the same text.
    await db.query('SELECT pg_advisory_xact_lock(727002)');
    const dup = await db.query(
      `SELECT 1 FROM messages WHERE direction = 'in' AND channel = 'sms' AND (
         provider_id = $1 OR (from_addr = $2 AND body = $3 AND NOT coalesce(provider_id, '') = ANY($5)
           AND created_at BETWEEN $4::timestamptz - interval '5 minutes' AND $4::timestamptz + interval '5 minutes')) LIMIT 1`,
      [providerId, from, body, sent, others]
    );
    // Normally TextMagic stops these itself. A text sent before the block is still kept.
    const blocked = await db.query(`SELECT 1 FROM blocked_numbers WHERE phone = $1 AND created_at < $2`, [from, sent]);
    if (dup.rowCount || blocked.rowCount) { await db.query('ROLLBACK'); return false; }

    let customer = (await db.query(
      `SELECT id FROM customers WHERE regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ($1, $2)
        ORDER BY updated_at DESC LIMIT 1`,
      [from, from.startsWith('61') ? '0' + from.slice(2) : from]
    )).rows[0];
    if (!customer) {
      customer = (await db.query(
        `INSERT INTO customers (name, phone, source, status, notes) VALUES ($1, $2, 'sms', 'new', $3) RETURNING id`,
        [`SMS lead ${displayPhone(from)}`, from, `First message: ${body.slice(0, 500)}`]
      )).rows[0];
    }
    await db.query(`UPDATE customers SET updated_at = now() WHERE id = $1`, [customer.id]);
    await db.query(
      `INSERT INTO messages (customer_id, channel, direction, kind, from_addr, to_addr, body, status, provider_id, is_read, created_at)
       VALUES ($1, 'sms', 'in', 'reply', $2, $3, $4, 'received', $5, FALSE, $6)`,
      [customer.id, from, normalisePhone(receiver) || null, body, providerId, sent]
    );
    await db.query('COMMIT');
    return true;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}

async function collect() {
  // Only replies since the app sent its first text, not the TextMagic account's older history.
  g.__repliesSince ??= (await one(`SELECT min(created_at) AS since FROM messages WHERE channel = 'sms' AND direction = 'out' AND status = 'sent'`))?.since;
  const since = g.__repliesSince;
  if (!since) return 0;
  const fresh = [];
  const ids = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const list = await textmagicReplies(page, PER_PAGE); // newest first
    const pageIds = list.map((r) => String(r.id));
    ids.push(...pageIds);
    if (pageIds.every((id) => g.__seenReplies.has(id))) break;
    const known = new Set((await q(`SELECT provider_id FROM messages WHERE direction = 'in' AND provider_id = ANY($1)`, [pageIds])).map((r) => r.provider_id));
    const recent = list.filter((r) => !(new Date(r.messageTime) < since));
    fresh.push(...recent.filter((r) => !known.has(String(r.id))));
    if (list.length < PER_PAGE || known.size || recent.length < list.length) break;
  }
  let saved = 0;
  for (const r of fresh.reverse()) {
    if (await saveReply({ id: r.id, sender: r.sender, receiver: r.receiver, text: r.text, time: r.messageTime }, ids)) saved++;
  }
  if (g.__seenReplies.size > 5000) g.__seenReplies.clear();
  ids.forEach((id) => g.__seenReplies.add(id));
  return saved;
}

// Safe to call often: calls made during a check share it, and calls straight after one are skipped.
export function pullReplies() {
  if (!integrations.sms()) return Promise.resolve(0);
  const last = g.__replies;
  if (!g.__pull && last && Date.now() - last.at < (last.error ? AFTER_ERROR : MIN_GAP)) return Promise.resolve(0);
  g.__pull ??= collect()
    .then((n) => { g.__replies = { at: Date.now(), error: null }; return n; })
    .catch((e) => {
      if (g.__replies?.error !== e.message) console.error('[sms] could not collect replies:', e.message);
      g.__replies = { at: Date.now(), error: e.message };
      return 0;
    })
    .finally(() => { g.__pull = null; });
  return g.__pull;
}

// d = delivered; e, f, j = sending error, failed, rejected. Anything else is still on its way or unknown.
const DELIVERY = { d: 'delivered', e: 'failed', f: 'failed', j: 'failed' };
const DELIVERY_GAP = 8_000;

// Updates texts sent in the last day that haven't been delivered or refused yet.
export async function checkDeliveries() {
  if (!integrations.sms() || Date.now() < (g.__nextDelivery || 0)) return;
  g.__nextDelivery = Date.now() + DELIVERY_GAP;
  try {
    const waiting = new Set((await q(
      `SELECT provider_id FROM messages WHERE channel = 'sms' AND direction = 'out' AND status = 'sent' AND provider_id <> ''
          AND delivery IS NULL AND created_at > now() - interval '1 day'`
    )).map((r) => r.provider_id));
    if (!waiting.size) return;
    const done = (await textmagicSent()).filter((m) => waiting.has(String(m.id)) && DELIVERY[m.status]);
    if (!done.length) return;
    await q(
      `UPDATE messages m SET delivery = x.delivery FROM unnest($1::text[], $2::text[]) AS x(id, delivery)
        WHERE m.provider_id = x.id AND m.channel = 'sms' AND m.direction = 'out'`,
      [done.map((m) => String(m.id)), done.map((m) => DELIVERY[m.status])]
    );
  } catch (e) {
    g.__nextDelivery = Date.now() + 5 * 60_000;
    console.error('[sms] could not check deliveries:', e.message);
  }
}

// How the last check went, for Settings → Connections.
export const repliesStatus = () => g.__replies || null;
