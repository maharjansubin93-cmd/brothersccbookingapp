// Text conversations, one per phone number, for the Messages page.
import { q, one } from './db.js';
import { dayKey, displayPhone, fmtDateTime, fmtDay, fmtTime } from './format.js';

// Same rules as normalisePhone(): 0412 345 678 and +61 412 345 678 are the same number.
const phoneSql = (col) => `(SELECT CASE WHEN d ~ '^0[0-9]{9}$' THEN '61' || substr(d, 2) WHEN d ~ '^4[0-9]{8}$' THEN '61' || d ELSE d END
  FROM regexp_replace(coalesce(${col}, ''), '[^0-9]', '', 'g') AS d)`;
const PEER = phoneSql(`CASE WHEN m.direction = 'in' THEN m.from_addr ELSE m.to_addr END`);

function when(d) {
  const day = dayKey(d);
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 24 * 3600e3));
  const label = day === today ? 'Today' : day === yesterday ? 'Yesterday' : fmtDay(day, { weekday: 'short', day: 'numeric', month: 'short' });
  return { at: new Date(d).getTime(), time: fmtTime(d), day: label, exact: fmtDateTime(d) };
}

// Newest conversation first.
export async function listChats(limit = 200) {
  const rows = await q(
    `WITH s AS (
       SELECT m.id, m.direction, m.body, m.status, m.created_at, (m.direction = 'in' AND NOT m.is_read) AS unread, ${PEER} AS peer
         FROM messages m WHERE m.channel = 'sms'
     ), latest AS (
       SELECT DISTINCT ON (peer) * FROM s WHERE peer <> '' ORDER BY peer, created_at DESC, id DESC
     ), counts AS (SELECT peer, count(*) FILTER (WHERE unread)::int AS n FROM s GROUP BY peer),
     cust AS (
       SELECT DISTINCT ON (p) p, id, name FROM (SELECT id, name, updated_at, ${phoneSql('phone')} AS p FROM customers) x
        WHERE p <> '' ORDER BY p, updated_at DESC
     ), tech AS (SELECT DISTINCT ON (p) p, name FROM (SELECT id, name, ${phoneSql('phone')} AS p FROM technicians) x WHERE p <> '' ORDER BY p, id DESC)
     SELECT l.peer, l.direction, l.body, l.status, l.created_at, counts.n AS unread, cust.id AS customer_id, cust.name AS customer_name, tech.name AS tech_name,
            b.phone IS NOT NULL AS blocked, bu.name AS blocked_by
       FROM latest l JOIN counts USING (peer) LEFT JOIN cust ON cust.p = l.peer LEFT JOIN tech ON tech.p = l.peer
       LEFT JOIN blocked_numbers b ON b.phone = l.peer LEFT JOIN users bu ON bu.id = b.blocked_by
      ORDER BY l.created_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map((r) => ({
    phone: r.peer,
    number: displayPhone(r.peer),
    name: r.customer_name || r.tech_name || displayPhone(r.peer),
    customerId: r.customer_id,
    technician: !r.customer_name && !!r.tech_name,
    unread: r.unread,
    preview: `${r.direction === 'out' ? 'You: ' : ''}${r.body.slice(0, 90)}`,
    failed: r.status === 'failed',
    blocked: r.blocked,
    blockedBy: r.blocked_by,
    waiting: r.direction === 'in' && !r.blocked, // their text is the last one, so it may need an answer
    ...when(r.created_at),
  }));
}

// The latest texts with one number, oldest first.
export async function chatMessages(phone, limit = 200) {
  const rows = await q(
    `SELECT m.id, m.direction, m.kind, m.body, m.status, m.error, m.delivery, m.created_at, u.name AS user_name
       FROM messages m LEFT JOIN users u ON u.id = m.sent_by
      WHERE m.channel = 'sms' AND ${PEER} = $1 ORDER BY m.created_at DESC, m.id DESC LIMIT $2`,
    [phone, limit]
  );
  return rows.reverse().map((m) => ({
    id: m.id, out: m.direction === 'out', body: m.body,
    by: m.direction === 'out' ? m.user_name || 'Automatic' : null,
    delivery: m.delivery,
    error: ['failed', 'skipped'].includes(m.status) ? m.error || 'something went wrong' : null,
    ...when(m.created_at),
  }));
}

export async function markChatRead(phone) {
  await q(`UPDATE messages m SET is_read = true WHERE m.channel = 'sms' AND m.direction = 'in' AND NOT m.is_read AND ${PEER} = $1`, [phone]);
}

export async function customerByPhone(phone) {
  return one(`SELECT id, name, status FROM customers WHERE ${phoneSql('phone')} = $1 ORDER BY updated_at DESC LIMIT 1`, [phone]);
}

// Customers with a mobile, by name or number, for the "New message" box.
export async function findPeople(text) {
  const digits = text.replace(/[^0-9]/g, '').replace(/^(61|0)/, '');
  const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  const rows = await q(
    `SELECT id, name, ${phoneSql('phone')} AS phone FROM customers
      WHERE coalesce(phone, '') <> '' AND (name ILIKE $1 OR ($2 <> '' AND ${phoneSql('phone')} LIKE '%' || $2 || '%'))
      ORDER BY updated_at DESC LIMIT 8`,
    [like, digits.length >= 3 ? digits : '']
  );
  return rows.filter((r) => r.phone).map((r) => ({ name: r.name, phone: r.phone, number: displayPhone(r.phone) }));
}
