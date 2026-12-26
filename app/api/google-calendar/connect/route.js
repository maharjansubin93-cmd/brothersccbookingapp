import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { requestUrl } from '@/lib/appurl';
import { GCAL_SCOPES, gcalClient, gcalConfigured } from '@/lib/gcal';

// Settings → Google Calendar → "Connect": sends an admin to Google to allow calendar access.
export async function GET() {
  const base = await requestUrl();
  const user = await getUser();
  if (!isOwner(user)) return NextResponse.redirect(`${base}/login`);
  if (!gcalConfigured()) return NextResponse.redirect(`${base}/settings?tab=calendar&err=${encodeURIComponent('Add the Google client ID and secret first (see the steps on this page)')}`);
  const state = crypto.randomBytes(24).toString('base64url');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: gcalClient().id,
    redirect_uri: `${base}/api/google-calendar/callback`,
    response_type: 'code',
    scope: GCAL_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  }).toString();
  const res = NextResponse.redirect(url.toString());
  res.cookies.set('gcal_state', state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/google-calendar', maxAge: 600 });
  return res;
}
