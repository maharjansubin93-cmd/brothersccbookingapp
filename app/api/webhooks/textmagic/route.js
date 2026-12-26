import { NextResponse } from 'next/server';
import { config } from '@/lib/config';
import { saveReply } from '@/lib/replies';

// Optional: the app already collects replies by itself (lib/replies.js). This makes them instant.
// TextMagic → Settings → API → Callbacks → "Inbound messages":
//   https://YOUR-APP/api/webhooks/textmagic?secret=YOUR_TEXTMAGIC_WEBHOOK_SECRET
export async function POST(req) {
  const secret = config.textmagic.webhookSecret;
  if (!secret || req.nextUrl.searchParams.get('secret') !== secret) {
    console.warn('[sms] TextMagic callback refused:', secret ? 'the secret in the address is wrong' : 'TEXTMAGIC_WEBHOOK_SECRET is not set');
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  let data = {};
  const type = req.headers.get('content-type') || '';
  if (type.includes('application/json')) data = await req.json().catch(() => ({}));
  else data = Object.fromEntries((await req.formData().catch(() => new FormData())).entries());

  const saved = await saveReply({
    id: data.id || data.messageId, sender: data.sender || data.from, receiver: data.receiver,
    text: data.text || data.message, time: data.messageTime,
  });
  return NextResponse.json({ ok: true, saved });
}

// TextMagic opens the address when you save it, to check that it exists. Says nothing about the secret.
export async function GET() {
  return NextResponse.json({ ok: true });
}
