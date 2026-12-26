import { getBusiness } from '@/lib/business';
import { requireUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import Link from 'next/link';
import { q } from '@/lib/db';
import { money, priceEx, fmtTime, fmtDate, dayKey } from '@/lib/format';
import { Flash, PayBadge, BookingStatus } from '@/components/ui';

const VIEWS = {
  upcoming: { label: 'Upcoming', where: `b.status = 'scheduled' AND b.starts_at >= now() - interval '6 hours'`, order: 'ASC' },
  unpaid: { label: 'Unpaid', where: `b.payment_status = 'unpaid' AND b.status <> 'cancelled'`, order: 'ASC' },
  past: { label: 'Past', where: `b.starts_at < now()`, order: 'DESC' },
  cancelled: { label: 'Cancelled', where: `b.status = 'cancelled'`, order: 'DESC' },
  all: { label: 'All', where: 'TRUE', order: 'DESC' },
};

export default async function Bookings({ searchParams }) {
  // Check the sign-in at the same time as loading the data (faster); nothing is shown unless it passes.
  const auth = requireUser();
  auth.catch(() => {});
  const sp = await searchParams;
  const view = VIEWS[sp.view] ? sp.view : 'upcoming';
  const techFilter = sp.tech === 'none' ? 'none' : parseInt(sp.tech, 10) || null;
  const [rows, techs, { gst }] = await Promise.all([
    q(
      `SELECT b.*, c.name AS customer_name, s.name AS service_name, t.name AS technician_name, t.color AS technician_color
         FROM bookings b JOIN customers c ON c.id = b.customer_id
         LEFT JOIN services s ON s.id = b.service_id LEFT JOIN technicians t ON t.id = b.technician_id
        WHERE ${VIEWS[view].where}
          ${techFilter === 'none' ? 'AND b.technician_id IS NULL' : techFilter ? 'AND b.technician_id = $1' : ''}
        ORDER BY b.starts_at ${VIEWS[view].order} LIMIT 300`,
      techFilter && techFilter !== 'none' ? [techFilter] : []
    ),
    q(`SELECT id, name, color FROM technicians WHERE is_active ORDER BY name`),
    getBusiness(),
  ]);

  const groups = [];
  for (const b of rows) {
    const k = dayKey(b.starts_at);
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, date: b.starts_at, items: [] });
    groups[groups.length - 1].items.push(b);
  }
  const total = rows.filter((b) => b.status !== 'cancelled').reduce((t, b) => t + b.price_cents, 0);

  const user = await auth;
  return (
    <>
      <div className="pagehead">
        <div><h1>Bookings</h1><div className="sub">{rows.length} bookings{isOwner(user) ? ` · ${money(total)}${gst ? ' inc GST' : ''}` : ''}</div></div>
        <div className="row"><Link className="btn ghost" href="/calendar">Calendar view</Link><Link className="btn" href="/bookings/new">+ New booking</Link></div>
      </div>
      <Flash sp={sp} />
      <div className="row between">
        <div className="tabs">
          {Object.entries(VIEWS).map(([k, v]) => (
            <Link key={k} href={`/bookings?view=${k}${techFilter ? `&tech=${techFilter}` : ''}`} className={k === view ? 'on' : ''}>{v.label}</Link>
          ))}
        </div>
        <div className="tabs">
          <Link href={`/bookings?view=${view}`} className={!techFilter ? 'on' : ''}>All technicians</Link>
          {techs.map((t) => <Link key={t.id} href={`/bookings?view=${view}&tech=${t.id}`} className={techFilter === t.id ? 'on' : ''}><span className="tdot" style={{ background: t.color }} />{t.name}</Link>)}
          <Link href={`/bookings?view=${view}&tech=none`} className={techFilter === 'none' ? 'on' : ''}>Not assigned</Link>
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
                    <td>{b.service_name || 'Booking'}<div className="sub row" style={{ gap: 5 }}>{b.technician_name ? <><span className="tdot" style={{ background: b.technician_color }} />{b.technician_name}</> : <span className="badge amber">No technician</span>}</div></td>
                    <td style={{ textAlign: 'right' }}>{priceEx(b.price_cents, gst)}</td>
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
