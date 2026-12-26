// SMS and email wording. The defaults below are used until someone edits a template on
// Settings → Message templates; edited versions are kept in the database.
// Write {placeholders} in curly brackets and they're filled in for each booking.
import { removeGst } from './gst.js';
import { config } from './config.js';
import { getBusiness, bankLine as bizBankLine } from './business.js';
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
  ['price', 'Total price, including GST', '$242.00'],
  ['price_details', 'Price plus GST and the total', '$220.00 + $22.00 GST = $242.00 total'],
  ['duration', 'How long the job takes', '2 hrs'],
  ['job_details', 'Job details from the lead', '3 bedrooms + hallway, red wine stain in lounge'],
  ['property_type', 'Property type', 'House'],
  ['preferred_time', "Customer's preferred times", 'Weekday mornings'],
  ['booking_ref', 'Booking reference', 'BK00012'],
  ['pay_link', 'Payment page link', 'https://…/pay/…'],
  ['bank_details', 'Bank transfer details line', 'Bank transfer: …, BSB …, Acc …, Ref BK00012'],
  ['technician', "Technician's name", 'Ben'],
  ['notes', 'Job notes', 'Dog on site, park in driveway'],
  ['prep_instructions', 'What to do before we arrive (from the service)', 'Please vacuum and move small items off the floor.'],
  ['access_notes', 'Access notes from the lead (parking, pets, keys)', 'Gate code 1234, park in driveway'],
  ['technician_phone', "Technician's mobile", '0411 222 333'],
  ['invoice_number', 'Invoice number (invoice messages)', 'INV-1001'],
  ['invoice_link', 'Link to view/pay the invoice', 'https://…/invoice/…'],
  ['amount_due', 'Invoice amount due', '$260.00'],
  ['due_date', 'Invoice due date', 'Friday 26 December'],
  ['business_name', 'Your business name', config.business.name],
  ['business_phone', 'Your business phone', config.business.phone || '1300 000 000'],
];

export const TEMPLATE_KINDS = [
  { key: 'quote', label: 'Quote', when: 'Sent from a lead with the "Send quote" button.' },
  { key: 'confirmation', label: 'Booking confirmation', when: 'Sent with the "Send booking confirmation" button.' },
  { key: 'reminder_48h', label: 'Reminder: 48 hours before', when: 'Sent automatically 2 days before the job.' },
  { key: 'reminder_24h', label: 'Reminder: 24 hours before', when: 'Sent automatically the day before the job.' },
  { key: 'reminder_8h', label: 'Reminder: 8 hours before', when: 'Sent automatically on the morning of the job (8 hours before).' },
  { key: 'reminder_1h', label: 'Reminder: 1 hour before', when: 'Sent automatically 1 hour before the technician arrives.' },
  { key: 'payment_request', label: 'Payment request', when: 'Sent from a booking with "Send payment request".' },
  { key: 'invoice', label: 'Invoice', when: 'Sent from an invoice with the "Send invoice" button.' },
  { key: 'payment_received', label: 'Payment receipt', when: 'Sent when a booking or invoice is marked paid (if ticked) or paid by card.' },
  { key: 'technician_job', label: 'Job details for technician', when: 'Texted to the technician when a job is assigned to them.', smsOnly: true },
];

// Which automatic reminders exist (hours before the job). Turned on/off in Settings → Reminders.
export const REMINDER_HOURS = [48, 24, 8, 1];

export const DEFAULT_TEMPLATES = {
  quote: {
    sms: `Hi {first_name}, thanks for contacting {business_name}! Your quote for {service} is {price_details} ({job_details}). Reply YES to book or call us on {business_phone}.`,
    subject: 'Your quote from {business_name} - {price}',
    email: `Hi {first_name},

Thanks for contacting {business_name}. Here's your quote:

Service: {service}
Property: {property_type}
Address: {address}
Job details: {job_details}
Estimated time: {duration}

Price: {price_details}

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
  reminder_48h: {
    sms: `Hi {first_name}, a reminder that {business_name} is booked for your {service} {when} at {address}.
To get ready: {prep_instructions}
Need to change anything? Reply to this message or call {business_phone}.`,
    subject: 'Your {service} is {when}',
    email: `Hi {first_name},

This is a reminder that your {service} with {business_name} is booked {when}.

When: {date} at {time}
Where: {address}
Technician: {technician}

How to get ready
{prep_instructions}

Access details we have
{access_notes}

If anything needs updating (gate codes, parking, pets, or the time), just reply to this email or call {business_phone}.

{business_name}
{business_phone}`,
  },
  reminder_24h: {
    sms: `Hi {first_name}, see you {when} for your {service} at {address}.
Before we arrive: {prep_instructions}
Access we have: {access_notes}. Reply to update.`,
    subject: 'See you {when} - how to get ready',
    email: `Hi {first_name},

We'll see you {when} for your {service}.

Where: {address}
Technician: {technician}
Allow about: {duration}

Before we arrive
{prep_instructions}

Access details we have
{access_notes}

Reply to this email if anything has changed.

{business_name}
{business_phone}`,
  },
  reminder_8h: {
    sms: `Hi {first_name}, {business_name} will be with you {when} ({technician}). Please make sure we can get in and park close by. Access: {access_notes}`,
    subject: 'Today: your {service} at {time}',
    email: `Hi {first_name},

Just a heads up that {technician} from {business_name} will be with you {when}.

Please make sure:
- we can get in (gate, keys, alarm)
- there's parking close to the door
- pets are secured

Access details we have: {access_notes}

{prep_instructions}

{business_name}
{business_phone}`,
  },
  reminder_1h: {
    sms: `Hi {first_name}, {technician} from {business_name} is on the way and will arrive around {time}. Please have the area clear and pets secured. Questions: {business_phone}`,
    subject: '{technician} is on the way',
    email: `Hi {first_name},

{technician} from {business_name} is on the way and will arrive around {time}.

Please have the area clear and pets secured. If you need anything, call {business_phone}.

{business_name}`,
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
  invoice: {
    sms: `Hi {first_name}, here's your invoice {invoice_number} from {business_name} for {amount_due}, due {due_date}.
View & pay: {invoice_link}
{bank_details}`,
    subject: 'Invoice {invoice_number} from {business_name} - {amount_due}',
    email: `Hi {first_name},

Please find your invoice {invoice_number} for {amount_due}, due {due_date}.

View or download it here: {invoice_link}

{bank_details}

Thank you!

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

const NO_ACCESS = 'none noted yet - reply with any gate codes, parking or pet info';
const DEFAULT_PREP = 'Please make sure we can get in and park close by, and that pets are secured.';

function friendlyWhen(d) {
  if (!d) return '';
  const day = dayKey(d);
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 864e5));
  if (day === today) return `today at ${fmtTime(d)}`;
  if (day === tomorrow) return `tomorrow at ${fmtTime(d)}`;
  return `on ${fmtDate(d)} at ${fmtTime(d)}`;
}

// "$220.00 + $22.00 GST = $242.00 total", or just the price when not registered for GST.
function priceDetails(totalCents, gst) {
  if (!gst || !totalCents) return money(totalCents);
  const ex = removeGst(totalCents);
  return `${money(ex)} + ${money(totalCents - ex)} GST = ${money(totalCents)} total`;
}

// The values for each {placeholder} for one booking (b = booking joined with customer/service/technician).
export function values(b, biz = {}, extra = {}) {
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
    price_details: priceDetails(b.price_cents, biz.gst),
    duration: durationLabel(b.duration_minutes),
    job_details: b.job_details || '',
    property_type: b.property_type || '',
    preferred_time: b.preferred_time || '',
    booking_ref: bookingRef(b.id),
    pay_link: b.pay_token ? payLink(b) : '',
    bank_details: b.id ? bizBankLine(biz, bookingRef(b.id)) : '',
    technician: b.technician_name || 'our technician',
    technician_phone: displayPhone(b.technician_phone),
    notes: b.notes || '-',
    prep_instructions: b.prep_instructions || DEFAULT_PREP,
    access_notes: b.access_notes || NO_ACCESS,
    business_name: biz.name || config.business.name,
    business_phone: biz.phone || config.business.phone || '',
    ...extra,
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

export async function render(kind, b, extra = {}) {
  const t = (await getTemplates())[kind] || (await getTemplates()).reminder_24h;
  const v = values(b, await getBusiness(), extra);
  return { sms: fill(t.sms, v), subject: fill(t.subject, v), email: fill(t.email, v) };
}

// A lead (customer row with quote details) shaped like a booking, for the quote template.
export function quoteSubject(c, serviceName) {
  return {
    id: null, pay_token: null, starts_at: null,
    customer_name: c.name, customer_phone: c.phone, address: c.address,
    service_name: serviceName || 'your job', price_cents: c.quote_cents || 0, duration_minutes: c.quote_minutes,
    job_details: c.job_details, property_type: c.property_type, preferred_time: c.preferred_time, notes: c.access_notes,
    access_notes: c.access_notes,
  };
}

export async function renderQuote(c, serviceName) {
  const t = (await getTemplates()).quote;
  const v = values(quoteSubject(c, serviceName), await getBusiness());
  return { sms: fill(t.sms, v), subject: fill(t.subject, v), email: fill(t.email, v) };
}
