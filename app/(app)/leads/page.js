import { getBusiness } from '@/lib/business';
import { requireUser } from '@/lib/auth';
import Link from 'next/link';
import { q } from '@/lib/db';
import { LEAD_STATUSES, SOURCE_KEYS, displayPhone, timeAgo, priceEx } from '@/lib/format';
import LeadBoard from '@/components/LeadBoard';
import { Flash, sourceLabel } from '@/components/ui';

export default async function Leads({ searchParams }) {
  // Check the sign-in at the same time as loading the data (faster); nothing is shown unless it passes.
  const auth = requireUser();
  auth.catch(() => {});
  const sp = await searchParams;
  const search = (sp.q || '').trim();
  const source = SOURCE_KEYS.includes(sp.source) ? sp.source : '';
  const stage = LEAD_STATUSES.some((x) => x.key === sp.stage) ? sp.stage : '';
  const params = [];
  const where = [];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(c.name ILIKE $1 OR c.phone ILIKE $1 OR c.email ILIKE $1 OR c.address ILIKE $1)`);
  }
  if (source) {
    params.push(source);
    where.push(`c.source = $${params.length}`);
  }
  const [{ gst }, rows] = await Promise.all([getBusiness(), q(
    `SELECT c.*, u.name AS assigned_name, sv.name AS service_name,
            (SELECT count(*)::int FROM messages m WHERE m.customer_id = c.id AND m.direction='in' AND NOT m.is_read) AS unread
       FROM customers c LEFT JOIN users u ON u.id = c.assigned_to LEFT JOIN services sv ON sv.id = c.service_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.updated_at DESC LIMIT 600`,
    params
  )]);

  await auth;
  // Only what the cards show goes to the browser.
  const leads = rows.map((c) => ({
    id: c.id, name: c.name, status: c.status, demo: c.is_demo, unread: c.unread,
    contact: displayPhone(c.phone) || c.email || 'no contact',
    job: c.service_name || c.quote_cents != null
      ? `${c.service_name || 'Quote'}${c.quote_cents != null ? ` · ${priceEx(c.quote_cents, gst)}` : ''}${c.quote_sent_at ? ' · quote sent' : ''}` : '',
    origin: `${sourceLabel(c.source)} · ${timeAgo(c.created_at)}${c.gclid ? ' · 🎯 Ads' : ''}`,
  }));
  return (
    <>
      <div className="pagehead">
        <div><h1>Leads</h1><div className="sub">Move leads from stage to stage, or open one for the details</div></div>
        <div className="row">
        <Link href="/leads/new" className="btn">+ New lead</Link>
        <form className="row" action="/leads">
          <input name="q" defaultValue={search} placeholder="Search name, phone, email, address" style={{ width: 280 }} />
          <button className="btn grey">Search</button>
        </form>
        </div>
      </div>
      <Flash sp={sp} />

      {source && (
        <div className="filterbar">Showing leads from <strong>{sourceLabel(source)}</strong> <Link href="/leads">Show all</Link></div>
      )}

      <LeadBoard leads={leads} stages={LEAD_STATUSES} focus={stage} />
    </>
  );
}
