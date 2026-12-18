import { NextResponse } from 'next/server';
import { getUser, ONLINE_SQL } from '@/lib/auth';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const staff = await q(
    `SELECT u.id, u.name, u.role, u.is_active, u.last_seen_at, ${ONLINE_SQL} AS online
       FROM users u ORDER BY u.is_active DESC, online DESC, u.name`
  );
  return NextResponse.json({ staff });
}
