// Session cookies, signed with a secret key.
// If SESSION_SECRET isn't set, the app makes a strong random key once and keeps it in the database.
import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { q, one } from './db.js';

export const SESSION_COOKIE = 'session';
const MAX_AGE = 60 * 60 * 24 * 14; // 14 days

async function key() {
  if (globalThis.__sessionKey) return globalThis.__sessionKey;
  let secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    // Create once; if two servers race, the first one wins and both read it back.
    await q(`INSERT INTO app_settings (key, value) VALUES ('session_secret', $1) ON CONFLICT (key) DO NOTHING`,
      [crypto.randomBytes(48).toString('base64url')]);
    secret = (await one(`SELECT value FROM app_settings WHERE key = 'session_secret'`)).value;
  }
  globalThis.__sessionKey = new TextEncoder().encode(secret);
  return globalThis.__sessionKey;
}

export async function createSessionToken(userId) {
  return new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(await key());
}

export async function readSessionToken(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await key());
    return payload;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: MAX_AGE,
};
