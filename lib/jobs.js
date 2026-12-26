// Background jobs: booking reminders and Google Ads uploads.
// Runs inside the web server every 5 minutes (see instrumentation.js),
// and can also be triggered from outside via /api/cron.
import { config, integrations } from './config.js';
import { q } from './db.js';
import { sendBookingMessage } from './messaging.js';
import { uploadPendingConversions } from './googleads.js';
import { loadAppUrl } from './appurl.js';
import { getSetting } from './settings.js';
import { REMINDER_HOURS } from './templates.js';
import { pullReplies } from './replies.js';
import { syncBlocked } from './blocks.js';
import { syncPendingBookings } from './gcal.js';

// Sends the 48 h / 24 h / 8 h / 1 h reminders (whichever are switched on in Settings → Reminders).
// Each booking gets each reminder at most once. If a job was booked too late for a reminder
// (e.g. booked 30 hours ahead), that one is skipped and the next one goes out instead.
async function sendReminders() {
  if (!config.reminders.enabled) return { reminders: 'disabled' };
  if (!integrations.sms() && !integrations.email()) return { reminders: 'no SMS/email connected' };
  const enabled = String(await getSetting('reminder_hours') ?? REMINDER_HOURS.join(','))
    .split(',').map(Number).filter((h) => REMINDER_HOURS.includes(h)).sort((x, y) => y - x);
  let sent = 0;
  for (let i = 0; i < enabled.length; i++) {
    const hours = enabled[i];
    const nextSmaller = enabled[i + 1] ?? 0;
    // Claim first (insert the "sent" marker) so two servers can never send the same reminder.
    const rows = await q(
      `INSERT INTO booking_reminders (booking_id, hours)
       SELECT b.id, $1 FROM bookings b
        WHERE b.status = 'scheduled'
          AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = b.customer_id AND c.is_demo)
          AND b.starts_at <= now() + make_interval(hours => $1)
          AND b.starts_at >  now() + make_interval(hours => $2)
          AND b.created_at < b.starts_at - make_interval(hours => $1) + make_interval(mins => $1 * 15)
          AND NOT EXISTS (SELECT 1 FROM booking_reminders r WHERE r.booking_id = b.id AND r.hours = $1)
       ON CONFLICT DO NOTHING
       RETURNING booking_id`,
      [hours, nextSmaller]
    );
    for (const r of rows) {
      await sendBookingMessage(r.booking_id, `reminder_${hours}h`);
      sent++;
    }
  }
  return { reminders: sent };
}

export async function runJobs() {
  const out = {};
  await loadAppUrl().catch(() => {});
  out.replies = await pullReplies();
  await syncBlocked(); // before reminders, so blocked numbers are left out
  try { Object.assign(out, await sendReminders()); } catch (e) { out.remindersError = e.message; }
  try { out.googleAds = await uploadPendingConversions(); } catch (e) { out.googleAdsError = e.message; }
  try { out.calendar = await syncPendingBookings(); } catch (e) { out.calendarError = e.message; }
  return out;
}
