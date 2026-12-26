import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { syncBlocked } from '@/lib/blocks';
import { q } from '@/lib/db';
import { chatMessages, customerByPhone, findPeople, listChats, markChatRead } from '@/lib/chats';
import { normalisePhone } from '@/lib/format';
import { sendSms } from '@/lib/messaging';
import { checkDeliveries, pullReplies } from '@/lib/replies';

export const dynamic = 'force-dynamic';

const signedOut = () => NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

// GET ?with=61412345678 → all conversations, plus that one's texts (which counts as reading them).
// GET ?find=sam → customers to start a conversation with.
export async function GET(req) {
  const p = req.nextUrl.searchParams;
  const user = await getUser();
  if (!user) return signedOut();
  const find = (p.get('find') || '').trim();
  if (find) return NextResponse.json({ people: await findPeople(find.slice(0, 80)) });

  // A slow TextMagic never holds the page up.
  let timer;
  await Promise.race([pullReplies(), new Promise((r) => { timer = setTimeout(r, 2500); })]);
  clearTimeout(timer);
  checkDeliveries(); // these two run in the background and show on the next look
  syncBlocked();

  const phone = normalisePhone(p.get('with'));
  if (phone) await markChatRead(phone);
  const [chats, messages] = await Promise.all([listChats(), phone ? chatMessages(phone) : null]);
  return NextResponse.json({ now: Date.now(), chats, messages });
}

// Sends one text: { to, body }.
export async function POST(req) {
  const user = await getUser();
  if (!user) return signedOut();
  const data = await req.json().catch(() => ({}));
  const phone = normalisePhone(data?.to);
  const body = String(data?.body || '').trim();
  if (!/^[1-9][0-9]{8,14}$/.test(phone)) return NextResponse.json({ error: 'That doesn’t look like a phone number.' }, { status: 400 });
  if (!body) return NextResponse.json({ error: 'Write a message first.' }, { status: 400 });
  if (body.length > 900) return NextResponse.json({ error: 'That message is too long. Keep it under 900 characters.' }, { status: 400 });

  const customer = await customerByPhone(phone);
  const r = await sendSms({ customerId: customer?.id, to: phone, body, userId: user.id });
  if (r.ok && customer?.status === 'new') await q(`UPDATE customers SET status = 'contacted', updated_at = now() WHERE id = $1`, [customer.id]);
  const [chats, messages] = await Promise.all([listChats(), chatMessages(phone)]);
  return NextResponse.json({ ok: r.ok, error: r.ok ? null : r.error, now: Date.now(), chats, messages });
}
