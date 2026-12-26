import { money, fmtDay, displayPhone } from '@/lib/format';
import Logo from '@/components/Logo';

// The invoice as the customer sees it (and as it prints / saves to PDF).
export default function InvoiceDoc({ inv, biz, logo = '/api/logo' }) {
  const paid = inv.status === 'paid';
  const added = inv.lines_ex_gst && inv.gst_cents > 0; // GST added under the lines, not inside them
  return (
    <article className="invdoc">
      <header className="invhead">
        <div>
          {logo && <Logo className="invlogo" alt={biz.name} />}
          <div className="invbiz">
            <strong>{biz.legal_name || biz.name}</strong>
            {biz.legal_name && biz.name !== biz.legal_name && <div>Trading as {biz.name}</div>}
            {biz.abn && <div>ABN {biz.abn}</div>}
            {biz.address && <div style={{ whiteSpace: 'pre-line' }}>{biz.address}</div>}
            {biz.phone && <div>{biz.phone}</div>}
            {biz.email && <div>{biz.email}</div>}
            {biz.website && <div>{biz.website}</div>}
          </div>
        </div>
        <div className="invtitle">
          <h1>{biz.gst ? 'Tax invoice' : 'Invoice'}</h1>
          <table>
            <tbody>
              <tr><td>Invoice no.</td><td><strong>{inv.number}</strong></td></tr>
              <tr><td>Issued</td><td>{fmtDay(inv.issue_date, { day: 'numeric', month: 'long', year: 'numeric' })}</td></tr>
              <tr><td>Due</td><td>{fmtDay(inv.due_date, { day: 'numeric', month: 'long', year: 'numeric' })}</td></tr>
            </tbody>
          </table>
          {paid && <div className="invstamp">PAID</div>}
          {inv.status === 'void' && <div className="invstamp void">VOID</div>}
        </div>
      </header>

      <section className="invbill">
        <div className="sub">Bill to</div>
        <strong>{inv.bill_to_name}</strong>
        {inv.bill_to_address && <div>{inv.bill_to_address}</div>}
        {inv.bill_to_phone && <div>{displayPhone(inv.bill_to_phone)}</div>}
        {inv.bill_to_email && <div>{inv.bill_to_email}</div>}
      </section>

      <table className="invlines">
        <thead><tr><th>Description</th><th>Qty</th><th>Unit price{added ? ' (ex GST)' : ''}</th><th>Amount{added ? ' (ex GST)' : ''}</th></tr></thead>
        <tbody>
          {inv.items.map((i) => (
            <tr key={i.id}>
              <td>{i.description}</td>
              <td>{Number(i.quantity)}</td>
              <td>{money(i.unit_cents)}</td>
              <td>{money(Math.round(Number(i.quantity) * i.unit_cents))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="invsum">
        {added && <div><span>Subtotal</span><span>{money(inv.total_cents - inv.gst_cents)}</span></div>}
        {biz.gst && <div><span>{added ? 'GST (10%)' : 'GST included'}</span><span>{money(inv.gst_cents)}</span></div>}
        <div className="invtotal"><span>Total (AUD{biz.gst ? ', inc GST' : ''})</span><span>{money(inv.total_cents)}</span></div>
        <div className="invdue"><span>{paid ? 'Paid' : 'Amount due'}</span><span>{money(paid ? 0 : inv.total_cents)}</span></div>
      </div>

      {!paid && inv.status !== 'void' && biz.hasBank && (
        <section className="invpay">
          <h3>How to pay: bank transfer</h3>
          <table>
            <tbody>
              {biz.bank_account_name && <tr><td>Account name</td><td><strong>{biz.bank_account_name}</strong></td></tr>}
              <tr><td>BSB</td><td><strong>{biz.bank_bsb}</strong></td></tr>
              <tr><td>Account number</td><td><strong>{biz.bank_account_number}</strong></td></tr>
              <tr><td>Reference</td><td><strong>{inv.number}</strong></td></tr>
            </tbody>
          </table>
        </section>
      )}

      {(inv.notes || biz.invoice_notes) && (
        <footer className="invnotes">
          {inv.notes && <p style={{ whiteSpace: 'pre-line' }}>{inv.notes}</p>}
          {biz.invoice_notes && <p className="sub" style={{ whiteSpace: 'pre-line' }}>{biz.invoice_notes}</p>}
        </footer>
      )}
    </article>
  );
}
