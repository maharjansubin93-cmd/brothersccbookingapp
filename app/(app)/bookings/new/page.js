import { getBusiness } from '@/lib/business';
import Link from 'next/link';
import { q, one } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { exInput } from '@/lib/gst';
import { displayPhone, dayKey, priceEx, durationLabel } from '@/lib/format';
import { technicianOptions } from '@/lib/availability';
import { getSetting } from '@/lib/settings';
import { Flash, SourceSelect } from '@/components/ui';
import BookingFields from '@/components/BookingFields';
import { createBooking } from '../../actions';

export default async function NewBooking({ searchParams }) {
  const sp = await searchParams;
  await requireUser();
  const customer = sp.customer ? await one(
    `SELECT c.*, s.name AS service_name FROM customers c LEFT JOIN services s ON s.id = c.service_id WHERE c.id = $1`,
    [parseInt(sp.customer, 10) || 0]) : null;
  // Pre-fill the job from the lead's quote, so only date, time and technician are left to pick.
  const fromQuote = customer && (customer.service_id || customer.quote_cents || customer.job_details);
  const quoteNotes = customer ? [customer.job_details, customer.access_notes && `Access: ${customer.access_notes}`].filter(Boolean).join('\n') : '';
  const [services, technicians, notifyDefault, recent, { gst }] = await Promise.all([
    q(`SELECT * FROM services WHERE is_active ORDER BY name`),
    technicianOptions().then((t) => t.filter((x) => x.is_active)),
    getSetting('notify_technician'),
    customer ? [] : q(`SELECT id, name, phone FROM customers WHERE status <> 'lost' ORDER BY updated_at DESC LIMIT 300`),
    getBusiness(),
  ]);

  return (
    <>
      <div className="pagehead">
        <div><div className="sub"><Link href="/bookings">← Bookings</Link></div><h1>New booking</h1></div>
      </div>
      <Flash sp={sp} />
      <form action={createBooking} className="card" style={{ maxWidth: 980 }}>
        <h2>Customer</h2>
        {customer ? (
          <>
            <input type="hidden" name="customer_id" value={customer.id} />
            {sp.from === 'lead' && <input type="hidden" name="from" value="lead" />}
            <p><strong>{customer.name}</strong> · {displayPhone(customer.phone)} {customer.email ? `· ${customer.email}` : ''}</p>
            {fromQuote && (
              <div className="flash" style={{ background: 'var(--brand-soft)', borderColor: '#cfe0ff', color: 'var(--navy)' }}>
                <strong>From the quote:</strong> {customer.service_name || 'Service not set'}
                {customer.quote_cents ? ` · ${priceEx(customer.quote_cents, gst)}` : ''}
                {customer.quote_minutes ? ` · ${durationLabel(customer.quote_minutes)}` : ''}
                {customer.preferred_time ? ` · prefers ${customer.preferred_time}` : ''}
                <div className="sub" style={{ color: 'inherit' }}>Just pick the date, time and technician below.</div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="field"><label>Existing customer</label>
              <select name="customer_id" defaultValue="">
                <option value="">— New customer (fill in below) —</option>
                {recent.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${displayPhone(c.phone)}` : ''}</option>)}
              </select>
            </div>
            <div className="fields">
              <div className="field"><label>New customer name</label><input name="new_name" /></div>
              <div className="field"><label>Mobile</label><input name="new_phone" placeholder="04xx xxx xxx" /></div>
              <div className="field"><label>Email</label><input name="new_email" type="email" /></div>
              <div className="field"><label>Where did they find us? (new customers)</label>
                <SourceSelect name="new_source" required={false} />
              </div>
            </div>
          </>
        )}

        <h2 style={{ marginTop: 10 }}>Job</h2>
        <BookingFields gst={gst} services={services} technicians={technicians} today={dayKey(new Date())} d={{
          service_id: sp.service_id || customer?.service_id, technician_id: sp.technician_id, date: sp.date, time: sp.time,
          duration: sp.duration_minutes || customer?.quote_minutes,
          price: sp.price || (customer?.quote_cents != null ? exInput(customer.quote_cents, gst) : undefined),
          address: sp.address || customer?.address, notes: quoteNotes,
        }} />

        <div className="row" style={{ marginBottom: 14 }}>
          <label className="check"><input type="checkbox" name="confirm_sms" /> Send confirmation SMS now</label>
          <label className="check"><input type="checkbox" name="confirm_email" /> Send confirmation email now</label>
          <label className="check"><input type="checkbox" name="notify_technician" defaultChecked={notifyDefault !== 'false'} /> Text the job to the technician</label>
        </div>
        <p className="sub">Or leave those unticked and press <strong>Send booking confirmation</strong> on the lead or booking when you&apos;re ready. Reminders go out automatically 24 hours and 2 hours before the job.</p>
        <button className="btn">Create booking</button>
      </form>
    </>
  );
}
