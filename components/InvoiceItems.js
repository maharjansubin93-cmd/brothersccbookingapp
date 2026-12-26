'use client';
import { useState } from 'react';
import { addGst, gstOn, removeGst } from '@/lib/gst';

const aud = (c) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format((c || 0) / 100);
const toCents = (v) => Math.round((parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0) * 100);

// Editable invoice lines with live totals. Prices are before GST, except on older invoices (exGst false).
export default function InvoiceItems({ initial, gst, exGst, saved, readOnly }) {
  const [rows, setRows] = useState(
    (initial.length ? initial : [{ description: '', quantity: 1, unit_cents: 0 }])
      .map((r, i) => ({ key: i, description: r.description, quantity: String(Number(r.quantity)), price: (r.unit_cents / 100).toFixed(2) }))
  );
  const set = (key, k, v) => setRows(rows.map((r) => (r.key === key ? { ...r, [k]: v } : r)));
  const add = () => setRows([...rows, { key: Date.now(), description: '', quantity: '1', price: '' }]);
  const remove = (key) => setRows(rows.length > 1 ? rows.filter((r) => r.key !== key) : rows);

  const lineTotal = (r) => Math.round((parseFloat(r.quantity) || 0) * toCents(r.price));
  const sum = rows.reduce((t, r) => t + lineTotal(r), 0);
  const added = gst && exGst;
  // Until a line changes, show the saved amounts.
  const [first] = useState(() => JSON.stringify(rows.map((r) => [r.quantity, r.price])));
  const same = initial.length > 0 && first === JSON.stringify(rows.map((r) => [r.quantity, r.price]));
  const total = same ? saved.total : added ? addGst(sum) : sum;
  const gstPart = same ? saved.gst : added ? gstOn(sum) : sum - removeGst(sum);

  return (
    <div>
      <table className="invtable">
        <thead><tr><th>Description</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 130 }}>Unit price{added ? ' + GST' : ''}</th><th style={{ width: 120, textAlign: 'right' }}>Amount</th>{!readOnly && <th style={{ width: 40 }} />}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td><input name="item_desc" value={r.description} onChange={(e) => set(r.key, 'description', e.target.value)} placeholder="e.g. Carpet steam clean - 3 bedrooms" readOnly={readOnly} /></td>
              <td><input name="item_qty" inputMode="decimal" value={r.quantity} onChange={(e) => set(r.key, 'quantity', e.target.value)} readOnly={readOnly} /></td>
              <td><input name="item_price" inputMode="decimal" value={r.price} onChange={(e) => set(r.key, 'price', e.target.value)} placeholder="0.00" readOnly={readOnly} /></td>
              <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', verticalAlign: 'middle' }}>{aud(lineTotal(r))}</td>
              {!readOnly && <td style={{ verticalAlign: 'middle' }}><button type="button" className="btn grey sm" onClick={() => remove(r.key)} aria-label="Remove line">✕</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!readOnly && <button type="button" className="btn ghost sm" onClick={add} style={{ marginTop: 8 }}>+ Add line</button>}
      <div className="invtotals">
        {added && <div className="sub"><span>Subtotal</span><span>{aud(sum)}</span></div>}
        {added && <div className="sub"><span>GST (10%)</span><span>{aud(gstPart)}</span></div>}
        <div><span>Total{gst ? ' (inc GST)' : ''}</span><strong>{aud(total)}</strong></div>
        {gst && !added && <div className="sub"><span>Includes GST of</span><span>{aud(gstPart)}</span></div>}
      </div>
    </div>
  );
}
