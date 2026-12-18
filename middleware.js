import { NextResponse } from 'next/server';
import { SESSION_COOKIE, readSessionToken } from './lib/session.js';

// Pages and endpoints reachable without signing in.
const PUBLIC = ['/login', '/pay', '/api/auth/google', '/api/webhooks', '/api/leads/public', '/api/cron', '/robots.txt'];

export async function middleware(req) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + '/'))) return NextResponse.next();

  const ok = await readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();

  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
