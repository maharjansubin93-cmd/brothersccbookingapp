import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { one } from './db.js';
import { isOwner } from './roles.js';
import { SESSION_COOKIE, readSessionToken } from './session.js';

// Online = browser heartbeat within the last 90 seconds and not signed out since.
export const ONLINE_SQL = `(u.last_seen_at > now() - interval '90 seconds'
  AND (u.signed_out_at IS NULL OR u.signed_out_at < u.last_seen_at))`;

// cache(): the layout and the page share one lookup per request instead of two.
export const getUser = cache(async function getUser() {
  const jar = await cookies();
  const payload = await readSessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!payload?.uid) return null;
  const user = await one(
    `SELECT id, name, email, phone, role, is_active, signed_out_at FROM users WHERE id = $1`,
    [payload.uid]
  );
  if (!user || !user.is_active) return null;
  // A sign-out ends every session issued before it.
  if (user.signed_out_at && payload.iat * 1000 + 1000 < new Date(user.signed_out_at).getTime()) return null;
  return user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect('/login');
  return user;
}

// Owners only. Everyone else goes to the first page of their menu.
export async function requireOwner() {
  const user = await requireUser();
  if (!isOwner(user)) redirect('/bookings');
  return user;
}
