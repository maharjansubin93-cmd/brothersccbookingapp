import { getBusiness } from '@/lib/business';
import Link from 'next/link';
import { q } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { displayPhone, fmtDateTime, priceEx } from '@/lib/format';
import { Flash } from '@/components/ui';
import { createInvoiceAction } from '../../actions';

export default async function NewInvoice({ searchParams }) {
  const sp = await searchParams;
  await requireOwner();
  const [customers, bookings, { gst }] = await Promise.all([
    q(`SELECT id, name, phone FROM customers ORDER BY updated_at DESC LIMIT 400`),
    q(`SELECT b.id, b.starts_at, b.price_cents, c.name AS customer_name, b.customer_id, s.name AS service_name
         FROM bookings b JOIN customers c ON c.id = b.customer_id LEFT JOIN services s ON s.id = b.service_id
        WHERE b.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id = b.id AND i.status <> 'void')
        ORDER BY b.starts_at DESC LIMIT 60`),
    getBusiness(),
  ]);
  return (
    <>
      <div className="pagehead"><div><div className="sub"><Link href="/invoices">← Invoices</Link></div><h1>New invoice</h1></div></div>
      <Flash sp={sp} />
      <div className="split">
        <div className="card">
          <h2>From a booking</h2>
          <p className="sub">The service, date, address and price are filled in for you.</p>
          <div className="list">
            {bookings.map((b) => (
              <form key={b.id} action={createInvoiceAction} className="row between">
                <input type="hidden" name="customer_id" value={b.customer_id} /><input type="hidden" name="booking_id" value={b.id} />
                <div><strong>{b.customer_name}</strong><div className="sub">{b.service_name || 'Booking'} · {fmtDateTime(b.starts_at)} · {priceEx(b.price_cents, gst)}</div></div>
                <button className="btn sm">Create invoice</button>
              </form>
            ))}
            {!bookings.length && <div className="empty">Every booking already has an invoice.</div>}
          </div>
        </div>
        <form action={createInvoiceAction} className="card">
          <h2>Blank invoice</h2>
          <p className="sub">For any customer. You add the lines yourself.</p>
          <div className="field"><label>Customer</label>
            <select name="customer_id" required defaultValue="">
              <option value="" disabled>— Choose —</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${displayPhone(c.phone)}` : ''}</option>)}
            </select>
          </div>
          <button className="btn">Create invoice</button>
        </form>
      </div>
    </>
  );
}
