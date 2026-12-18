// Thin wrappers around TextMagic (SMS) and Resend (email).
import { config } from './config.js';
import { normalisePhone } from './format.js';

export async function textmagicSend(to, text) {
  const { username, apiKey, from } = config.textmagic;
  if (!username || !apiKey) throw new Error('SMS is not set up (TEXTMAGIC_USERNAME / TEXTMAGIC_API_KEY)');
  const phone = normalisePhone(to);
  if (!phone) throw new Error('No mobile number');
  const body = { text, phones: phone };
  if (from) body.from = normalisePhone(from); // send from your one dedicated number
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

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function textToHtml(text) {
  const linked = esc(text).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d2430">${linked.replace(/\n/g, '<br>')}</div>`;
}
