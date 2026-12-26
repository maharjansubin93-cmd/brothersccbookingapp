import { getBusiness } from '@/lib/business';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { integrations } from '@/lib/config';
import {
  LEAD_STATUSES, LEAD_SOURCES, PROPERTY_TYPES, money, priceEx, fmtDateTime, displayPhone, durationLabel, timeAgo,
} from '@/lib/format';
import ConfirmButton from '@/components/ConfirmButton';
import LeadFields from '@/components/LeadFields';
import { Flash, LeadStatus, PayBadge, BookingStatus, sourceLabel, InvoiceBadge } from '@/components/ui';
import { activityFor } from '@/lib/activity';
import {
  updateLead, setLeadStatus, addNote, messageCustomer, deleteLead, sendQuoteAction, sendConfirmationAction, createInvoiceAction,
} from '../../actions';

// SMS / email / both picker shown next to the send buttons.
function Channels({ c }) {
  const both = c.phone && c.email;
  return (
    <select name="channels" defaultValue={both ? 'both' : c.phone ? 'sms' : 'email'} style={{ width: 130 }}>
      {both && <option value="both">SMS + email</option>}
      {c.phone && <option value="sms">SMS only</option>}
      {c.email && <option value="email">Email only</option>}
    </select>
  );
}

export default async function LeadPage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const c = await one(
    `SELECT c.*, s.name AS service_name FROM customers c LEFT JOIN services s ON s.id = c.service_id WHERE c.id = $1`,
    [parseInt(id, 10) || 0]
  );
  if (!c) notFound();

  // Opening the lead counts as reading its texts.
  await q(`UPDATE messages SET is_read = true WHERE customer_id = $1 AND direction = 'in' AND NOT is_read`, [c.id]);

  const [staff, services, bookings, notes, messages, activity, invoices, { gst }] = await Promise.all([
    q(`SELECT id, name FROM users WHERE is_active ORDER BY name`),
    q(`SELECT * FROM services WHERE is_active OR id = $1 ORDER BY name`, [c.service_id || 0]),
    q(`SELECT b.*, s.name AS service_name, t.name AS technician_name, t.color AS technician_color
         FROM bookings b LEFT JOIN services s ON s.id = b.service_id LEFT JOIN technicians t ON t.id = b.technician_id
        WHERE b.customer_id = $1 ORDER BY b.starts_at DESC`, [c.id]),
    q(`SELECT n.*, u.name AS user_name FROM customer_notes n LEFT JOIN users u ON u.id = n.user_id
        WHERE n.customer_id = $1`, [c.id]),
    q(`SELECT m.*, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.sent_by
        WHERE m.customer_id = $1`, [c.id]),
    activityFor(c.id),
    q(`SELECT i.*, u.name AS created_by_name FROM invoices i LEFT JOIN users u ON u.id = i.created_by
        WHERE i.customer_id = $1 ORDER BY i.id DESC`, [c.id]),
    getBusiness(),
  ]);
  const timeline = [
    ...notes.map((x) => ({ ...x, type: 'note' })),
    ...messages.map((x) => ({ ...x, type: 'msg' })),
  ].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

  // The booking the buttons act on: the next upcoming one, otherwise the latest.
  const live = bookings.filter((b) => b.status !== 'cancelled');
  const next = live.filter((b) => new Date(b.starts_at) >= Date.now() - 6 * 3600e3).at(-1) || live[0] || null;
  const canMessage = (integrations.sms() && c.phone) || (integrations.email() && c.email);
  const contactable = c.phone || c.email;

  return (
    <>
      <div className="pagehead">
        <div>
          <div className="sub"><Link href="/leads">← Leads</Link></div>
          <h1>{c.name}</h1>
          <div className="row">
            <LeadStatus s={c.status} /><span className="sub">{sourceLabel(c.source)}{c.campaign ? ` · ${c.campaign}` : ''}</span>
            {c.gclid && <span className="badge blue">Google Ads click</span>}
            {c.is_demo && <span className="badge amber">Sample: never messaged</span>}
            <span className="sub">· {displayPhone(c.phone) || 'no mobile'} · {c.email || 'no email'}</span>
          </div>
        </div>
        <form action={setLeadStatus} className="row">
          <input type="hidden" name="id" value={c.id} />
          <select name="status" defaultValue={c.status} style={{ width: 150 }}>
            {LEAD_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <button className="btn grey sm">Move stage</button>
        </form>
      </div>
      <Flash sp={sp} />

      {/* The three steps: quote → book → confirm */}
      <div className="steps">
        <div className={`step ${c.quote_sent_at ? 'done' : 'current'}`}>
          <div className="stepnum">{c.quote_sent_at ? '✓' : '1'}</div>
          <div className="stepbody">
            <h3>Quote</h3>
            <p className="sub">
              {c.service_name || 'No service yet'}{c.quote_cents != null ? ` · ${priceEx(c.quote_cents, gst)}` : ' · no price yet'}
              {c.quote_minutes ? ` · ${durationLabel(c.quote_minutes)}` : ''}
            </p>
            <p className="sub">{c.quote_sent_at ? `Sent ${timeAgo(c.quote_sent_at)} by ${String(c.quote_sent_via || '').replace('+', ' & ').toUpperCase()}` : 'Not sent yet'}</p>
            <form action={sendQuoteAction} className="row">
              <input type="hidden" name="customer_id" value={c.id} />
              {contactable && <Channels c={c} />}
              <button className={`btn ${c.quote_sent_at ? 'ghost' : ''}`} disabled={!canMessage || !c.quote_cents}
                title={!c.quote_cents ? 'Add a quoted price in Lead details first' : !canMessage ? 'Connect SMS/email and add a mobile or email' : ''}>
                {c.quote_sent_at ? 'Send quote again' : 'Send quote'}
              </button>
            </form>
            {!c.quote_cents && <p className="sub" style={{ marginTop: 6 }}>Add the quoted price in <a href="#details">Lead details</a> first.</p>}
          </div>
        </div>

        <div className={`step ${next ? 'done' : c.quote_sent_at ? 'current' : ''}`}>
          <div className="stepnum">{next ? '✓' : '2'}</div>
          <div className="stepbody">
            <h3>Book</h3>
            {next ? (
              <>
                <p><strong>{fmtDateTime(next.starts_at)}</strong></p>
                <p className="sub">
                  {next.technician_name ? <><span className="tdot" style={{ background: next.technician_color }} />{next.technician_name}</> : 'No technician yet'}
                  {' · '}{next.service_name || 'Booking'} · {priceEx(next.price_cents, gst)}
                </p>
                <div className="row">
                  <Link href={`/bookings/${next.id}`} className="btn ghost">Open booking</Link>
                  <Link href={`/bookings/new?customer=${c.id}&from=lead`} className="btn grey sm">+ Another booking</Link>
                </div>
              </>
            ) : (
              <>
                <p className="sub">When they&apos;re ready: pick the date, time and technician. Everything else comes from the quote.</p>
                <Link href={`/bookings/new?customer=${c.id}&from=lead`} className="btn">Book job</Link>
              </>
            )}
          </div>
        </div>

        <div className={`step ${next?.confirmation_sent_at ? 'done' : next ? 'current' : ''}`}>
          <div className="stepnum">{next?.confirmation_sent_at ? '✓' : '3'}</div>
          <div className="stepbody">
            <h3>Booking confirmation</h3>
            {next ? (
              <>
                <p className="sub">{next.confirmation_sent_at ? `Sent ${timeAgo(next.confirmation_sent_at)}` : 'Not sent yet'}</p>
                <form action={sendConfirmationAction} className="row">
                  <input type="hidden" name="id" value={next.id} />
                  <input type="hidden" name="customer_id" value={c.id} />
                  <input type="hidden" name="back" value="lead" />
                  {contactable && <Channels c={c} />}
                  <button className={`btn ${next.confirmation_sent_at ? 'ghost' : ''}`} disabled={!canMessage}>
                    {next.confirmation_sent_at ? 'Send again' : 'Send booking confirmation'}
                  </button>
                </form>
              </>
            ) : <p className="sub">Available once the job is booked.</p>}
          </div>
        </div>
      </div>

      <div className="split">
        <form action={updateLead} className="card" id="details">
          <div className="row between"><h2>Lead details</h2><span className="sub">Everything except date, time &amp; technician</span></div>
          <input type="hidden" name="id" value={c.id} />
          <LeadFields gst={gst} c={c} services={services} staff={staff} sources={LEAD_SOURCES} propertyTypes={PROPERTY_TYPES}
            statuses={LEAD_STATUSES} showStatus />
          <button className="btn">Save details</button>
        </form>

        <div className="stack">
          <div className="card">
            <h2>Conversation &amp; notes</h2>
            <div className="timeline">
              {timeline.map((t) => t.type === 'note' ? (
                <div key={`n${t.id}`} className="msg" style={{ background: '#fffbeb', maxWidth: '100%' }}>
                  📝 {t.body}<div className="meta">{t.user_name || 'Note'} · {fmtDateTime(t.created_at)}</div>
                </div>
              ) : (
                <div key={`m${t.id}`} className={`msg ${t.direction}`}>
                  {t.subject && <strong>{t.subject}{'\n'}</strong>}{t.body}
                  <div className="meta">
                    {t.channel.toUpperCase()}{t.kind && t.kind !== 'manual' && t.kind !== 'reply' ? ` · ${t.kind.replace(/_/g, ' ')}` : ''} · {t.direction === 'in' ? 'from customer' : (t.user_name || 'automatic')} · {fmtDateTime(t.created_at)}
                    {t.status === 'failed' && <span style={{ color: 'var(--red)' }}> · failed: {t.error}</span>}
                  </div>
                </div>
              ))}
              {!timeline.length && <div className="empty">No messages or notes yet.</div>}
            </div>
          </div>

          <form action={messageCustomer} className="card">
            <h3>Send a message</h3>
            <input type="hidden" name="customer_id" value={c.id} />
            <div className="row" style={{ marginBottom: 8 }}>
              <select name="channel" defaultValue={c.phone ? 'sms' : 'email'} style={{ width: 120 }}>
                <option value="sms" disabled={!c.phone}>SMS</option>
                <option value="email" disabled={!c.email}>Email</option>
              </select>
              <input name="subject" placeholder="Email subject (emails only)" style={{ flex: 1 }} />
            </div>
            <div className="field"><textarea name="body" placeholder="Type your message…" /></div>
            <button className="btn" disabled={!contactable}>Send</button>
          </form>

          <form action={addNote} className="card">
            <h3>Add a note</h3>
            <input type="hidden" name="customer_id" value={c.id} />
            <div className="field"><textarea name="body" placeholder="Call notes, follow-up reminders…" /></div>
            <button className="btn grey">Save note</button>
          </form>

          {isOwner(user) && (
            <div className="card">
              <div className="row between">
                <h2>Invoices</h2>
                <form action={createInvoiceAction}>
                  <input type="hidden" name="customer_id" value={c.id} />
                  {next && !invoices.some((i) => i.booking_id === next.id && i.status !== 'void') && <input type="hidden" name="booking_id" value={next.id} />}
                  <button className="btn ghost sm">+ Create invoice</button>
                </form>
              </div>
              <div className="list">
                {invoices.map((i) => (
                  <Link key={i.id} href={`/invoices/${i.id}`} className="row between" style={{ color: 'inherit' }}>
                    <div><strong>{i.number}</strong> · {money(i.total_cents)}<div className="sub">by {i.created_by_name || 'unknown'} · {fmtDateTime(i.created_at)}</div></div>
                    <InvoiceBadge inv={i} />
                  </Link>
                ))}
                {!invoices.length && <div className="empty">No invoices yet.</div>}
              </div>
            </div>
          )}

          <div className="card">
            <h2>Activity</h2>
            <p className="sub" style={{ marginTop: -6 }}>Every major change, and who made it.</p>
            <div className="activity">
              {activity.map((a) => (
                <div key={a.id} className="act">
                  <div className="actdot" />
                  <div>
                    <div><strong>{a.action}</strong> <span className="sub">· {a.user_name || 'automatic'} · {fmtDateTime(a.created_at)}</span></div>
                    {a.details && <div className="sub">{a.details}</div>}
                  </div>
                </div>
              ))}
              {!activity.length && <div className="empty">No changes recorded yet.</div>}
            </div>
          </div>

          <div className="card">
            <h2>All bookings</h2>
            <div className="list">
              {bookings.map((b) => (
                <Link key={b.id} href={`/bookings/${b.id}`} className="row between" style={{ color: 'inherit' }}>
                  <div><strong>{fmtDateTime(b.starts_at)}</strong>
                    <div className="sub">{b.service_name || 'Booking'} · {b.technician_name || 'no technician'} · {priceEx(b.price_cents, gst)}</div></div>
                  <div className="row"><BookingStatus s={b.status} /><PayBadge b={b} /></div>
                </Link>
              ))}
              {!bookings.length && <div className="empty">No bookings yet.</div>}
            </div>
          </div>

          {isOwner(user) && (
            <form action={deleteLead} className="row">
              <input type="hidden" name="id" value={c.id} />
              <ConfirmButton message="Delete this lead, its bookings and messages? This can't be undone.">Delete this lead and its bookings</ConfirmButton>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
