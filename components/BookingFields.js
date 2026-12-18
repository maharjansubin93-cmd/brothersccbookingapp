'use client';
import { useState } from 'react';

// Booking form fields. Picking a service fills in its price and duration.
export default function BookingFields({ services, staff, d = {} }) {
  const [price, setPrice] = useState(d.price ?? '');
  const [duration, setDuration] = useState(d.duration ?? '');
  const onService = (e) => {
    const s = services.find((x) => String(x.id) === e.target.value);
    if (s) { setPrice((s.price_cents / 100).toFixed(2)); setDuration(s.duration_minutes); }
  };
  return (
    <>
      <div className="fields">
        <div className="field"><label>Service</label>
          <select name="service_id" defaultValue={d.service_id || ''} onChange={onService}>
            <option value="">— Choose —</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Staff member</label>
          <select name="staff_id" defaultValue={d.staff_id || ''}>
            <option value="">Unassigned</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Date &amp; time *</label><input type="datetime-local" name="starts_at" defaultValue={d.starts_at || ''} required /></div>
        <div className="field"><label>Duration (minutes)</label><input type="number" name="duration_minutes" min="15" step="15" value={duration} onChange={(e) => setDuration(e.target.value)} /></div>
        <div className="field"><label>Price ($, inc GST)</label><input name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" /></div>
        <div className="field"><label>Address</label><input name="address" defaultValue={d.address || ''} /></div>
      </div>
      <div className="field"><label>Job notes (rooms, stains, access, parking…)</label><textarea name="notes" defaultValue={d.notes || ''} /></div>
    </>
  );
}
