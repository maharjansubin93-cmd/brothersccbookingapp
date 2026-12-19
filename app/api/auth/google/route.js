import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { config, integrations } from '@/lib/config';
import { requestUrl } from '@/lib/appurl';

// Step 1 of "Sign in with Google": send the person to Google's sign-in page.
export async function GET() {
  const base = await requestUrl();
  if (!integrations.googleLogin()) return NextResponse.redirect(`${base}/login?err=google_off`);
  const state = crypto.randomBytes(24).toString('base64url');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.googleLogin.clientId,
    redirect_uri: `${base}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  }).toString();
  const res = NextResponse.redirect(url.toString());
  res.cookies.set('g_state', state, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/auth/google', maxAge: 600,
  });
  return res;
}
