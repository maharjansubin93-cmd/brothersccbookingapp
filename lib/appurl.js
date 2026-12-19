// The app's own web address (used in SMS/email payment links, Stripe and Google sign-in).
// APP_URL wins if set. Otherwise the app learns it from the address bar of signed-in staff
// (never from anonymous visitors, so nobody can trick it into using a fake address)
// and remembers it in the database for reminders sent in the background.
import { headers } from 'next/headers';
import { getSetting, setSetting } from './db.js';

function fromHeaders(h) {
  const host = (h.get('x-forwarded-host') || h.get('host') || '').split(',')[0].trim();
  if (!host || !/^[a-z0-9.\-]+(:\d+)?$/i.test(host)) return null;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = (h.get('x-forwarded-proto') || '').split(',')[0].trim() || (local ? 'http' : 'https');
  return `${proto}://${host}`;
}

// Address for this request (sign-in pages, Google redirect). Not saved.
export async function requestUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  try { return fromHeaders(await headers()) || globalThis.__appUrl || 'http://localhost:3000'; }
  catch { return globalThis.__appUrl || 'http://localhost:3000'; }
}

// Called on signed-in pages: remember the address the team actually uses.
export async function rememberAppUrl() {
  if (process.env.APP_URL) return;
  try {
    const url = fromHeaders(await headers());
    if (url && url !== globalThis.__appUrl) {
      globalThis.__appUrl = url;
      if (!/localhost|127\.0\.0\.1/.test(url) || !(await getSetting('app_url'))) await setSetting('app_url', url);
    }
  } catch { /* not in a request */ }
}

// Background jobs: load the remembered address.
export async function loadAppUrl() {
  if (process.env.APP_URL || globalThis.__appUrl) return;
  globalThis.__appUrl = (await getSetting('app_url')) || null;
}
