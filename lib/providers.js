// Thin wrappers around TextMagic (SMS) and Resend (email).
import { config } from './config.js';
import { normalisePhone } from './format.js';

export async function textmagicSend(to, text, from = config.textmagic.from) {
  const { username, apiKey } = config.textmagic;
  if (!username || !apiKey) throw new Error('SMS is not set up (TEXTMAGIC_USERNAME / TEXTMAGIC_API_KEY)');
  const phone = normalisePhone(to);
  if (!phone) throw new Error('No mobile number');
  const body = { text, phones: phone };
  // Send from the chosen number (Settings → SMS), or a sender ID like "BrothersCC".
  if (from) body.from = /^[+\d\s()-]+$/.test(from) ? normalisePhone(from) : from;
  const res = await fetch('https://rest.textmagic.com/api/v2/messages', {
    method: 'POST',
    headers: { 'X-TM-Username': username, 'X-TM-Key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`TextMagic ${res.status}: ${data.message || JSON.stringify(data)}`);
  return String(data.messageId || data.id || '');
}

export async function resendSend({ to, subject, text, html }) {
  const { resendKey, from } = config.email;
  if (!resendKey || !from) throw new Error('Email is not set up (RESEND_API_KEY / EMAIL_FROM)');
  if (!to) throw new Error('No email address');
  const payload = { from, to: [to], subject, text, html: html || textToHtml(text) };
  if (config.business.email) payload.reply_to = config.business.email;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Resend ${res.status}: ${data.message || JSON.stringify(data)}`);
  return String(data.id || '');
}

// One page of texts customers have sent to the account's numbers, newest first.
export async function textmagicReplies(page = 1, limit = 100) {
  const { username, apiKey } = config.textmagic;
  const res = await fetch(`https://rest.textmagic.com/api/v2/replies?page=${page}&limit=${limit}&orderBy=id&direction=desc`, {
    headers: { 'X-TM-Username': username, 'X-TM-Key': apiKey },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`TextMagic ${res.status}: ${data.message || 'request failed'}`);
  return data.resources || [];
}

// The account's latest sent texts, for their delivery status. Codes: q s e r a d b f u j i p
export async function textmagicSent(limit = 100) {
  const { username, apiKey } = config.textmagic;
  const res = await fetch(`https://rest.textmagic.com/api/v2/messages?page=1&limit=${limit}`, {
    headers: { 'X-TM-Username': username, 'X-TM-Key': apiKey },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`TextMagic ${res.status}: ${data.message || 'request failed'}`);
  return data.resources || [];
}

// Every number blocked on the TextMagic account.
export async function textmagicBlocked() {
  const { username, apiKey } = config.textmagic;
  const phones = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://rest.textmagic.com/api/v2/contacts/block/list?page=${page}&limit=100`, {
      headers: { 'X-TM-Username': username, 'X-TM-Key': apiKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    // An answer without a list must never look like "nobody is blocked".
    if (!res.ok || !Array.isArray(data.resources)) throw new Error(`TextMagic ${res.status}: ${data.message || 'no blocked list'}`);
    phones.push(...data.resources.map((c) => String(c.phone || '')));
    if (page >= (data.pageCount || 1) || !data.resources.length) return phones;
  }
}

// Blocks a number (no texts in or out) or unblocks it.
export async function textmagicSetBlocked(phone, blocked) {
  const { username, apiKey } = config.textmagic;
  const res = await fetch(`https://rest.textmagic.com/api/v2/contacts/${blocked ? 'block' : 'unblock'}`, {
    method: 'POST',
    headers: { 'X-TM-Username': username, 'X-TM-Key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return;
  const data = await res.json().catch(() => ({}));
  throw new Error(`TextMagic ${res.status}: ${data.message || 'request failed'}`);
}

// Numbers and sender IDs on the TextMagic account (Settings → SMS lists these).
export async function textmagicSenders() {
  const { username, apiKey } = config.textmagic;
  if (!username || !apiKey) throw new Error('TextMagic is not connected yet (TEXTMAGIC_USERNAME / TEXTMAGIC_API_KEY)');
  const headers = { 'X-TM-Username': username, 'X-TM-Key': apiKey };
  const get = async (path) => {
    const res = await fetch(`https://rest.textmagic.com/api/v2/${path}`, { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`TextMagic ${res.status}: ${data.message || 'request failed'}`);
    return data.resources || [];
  };
  const [numbers, senderIds] = await Promise.all([
    get('numbers?limit=100'),
    get('senderids?limit=100').catch(() => []),
  ]);
  return [
    ...numbers.map((n) => ({ value: String(n.phone), label: `+${n.phone}`, kind: 'Dedicated number', note: n.country?.name || '' })),
    ...senderIds.filter((x) => !x.status || x.status === 'A')
      .map((x) => ({ value: x.senderId, label: x.senderId, kind: 'Sender ID (one-way, no replies)', note: '' })),
  ];
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function textToHtml(text) {
  const linked = esc(text).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d2430">${linked.replace(/\n/g, '<br>')}</div>`;
}
