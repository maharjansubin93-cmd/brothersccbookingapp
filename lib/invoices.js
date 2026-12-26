// Invoices: numbering, line items, GST and paid status.
// Line prices are before GST, which is added underneath when you're registered for GST.
// Invoices made before that change (lines_ex_gst = false) keep lines that include GST.
import crypto from 'node:crypto';
import { q, one, pool } from './db.js';
import { ensureMigrated } from './ready.js';
import { getBusiness } from './business.js';
import { addGst, gstOn, removeGst } from './gst.js';
import { fmtDate } from './format.js';
import { logActivity } from './activity.js';
import { markPaid } from './payments.js';

export const INVOICE_STATUSES = [
  { key: 'draft', label: 'Draft', color: '' },
  { key: 'sent', label: 'Sent', color: 'blue' },
  { key: 'paid', label: 'Paid', color: 'green' },
  { key: 'void', label: 'Void', color: 'red' },
];

export function totals(items, gst, linesExGst) {
  const sum = items.reduce((t, i) => t + Math.round(Number(i.quantity || 0) * Number(i.unit_cents || 0)), 0);
  if (!gst) return { total: sum, gst: 0 };
  return linesExGst ? { total: addGst(sum), gst: gstOn(sum) } : { total: sum, gst: sum - removeGst(sum) };
}

async function nextNumber(db) {
  const r = await db.query(`SELECT nextval('invoice_number_seq') AS n`);
  return `INV-${r.rows[0].n}`;
}

// New invoice for a customer, optionally filled in from one of their bookings.
export async function createInvoice({ customerId, bookingId = null, userId }) {
  await ensureMigrated();
  const biz = await getBusiness();
  const c = await one(`SELECT * FROM customers WHERE id = $1`, [customerId]);
  if (!c) throw new Error('Customer not found');
  const b = bookingId ? await one(
    `SELECT b.*, s.name AS service_name FROM bookings b LEFT JOIN services s ON s.id = b.service_id
      WHERE b.id = $1 AND b.customer_id = $2`, [bookingId, customerId]) : null;

  const items = b
    ? [{ description: `${b.service_name || 'Service'} – ${fmtDate(b.starts_at)}${b.address ? `, ${b.address}` : ''}`, quantity: 1, unit_cents: removeGst(b.price_cents, biz.gst) }]
    : c.quote_cents
      ? [{ description: c.job_details ? `Quoted job: ${c.job_details}` : 'Quoted job', quantity: 1, unit_cents: removeGst(c.quote_cents, biz.gst) }]
      : [{ description: '', quantity: 1, unit_cents: 0 }];
  // The total is exactly the job's price, with no rounding from working back to before GST.
  const total = (b ? b.price_cents : c.quote_cents) || 0;
  const t = { total, gst: total - items[0].unit_cents };
  const days = Math.max(0, parseInt(biz.invoice_terms_days, 10) || 7);

  const db = await pool().connect();
  try {
    await db.query('BEGIN');
    const number = await nextNumber(db);
    const inv = (await db.query(
      `INSERT INTO invoices (number, customer_id, booking_id, issue_date, due_date, bill_to_name, bill_to_address,
                             bill_to_email, bill_to_phone, total_cents, gst_cents, token, created_by, lines_ex_gst)
       VALUES ($1,$2,$3, CURRENT_DATE, CURRENT_DATE + $4::int, $5,$6,$7,$8,$9,$10,$11,$12, TRUE) RETURNING id, number`,
      [number, customerId, b?.id || null, days, c.name, c.address, c.email, c.phone, t.total, t.gst,
       crypto.randomBytes(18).toString('base64url'), userId]
    )).rows[0];
    for (const [i, it] of items.entries()) {
      await db.query(`INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_cents) VALUES ($1,$2,$3,$4,$5)`,
        [inv.id, i, it.description, it.quantity, it.unit_cents]);
    }
    await db.query('COMMIT');
    await logActivity({ customerId, bookingId: b?.id, invoiceId: inv.id, userId, action: 'Invoice created', details: `${inv.number}` });
    return inv;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}

export async function loadInvoice(where, value) {
  const inv = await one(
    `SELECT i.*, u.name AS created_by_name, c.name AS customer_name
       FROM invoices i JOIN customers c ON c.id = i.customer_id LEFT JOIN users u ON u.id = i.created_by
      WHERE i.${where === 'token' ? 'token' : 'id'} = $1`, [value]);
  if (!inv) return null;
  inv.items = await q(`SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY position, id`, [inv.id]);
  return inv;
}

// Replaces the details and line items of a draft/sent invoice and recalculates the totals.
export async function saveInvoice(inv, data, items) {
  const id = inv.id;
  const biz = await getBusiness();
  const clean = items.filter((i) => i.description.trim() || i.unit_cents);
  let t = totals(clean, biz.gst, inv.lines_ex_gst);
  // Same lines as before? Keep the amounts exactly as they were.
  const before = await q(`SELECT quantity, unit_cents FROM invoice_items WHERE invoice_id = $1 ORDER BY position, id`, [id]);
  const key = (list) => JSON.stringify(list.map((i) => [Number(i.quantity), i.unit_cents]));
  if (key(before) === key(clean)) t = { total: inv.total_cents, gst: inv.gst_cents };
  const db = await pool().connect();
  try {
    await db.query('BEGIN');
    await db.query(
      `UPDATE invoices SET bill_to_name=$2, bill_to_address=$3, bill_to_email=$4, bill_to_phone=$5, issue_date=$6, due_date=$7,
              notes=$8, total_cents=$9, gst_cents=$10, updated_at=now()
        WHERE id=$1 AND status IN ('draft','sent')`,
      [id, data.bill_to_name, data.bill_to_address, data.bill_to_email, data.bill_to_phone, data.issue_date, data.due_date,
       data.notes, t.total, t.gst]
    );
    await db.query(`DELETE FROM invoice_items WHERE invoice_id = $1`, [id]);
    for (const [i, it] of clean.entries()) {
      await db.query(`INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_cents) VALUES ($1,$2,$3,$4,$5)`,
        [id, i, it.description.trim(), it.quantity, it.unit_cents]);
    }
    await db.query('COMMIT');
    return t;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}

// Marks paid once (safe to repeat). If the invoice is for a booking, the booking is marked paid too.
export async function markInvoicePaid(id, method, userId = null) {
  const inv = await one(
    `UPDATE invoices SET status='paid', paid_at=now(), paid_method=$2, updated_at=now()
      WHERE id=$1 AND status IN ('draft','sent') RETURNING id, number, customer_id, booking_id`, [id, method]);
  if (!inv) return false;
  if (inv.booking_id) await markPaid(inv.booking_id, method, { notify: false });
  await logActivity({ customerId: inv.customer_id, bookingId: inv.booking_id, invoiceId: inv.id, userId,
    action: 'Invoice paid', details: `${inv.number} · ${String(method).replace('_', ' ')}` });
  return true;
}
