// Blocked numbers. TextMagic does the blocking (texts in and out); the app keeps a copy of its list, so
// numbers blocked or unblocked in TextMagic show here too, and no reminder is sent to a blocked number.
import { integrations } from './config.js';
import { q, one } from './db.js';
import { normalisePhone } from './format.js';
import { textmagicBlocked, textmagicSetBlocked } from './providers.js';

const EVERY = 60_000;
const SETTLE = 30_000; // after a change here, give TextMagic's list time to catch up
const g = globalThis;

export async function isBlocked(phone) {
  return !!(await one(`SELECT 1 AS y FROM blocked_numbers WHERE phone = $1`, [normalisePhone(phone)]));
}

const save = (phone, userId) => q(
  `INSERT INTO blocked_numbers (phone, blocked_by) VALUES ($1, $2) ON CONFLICT (phone) DO NOTHING`, [phone, userId]);
const remove = (phone) => q(`DELETE FROM blocked_numbers WHERE phone = $1`, [phone]);

// Blocks or unblocks in TextMagic first; the app only changes once TextMagic has.
export async function setBlocked(phone, blocked, userId) {
  if (!integrations.sms()) throw new Error('TextMagic is not connected yet');
  g.__blockChanged = Date.now();
  try {
    await textmagicSetBlocked(phone, blocked);
  } catch (e) {
    // It may already be that way, for example blocked in TextMagic a moment ago.
    const list = await textmagicBlocked().catch(() => null);
    if (!list || list.map(normalisePhone).includes(phone) !== blocked) throw e;
  }
  await (blocked ? save(phone, userId) : remove(phone));
  g.__blockChanged = Date.now();
}

// Copies TextMagic's blocked list. Runs in the background; safe to call often.
export async function syncBlocked() {
  const start = Date.now();
  if (!integrations.sms() || start < (g.__nextBlockSync || 0) || start - (g.__blockChanged || 0) < SETTLE) return;
  g.__nextBlockSync = start + EVERY;
  try {
    const phones = [...new Set((await textmagicBlocked()).map(normalisePhone).filter(Boolean))];
    if ((g.__blockChanged || 0) >= start) return; // changed here while the list was loading
    await q(`DELETE FROM blocked_numbers WHERE NOT phone = ANY($1)`, [phones]);
    if (phones.length) await q(`INSERT INTO blocked_numbers (phone) SELECT unnest($1::text[]) ON CONFLICT (phone) DO NOTHING`, [phones]);
  } catch (e) {
    g.__nextBlockSync = Date.now() + 5 * 60_000;
    console.error('[sms] could not check blocked numbers:', e.message);
  }
}
