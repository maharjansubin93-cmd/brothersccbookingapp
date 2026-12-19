import { requireUser } from '@/lib/auth';
import Link from 'next/link';
import { q } from '@/lib/db';
import { LEAD_STATUSES, displayPhone, timeAgo, money } from '@/lib/format';
import { Flash, sourceLabel } from '@/components/ui';

export default async function Leads({ searchParams }) {
  // Check the sign-in at the same time as loading the data (faster); nothing is shown unless it passes.
  const auth = requireUser();
  auth.catch(() => {});
  const sp = await searchParams;
  const search = (sp.q || '').trim();
  const params = [];
  let where = '';
  if (search) {
    params.push(`%${search}%`);
    where = `WHERE c.name ILIKE $1 OR c.phone ILIKE $1 OR c.email ILIKE $1 OR c.address ILIKE $1`;
  }
  const rows = await q(
    `SELECT c.*, u.name AS assigned_name, sv.name AS service_name,
            (SELECT count(*)::int FROM messages m WHERE m.customer_id = c.id AND m.direction='in' AND NOT m.is_read) AS unread
       FROM customers c LEFT JOIN users u ON u.id = c.assigned_to LEFT JOIN services sv ON sv.id = c.service_id
       ${where}
      ORDER BY c.updated_at DESC LIMIT 600`,
    params
  );

  await auth;
  return (
    <>
      <div className="pagehead">
        <div><h1>Leads</h1><div className="sub">Every customer and enquiry, by pipeline stage</div></div>
        <div className="row">
        <Link href="/leads/new" className="btn">+ New lead</Link>
        <form className="row" action="/leads">
          <input name="q" defaultValue={search} placeholder="Search name, phone, email, address" style={{ width: 280 }} />
          <button className="btn grey">Search</button>
        </form>
        </div>
      </div>
      <Flash sp={sp} />



      <div className="board">
        {LEAD_STATUSES.map((st) => {
          const items = rows.filter((r) => r.status === st.key);
          return (
            <div className="col" key={st.key}>
              <h3><span>{st.label}</span><span className="sub">{items.length}</span></h3>
              {items.slice(0, 100).map((c) => (
                <Link key={c.id} href={`/leads/${c.id}`} className="lead">
                  <div className="row between">
                    <span className="nm">{c.name}{c.is_demo && <span className="badge" style={{ marginLeft: 6 }}>Sample</span>}</span>
                    {c.unread > 0 && <span className="count">{c.unread}</span>}
                  </div>
                  <div className="meta">{displayPhone(c.phone) || c.email || 'no contact'}</div>
                  {(c.service_name || c.quote_cents != null) && (
                    <div className="meta" style={{ color: 'var(--navy)' }}>{c.service_name || 'Quote'}{c.quote_cents != null ? ` · ${money(c.quote_cents)}` : ''}{c.quote_sent_at ? ' · quote sent' : ''}</div>
                  )}
                  <div className="meta">{sourceLabel(c.source)} · {timeAgo(c.created_at)}{c.gclid ? ' · 🎯 Ads' : ''}</div>
                </Link>
              ))}
              {items.length > 100 && <div className="sub">+{items.length - 100} more, use search</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}
