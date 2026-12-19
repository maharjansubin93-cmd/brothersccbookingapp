import { requireUser } from '@/lib/auth';
import Link from 'next/link';
import { q, one } from '@/lib/db';
import { ONLINE_SQL } from '@/lib/auth';
import { config } from '@/lib/config';
import { money, fmtTime, fmtDate, dayKey, displayPhone, timeAgo } from '@/lib/format';
import Presence from '@/components/Presence';
import LeadSourceChart from '@/components/LeadSourceChart';
import { PayBadge, LeadStatus, sourceLabel, Flash } from '@/components/ui';

export default async function Dashboard({ searchParams }) {
  const sp = await searchParams;
  // Check the sign-in at the same time as loading the data (faster); nothing is shown unless it passes.
  const auth = requireUser();
  auth.catch(() => {});
  const tz = config.timezone;
  const [stats, upcoming, leads, staff] = await Promise.all([
    one(
      `SELECT
         (SELECT count(*)::int FROM bookings WHERE status <> 'cancelled'
            AND (starts_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date) AS today,
         (SELECT count(*)::int FROM customers WHERE status = 'new') AS new_leads,
         (SELECT coalesce(sum(price_cents),0)::int FROM bookings WHERE payment_status = 'unpaid' AND status = 'completed') AS owed,
         (SELECT coalesce(sum(price_cents),0)::int FROM bookings WHERE payment_status = 'paid'
            AND date_trunc('month', paid_at AT TIME ZONE $1) = date_trunc('month', now() AT TIME ZONE $1)) AS paid_month`,
      [tz]
    ),
    q(
      `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, s.name AS service_name, t.name AS technician_name
         FROM bookings b JOIN customers c ON c.id = b.customer_id
         LEFT JOIN services s ON s.id = b.service_id LEFT JOIN technicians t ON t.id = b.technician_id
        WHERE b.status = 'scheduled' AND b.starts_at >= now() - interval '4 hours'
          AND (b.starts_at AT TIME ZONE $1)::date <= (now() AT TIME ZONE $1)::date + 1
        ORDER BY b.starts_at`,
      [tz]
    ),
    q(`SELECT * FROM customers WHERE status IN ('new','contacted','quoted') ORDER BY created_at DESC LIMIT 8`),
    q(`SELECT u.id, u.name, u.role, u.is_active, u.last_seen_at, ${ONLINE_SQL} AS online FROM users u ORDER BY online DESC, u.name`),
  ]);

  const todayKey = dayKey(new Date());
  await auth;
  return (
    <>
      <div className="pagehead">
        <div><h1>Dashboard</h1><div className="sub">{fmtDate(new Date())}</div></div>
      </div>
      <Flash sp={sp} />

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="n">{stats.today}</div><div className="l">Jobs today</div></div>
        <div className="card stat"><div className="n">{stats.new_leads}</div><div className="l">New leads to contact</div></div>
        <div className="card stat"><div className="n">{money(stats.owed)}</div><div className="l">Owed on completed jobs</div></div>
        <div className="card stat"><div className="n">{money(stats.paid_month)}</div><div className="l">Paid this month</div></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <LeadSourceChart />
      </div>

      <div className="split">
        <div className="card">
          <div className="row between"><h2>Today &amp; tomorrow</h2><Link href="/calendar" className="sub">Calendar →</Link></div>
          <div className="list">
            {upcoming.map((b) => (
              <Link key={b.id} href={`/bookings/${b.id}`} className="row between" style={{ color: 'inherit' }}>
                <div>
                  <strong>{dayKey(b.starts_at) === todayKey ? 'Today' : 'Tomorrow'} {fmtTime(b.starts_at)}</strong> · {b.customer_name}
                  <div className="sub">{b.service_name || 'Booking'} · {b.address || 'no address'} · {b.technician_name || 'no technician yet'}</div>
                </div>
                <div className="row"><span>{money(b.price_cents)}</span><PayBadge b={b} /></div>
              </Link>
            ))}
            {!upcoming.length && <div className="empty">Nothing booked for today or tomorrow.</div>}
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <h2>Staff</h2>
            <Presence initial={staff} compact />
          </div>
          <div className="card">
            <div className="row between"><h2>Open leads</h2><Link href="/leads" className="sub">All leads →</Link></div>
            <div className="list">
              {leads.map((c) => (
                <Link key={c.id} href={`/leads/${c.id}`} className="row between" style={{ color: 'inherit' }}>
                  <div>
                    <strong>{c.name}</strong>
                    <div className="sub">{displayPhone(c.phone)} · {sourceLabel(c.source)} · {timeAgo(c.created_at)}</div>
                  </div>
                  <LeadStatus s={c.status} />
                </Link>
              ))}
              {!leads.length && <div className="empty">No open leads.</div>}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
