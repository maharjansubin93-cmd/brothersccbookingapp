import Link from 'next/link';
import { q, one } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { displayPhone, dayKey } from '@/lib/format';
import { technicianOptions } from '@/lib/availability';
import { getSetting } from '@/lib/settings';
import { Flash, SourceSelect } from '@/components/ui';
import BookingFields from '@/components/BookingFields';
import { createBooking } from '../../actions';

export default async function NewBooking({ searchParams }) {
  const sp = await searchParams;
  await requireUser();
  const customer = sp.customer ? await one(`SELECT * FROM customers WHERE id = $1`, [parseInt(sp.customer, 10) || 0]) : null;
  const [services, technicians, notifyDefault, recent] = await Promise.all([
    q(`SELECT * FROM services WHERE is_active ORDER BY name`),
    technicianOptions().then((t) => t.filter((x) => x.is_active)),
    getSetting('notify_technician'),
    customer ? [] : q(`SELECT id, name, phone FROM customers WHERE status <> 'lost' ORDER BY updated_at DESC LIMIT 300`),
  ]);

  return (
    <>
      <div className="pagehead">
        <div><div className="sub"><Link href="/bookings">← Bookings</Link></div><h1>New booking</h1></div>
      </div>
      <Flash sp={sp} />
      <form action={createBooking} className="card" style={{ maxWidth: 980 }}>
        <h2>Customer</h2>
        {customer ? (
          <>
            <input type="hidden" name="customer_id" value={customer.id} />
            <p><strong>{customer.name}</strong> · {displayPhone(customer.phone)} {customer.email ? `· ${customer.email}` : ''}</p>
          </>
        ) : (
          <>
            <div className="field"><label>Existing customer</label>
              <select name="customer_id" defaultValue="">
                <option value="">— New customer (fill in below) —</option>
                {recent.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${displayPhone(c.phone)}` : ''}</option>)}
              </select>
            </div>
            <div className="fields">
              <div className="field"><label>New customer name</label><input name="new_name" /></div>
              <div className="field"><label>Mobile</label><input name="new_phone" placeholder="04xx xxx xxx" /></div>
              <div className="field"><label>Email</label><input name="new_email" type="email" /></div>
              <div className="field"><label>Where did they find us? (new customers)</label>
                <SourceSelect name="new_source" required={false} />
              </div>
            </div>
          </>
        )}

        <h2 style={{ marginTop: 10 }}>Job</h2>
        <BookingFields services={services} technicians={technicians} today={dayKey(new Date())} d={{
          service_id: sp.service_id, technician_id: sp.technician_id, date: sp.date, time: sp.time,
          duration: sp.duration_minutes, price: sp.price, address: sp.address || customer?.address,
        }} />

        <div className="row" style={{ marginBottom: 14 }}>
          <label className="check"><input type="checkbox" name="confirm_sms" defaultChecked /> Send confirmation SMS</label>
          <label className="check"><input type="checkbox" name="confirm_email" defaultChecked /> Send confirmation email</label>
          <label className="check"><input type="checkbox" name="notify_technician" defaultChecked={notifyDefault !== 'false'} /> Text the job to the technician</label>
        </div>
        <p className="sub">Reminders go out automatically 24 hours and 2 hours before the job.</p>
        <button className="btn">Create booking</button>
      </form>
    </>
  );
}
