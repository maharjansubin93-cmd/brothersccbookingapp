import { removeGst } from '@/lib/gst';
import { notFound, redirect } from 'next/navigation';
import { one } from '@/lib/db';
import { config, integrations } from '@/lib/config';
import { getBusiness } from '@/lib/business';
import { money, fmtDate, bookingRef } from '@/lib/format';
import { loadBooking } from '@/lib/messaging';
import { createCheckout } from '@/lib/payments';

export const dynamic = 'force-dynamic';

async function findBooking(token) {
  if (!token || token.length < 16) return null;
  const row = await one(`SELECT id FROM bookings WHERE pay_token = $1`, [token]);
  return row ? loadBooking(row.id) : null;
}

async function payByCard(fd) {
  'use server';
  const b = await findBooking(String(fd.get('token') || ''));
  if (!b || b.payment_status === 'paid' || b.status === 'cancelled') redirect(`/pay/${fd.get('token')}`);
  const url = await createCheckout(b);
  redirect(url);
}

export default async function PayPage({ params, searchParams }) {
  const { token } = await params;
  const sp = await searchParams;
  const b = await findBooking(token);
  if (!b) notFound();
  const biz = await getBusiness();
  const ex = removeGst(b.price_cents, biz.gst);

  return (
    <div className="center">
      <div className="card narrow">
        <h1>{biz.name}</h1>
        <p className="sub" style={{ marginBottom: 16 }}>Invoice {bookingRef(b.id)}</p>
        <div className="list" style={{ marginBottom: 16 }}>
          <div className="row between"><span>{b.service_name || 'Service'}</span><span>{money(ex)}</span></div>
          {biz.gst && <div className="row between"><span className="sub">GST (10%)</span><span className="sub">{money(b.price_cents - ex)}</span></div>}
          <div className="row between"><span className="sub">Date</span><span className="sub">{fmtDate(b.starts_at)}</span></div>
          <div className="row between"><strong>Amount due{biz.gst ? ' (inc GST)' : ''}</strong><strong>{b.payment_status === 'paid' ? money(0) : money(b.price_cents)}</strong></div>
        </div>

        {b.payment_status === 'paid' ? (
          <div className="flash">Paid. Thank you!</div>
        ) : b.status === 'cancelled' ? (
          <div className="flash err">This booking was cancelled.</div>
        ) : (
          <>
            {sp?.paid && <div className="flash">Thanks! Your card payment is being confirmed. This page will show “Paid” shortly.</div>}
            {integrations.stripe() && !sp?.paid && (
              <form action={payByCard} style={{ marginBottom: 18 }}>
                <input type="hidden" name="token" value={token} />
                <button className="btn" style={{ width: '100%', justifyContent: 'center', padding: 12 }}>Pay {money(b.price_cents)} by card</button>
              </form>
            )}
            {biz.hasBank && (
              <div className="card" style={{ background: '#f8fafc' }}>
                <h3>Or pay by bank transfer</h3>
                <div className="list">
                  {biz.bank_account_name && <div className="row between"><span className="sub">Account name</span><span>{biz.bank_account_name}</span></div>}
                  <div className="row between"><span className="sub">BSB</span><span>{biz.bank_bsb}</span></div>
                  <div className="row between"><span className="sub">Account number</span><span>{biz.bank_account_number}</span></div>
                  <div className="row between"><span className="sub">Reference</span><strong>{bookingRef(b.id)}</strong></div>
                </div>
                <p className="sub" style={{ marginTop: 8 }}>Please use the reference so we can match your payment.</p>
              </div>
            )}
          </>
        )}
        {biz.phone && <p className="sub" style={{ marginTop: 16 }}>Questions? Call {biz.phone}</p>}
      </div>
    </div>
  );
}
