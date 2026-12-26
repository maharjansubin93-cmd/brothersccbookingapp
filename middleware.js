import { NextResponse } from 'next/server';

// Quick gate: sends visitors without a session cookie to the sign-in page.
// The cookie itself is fully checked on the server for every page, action and API call.
const PUBLIC = ['/login', '/setup', '/pay', '/invoice', '/api/auth/google', '/api/webhooks', '/api/leads/public', '/api/cron', '/api/logo', '/api/health', '/robots.txt', '/icons', '/manifest.webmanifest'];

export function middleware(req) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + '/'))) return NextResponse.next();
  if (req.cookies.get('session')?.value) return NextResponse.next();

  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.png).*)'],
};
