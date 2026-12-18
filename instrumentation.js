// Starts the built-in scheduler (reminders + Google Ads uploads) when the server boots.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./lib/scheduler.js');
  }
}
