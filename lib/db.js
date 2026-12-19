import pg from 'pg';
import { pgConfig } from './pgconfig.js';
import { ensureMigrated } from './ready.js';

// One pool per server process (survives hot reloads in dev).
const g = globalThis;
export function pool() {
  if (!g.__pgPool) g.__pgPool = new pg.Pool({ ...pgConfig(), max: 10 });
  return g.__pgPool;
}

export async function q(text, params = []) {
  await ensureMigrated();
  const res = await pool().query(text, params);
  return res.rows;
}

export async function one(text, params = []) {
  const rows = await q(text, params);
  return rows[0] || null;
}

// Small key/value store for values the app creates by itself.
export async function getSetting(key) {
  return (await one(`SELECT value FROM app_settings WHERE key = $1`, [key]))?.value ?? null;
}
export async function setSetting(key, value) {
  await q(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value]
  );
}
