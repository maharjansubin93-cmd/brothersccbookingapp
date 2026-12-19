// Settings an admin can change in the app (Settings page), stored in the database.
import { q } from './db.js';

export const DEFAULTS = {
  slot_minutes: '30',       // how far apart the bookable start times are
  buffer_minutes: '30',     // travel gap kept free before/after each job when suggesting times
  sms_from: '',             // TextMagic number/sender to send from ('' = TEXTMAGIC_FROM or account default)
  notify_technician: 'true',// tick "text the technician" by default on new bookings
  reminder_hours: '48,24,8,1', // automatic reminders switched on
};

export async function getSettings(prefix = '') {
  const rows = await q(`SELECT key, value FROM app_settings WHERE key LIKE $1`, [`${prefix}%`]);
  const out = {};
  for (const [k, v] of Object.entries(DEFAULTS)) if (k.startsWith(prefix)) out[k] = v;
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function getSetting(key) {
  return (await getSettings(key))[key] ?? DEFAULTS[key] ?? null;
}

export async function saveSettings(obj) {
  for (const [k, v] of Object.entries(obj)) {
    await q(
      `INSERT INTO app_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [k, String(v ?? '')]
    );
  }
}

export async function deleteSetting(key) {
  await q(`DELETE FROM app_settings WHERE key = $1`, [key]);
}
