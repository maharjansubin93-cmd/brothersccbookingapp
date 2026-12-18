// Sign-in helpers shared by password and Google sign-in.
import { cookies, headers } from 'next/headers';
import { q, one } from './db.js';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from './session.js';

const WINDOW = "interval '15 minutes'";
export const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

export async function clientIp() {
  const h = await headers();
  return (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown';
}

// Too many wrong passwords for this email or from this IP in the last 15 minutes?
export async function isLockedOut(email, ip) {
  const r = await one(
    `SELECT
       count(*) FILTER (WHERE email = $1)::int AS by_email,
       count(*) FILTER (WHERE ip = $2)::int AS by_ip
     FROM login_attempts
     WHERE NOT ok AND created_at > now() - ${WINDOW}
       AND created_at > coalesce((SELECT max(created_at) FROM login_attempts WHERE ok AND email = $1), 'epoch')`,
    [email, ip]
  );
  return r.by_email >= MAX_PER_EMAIL || r.by_ip >= MAX_PER_IP;
}

export async function recordAttempt(email, ip, ok, method = 'password') {
  await q(`INSERT INTO login_attempts (email, ip, ok, method) VALUES ($1,$2,$3,$4)`, [email || null, ip, ok, method]);
}

export async function startSession(userId) {
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(userId), sessionCookieOptions);
  await q(`UPDATE users SET last_seen_at = now() WHERE id = $1`, [userId]);
}

export async function activeUserByEmail(email) {
  return one(`SELECT id, password_hash, is_active FROM users WHERE email = $1`, [String(email || '').trim().toLowerCase()]);
}
