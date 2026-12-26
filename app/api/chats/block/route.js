import { NextResponse } from 'next/server';
import { logActivity } from '@/lib/activity';
import { getUser } from '@/lib/auth';
import { setBlocked } from '@/lib/blocks';
import { chatMessages, customerByPhone, listChats } from '@/lib/chats';
import { displayPhone, normalisePhone } from '@/lib/format';

// Blocks or unblocks one number, here and in TextMagic: { phone, blocked }.
export async function POST(req) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const data = await req.json().catch(() => ({}));
  const phone = normalisePhone(data?.phone);
  if (!/^[1-9][0-9]{8,14}$/.test(phone) || typeof data.blocked !== 'boolean') return NextResponse.json({ error: 'That doesn’t look like a phone number.' }, { status: 400 });

  let error = null;
  try {
    await setBlocked(phone, data.blocked, user.id);
    const customer = await customerByPhone(phone);
    if (customer) await logActivity({ customerId: customer.id, userId: user.id, action: data.blocked ? 'Number blocked' : 'Number unblocked', details: displayPhone(phone) });
  } catch (e) {
    console.error('[sms] could not change a block:', e.message);
    error = e.message;
  }
  const [chats, messages] = await Promise.all([listChats(), chatMessages(phone)]);
  return NextResponse.json({ ok: !error, error, now: Date.now(), chats, messages });
}
