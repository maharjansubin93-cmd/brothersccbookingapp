// Creates/updates tables, the first admin and starter services.
// Runs automatically when the server boots, so it works on Railway, Hostinger or anywhere.
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { SCHEMA_SQL } from './schema.js';

export async function migrate(log = console.log) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    // Advisory lock: if two copies start at once, only one migrates.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(SCHEMA_SQL);

    const { rows } = await client.query('SELECT count(*)::int AS n FROM users');
    if (rows[0].n === 0) {
      const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
      const password = process.env.ADMIN_PASSWORD || '';
      if (!email || password.length < 10) {
        log('[migrate] No users yet. Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) and restart to create the first admin.');
      } else {
        await client.query(
          `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')`,
          [process.env.ADMIN_NAME || 'Admin', email, await bcrypt.hash(password, 12)]
        );
        log(`[migrate] created admin ${email}`);
      }
    }

    const svc = await client.query('SELECT count(*)::int AS n FROM services');
    if (svc.rows[0].n === 0) {
      await client.query(`INSERT INTO services (name, price_cents, duration_minutes) VALUES
        ('Carpet steam clean - 3 bedroom', 22000, 120),
        ('Upholstery clean - 3 seater', 15000, 60),
        ('End of lease carpet clean', 30000, 180),
        ('General pest control - house', 25000, 90),
        ('Termite inspection', 29000, 120),
        ('Cockroach & ant treatment', 18000, 60)`);
      log('[migrate] added starter services (edit them on the Settings page)');
    }
    // Keep 90 days of sign-in history.
    await client.query(`DELETE FROM login_attempts WHERE created_at < now() - interval '90 days'`);
    await client.query('SELECT pg_advisory_unlock(727001)');
  } finally {
    await client.end();
  }
}
