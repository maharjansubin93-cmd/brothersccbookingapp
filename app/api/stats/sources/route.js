import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { config } from '@/lib/config';
import { q } from '@/lib/db';
import { sourceLabel } from '@/lib/format';

export const dynamic = 'force-dynamic';

// Leads by source for the dashboard chart. ?days=7|30|90|365 (0 = today only)
export async function GET(req) {
  if (!isOwner(await getUser())) return NextResponse.json({ error: 'Owners only' }, { status: 403 });
  const days = [0, 7, 30, 90, 365].includes(+req.nextUrl.searchParams.get('days')) ? +req.nextUrl.searchParams.get('days') : 30;

  // "Today" and day ranges are counted in the business's own timezone.
  const rows = await q(
    `SELECT c.source,
            count(*)::int AS leads,
            count(*) FILTER (WHERE c.status IN ('booked','completed'))::int AS booked,
            coalesce(sum(p.paid), 0)::int AS paid_cents
       FROM customers c
       LEFT JOIN LATERAL (
         SELECT sum(b.price_cents) AS paid FROM bookings b
          WHERE b.customer_id = c.id AND b.payment_status = 'paid'
       ) p ON TRUE
      WHERE (c.created_at AT TIME ZONE $1)::date > (now() AT TIME ZONE $1)::date - $2::int - CASE WHEN $2 = 0 THEN 1 ELSE 0 END
      GROUP BY c.source
      ORDER BY leads DESC, c.source`,
    [config.timezone, days]
  );
  const total = rows.reduce((t, r) => t + r.leads, 0);
  return NextResponse.json({
    days,
    total,
    updatedAt: new Date().toISOString(),
    sources: rows.map((r) => ({ ...r, label: sourceLabel(r.source) })),
  });
}
