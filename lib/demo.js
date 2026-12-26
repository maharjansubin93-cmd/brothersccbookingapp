// Sample leads and bookings for trying the app out (Settings → General → Sample data).
// Phone numbers are ACMA's reserved "fictional use" mobiles and emails use example.com,
// so they can never reach a real person. Sample customers are also never sent SMS/email.
import { addGst } from './gst.js';
import { q, one } from './db.js';
import { config } from './config.js';
import { saveBooking, ClashError } from './bookings.js';
import { logActivity } from './activity.js';

const LEADS = [
  ['Jack Thompson', '0491 570 156', 'Parramatta NSW 2150', 'facebook', 'quoted', 'carpet', 'House', '3 bedrooms + hallway, pet stains in main bedroom', 'Street parking, friendly dog'],
  ['Olivia Nguyen', '0491 570 157', 'Bondi NSW 2026', 'google_ads', 'new', 'carpet', 'Unit / apartment', '2 bedroom unit, light traffic marks', 'Level 3, lift access, visitor parking bay 4'],
  ['Noah Kelly', '0491 570 158', 'Chatswood NSW 2067', 'google', 'contacted', 'pest', 'House', 'Cockroaches in kitchen and bathroom', 'Gate code 1234'],
  ['Charlotte Wilson', '0491 570 159', 'Penrith NSW 2750', 'instagram', 'booked', 'lease', 'Rental / end of lease', 'End of lease, 3 bedrooms, receipt needed for agent', 'Keys in lockbox, code 0420'],
  ['Lachlan Murphy', '0491 570 110', 'Cronulla NSW 2230', 'referral', 'booked', 'upholstery', 'House', '3-seater fabric lounge + 2 armchairs', 'Park in driveway'],
  ['Mia Patel', '0491 570 313', 'Castle Hill NSW 2154', 'google_ads', 'quoted', 'termite', 'House', 'Annual termite inspection, 2-storey brick', 'Side gate unlocked'],
  ['Cooper Walsh', '0491 570 737', 'Manly NSW 2095', 'tiktok', 'booked', 'carpet', 'Townhouse', '4 bedrooms + stairs, red wine stain in lounge', 'Visitor parking at the front'],
  ['Isla Robinson', '0491 571 266', 'Liverpool NSW 2170', 'facebook', 'new', 'pest', 'House', 'Ants in backyard and kitchen, spiders under eaves', 'Two cats, will be kept inside'],
  ['Hamish Campbell', '0491 571 491', 'Newtown NSW 2042', 'repeat', 'booked', 'carpet', 'Unit / apartment', 'Repeat customer, 1 bedroom + lounge', 'Buzz unit 7'],
  ['Matilda Chen', '0491 571 804', 'Hornsby NSW 2077', 'website', 'booked', 'tile', 'House', 'Kitchen and 2 bathrooms tile & grout', 'Dog in backyard'],
];

const SERVICE_MATCH = {
  carpet: '(carpet)', lease: '(lease)', upholstery: '(upholster)', pest: '(pest|cockroach)', termite: '(termite)', tile: '(tile|grout)',
};

function nextWeekdays(count) {
  // Local (business timezone) dates for the next weekdays, starting tomorrow.
  const out = [];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let i = 1; out.length < count && i < 30; i++) {
    const d = new Date(Date.now() + i * 864e5);
    const wd = new Intl.DateTimeFormat('en-AU', { timeZone: config.timezone, weekday: 'short' }).format(d);
    const day = fmt.format(d);
    // Skip Sundays and the big public holidays.
    if (wd !== 'Sun' && !['-12-25', '-12-26', '-01-01', '-01-26', '-04-25'].some((h) => day.endsWith(h))) out.push(day);
  }
  return out;
}

export async function demoCount() {
  const r = await one(`SELECT count(*)::int AS leads,
      (SELECT count(*)::int FROM bookings b JOIN customers c ON c.id = b.customer_id WHERE c.is_demo) AS bookings
    FROM customers WHERE is_demo`);
  return r;
}

export async function addDemoData(userId) {
  const services = await q(`SELECT id, name, price_cents, duration_minutes FROM services WHERE is_active ORDER BY id`);
  const techs = await q(`SELECT id FROM technicians WHERE is_active ORDER BY id`);
  const pick = (kind) => services.find((s) => new RegExp(SERVICE_MATCH[kind], 'i').test(s.name)) || services[0] || null;

  const created = [];
  for (const [i, [name, phone, suburb, source, status, kind, property, job, access]] of LEADS.entries()) {
    const svc = pick(kind);
    const [first, last] = name.toLowerCase().split(' ');
    const quote = addGst(svc ? svc.price_cents + (i % 3) * 2000 : 20000 + i * 1000);
    const c = await one(
      `INSERT INTO customers (name, phone, email, address, source, status, service_id, quote_cents, quote_minutes,
                              property_type, job_details, access_notes, preferred_time, assigned_to, is_demo, created_at, updated_at,
                              quote_sent_at, quote_sent_via)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, TRUE, now() - make_interval(hours => $15), now() - make_interval(hours => $15),
               CASE WHEN $6 IN ('quoted','booked') THEN now() - make_interval(hours => $15 - 1) END,
               CASE WHEN $6 IN ('quoted','booked') THEN 'sms' END)
       RETURNING id`,
      [name, phone, `${first}.${last}@example.com`, `${10 + i * 7} Sample St, ${suburb}`, source, status === 'booked' ? 'quoted' : status,
       svc?.id || null, quote, svc?.duration_minutes || 120, property, job, access,
       ['Weekday mornings', 'Any time', 'Afternoons', 'Saturdays', 'Weekdays after 10am'][i % 5], userId, 48 + i * 9]
    );
    created.push({ id: c.id, status, svc, quote, job, access, address: `${10 + i * 7} Sample St, ${suburb}` });
    await logActivity({ customerId: c.id, userId, action: 'Lead created', details: 'Sample data' });
  }

  // Book the 5 "booked" leads over the coming days, spread across the technicians.
  const days = nextWeekdays(5);
  const times = ['09:00', '11:30', '14:00'];
  let made = 0;
  for (const [i, c] of created.filter((x) => x.status === 'booked').entries()) {
    const techId = techs.length ? techs[i % techs.length].id : null;
    let booked = null;
    for (let t = 0; t < times.length && !booked; t++) {
      try {
        booked = await saveBooking({
          customer_id: c.id, service_id: c.svc?.id || null, technician_id: techId,
          starts_local: `${days[i % days.length]}T${times[(i + t) % times.length]}`, duration: c.svc?.duration_minutes || 120,
          address: c.address, price: c.quote, notes: [c.job, c.access && `Access: ${c.access}`].filter(Boolean).join('\n'), created_by: userId,
        });
      } catch (e) {
        if (!(e instanceof ClashError)) throw e; // that time's taken for this technician: try the next one
      }
    }
    if (booked) {
      made++;
      await q(`UPDATE customers SET status = 'booked' WHERE id = $1`, [c.id]);
      await logActivity({ customerId: c.id, bookingId: booked.id, userId, action: 'Job booked', details: 'Sample data' });
    }
  }
  return { leads: created.length, bookings: made };
}

export async function removeDemoData() {
  const r = await q(`DELETE FROM customers WHERE is_demo RETURNING id`);
  return r.length;
}

// True for sample customers (used to stop any SMS/email going to them).
export async function isDemoCustomer(customerId) {
  if (!customerId) return false;
  return !!(await one(`SELECT 1 FROM customers WHERE id = $1 AND is_demo`, [customerId]));
}
