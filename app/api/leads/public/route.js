import { NextResponse } from 'next/server';
import { config } from '@/lib/config';
import { one } from '@/lib/db';
import { displayPhone } from '@/lib/format';
import { sendEmail } from '@/lib/messaging';

// Optional: a website quote form can POST name, phone, email, address, message, gclid here.
// If the visitor came from a Google Ads click, the form sends the gclid too.
const cors = {
  'Access-Control-Allow-Origin': process.env.LEAD_FORM_ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function POST(req) {
  // Off by default: your staff enter leads by hand. Set LEAD_FORM_ENABLED=true to accept website forms.
  if (!config.leadFormEnabled) return NextResponse.json({ ok: false, error: 'Not available' }, { status: 404, headers: cors });
  const type = req.headers.get('content-type') || '';
  const d = type.includes('application/json')
    ? await req.json().catch(() => ({}))
    : Object.fromEntries((await req.formData().catch(() => new FormData())).entries());

  if (d.website) return NextResponse.json({ ok: true }, { headers: cors }); // honeypot field: bots fill it
  const clip = (v, n) => String(v || '').trim().slice(0, n);
  const name = clip(d.name, 120), phone = clip(d.phone, 30), email = clip(d.email, 200);
  if (!name || (!phone && !email)) {
    return NextResponse.json({ ok: false, error: 'Please give your name and a phone number or email.' }, { status: 400, headers: cors });
  }
  const gclid = clip(d.gclid, 200) || null;
  const message = clip(d.message, 2000);
  const address = clip(d.address, 300) || null;

  const c = await one(
    `INSERT INTO customers (name, phone, email, address, source, status, gclid, notes)
     VALUES ($1,$2,$3,$4,$5,'new',$6,$7) RETURNING id`,
    [name, phone || null, email || null, address, gclid ? 'google_ads' : 'website', gclid, message || null]
  );

  if (config.business.notifyEmail) {
    await sendEmail({
      customerId: c.id, to: config.business.notifyEmail, kind: 'lead_alert',
      subject: `New lead: ${name}`,
      body: `New ${gclid ? 'Google Ads' : 'website'} lead\n\nName: ${name}\nPhone: ${displayPhone(phone)}\nEmail: ${email}\nAddress: ${address || ''}\n\n${message}\n\nOpen: ${config.appUrl}/leads/${c.id}`,
    });
  }

  if (d.redirect && /^https?:\/\//.test(d.redirect)) return NextResponse.redirect(d.redirect, 303);
  return NextResponse.json({ ok: true }, { headers: cors });
}
