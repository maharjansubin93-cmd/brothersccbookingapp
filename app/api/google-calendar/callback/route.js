import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { requestUrl } from '@/lib/appurl';
import { gcalClient, saveConnection } from '@/lib/gcal';
import { logActivity } from '@/lib/activity';

// Google sends the admin back here after they allow calendar access.
export async function GET(req) {
  const base = await requestUrl();
  const back = (type, msg) => {
    const res = NextResponse.redirect(`${base}/settings?tab=calendar&${type}=${encodeURIComponent(msg)}`);
    res.cookies.delete({ name: 'gcal_state', path: '/api/google-calendar' });
    return res;
  };
  const user = await getUser();
  if (!isOwner(user)) return NextResponse.redirect(`${base}/login`);

  const sp = req.nextUrl.searchParams;
  const expected = req.cookies.get('gcal_state')?.value || '', got = sp.get('state') || '';
  if (!expected || expected.length !== got.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(got))) {
    return back('err', 'That took too long or was opened twice. Please click Connect again.');
  }
  if (!sp.get('code')) return back('err', 'Google Calendar was not connected (access was not allowed).');

  const { id, secret } = gcalClient();
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: sp.get('code'), client_id: id, client_secret: secret,
      redirect_uri: `${base}/api/google-calendar/callback`, grant_type: 'authorization_code',
    }),
  });
  const tokens = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokens.refresh_token) {
    return back('err', `Google didn't give calendar access (${tokens.error_description || tokens.error || 'no refresh token'}). Please try again.`);
  }
  const scopes = String(tokens.scope || '');
  if (!scopes.includes('calendar.events')) return back('err', 'Please tick the calendar permission on Google\u2019s screen and try again.');

  let email = '';
  try {
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` } });
    email = (await info.json()).email || '';
  } catch { /* optional */ }

  await saveConnection({ refreshToken: tokens.refresh_token, email });
  await logActivity({ userId: user.id, action: 'Google Calendar connected', details: email });
  return back('ok', `Connected to ${email || 'Google'}. Now choose which calendar bookings go into.`);
}
