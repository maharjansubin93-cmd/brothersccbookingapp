// Small shared server-renderable bits.
import { LEAD_STATUSES, LEAD_SOURCES, sourceLabel as _sourceLabel } from '@/lib/format';

export function Flash({ sp }) {
  if (sp?.ok) return <div className="flash">{sp.ok}</div>;
  if (sp?.err) return <div className="flash err">{sp.err}</div>;
  return null;
}

const STATUS_COLOR = { new: 'blue', contacted: 'amber', quoted: 'amber', booked: 'teal', completed: 'green', lost: 'red' };
export function LeadStatus({ s }) {
  const label = LEAD_STATUSES.find((x) => x.key === s)?.label || s;
  return <span className={`badge ${STATUS_COLOR[s] || ''}`}>{label}</span>;
}

export function PayBadge({ b }) {
  if (b.payment_status === 'paid') {
    const how = { card: 'card', bank_transfer: 'bank transfer', cash: 'cash' }[b.payment_method] || '';
    return <span className="badge green">Paid{how ? ` · ${how}` : ''}</span>;
  }
  return <span className="badge amber">Unpaid</span>;
}

export function BookingStatus({ s }) {
  const c = { scheduled: 'blue', completed: 'green', cancelled: 'red' }[s];
  return <span className={`badge ${c}`}>{s[0].toUpperCase() + s.slice(1)}</span>;
}

export const sourceLabel = _sourceLabel;

// Required "where did this lead come from?" dropdown, used on every lead/booking form.
export function SourceSelect({ name = 'source', value = '', required = true }) {
  return (
    <select name={name} defaultValue={value} required={required}>
      <option value="" disabled>— Where did they find us? —</option>
      {LEAD_SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
    </select>
  );
}

const INVOICE_BADGE = { draft: ['Draft', ''], sent: ['Sent', 'blue'], paid: ['Paid', 'green'], void: ['Void', 'red'] };
export function InvoiceBadge({ inv }) {
  const overdue = inv.status === 'sent' && inv.due_date && inv.due_date < new Date().toISOString().slice(0, 10);
  if (overdue) return <span className="badge red">Overdue</span>;
  const [label, color] = INVOICE_BADGE[inv.status] || [inv.status, ''];
  return <span className={`badge ${color}`}>{label}</span>;
}
