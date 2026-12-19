// Creates or updates a booking safely: while saving, the technician's calendar is locked
// so two staff can never book the same technician into overlapping jobs.
import crypto from 'node:crypto';
import { config } from './config.js';
import { pool } from './db.js';
import { ensureMigrated } from './ready.js';
import { findClash } from './availability.js';
import { fmtDateTime } from './format.js';

export class ClashError extends Error {}

// f: { id?, customer_id, service_id, technician_id, starts_local ('YYYY-MM-DDTHH:MM'), duration, address, price, notes, created_by }
export async function saveBooking(f) {
  await ensureMigrated();
  const db = await pool().connect();
  try {
    await db.query('BEGIN');
    if (f.technician_id) {
      // Only one booking change per technician at a time (released at COMMIT/ROLLBACK).
      await db.query('SELECT pg_advisory_xact_lock(4242, $1)', [f.technician_id]);
      const clash = await findClash(db, {
        technicianId: f.technician_id, startsLocal: f.starts_local, duration: f.duration, excludeId: f.id || 0,
      });
      if (clash) {
        throw new ClashError(
          `That technician already has a job then: ${clash.customer_name}, ${fmtDateTime(clash.starts_at)} ` +
          `(${clash.duration_minutes} min). Pick another time or technician.`
        );
      }
    }

    let row;
    if (f.id) {
      const before = await db.query(`SELECT starts_at FROM bookings WHERE id = $1`, [f.id]);
      row = (await db.query(
        `UPDATE bookings SET service_id=$2, technician_id=$3, starts_at=($4::timestamp AT TIME ZONE $5),
                duration_minutes=$6, address=$7, price_cents=$8, notes=$9
          WHERE id=$1 RETURNING id, starts_at`,
        [f.id, f.service_id, f.technician_id, f.starts_local, config.timezone, f.duration, f.address, f.price, f.notes]
      )).rows[0];
      // Moved to a new time → reminders should go out again.
      if (before.rows[0] && new Date(before.rows[0].starts_at).getTime() !== new Date(row.starts_at).getTime()) {
        await db.query(`UPDATE bookings SET reminder_24h_sent_at = NULL, reminder_2h_sent_at = NULL WHERE id = $1`, [f.id]);
      }
    } else {
      row = (await db.query(
        `INSERT INTO bookings (customer_id, service_id, technician_id, starts_at, duration_minutes, address, price_cents,
                               notes, pay_token, created_by)
         VALUES ($1,$2,$3, ($4::timestamp AT TIME ZONE $5), $6,$7,$8,$9,$10,$11) RETURNING id, starts_at`,
        [f.customer_id, f.service_id, f.technician_id, f.starts_local, config.timezone, f.duration, f.address, f.price,
         f.notes, crypto.randomBytes(18).toString('base64url'), f.created_by]
      )).rows[0];
    }
    await db.query('COMMIT');
    return row;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
