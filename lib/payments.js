import Stripe from 'stripe';
import { config } from './config.js';
import { one } from './db.js';
import { bookingRef } from './format.js';
import { sendBookingMessage } from './messaging.js';

let _stripe;
export function stripe() {
  if (!config.stripe.secretKey) throw new Error('Card payments are not set up (STRIPE_SECRET_KEY)');
  if (!_stripe) _stripe = new Stripe(config.stripe.secretKey);
  return _stripe;
}

// A fresh Checkout session each time the customer clicks "Pay by card"
// (Stripe sessions expire, so we never put a session URL in an SMS).
export async function createCheckout(b) {
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    customer_email: b.customer_email || undefined,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: config.currency.toLowerCase(),
        unit_amount: b.price_cents,
        product_data: { name: `${b.service_name || 'Booking'} (${bookingRef(b.id)})` },
      },
    }],
    metadata: { booking_id: String(b.id) },
    payment_intent_data: { metadata: { booking_id: String(b.id) } },
    success_url: `${config.appUrl}/pay/${b.pay_token}?paid=1`,
    cancel_url: `${config.appUrl}/pay/${b.pay_token}`,
  });
  await one(`UPDATE bookings SET stripe_session_id = $1 WHERE id = $2`, [session.id, b.id]);
  return session.url;
}

// Card payment for an invoice (Stripe). Fresh session each time "Pay by card" is clicked.
export async function createInvoiceCheckout(inv) {
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    customer_email: inv.bill_to_email || undefined,
    line_items: [{
      quantity: 1,
      price_data: { currency: config.currency.toLowerCase(), unit_amount: inv.total_cents, product_data: { name: `Invoice ${inv.number}` } },
    }],
    metadata: { invoice_id: String(inv.id) },
    payment_intent_data: { metadata: { invoice_id: String(inv.id) } },
    success_url: `${config.appUrl}/invoice/${inv.token}?paid=1`,
    cancel_url: `${config.appUrl}/invoice/${inv.token}`,
  });
  await one(`UPDATE invoices SET stripe_session_id = $1 WHERE id = $2`, [session.id, inv.id]);
  return session.url;
}

// Marks a booking paid once (safe to call twice). Sends a receipt if notify is true.
export async function markPaid(bookingId, method, { notify = true } = {}) {
  const row = await one(
    `UPDATE bookings SET payment_status = 'paid', payment_method = $2, paid_at = now()
      WHERE id = $1 AND payment_status = 'unpaid' RETURNING id`,
    [bookingId, method]
  );
  if (row && notify) await sendBookingMessage(bookingId, 'payment_received');
  return !!row;
}
