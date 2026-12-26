import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { config } from '@/lib/config';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

// How many bars to show, and how much time each one covers.
const RANGES = { days: ['day', 30], weeks: ['week', 12], months: ['month', 12] };

// Leads added, jobs booked and money received per day/week/month, for the dashboard graph.
export async function GET(req) {
  if (!isOwner(await getUser())) return NextResponse.json({ error: 'Owners only' }, { status: 403 });
  const asked = req.nextUrl.searchParams.get('range');
  const range = Object.hasOwn(RANGES, asked) ? asked : 'days';
  const [unit, count] = RANGES[range];

  // Dates are counted in the business's own timezone. Every period is listed, even empty ones.
  const points = await q(
    `WITH periods AS (
       SELECT generate_series(this - ($3::int - 1) * ('1 ' || $2)::interval, this, ('1 ' || $2)::interval) AS p
         FROM (SELECT date_trunc($2, now() AT TIME ZONE $1) AS this) t
     ), since AS (SELECT min(p) AT TIME ZONE $1 AS t FROM periods),
     l AS (SELECT date_trunc($2, created_at AT TIME ZONE $1) AS p, count(*)::int AS v
             FROM customers WHERE created_at >= (SELECT t FROM since) GROUP BY 1),
     j AS (SELECT date_trunc($2, created_at AT TIME ZONE $1) AS p, count(*)::int AS v
             FROM bookings WHERE status <> 'cancelled' AND created_at >= (SELECT t FROM since) GROUP BY 1),
     m AS (SELECT date_trunc($2, paid_at AT TIME ZONE $1) AS p, sum(price_cents)::int AS v
             FROM bookings WHERE payment_status = 'paid' AND paid_at >= (SELECT t FROM since) GROUP BY 1)
     SELECT to_char(periods.p, 'YYYY-MM-DD') AS date,
            coalesce(l.v, 0) AS leads, coalesce(j.v, 0) AS jobs, coalesce(m.v, 0) AS paid
       FROM periods LEFT JOIN l USING (p) LEFT JOIN j USING (p) LEFT JOIN m USING (p)
      ORDER BY periods.p`,
    [config.timezone, unit, count]
  );
  return NextResponse.json({ range, points });
}
