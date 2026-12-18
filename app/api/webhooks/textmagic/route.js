import { NextResponse } from 'next/server';
import { config } from '@/lib/config';
import { one } from '@/lib/db';
import { normalisePhone, displayPhone } from '@/lib/format';
import { logInbound } from '@/lib/messaging';

// TextMagic → Settings → API → Callbacks → "Inbound messages":
//   https://YOUR-APP/api/webhooks/textmagic?secret=YOUR_TEXTMAGIC_WEBHOOK_SECRET
// Customer replies show in Messages; texts from unknown numbers become new leads.
export async function POST(req) {
  const secret = config.textmagic.webhookSecret;
  if (!secret || req.nextUrl.searchParams.get('secret') !== secret) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  let data = {};
  const type = req.headers.get('content-type') || '';
  if (type.includes('application/json')) data = await req.json().catch(() => ({}));
  else data = Object.fromEntries((await req.formData().catch(() => new FormData())).entries());

  const sender = normalisePhone(data.sender || data.from || '');
  const text = String(data.text || data.message || '').trim();
  if (!sender || !text) return NextResponse.json({ ok: true, ignored: true });

  const providerId = String(data.id || data.messageId || '');
  if (providerId) {
    const dup = await one(`SELECT id FROM messages WHERE provider_id = $1 AND direction = 'in'`, [providerId]);
    if (dup) return NextResponse.json({ ok: true, duplicate: true });
  }

  let customer = await one(
    `SELECT id FROM customers WHERE regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ($1, $2)
      ORDER BY updated_at DESC LIMIT 1`,
    [sender, sender.startsWith('61') ? '0' + sender.slice(2) : sender]
  );
  if (!customer) {
    customer = await one(
      `INSERT INTO customers (name, phone, source, status, notes) VALUES ($1, $2, 'sms', 'new', $3) RETURNING id`,
      [`SMS lead ${displayPhone(sender)}`, sender, `First message: ${text.slice(0, 500)}`]
    );
  }
  await one(`UPDATE customers SET updated_at = now() WHERE id = $1`, [customer.id]);
  await logInbound({ customerId: customer.id, from: sender, to: normalisePhone(data.receiver || ''), body: text, providerId });
  return NextResponse.json({ ok: true });
}
