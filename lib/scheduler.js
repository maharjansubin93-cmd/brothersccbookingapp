// Runs once when the server boots: database set-up, then background jobs every 5 minutes
// and a check for new text replies every 30 seconds.
// Set INTERNAL_SCHEDULER=false to turn the jobs off (e.g. if you trigger /api/cron instead).
import { ensureMigrated } from './ready.js';
import { runJobs } from './jobs.js';
import { pullReplies } from './replies.js';

if (process.env.DATABASE_URL && !globalThis.__bootDone) {
  globalThis.__bootDone = true;
  try {
    await ensureMigrated();
  } catch (e) {
    console.error('[migrate] failed:', e.message);
  }

  if (process.env.INTERNAL_SCHEDULER !== 'false') {
    const tick = async () => {
      try {
        const r = await runJobs();
        if (r.reminders || r.googleAds?.uploaded || r.remindersError || r.googleAdsError) console.log('[jobs]', JSON.stringify(r));
      } catch (e) {
        console.error('[jobs] failed', e.message);
      }
    };
    setTimeout(pullReplies, 5_000);
    setInterval(pullReplies, 30_000);
    setTimeout(tick, 15_000);
    setInterval(tick, 5 * 60_000);
  }
}
