// SMS and email wording. The defaults below are used until someone edits a template on
// Settings → Message templates; edited versions are kept in the database.
// Write {placeholders} in curly brackets and they're filled in for each booking.
import { config } from './config.js';
import { q } from './db.js';
import { money, fmtDate, fmtTime, firstName, bookingRef, displayPhone, dayKey, durationLabel } from './format.js';

export const PLACEHOLDERS = [
  ['first_name', "Customer's first name", 'Sarah'],
  ['customer_name', "Customer's full name", 'Sarah Jones'],
  ['customer_phone', "Customer's mobile", '0412 345 678'],
  ['service', 'Service booked', 'Carpet steam clean - 3 bedroom'],
  ['date', 'Booking date', 'Monday 22 December'],
  ['time', 'Start time', '9:30 am'],
  ['when', 'Friendly day + time', 'tomorrow at 9:30 am'],
  ['address', 'Job address', '12 Beach Rd, Bondi NSW'],
  ['price', 'Price / quoted price', '$220.00'],
  ['duration', 'How long the job takes', '2 hrs'],
  ['job_details', 'Job details from the lead', '3 bedrooms + hallway, red wine stain in lounge'],
  ['property_type', 'Property type', 'House'],
  ['preferred_time', "Customer's preferred times", 'Weekday mornings'],
  ['booking_ref', 'Booking reference', 'BK00012'],
  ['pay_link', 'Payment page link', 'https://…/pay/…'],
  ['bank_details', 'Bank transfer details line', 'Bank transfer: …, BSB …, Acc …, Ref BK00012'],
  ['technician', "Technician's name", 'Ben'],
  ['notes', 'Job notes', 'Dog on site, park in driveway'],
  ['business_name', 'Your business name', config.business.name],
  ['business_phone', 'Your business phone', config.business.phone || '1300 000 000'],
];

export const TEMPLATE_KINDS = [
  { key: 'quote', label: 'Quote', when: 'Sent from a lead with the "Send quote" button.' },
  { key: 'confirmation', label: 'Booking confirmation', when: 'Sent when a booking is made (if ticked) or resent from a booking.' },
  { key: 'reminder_24h', label: 'Reminder: day before', when: 'Sent automatically about 24 hours before the job.' },
  { key: 'reminder_2h', label: 'Reminder: 2 hours before', when: 'Sent automatically about 2 hours before the job.' },
  { key: 'payment_request', label: 'Payment request / invoice', when: 'Sent from a booking with "Send payment request".' },
  { key: 'payment_received', label: 'Payment receipt', when: 'Sent when a booking is marked paid (if ticked) or paid by card.' },
  { key: 'technician_job', label: 'Job details for technician', when: 'Texted to the technician when a job is assigned to them.', smsOnly: true },
];

export const DEFAULT_TEMPLATES = {
  quote: {
    sms: `Hi {first_name}, thanks for contacting {business_name}! Your quote for {service} is {price} inc GST ({job_details}). Reply YES to book or call us on {business_phone}.`,
    subject: 'Your quote from {business_name} - {price}',
    email: `Hi {first_name},

Thanks for contacting {business_name}. Here's your quote:

Service: {service}
Property: {property_type}
Address: {address}
Job details: {job_details}
Estimated time: {duration}

Price: {price} (inc GST)

Reply to this email or call {business_phone} when you'd like to book, and we'll find a time that suits you.

{business_name}
{business_phone}`,
  },
  confirmation: {
    sms: 'Hi {first_name}, your {service} with {business_name} is confirmed for {date} at {time}. Reply to this message if you need to change anything.',
    subject: 'Booking confirmed - {date} at {time}',
    email: `Hi {first_name},

Your booking is confirmed.

Service: {service}
When: {date} at {time}
Address: {address}
Price: {price}
Booking ref: {booking_ref}

Reply to this email if you need to change anything.

{business_name}
{business_phone}`,
  },
  reminder_24h: {
    sms: 'Reminder: {business_name} will see you {when} for your {service} at {address}. Reply if you need to reschedule.',
    subject: 'Reminder: your booking {when}',
    email: `Hi {first_name},

Just a reminder that we'll see you {when} ({date}).

Service: {service}
Address: {address}

Need to reschedule? Just reply to this email.

{business_name}
{business_phone}`,
  },
  reminder_2h: {
    sms: 'Hi {first_name}, {business_name} will be with you {when} for your {service}. See you soon!',
    subject: 'See you {when}',
    email: `Hi {first_name},

Our technician will be with you {when} at {address}.

{business_name}
{business_phone}`,
  },
  payment_request: {
    sms: `Hi {first_name}, thanks for choosing {business_name}. Amount due: {price}.
Pay online: {pay_link}
{bank_details}`,
    subject: 'Invoice {booking_ref} - {price}',
    email: `Hi {first_name},

Thanks for choosing {business_name}.

Service: {service} ({date})
Amount due: {price}
Reference: {booking_ref}

Pay online: {pay_link}
{bank_details}

{business_name}
{business_phone}`,
  },
  payment_received: {
    sms: "Thanks {first_name}, we've received your payment of {price}. - {business_name}",
    subject: 'Payment received - {booking_ref}',
    email: `Hi {first_name},

We've received your payment of {price} for booking {booking_ref}. Thank you!

{business_name}
{business_phone}`,
  },
  technician_job: {
    sms: `New job: {date} {time}
{service} for {customer_name} ({customer_phone})
{address}
Notes: {notes}
Ref {booking_ref}`,
    subject: '',
    email: '',
  },
};

export const payLink = (b) => `${config.appUrl}/pay/${b.pay_token}`;

function bankLine(b) {
  const k = config.bank;
  if (!b.id || !k.bsb || !k.accountNumber) return '';
  return `Bank transfer: ${k.accountName ? k.accountName + ', ' : ''}BSB ${k.bsb}, Acc ${k.accountNumber}, Ref ${bookingRef(b.id)}`;
}

function friendlyWhen(d) {
  if (!d) return '';
  const day = dayKey(d);
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 864e5));
  if (day === today) return `today at ${fmtTime(d)}`;
  if (day === tomorrow) return `tomorrow at ${fmtTime(d)}`;
  return `on ${fmtDate(d)} at ${fmtTime(d)}`;
}

// The values for each {placeholder} for one booking (b = booking joined with customer/service/technician).
export function values(b) {
  return {
    first_name: firstName(b.customer_name),
    customer_name: b.customer_name || '',
    customer_phone: displayPhone(b.customer_phone),
    service: b.service_name || 'booking',
    date: fmtDate(b.starts_at),
    time: fmtTime(b.starts_at),
    when: friendlyWhen(b.starts_at),
    address: b.address || '',
    price: money(b.price_cents),
    duration: durationLabel(b.duration_minutes),
    job_details: b.job_details || '',
    property_type: b.property_type || '',
    preferred_time: b.preferred_time || '',
    booking_ref: bookingRef(b.id),
    pay_link: b.pay_token ? payLink(b) : '',
    bank_details: bankLine(b),
    technician: b.technician_name || '',
    notes: b.notes || '-',
    business_name: config.business.name,
    business_phone: config.business.phone || '',
  };
}

export function fill(text, vals) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m))
    .replace(/\(\s*\)/g, '')       // "()" left when a value is empty
    .replace(/[^\S\n]+([.,])/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')   // tidy up gaps left by empty values (e.g. no bank details)
    .trim();
}

// Saved (edited) templates, falling back to the defaults.
export async function getTemplates() {
  const rows = await q(`SELECT key, value FROM app_settings WHERE key LIKE 'tpl.%'`);
  const out = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
  for (const r of rows) {
    const [, kind, part] = r.key.split('.');
    if (out[kind] && part in out[kind]) out[kind][part] = r.value;
  }
  return out;
}

export async function render(kind, b) {
  const t = (await getTemplates())[kind];
  const v = values(b);
  return { sms: fill(t.sms, v), subject: fill(t.subject, v), email: fill(t.email, v) };
}

// A lead (customer row with quote details) shaped like a booking, for the quote template.
export function quoteSubject(c, serviceName) {
  return {
    id: null, pay_token: null, starts_at: null,
    customer_name: c.name, customer_phone: c.phone, address: c.address,
    service_name: serviceName || 'your job', price_cents: c.quote_cents || 0, duration_minutes: c.quote_minutes,
    job_details: c.job_details, property_type: c.property_type, preferred_time: c.preferred_time, notes: c.access_notes,
  };
}

export async function renderQuote(c, serviceName) {
  const t = (await getTemplates()).quote;
  const v = values(quoteSubject(c, serviceName));
  return { sms: fill(t.sms, v), subject: fill(t.subject, v), email: fill(t.email, v) };
}
