// Creates/updates tables, the first admin and starter services.
// Runs automatically when the server boots, so it works on Railway, Hostinger or anywhere.
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { SCHEMA_SQL } from './schema.js';
import { pgConfig } from './pgconfig.js';

export async function migrate(log = console.log) {
  const client = new pg.Client(pgConfig());
  await client.connect();
  try {
    // Advisory lock: if two copies start at once, only one migrates.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(SCHEMA_SQL);

    const { rows } = await client.query('SELECT count(*)::int AS n FROM users');
    if (rows[0].n === 0) {
      const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
      const password = process.env.ADMIN_PASSWORD || '';
      // Optional: ADMIN_EMAIL / ADMIN_PASSWORD create the first admin automatically.
      // Without them, the first person to open the app creates the admin on the set-up page.
      if (email && password.length >= 10) {
        await client.query(
          `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')`,
          [process.env.ADMIN_NAME || 'Admin', email, await bcrypt.hash(password, 12)]
        );
        log(`[migrate] created admin ${email}`);
      } else {
        log('[migrate] No users yet: open the app to create the first admin account.');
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
    // Starter "how to get ready" instructions for carpet and pest services (only where none are set yet).
    await client.query(
      `UPDATE services SET prep_instructions = $1 WHERE prep_instructions IS NULL AND name ~* '(carpet|upholster|rug|mattress|lease|tile|grout)'`,
      ['Please vacuum if you can, move small items, toys and breakables off the floor, and make sure we can park close to the door (our hoses run from the van). Carpets take about 2–4 hours to dry, so keep pets off until then.']
    );
    await client.query(
      `UPDATE services SET prep_instructions = $1 WHERE prep_instructions IS NULL AND name ~* '(pest|termite|cockroach|ant|spider|rodent|flea|possum)'`,
      ['Please clear kitchen benches and put away food, dishes and pet bowls, move items away from skirting boards, cover fish tanks, and plan for people and pets to stay out of the house for about 2 hours after treatment.']
    );
    // Keep 90 days of sign-in history.
    await client.query(`DELETE FROM login_attempts WHERE created_at < now() - interval '90 days'`);
    await client.query('SELECT pg_advisory_unlock(727001)');
  } finally {
    await client.end();
  }
}
