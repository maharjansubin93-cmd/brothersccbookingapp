// Background jobs: booking reminders and Google Ads uploads.
// Runs inside the web server every 5 minutes (see instrumentation.js),
// and can also be triggered from outside via /api/cron.
import { config, integrations } from './config.js';
import { q } from './db.js';
import { sendBookingMessage } from './messaging.js';
import { uploadPendingConversions } from './googleads.js';
import { loadAppUrl } from './appurl.js';

async function sendReminders() {
  if (!config.reminders.enabled) return { reminders: 'disabled' };
  // Don't use up reminders while neither SMS nor email is connected.
  if (!integrations.sms() && !integrations.email()) return { reminders: 'no SMS/email connected' };
  let sent = 0;
  // [hours before, column, template, skip if the job is closer than this many hours]
  for (const [hours, col, kind, minHours] of [[24, 'reminder_24h_sent_at', 'reminder_24h', 2], [2, 'reminder_2h_sent_at', 'reminder_2h', 0]]) {
    // Claim the rows first so two servers can never send the same reminder.
    // Bookings made less than an hour before the reminder window are skipped
    // (e.g. no "tomorrow" reminder for a job booked 3 hours ahead).
    const rows = await q(
      `UPDATE bookings SET ${col} = now()
        WHERE id IN (
          SELECT id FROM bookings
           WHERE status = 'scheduled' AND ${col} IS NULL
             AND starts_at > now() + make_interval(hours => $2)
             AND starts_at <= now() + make_interval(hours => $1)
             AND created_at < starts_at - make_interval(hours => $1) + interval '1 hour'
           FOR UPDATE SKIP LOCKED)
        RETURNING id`,
      [hours, minHours]
    );
    for (const r of rows) {
      await sendBookingMessage(r.id, kind);
      sent++;
    }
  }
  return { reminders: sent };
}

export async function runJobs() {
  const out = {};
  await loadAppUrl().catch(() => {});
  try { Object.assign(out, await sendReminders()); } catch (e) { out.remindersError = e.message; }
  try { out.googleAds = await uploadPendingConversions(); } catch (e) { out.googleAdsError = e.message; }
  return out;
}
