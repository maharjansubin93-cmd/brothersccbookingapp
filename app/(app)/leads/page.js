import { requireUser } from '@/lib/auth';
import Link from 'next/link';
import { q } from '@/lib/db';
import { LEAD_STATUSES, displayPhone, timeAgo } from '@/lib/format';
import { Flash, sourceLabel, SourceSelect } from '@/components/ui';
import { createLead } from '../actions';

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
    `SELECT c.*, u.name AS assigned_name,
            (SELECT count(*)::int FROM messages m WHERE m.customer_id = c.id AND m.direction='in' AND NOT m.is_read) AS unread
       FROM customers c LEFT JOIN users u ON u.id = c.assigned_to
       ${where}
      ORDER BY c.updated_at DESC LIMIT 600`,
    params
  );

  await auth;
  return (
    <>
      <div className="pagehead">
        <div><h1>Leads</h1><div className="sub">Every customer and enquiry, by pipeline stage</div></div>
        <form className="row" action="/leads">
          <input name="q" defaultValue={search} placeholder="Search name, phone, email, address" style={{ width: 280 }} />
          <button className="btn grey">Search</button>
        </form>
      </div>
      <Flash sp={sp} />

      <details className="card" style={{ marginBottom: 16 }} open={!!sp.new}>
        <summary><strong>+ Add a lead</strong> <span className="sub">enter every enquiry here: calls, messages, Facebook, Google…</span></summary>
        <form action={createLead} style={{ marginTop: 14 }}>
          <div className="fields">
            <div className="field"><label>Name *</label><input name="name" required /></div>
            <div className="field"><label>Mobile</label><input name="phone" placeholder="04xx xxx xxx" /></div>
            <div className="field"><label>Email</label><input name="email" type="email" /></div>
            <div className="field"><label>Where did they find us? *</label><SourceSelect /></div>
            <div className="field"><label>Campaign / ad (optional)</label><input name="campaign" placeholder="e.g. Carpet - Summer special" /></div>
          </div>
          <div className="field"><label>Address</label><input name="address" /></div>
          <div className="field"><label>What do they need?</label><textarea name="notes" /></div>
          <button className="btn">Add lead</button>
        </form>
      </details>

      <div className="board">
        {LEAD_STATUSES.map((st) => {
          const items = rows.filter((r) => r.status === st.key);
          return (
            <div className="col" key={st.key}>
              <h3><span>{st.label}</span><span className="sub">{items.length}</span></h3>
              {items.slice(0, 100).map((c) => (
                <Link key={c.id} href={`/leads/${c.id}`} className="lead">
                  <div className="row between">
                    <span className="nm">{c.name}</span>
                    {c.unread > 0 && <span className="count">{c.unread}</span>}
                  </div>
                  <div className="meta">{displayPhone(c.phone) || c.email || 'no contact'}</div>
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
