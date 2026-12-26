import { NextResponse } from 'next/server';
import { getUser, ONLINE_SQL } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!isOwner(user)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const staff = await q(
    `SELECT u.id, u.name, u.role, u.is_active, u.last_seen_at, ${ONLINE_SQL} AS online
       FROM users u ORDER BY u.is_active DESC, online DESC, u.name`
  );
  return NextResponse.json({ staff });
}
