import { requireUser } from '@/lib/auth';
import Link from 'next/link';
import { q } from '@/lib/db';
import { money, fmtTime, fmtDate, dayKey } from '@/lib/format';
import { Flash, PayBadge, BookingStatus } from '@/components/ui';

const VIEWS = {
  upcoming: { label: 'Upcoming', where: `b.status = 'scheduled' AND b.starts_at >= now() - interval '6 hours'`, order: 'ASC' },
  unpaid: { label: 'Unpaid', where: `b.payment_status = 'unpaid' AND b.status <> 'cancelled'`, order: 'ASC' },
  past: { label: 'Past', where: `b.starts_at < now()`, order: 'DESC' },
  cancelled: { label: 'Cancelled', where: `b.status = 'cancelled'`, order: 'DESC' },
  all: { label: 'All', where: 'TRUE', order: 'DESC' },
};

export default async function Bookings({ searchParams }) {
  await requireUser(); // every page checks the sign-in itself
  const sp = await searchParams;
  const view = VIEWS[sp.view] ? sp.view : 'upcoming';
  const staffFilter = parseInt(sp.staff, 10) || null;
  const [rows, staff] = await Promise.all([
    q(
      `SELECT b.*, c.name AS customer_name, s.name AS service_name, u.name AS staff_name
         FROM bookings b JOIN customers c ON c.id = b.customer_id
         LEFT JOIN services s ON s.id = b.service_id LEFT JOIN users u ON u.id = b.staff_id
        WHERE ${VIEWS[view].where} ${staffFilter ? 'AND b.staff_id = $1' : ''}
        ORDER BY b.starts_at ${VIEWS[view].order} LIMIT 300`,
      staffFilter ? [staffFilter] : []
    ),
    q(`SELECT id, name FROM users WHERE is_active ORDER BY name`),
  ]);

  const groups = [];
  for (const b of rows) {
    const k = dayKey(b.starts_at);
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, date: b.starts_at, items: [] });
    groups[groups.length - 1].items.push(b);
  }
  const total = rows.filter((b) => b.status !== 'cancelled').reduce((t, b) => t + b.price_cents, 0);

  return (
    <>
      <div className="pagehead">
        <div><h1>Bookings</h1><div className="sub">{rows.length} bookings · {money(total)}</div></div>
        <Link className="btn" href="/bookings/new">+ New booking</Link>
      </div>
      <Flash sp={sp} />
      <div className="row between">
        <div className="tabs">
          {Object.entries(VIEWS).map(([k, v]) => (
            <Link key={k} href={`/bookings?view=${k}${staffFilter ? `&staff=${staffFilter}` : ''}`} className={k === view ? 'on' : ''}>{v.label}</Link>
          ))}
        </div>
        <div className="tabs">
          <Link href={`/bookings?view=${view}`} className={!staffFilter ? 'on' : ''}>Everyone</Link>
          {staff.map((u) => <Link key={u.id} href={`/bookings?view=${view}&staff=${u.id}`} className={staffFilter === u.id ? 'on' : ''}>{u.name}</Link>)}
        </div>
      </div>

      {groups.map((g) => (
        <div key={g.k} className="daygroup">
          <h3>{fmtDate(g.date)}</h3>
          <div className="card" style={{ padding: 0 }}>
            <table>
              <tbody>
                {g.items.map((b) => (
                  <tr key={b.id}>
                    <td style={{ width: 90 }}><strong>{fmtTime(b.starts_at)}</strong><div className="sub">{b.duration_minutes} min</div></td>
                    <td><Link href={`/bookings/${b.id}`}><strong>{b.customer_name}</strong></Link><div className="sub">{b.address || 'no address'}</div></td>
                    <td>{b.service_name || 'Booking'}<div className="sub">{b.staff_name || 'unassigned'}</div></td>
                    <td style={{ textAlign: 'right' }}>{money(b.price_cents)}</td>
                    <td style={{ textAlign: 'right', width: 220 }}><div className="row" style={{ justifyContent: 'flex-end' }}><BookingStatus s={b.status} /><PayBadge b={b} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {!rows.length && <div className="card empty">No bookings here.</div>}
    </>
  );
}
