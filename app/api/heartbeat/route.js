import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { q } from '@/lib/db';

// Each open tab calls this every 30s while visible. That's what makes staff show as "Online".
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  await q(`UPDATE users SET last_seen_at = now() WHERE id = $1`, [user.id]);
  return NextResponse.json({ ok: true });
}
