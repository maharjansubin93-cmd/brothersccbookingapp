import { notFound, redirect } from 'next/navigation';
import { integrations } from '@/lib/config';
import { getBusiness } from '@/lib/business';
import { loadInvoice } from '@/lib/invoices';
import { createInvoiceCheckout } from '@/lib/payments';
import { money } from '@/lib/format';
import InvoiceDoc from '@/components/InvoiceDoc';
import PrintButton from '@/components/PrintButton';

export const dynamic = 'force-dynamic';

async function find(token) {
  if (!token || token.length < 16) return null;
  return loadInvoice('token', token);
}

async function payByCard(fd) {
  'use server';
  const token = String(fd.get('token') || '');
  const inv = await find(token);
  if (!inv || inv.status === 'paid' || inv.status === 'void' || !inv.total_cents) redirect(`/invoice/${token}`);
  redirect(await createInvoiceCheckout(inv));
}

export async function generateMetadata({ params }) {
  const inv = await find((await params).token);
  return { title: inv ? `Invoice ${inv.number}` : 'Invoice' };
}

// The customer's invoice link: view, print / save as PDF, and pay.
export default async function PublicInvoice({ params, searchParams }) {
  const { token } = await params;
  const sp = await searchParams;
  const inv = await find(token);
  if (!inv) notFound();
  const biz = await getBusiness();
  const open = inv.status !== 'paid' && inv.status !== 'void';

  return (
    <div className="invpage">
      <div className="invbar noprint">
        <PrintButton />
        {open && integrations.stripe() && !sp?.paid && (
          <form action={payByCard}>
            <input type="hidden" name="token" value={token} />
            <button className="btn">Pay {money(inv.total_cents)} by card</button>
          </form>
        )}
      </div>
      {sp?.paid && open && <div className="flash noprint" style={{ maxWidth: 820, margin: '0 auto 12px' }}>Thanks! Your card payment is being confirmed. This page will show “Paid” shortly.</div>}
      <InvoiceDoc inv={inv} biz={biz} />
    </div>
  );
}
