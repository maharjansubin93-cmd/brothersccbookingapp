'use client';
import { addGst, gstOn } from '@/lib/gst';

const aud = (c) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(c / 100);
const cents = (v) => Math.round((parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0) * 100);

// A price typed before GST, showing what the customer will pay.
export default function PriceField({ name, label, value, onChange, gst }) {
  const ex = cents(value);
  return (
    <div className="field"><label htmlFor={name}>{label} ($){gst ? ', plus GST' : ''}</label>
      <input id={name} name={name} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" />
      {gst && ex > 0 && <div className="sub pricetotal">+ {aud(gstOn(ex))} GST = <strong>{aud(addGst(ex))}</strong> customer pays</div>}
    </div>
  );
}
