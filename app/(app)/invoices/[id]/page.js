import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { config, integrations } from '@/lib/config';
import { getBusiness } from '@/lib/business';
import { loadInvoice } from '@/lib/invoices';
import { fmtDateTime, money } from '@/lib/format';
import { Flash, InvoiceBadge } from '@/components/ui';
import InvoiceItems from '@/components/InvoiceItems';
import InvoiceDoc from '@/components/InvoiceDoc';
import ConfirmButton from '@/components/ConfirmButton';
import { saveInvoiceAction, saveAndSendInvoiceAction, markInvoicePaidAction, voidInvoiceAction } from '../../actions';

export default async function InvoicePage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireOwner();
  const inv = await loadInvoice('id', parseInt(id, 10) || 0);
  if (!inv) notFound();
  const [biz, history] = await Promise.all([
    getBusiness(),
    q(`SELECT a.*, u.name AS user_name FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.invoice_id = $1 ORDER BY a.created_at DESC`, [inv.id]),
  ]);
  const editable = ['draft', 'sent'].includes(inv.status);
  const link = `${config.appUrl}/invoice/${inv.token}`;
  const canSend = (integrations.sms() && inv.bill_to_phone) || (integrations.email() && inv.bill_to_email);

  return (
    <>
      <div className="pagehead">
        <div>
          <div className="sub"><Link href="/invoices">← Invoices</Link> · <Link href={`/leads/${inv.customer_id}`}>{inv.customer_name}</Link>
            {inv.booking_id && <> · <Link href={`/bookings/${inv.booking_id}`}>Booking</Link></>}</div>
          <h1>{inv.number} · {money(inv.total_cents)}</h1>
          <div className="row"><InvoiceBadge inv={inv} />
            <span className="sub">Created by <strong>{inv.created_by_name || 'unknown'}</strong> on {fmtDateTime(inv.created_at)}
              {inv.sent_at ? ` · sent ${fmtDateTime(inv.sent_at)}` : ''}{inv.paid_at ? ` · paid ${fmtDateTime(inv.paid_at)} (${String(inv.paid_method).replace('_', ' ')})` : ''}</span></div>
        </div>
        <div className="row">
          <a href={`/invoice/${inv.token}`} target="_blank" rel="noopener" className="btn ghost">View / print / PDF</a>
        </div>
      </div>
      <Flash sp={sp} />
      {!biz.hasBank && (
        <div className="flash err">Your bank details aren&apos;t set yet, so they won&apos;t show on invoices. Add them in <Link href="/settings?tab=business">Settings → Business details</Link>.</div>
      )}

      <div className="split">
        <form action={saveInvoiceAction} className="card">
          <input type="hidden" name="id" value={inv.id} />
          <h2>{editable ? 'Edit invoice' : 'Invoice'}</h2>
          <div className="fields">
            <div className="field"><label>Bill to (name)</label><input name="bill_to_name" defaultValue={inv.bill_to_name || ''} readOnly={!editable} /></div>
            <div className="field"><label>Address</label><input name="bill_to_address" defaultValue={inv.bill_to_address || ''} readOnly={!editable} /></div>
            <div className="field"><label>Email</label><input name="bill_to_email" type="email" defaultValue={inv.bill_to_email || ''} readOnly={!editable} /></div>
            <div className="field"><label>Mobile</label><input name="bill_to_phone" defaultValue={inv.bill_to_phone || ''} readOnly={!editable} /></div>
            <div className="field"><label>Issue date</label><input name="issue_date" type="date" defaultValue={inv.issue_date} readOnly={!editable} /></div>
            <div className="field"><label>Due date</label><input name="due_date" type="date" defaultValue={inv.due_date || ''} readOnly={!editable} /></div>
          </div>
          <InvoiceItems initial={inv.items} gst={biz.gst} exGst={inv.lines_ex_gst} saved={{ total: inv.total_cents, gst: inv.gst_cents }} readOnly={!editable} />
          <div className="field" style={{ marginTop: 12 }}><label>Note on this invoice (optional)</label>
            <textarea name="notes" defaultValue={inv.notes || ''} readOnly={!editable} style={{ minHeight: 60 }} /></div>
          {editable && (
            <div className="row">
              <button className="btn grey">Save</button>
              <select name="channels" defaultValue="both" style={{ width: 140 }}>
                <option value="both">SMS + email</option><option value="sms">SMS only</option><option value="email">Email only</option>
              </select>
              <button className="btn" formAction={saveAndSendInvoiceAction} disabled={!canSend}
                title={canSend ? '' : 'Connect SMS/email and add a mobile or email above'}>{inv.sent_at ? 'Save & send again' : 'Save & send invoice'}</button>
            </div>
          )}
        </form>

        <div className="stack">
          {editable && (
            <form action={markInvoicePaidAction} className="card">
              <h2>Payment</h2>
              <p className="sub">Card payments (once Stripe is connected) mark the invoice paid automatically. For a bank transfer, look for reference <strong>{inv.number}</strong>, then:</p>
              <input type="hidden" name="id" value={inv.id} />
              <div className="row">
                <select name="method" defaultValue="bank_transfer" style={{ width: 160 }}>
                  <option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card (in person)</option>
                </select>
                <label className="check"><input type="checkbox" name="notify" /> Send receipt</label>
                <button className="btn">Mark paid</button>
              </div>
            </form>
          )}
          <div className="card">
            <h2>Customer link</h2>
            <p className="sub">Your customer can view, print or save this invoice as a PDF{integrations.stripe() ? ', and pay by card' : ''}:</p>
            <p><code>{link}</code></p>
          </div>
          <div className="card">
            <h2>History</h2>
            <div className="list">
              {history.map((a) => (
                <div key={a.id}><strong>{a.action}</strong> <span className="sub">by {a.user_name || 'system'} · {fmtDateTime(a.created_at)}</span>
                  {a.details && <div className="sub">{a.details}</div>}</div>
              ))}
              {!history.length && <div className="empty">Nothing yet.</div>}
            </div>
          </div>
          {editable && (
            <form action={voidInvoiceAction}>
              <input type="hidden" name="id" value={inv.id} />
              <ConfirmButton message="Void this invoice? It stays on record but can't be paid or changed.">Void invoice</ConfirmButton>
            </form>
          )}
        </div>
      </div>

      <h2 style={{ marginTop: 24 }}>Preview</h2>
      <div className="invpreview"><InvoiceDoc inv={inv} biz={biz} /></div>
    </>
  );
}
