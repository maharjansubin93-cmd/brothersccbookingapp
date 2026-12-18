// Message wording. Edit these to change what customers receive.
import { config } from './config.js';
import { money, fmtDate, fmtTime, firstName, bookingRef } from './format.js';

const biz = () => config.business.name;
const sig = () => `${biz()}${config.business.phone ? `\n${config.business.phone}` : ''}`;
export const payLink = (b) => `${config.appUrl}/pay/${b.pay_token}`;

function bankLines(b) {
  const k = config.bank;
  if (!k.bsb || !k.accountNumber) return '';
  return `Bank transfer: ${k.accountName ? k.accountName + ', ' : ''}BSB ${k.bsb}, Acc ${k.accountNumber}, Ref ${bookingRef(b.id)}`;
}

// b = booking row joined with customer_name and service_name
export function confirmation(b) {
  const when = `${fmtDate(b.starts_at)} at ${fmtTime(b.starts_at)}`;
  return {
    sms: `Hi ${firstName(b.customer_name)}, your ${b.service_name || 'booking'} with ${biz()} is confirmed for ${when}. Reply to this message if you need to change anything.`,
    subject: `Booking confirmed - ${when}`,
    email: `Hi ${firstName(b.customer_name)},

Your booking is confirmed.

Service: ${b.service_name || 'Booking'}
When: ${when}
Address: ${b.address || '-'}
Price: ${money(b.price_cents)}
Booking ref: ${bookingRef(b.id)}

Reply to this email if you need to change anything.

${sig()}`,
  };
}

export function reminder(b, hours) {
  const when = hours >= 12 ? `tomorrow at ${fmtTime(b.starts_at)}` : `today at ${fmtTime(b.starts_at)}`;
  return {
    sms: `Reminder: ${biz()} will see you ${when} for your ${b.service_name || 'booking'}${b.address ? ` at ${b.address}` : ''}. Reply if you need to reschedule.`,
    subject: `Reminder: your booking ${when}`,
    email: `Hi ${firstName(b.customer_name)},

Just a reminder that we'll see you ${when} (${fmtDate(b.starts_at)}).

Service: ${b.service_name || 'Booking'}
Address: ${b.address || '-'}

Need to reschedule? Just reply to this email.

${sig()}`,
  };
}

export function paymentRequest(b) {
  const bank = bankLines(b);
  const card = config.stripe.secretKey ? `Pay by card: ${payLink(b)}` : `Payment details: ${payLink(b)}`;
  return {
    sms: `Hi ${firstName(b.customer_name)}, thanks for choosing ${biz()}. Amount due: ${money(b.price_cents)}.\n${card}${bank ? `\n${bank}` : ''}`,
    subject: `Invoice ${bookingRef(b.id)} - ${money(b.price_cents)}`,
    email: `Hi ${firstName(b.customer_name)},

Thanks for choosing ${biz()}.

Service: ${b.service_name || 'Booking'} (${fmtDate(b.starts_at)})
Amount due: ${money(b.price_cents)}
Reference: ${bookingRef(b.id)}

${card}
${bank}

${sig()}`,
  };
}

export function paymentReceived(b) {
  return {
    sms: `Thanks ${firstName(b.customer_name)}, we've received your payment of ${money(b.price_cents)}. - ${biz()}`,
    subject: `Payment received - ${bookingRef(b.id)}`,
    email: `Hi ${firstName(b.customer_name)},

We've received your payment of ${money(b.price_cents)} for booking ${bookingRef(b.id)}. Thank you!

${sig()}`,
  };
}
