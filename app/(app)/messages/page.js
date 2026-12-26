import { requireUser } from '@/lib/auth';
import Link from 'next/link';
import { q } from '@/lib/db';
import { fmtDateTime, displayPhone, normalisePhone } from '@/lib/format';
import { integrations } from '@/lib/config';
import { chatMessages, listChats } from '@/lib/chats';
import Messenger from '@/components/Messenger';
import { markAllRead } from '../actions';

export default async function Messages({ searchParams }) {
  // Check the sign-in at the same time as loading the data (faster); nothing is shown unless it passes.
  const auth = requireUser();
  auth.catch(() => {});
  const sp = await searchParams;
  const all = sp.view === 'all';
  const phone = normalisePhone(typeof sp.with === 'string' ? sp.with : '');
  const [chats, thread, rows] = await Promise.all([
    all ? [] : listChats(),
    all || !phone ? null : chatMessages(phone),
    all ? q(
      `SELECT m.*, c.name AS customer_name, u.name AS user_name
         FROM messages m LEFT JOIN customers c ON c.id = m.customer_id LEFT JOIN users u ON u.id = m.sent_by
        ORDER BY m.created_at DESC LIMIT 200`
    ) : [],
  ]);
  await auth;
  return (
    <>
      <div className="pagehead">
        <div><h1>Messages</h1><div className="sub">Text customers from your TextMagic number. New texts appear by themselves.</div></div>
        <form action={markAllRead}><button className="btn grey">Mark all read</button></form>
      </div>
      <div className="tabs">
        <Link href="/messages" className={!all ? 'on' : ''}>Conversations</Link>
        <Link href="/messages?view=all" className={all ? 'on' : ''}>Full history, with emails</Link>
      </div>
      {!all ? <Messenger serverNow={Date.now()} initialChats={chats} initialMessages={thread} connected={integrations.sms()} /> : <div className="card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>When</th><th>Customer</th><th>Message</th><th>Channel</th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} style={m.direction === 'in' && !m.is_read ? { background: '#f0fbfb' } : undefined}>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(m.created_at)}</td>
                <td>
                  {m.customer_id ? <Link href={`/leads/${m.customer_id}`}><strong>{m.customer_name}</strong></Link> : <span className="sub">{m.to_addr}</span>}
                  <div className="sub">{m.direction === 'in' ? `from ${displayPhone(m.from_addr)}` : `to ${m.to_addr || ''}`}</div>
                </td>
                <td style={{ whiteSpace: 'pre-wrap', maxWidth: 520 }}>
                  {m.direction === 'in' && !m.is_read && <span className="badge blue" style={{ marginRight: 6 }}>New</span>}
                  {m.subject ? <strong>{m.subject}: </strong> : null}{m.body.length > 280 ? m.body.slice(0, 280) + '…' : m.body}
                  {m.status === 'failed' && <div style={{ color: 'var(--red)' }} className="sub">Failed: {m.error}</div>}
                </td>
                <td>
                  <span className="badge">{m.channel.toUpperCase()}</span>
                  <div className="sub">{m.direction === 'in' ? 'received' : m.user_name || 'automatic'}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty" style={{ padding: 16 }}>No messages yet.</div>}
      </div>}
    </>
  );
}
