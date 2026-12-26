import Link from 'next/link';
import { q } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { money, fmtDay } from '@/lib/format';
import { Flash, InvoiceBadge } from '@/components/ui';

const VIEWS = {
  all: { label: 'All', where: 'TRUE' },
  unpaid: { label: 'Unpaid', where: `i.status IN ('draft','sent')` },
  overdue: { label: 'Overdue', where: `i.status = 'sent' AND i.due_date < CURRENT_DATE` },
  paid: { label: 'Paid', where: `i.status = 'paid'` },
  void: { label: 'Void', where: `i.status = 'void'` },
};

export default async function Invoices({ searchParams }) {
  const sp = await searchParams;
  const auth = requireOwner();
  auth.catch(() => {});
  const view = VIEWS[sp.view] ? sp.view : 'all';
  const search = (sp.q || '').trim();
  const [rows, sums] = await Promise.all([
    q(
      `SELECT i.*, u.name AS created_by_name FROM invoices i LEFT JOIN users u ON u.id = i.created_by
        WHERE ${VIEWS[view].where} ${search ? `AND (i.number ILIKE $1 OR i.bill_to_name ILIKE $1)` : ''}
        ORDER BY i.id DESC LIMIT 300`,
      search ? [`%${search}%`] : []
    ),
    q(`SELECT coalesce(sum(total_cents) FILTER (WHERE status IN ('draft','sent')), 0)::int AS unpaid,
              coalesce(sum(total_cents) FILTER (WHERE status = 'sent' AND due_date < CURRENT_DATE), 0)::int AS overdue,
              coalesce(sum(total_cents) FILTER (WHERE status = 'paid' AND date_trunc('month', paid_at) = date_trunc('month', now())), 0)::int AS paid_month
         FROM invoices`),
  ]);
  await auth;
  const t = sums[0];
  return (
    <>
      <div className="pagehead">
        <div><h1>Invoices</h1><div className="sub">Your business and bank details are added to every invoice automatically.</div></div>
        <div className="row">
          <form action="/invoices" className="row"><input type="hidden" name="view" value={view} />
            <input name="q" defaultValue={search} placeholder="Search number or name" style={{ width: 220 }} /><button className="btn grey">Search</button></form>
          <Link href="/invoices/new" className="btn">+ New invoice</Link>
        </div>
      </div>
      <Flash sp={sp} />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="n">{money(t.unpaid)}</div><div className="l">Unpaid</div></div>
        <div className="card stat"><div className="n" style={{ color: t.overdue ? 'var(--red)' : undefined }}>{money(t.overdue)}</div><div className="l">Overdue</div></div>
        <div className="card stat"><div className="n">{money(t.paid_month)}</div><div className="l">Paid this month</div></div>
      </div>
      <div className="tabs">
        {Object.entries(VIEWS).map(([k, v]) => <Link key={k} href={`/invoices?view=${k}`} className={k === view ? 'on' : ''}>{v.label}</Link>)}
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th style={{ textAlign: 'right' }}>Total</th><th>Status</th><th>Created by</th></tr></thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <td><Link href={`/invoices/${i.id}`}><strong>{i.number}</strong></Link></td>
                <td>{i.bill_to_name}</td>
                <td>{fmtDay(i.issue_date, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                <td>{fmtDay(i.due_date, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(i.total_cents)}</td>
                <td><InvoiceBadge inv={i} /></td>
                <td className="sub">{i.created_by_name || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty" style={{ padding: 16 }}>No invoices here yet. Create one from a booking or with “+ New invoice”.</div>}
      </div>
    </>
  );
}
