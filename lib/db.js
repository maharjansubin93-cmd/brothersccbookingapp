import pg from 'pg';

// One pool per server process (survives hot reloads in dev).
const g = globalThis;
if (!g.__pgPool) {
  g.__pgPool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
    max: 10,
  });
}
export const pool = g.__pgPool;

export async function q(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows;
}

export async function one(text, params = []) {
  const rows = await q(text, params);
  return rows[0] || null;
}
