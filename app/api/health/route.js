import { pool } from '@/lib/db';
import { ensureMigrated } from '@/lib/ready';

export const dynamic = 'force-dynamic';

// Quick speed check: how long the server takes to reach the database. Shows no private data.
export async function GET() {
  const started = Date.now();
  try {
    await ensureMigrated();
    const times = [];
    for (let i = 0; i < 3; i++) {
      const t = Date.now();
      await pool().query('SELECT 1');
      times.push(Date.now() - t);
    }
    return Response.json({ ok: true, dbMs: times, totalMs: Date.now() - started });
  } catch (e) {
    return Response.json({ ok: false, error: 'database unreachable' }, { status: 503 });
  }
}
