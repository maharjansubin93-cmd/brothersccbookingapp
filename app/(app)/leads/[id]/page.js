import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { LEAD_STATUSES, money, fmtDateTime, displayPhone } from '@/lib/format';
import ConfirmButton from '@/components/ConfirmButton';
import { Flash, LeadStatus, PayBadge, BookingStatus, sourceLabel, SourceSelect } from '@/components/ui';
import { updateLead, setLeadStatus, addNote, messageCustomer, deleteLead } from '../../actions';

export default async function LeadPage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const c = await one(`SELECT * FROM customers WHERE id = $1`, [parseInt(id, 10) || 0]);
  if (!c) notFound();

  // Opening the lead counts as reading its texts.
  await q(`UPDATE messages SET is_read = true WHERE customer_id = $1 AND direction = 'in' AND NOT is_read`, [c.id]);

  const [staff, bookings, notes, messages] = await Promise.all([
    q(`SELECT id, name FROM users WHERE is_active ORDER BY name`),
    q(`SELECT b.*, s.name AS service_name FROM bookings b LEFT JOIN services s ON s.id = b.service_id
        WHERE b.customer_id = $1 ORDER BY b.starts_at DESC`, [c.id]),
    q(`SELECT n.*, u.name AS user_name FROM customer_notes n LEFT JOIN users u ON u.id = n.user_id
        WHERE n.customer_id = $1`, [c.id]),
    q(`SELECT m.*, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.sent_by
        WHERE m.customer_id = $1`, [c.id]),
  ]);
  const timeline = [
    ...notes.map((x) => ({ ...x, type: 'note' })),
    ...messages.map((x) => ({ ...x, type: 'msg' })),
  ].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

  return (
    <>
      <div className="pagehead">
        <div>
          <div className="sub"><Link href="/leads">← Leads</Link></div>
          <h1>{c.name}</h1>
          <div className="row"><LeadStatus s={c.status} /><span className="sub">{sourceLabel(c.source)}</span>
            {c.gclid && <span className="badge blue">Google Ads click</span>}</div>
        </div>
        <div className="row">
          {LEAD_STATUSES.filter((s) => s.key !== c.status).map((s) => (
            <form key={s.key} action={setLeadStatus} className="inline">
              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value={s.key} />
              <button className="btn grey sm">→ {s.label}</button>
            </form>
          ))}
          <Link href={`/bookings/new?customer=${c.id}`} className="btn">+ New booking</Link>
        </div>
      </div>
      <Flash sp={sp} />

      <div className="split">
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
                    {t.channel.toUpperCase()} · {t.direction === 'in' ? 'from customer' : (t.user_name || 'automatic')} · {fmtDateTime(t.created_at)}
                    {t.status === 'failed' && <span style={{ color: 'var(--red)' }}> · failed: {t.error}</span>}
                  </div>
                </div>
              ))}
              {!timeline.length && <div className="empty">No messages or notes yet.</div>}
            </div>
          </div>

          <div className="grid g2">
            <form action={messageCustomer} className="card">
              <h3>Send SMS</h3>
              <input type="hidden" name="customer_id" value={c.id} /><input type="hidden" name="channel" value="sms" />
              <div className="field"><textarea name="body" placeholder={c.phone ? `Text ${displayPhone(c.phone)}` : 'No mobile on file'} disabled={!c.phone} /></div>
              <button className="btn" disabled={!c.phone}>Send SMS</button>
            </form>
            <form action={messageCustomer} className="card">
              <h3>Send email</h3>
              <input type="hidden" name="customer_id" value={c.id} /><input type="hidden" name="channel" value="email" />
              <div className="field"><input name="subject" placeholder="Subject" disabled={!c.email} /></div>
              <div className="field"><textarea name="body" placeholder={c.email || 'No email on file'} disabled={!c.email} /></div>
              <button className="btn" disabled={!c.email}>Send email</button>
            </form>
          </div>

          <form action={addNote} className="card">
            <h3>Add a note</h3>
            <input type="hidden" name="customer_id" value={c.id} />
            <div className="field"><textarea name="body" placeholder="Call notes, quote details, access instructions…" /></div>
            <button className="btn grey">Save note</button>
          </form>
        </div>

        <div className="stack">
          <div className="card">
            <h2>Bookings</h2>
            <div className="list">
              {bookings.map((b) => (
                <Link key={b.id} href={`/bookings/${b.id}`} className="row between" style={{ color: 'inherit' }}>
                  <div><strong>{fmtDateTime(b.starts_at)}</strong><div className="sub">{b.service_name || 'Booking'} · {money(b.price_cents)}</div></div>
                  <div className="row"><BookingStatus s={b.status} /><PayBadge b={b} /></div>
                </Link>
              ))}
              {!bookings.length && <div className="empty">No bookings yet.</div>}
            </div>
          </div>

          <form action={updateLead} className="card">
            <h2>Details</h2>
            <input type="hidden" name="id" value={c.id} />
            <div className="field"><label>Name</label><input name="name" defaultValue={c.name} required /></div>
            <div className="fields">
              <div className="field"><label>Mobile</label><input name="phone" defaultValue={c.phone || ''} /></div>
              <div className="field"><label>Email</label><input name="email" type="email" defaultValue={c.email || ''} /></div>
            </div>
            <div className="field"><label>Address</label><input name="address" defaultValue={c.address || ''} /></div>
            <div className="fields">
              <div className="field"><label>Stage</label>
                <select name="status" defaultValue={c.status}>{LEAD_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
              </div>
              <div className="field"><label>Source</label>
                <SourceSelect value={c.source} />
              </div>
            </div>
            <div className="fields">
              <div className="field"><label>Campaign / ad (optional)</label><input name="campaign" defaultValue={c.campaign || ''} placeholder="e.g. Pest control - Spring" /></div>
              <div className="field"><label>Google click ID (optional)</label><input name="gclid" defaultValue={c.gclid || ''} placeholder="gclid, if you have it" /></div>
            </div>
            <div className="field"><label>Assigned to</label>
              <select name="assigned_to" defaultValue={c.assigned_to || ''}>
                <option value="">Nobody</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
            <div className="field"><label>Notes</label><textarea name="notes" defaultValue={c.notes || ''} /></div>
            <button className="btn">Save</button>
          </form>

          {user.role === 'admin' && (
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
