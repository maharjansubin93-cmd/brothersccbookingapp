import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { config, integrations } from '@/lib/config';
import { requestUrl } from '@/lib/appurl';
import { q } from '@/lib/db';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '@/lib/session';
import { activeUserByEmail, clientIp, recordAttempt } from '@/lib/login';

// Step 2 of "Sign in with Google": Google sends the person back here.
// Only people already added on the Staff page (same email) can get in.
export async function GET(req) {
  const base = await requestUrl();
  const fail = (code) => {
    const res = NextResponse.redirect(`${base}/login?err=${code}`);
    res.cookies.delete({ name: 'g_state', path: '/api/auth/google' });
    return res;
  };
  if (!integrations.googleLogin()) return fail('google_off');

  const sp = req.nextUrl.searchParams;
  const expected = req.cookies.get('g_state')?.value || '';
  const got = sp.get('state') || '';
  if (!expected || expected.length !== got.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(got))) {
    return fail('google_state');
  }
  if (!sp.get('code')) return fail('google_cancel');

  // Exchange the one-time code for tokens (server to server; the secret never reaches the browser).
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: sp.get('code'),
      client_id: config.googleLogin.clientId,
      client_secret: config.googleLogin.clientSecret,
      redirect_uri: `${base}/api/auth/google/callback`,
      grant_type: 'authorization_code',
    }),
  });
  const tokens = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokens.access_token) return fail('google_failed');

  const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const info = await infoRes.json().catch(() => ({}));
  const email = String(info.email || '').toLowerCase();
  const ip = await clientIp();
  if (!infoRes.ok || !email || info.email_verified !== true) return fail('google_failed');

  const user = await activeUserByEmail(email);
  if (!user || !user.is_active) {
    await recordAttempt(email, ip, false, 'google');
    return fail('google_noaccount');
  }
  await recordAttempt(email, ip, true, 'google');
  await q(`UPDATE users SET last_seen_at = now() WHERE id = $1`, [user.id]);
  const res = NextResponse.redirect(`${base}/`);
  res.cookies.set(SESSION_COOKIE, await createSessionToken(user.id), sessionCookieOptions);
  res.cookies.delete({ name: 'g_state', path: '/api/auth/google' });
  return res;
}
