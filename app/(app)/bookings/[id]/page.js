import { getBusiness } from '@/lib/business';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { config, integrations } from '@/lib/config';
import { exInput } from '@/lib/gst';
import { money, priceEx, fmtDateTime, toLocalInput, displayPhone, bookingRef, dayKey } from '@/lib/format';
import { technicianOptions } from '@/lib/availability';
import { getSettings } from '@/lib/settings';
import { gcalState } from '@/lib/gcal';
import { REMINDER_HOURS } from '@/lib/templates';
import { loadBooking } from '@/lib/messaging';
import { payLink } from '@/lib/templates';
import { Flash, PayBadge, BookingStatus, InvoiceBadge } from '@/components/ui';
import BookingFields from '@/components/BookingFields';
import ConfirmButton from '@/components/ConfirmButton';
import {
  updateBooking, setBookingStatus, notifyTechnicianAction, sendConfirmationAction, createInvoiceAction, sendBookingMsg, markBookingPaid, markBookingUnpaid, deleteBooking,
} from '../../actions';

function SendButtons({ id, kind, label }) {
  return (
    <form action={sendBookingMsg} className="row">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value={kind} />
      <select name="channels" defaultValue="both" style={{ width: 130 }}>
        <option value="both">SMS + email</option><option value="sms">SMS only</option><option value="email">Email only</option>
      </select>
      <button className="btn ghost sm">{label}</button>
    </form>
  );
}

export default async function BookingPage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const b = await loadBooking(parseInt(id, 10) || 0);
  if (!b) notFound();
  const [services, technicians, messages, reminders, invoices, st, cal, { gst }] = await Promise.all([
    q(`SELECT * FROM services WHERE is_active OR id = $1 ORDER BY name`, [b.service_id || 0]),
    technicianOptions().then((t) => t.filter((x) => x.is_active || x.id === b.technician_id)),
    q(`SELECT * FROM messages WHERE booking_id = $1 ORDER BY created_at DESC`, [b.id]),
    q(`SELECT hours, sent_at FROM booking_reminders WHERE booking_id = $1`, [b.id]),
    q(`SELECT id, number, status, total_cents, due_date FROM invoices WHERE booking_id = $1 ORDER BY id DESC`, [b.id]),
    getSettings(),
    gcalState(),
    getBusiness(),
  ]);
  const enabledReminders = String(st.reminder_hours || '').split(',').map(Number).filter(Boolean);

  const fromAds = b.gclid || b.customer_source === 'google_ads';
  const gads = !fromAds ? 'Not a Google Ads lead'
    : b.gads_uploaded_at ? `Sent to Google Ads ${fmtDateTime(b.gads_uploaded_at)}`
    : b.gads_error ? `Google Ads error: ${b.gads_error}`
    : integrations.googleAds() ? `Will be sent to Google Ads when ${config.googleAds.trigger === 'booked' ? 'booked' : 'paid'}`
    : 'Google Ads not connected yet';

  return (
    <>
      <div className="pagehead">
        <div>
          <div className="sub"><Link href="/bookings">← Bookings</Link> · {bookingRef(b.id)}</div>
          <h1>{b.service_name || 'Booking'} · {fmtDateTime(b.starts_at)}</h1>
          <div className="row"><BookingStatus s={b.status} /><PayBadge b={b} /><strong>{priceEx(b.price_cents, gst)}</strong>{gst && <span className="sub">{money(b.price_cents)} total</span>}</div>
        </div>
        <div className="row">
          {b.status !== 'completed' && (
            <form action={setBookingStatus}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="status" value="completed" /><button className="btn">Mark job done</button></form>
          )}
          {b.status !== 'scheduled' && (
            <form action={setBookingStatus}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="status" value="scheduled" /><button className="btn grey">Back to scheduled</button></form>
          )}
          {b.status !== 'cancelled' && (
            <form action={setBookingStatus}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="status" value="cancelled" />
              <ConfirmButton message="Cancel this booking? No more reminders will be sent." className="btn danger">Cancel booking</ConfirmButton></form>
          )}
        </div>
      </div>
      <Flash sp={sp} />

      <div className="split">
        <div className="stack">
          <div className="card">
            <h2>Customer</h2>
            <p><Link href={`/leads/${b.customer_id}`}><strong>{b.customer_name}</strong></Link></p>
            <p className="sub">{displayPhone(b.customer_phone) || 'no mobile'} · {b.customer_email || 'no email'}</p>
            <p className="sub">{b.address || 'no address'}</p>
          </div>

          <div className="card">
            <h2>Technician</h2>
            {b.technician_name ? (
              <div className="row between">
                <div className="row"><span className="tdot" style={{ background: b.technician_color }} /><strong>{b.technician_name}</strong>
                  <span className="sub">{displayPhone(b.technician_phone) || 'no mobile saved'}</span></div>
                {b.technician_phone && (
                  <form action={notifyTechnicianAction}><input type="hidden" name="id" value={b.id} /><button className="btn ghost sm">Text job to {b.technician_name}</button></form>
                )}
              </div>
            ) : <p className="sub">Not assigned yet. Pick a technician and time under <strong>Edit booking</strong>.</p>}
          </div>

          <div className="card">
            <h2>Payment</h2>
            {b.payment_status === 'paid' ? (
              <div className="row between">
                <p>Paid {fmtDateTime(b.paid_at)} by {b.payment_method?.replace('_', ' ')}.</p>
                {isOwner(user) && <form action={markBookingUnpaid}><input type="hidden" name="id" value={b.id} /><button className="btn grey sm">Undo</button></form>}
              </div>
            ) : (
              <>
                <p className="sub">Customer payment page (card + bank details):</p>
                <p><code>{payLink(b)}</code></p>
                <div style={{ margin: '12px 0' }}><SendButtons id={b.id} kind="payment_request" label="Send payment request" /></div>
                <p className="sub">
                  Card payments mark themselves paid. For a bank transfer, check your bank for reference <strong>{bookingRef(b.id)}</strong>, then:
                </p>
                <form action={markBookingPaid} className="row">
                  <input type="hidden" name="id" value={b.id} />
                  <select name="method" defaultValue="bank_transfer" style={{ width: 160 }}>
                    <option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card (in person)</option>
                  </select>
                  <label className="check"><input type="checkbox" name="notify" defaultChecked /> Send receipt</label>
                  <button className="btn">Mark paid</button>
                </form>
              </>
            )}
            {isOwner(user) && (
              <>
                <p className="sub" style={{ marginTop: 12 }}>🎯 {gads}</p>
                <div className="row between" style={{ marginTop: 12, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                  <div>
                    <strong>Invoice</strong>
                    {invoices.map((i) => (
                      <div key={i.id} className="row" style={{ gap: 6 }}><Link href={`/invoices/${i.id}`}>{i.number}</Link> <InvoiceBadge inv={i} /> <span className="sub">{money(i.total_cents)}</span></div>
                    ))}
                    {!invoices.length && <div className="sub">No invoice yet</div>}
                  </div>
                  {!invoices.some((i) => i.status !== 'void') && (
                    <form action={createInvoiceAction}>
                      <input type="hidden" name="customer_id" value={b.customer_id} /><input type="hidden" name="booking_id" value={b.id} />
                      <button className="btn ghost sm">Create invoice</button>
                    </form>
                  )}
                </div>
              </>
            )}
            {cal.connected && cal.calendarId && (
              <p className="sub" style={{ marginTop: 10 }}>📅 Google Calendar: {b.gcal_error ? `couldn’t copy (${b.gcal_error}), retrying` : b.gcal_event_id ? `in “${cal.calendarName}”` : b.status === 'cancelled' ? 'removed' : 'being added…'}</p>
            )}
          </div>

          <div className="card">
            <h2>Messages</h2>
            <form action={sendConfirmationAction} className="row confirmbox">
              <input type="hidden" name="id" value={b.id} />
              <div style={{ flex: 1 }}>
                <strong>Booking confirmation</strong>
                <div className="sub">{b.confirmation_sent_at ? `✓ Sent ${fmtDateTime(b.confirmation_sent_at)}` : 'Not sent yet'}</div>
              </div>
              <select name="channels" defaultValue="both" style={{ width: 130 }}>
                <option value="both">SMS + email</option><option value="sms">SMS only</option><option value="email">Email only</option>
              </select>
              <button className={`btn ${b.confirmation_sent_at ? 'ghost' : ''}`}>{b.confirmation_sent_at ? 'Send again' : 'Send booking confirmation'}</button>
            </form>
            <div className="remgrid">
              {REMINDER_HOURS.map((h) => {
                const r = reminders.find((x) => x.hours === h);
                const due = new Date(new Date(b.starts_at).getTime() - h * 3600e3);
                const on = enabledReminders.includes(h);
                return (
                  <div key={h} className={`rem ${r ? 'sent' : ''}`}>
                    <strong>{h} hr before</strong>
                    <span className="sub">{r ? `✓ Sent ${fmtDateTime(r.sent_at)}` : !on ? 'Switched off' : due < new Date() ? 'Skipped (booked too late)' : `Due ${fmtDateTime(due)}`}</span>
                  </div>
                );
              })}
            </div>
            <form action={sendBookingMsg} className="row" style={{ marginBottom: 12 }}>
              <input type="hidden" name="id" value={b.id} />
              <select name="kind" defaultValue="reminder_24h" style={{ width: 190 }}>
                {REMINDER_HOURS.map((h) => <option key={h} value={`reminder_${h}h`}>{h}-hour reminder</option>)}
              </select>
              <select name="channels" defaultValue="both" style={{ width: 130 }}>
                <option value="both">SMS + email</option><option value="sms">SMS only</option><option value="email">Email only</option>
              </select>
              <button className="btn ghost sm">Send now</button>
            </form>
            <div className="list">
              {messages.map((m) => (
                <div key={m.id}>
                  <div className="row between">
                    <strong>{m.channel.toUpperCase()} · {(m.kind || '').replace(/_/g, ' ')}</strong>
                    <span className={m.status === 'failed' ? 'badge red' : 'sub'}>{m.status === 'failed' ? 'Failed' : fmtDateTime(m.created_at)}</span>
                  </div>
                  {m.error && <div className="sub" style={{ color: 'var(--red)' }}>{m.error}</div>}
                </div>
              ))}
              {!messages.length && <div className="empty">Nothing sent yet.</div>}
            </div>
          </div>
        </div>

        <div className="stack">
          <form action={updateBooking} className="card">
            <h2>Edit booking</h2>
            <input type="hidden" name="id" value={b.id} />
            <BookingFields gst={gst} services={services} technicians={technicians} bookingId={b.id} today={dayKey(new Date())} d={{
              service_id: b.service_id, technician_id: b.technician_id,
              date: toLocalInput(b.starts_at).slice(0, 10), time: toLocalInput(b.starts_at).slice(11, 16),
              duration: b.duration_minutes, price: exInput(b.price_cents, gst), address: b.address, notes: b.notes,
            }} />
            <label className="check" style={{ marginBottom: 12 }}><input type="checkbox" name="notify_technician" defaultChecked /> If the technician or time changes, text the job to the technician</label>
            <button className="btn">Save changes</button>
          </form>
          {isOwner(user) && (
            <form action={deleteBooking}><input type="hidden" name="id" value={b.id} />
              <ConfirmButton message="Delete this booking permanently?">Delete booking</ConfirmButton></form>
          )}
        </div>
      </div>
    </>
  );
}
