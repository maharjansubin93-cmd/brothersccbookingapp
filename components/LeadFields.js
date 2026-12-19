'use client';
import { useState } from 'react';

// Everything about a lead and its quote, apart from the date, time and technician
// (those are picked when the customer is ready to book).
export default function LeadFields({ c = {}, services, staff, sources, propertyTypes, statuses, showStatus = false }) {
  const [serviceId, setServiceId] = useState(String(c.service_id || ''));
  const [price, setPrice] = useState(c.quote_cents != null ? (c.quote_cents / 100).toFixed(2) : '');
  const [minutes, setMinutes] = useState(c.quote_minutes ? String(c.quote_minutes) : '');

  const onService = (e) => {
    setServiceId(e.target.value);
    const s = services.find((x) => String(x.id) === e.target.value);
    if (s) {
      if (!price) setPrice((s.price_cents / 100).toFixed(2));
      if (!minutes) setMinutes(String(s.duration_minutes));
    }
  };

  return (
    <>
      <h3>Contact</h3>
      <div className="fields">
        <div className="field"><label>Name *</label><input name="name" defaultValue={c.name || ''} required /></div>
        <div className="field"><label>Mobile</label><input name="phone" defaultValue={c.phone || ''} placeholder="04xx xxx xxx" inputMode="tel" /></div>
        <div className="field"><label>Email</label><input name="email" type="email" defaultValue={c.email || ''} /></div>
        <div className="field"><label>Address (street, suburb, postcode)</label><input name="address" defaultValue={c.address || ''} /></div>
      </div>

      <h3 style={{ marginTop: 6 }}>Job &amp; quote</h3>
      <div className="fields">
        <div className="field"><label>Service</label>
          <select name="service_id" value={serviceId} onChange={onService}>
            <option value="">— Choose —</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Property type</label>
          <select name="property_type" defaultValue={c.property_type || ''}>
            <option value="">— Choose —</option>
            {propertyTypes.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="field"><label>Quoted price ($, inc GST)</label>
          <input name="quote_price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
        </div>
        <div className="field"><label>Estimated time (minutes)</label>
          <input name="quote_minutes" type="number" min="15" step="15" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="120" />
        </div>
      </div>
      <div className="field"><label>Job details (rooms, areas, pests, stains, size…)</label>
        <textarea name="job_details" defaultValue={c.job_details || ''} placeholder="e.g. 3 bedrooms + hallway, red wine stain in lounge / cockroaches in kitchen, 2-storey house" />
      </div>
      <div className="fields">
        <div className="field"><label>Access &amp; on-site notes</label>
          <input name="access_notes" defaultValue={c.access_notes || ''} placeholder="Parking, pets, keys, gate code, stairs…" />
        </div>
        <div className="field"><label>Preferred days / times</label>
          <input name="preferred_time" defaultValue={c.preferred_time || ''} placeholder="e.g. Weekday mornings, not Fridays" />
        </div>
      </div>

      <h3 style={{ marginTop: 6 }}>Lead</h3>
      <div className="fields">
        <div className="field"><label>Where did they find us? *</label>
          <select name="source" defaultValue={c.source || ''} required>
            <option value="" disabled>— Choose —</option>
            {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <div className="field"><label>Campaign / ad (optional)</label><input name="campaign" defaultValue={c.campaign || ''} placeholder="e.g. Pest control - Spring" /></div>
        {showStatus && (
          <div className="field"><label>Stage</label>
            <select name="status" defaultValue={c.status}>{statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          </div>
        )}
        <div className="field"><label>Assigned to (staff)</label>
          <select name="assigned_to" defaultValue={c.assigned_to || ''}>
            <option value="">Nobody</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        {showStatus && (
          <div className="field"><label>Google click ID (optional)</label><input name="gclid" defaultValue={c.gclid || ''} placeholder="gclid, if you have it" /></div>
        )}
      </div>
      <div className="field"><label>Other notes</label><textarea name="notes" defaultValue={c.notes || ''} style={{ minHeight: 60 }} /></div>
    </>
  );
}
