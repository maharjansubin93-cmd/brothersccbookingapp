import { NextResponse } from 'next/server';
import { config } from '@/lib/config';
import { stripe, markPaid } from '@/lib/payments';
import { markInvoicePaid } from '@/lib/invoices';

// Stripe → Developers → Webhooks → add endpoint https://YOUR-APP/api/webhooks/stripe
// Events: checkout.session.completed, checkout.session.async_payment_succeeded
export async function POST(req) {
  const raw = await req.text();
  let event;
  try {
    event = stripe().webhooks.constructEvent(raw, req.headers.get('stripe-signature'), config.stripe.webhookSecret);
  } catch (e) {
    return NextResponse.json({ error: `Bad signature: ${e.message}` }, { status: 400 });
  }

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const s = event.data.object;
    const bookingId = parseInt(s.metadata?.booking_id, 10);
    const invoiceId = parseInt(s.metadata?.invoice_id, 10);
    if (bookingId && s.payment_status === 'paid') await markPaid(bookingId, 'card');
    if (invoiceId && s.payment_status === 'paid') await markInvoicePaid(invoiceId, 'card');
  }
  return NextResponse.json({ received: true });
}
