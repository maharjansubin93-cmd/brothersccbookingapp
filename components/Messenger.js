'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

const EVERY = 3000; // how often to look for new texts while the page is visible

// How many texts a message is charged as (accents, emoji and curly quotes make texts shorter).
const GSM = /^[\n\r !"#$%&'()*+,\-./0-9:;<=>?@A-Z_a-z£¥èéùìòÇØøÅåΔΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑܧ¿äöñüà^{}\\[\]~|€]*$/;
function parts(text) {
  const gsm = GSM.test(text);
  const len = gsm ? text.length + (text.match(/[\^{}\\[\]~|€]/g) || []).length : text.length;
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  return len <= single ? 1 : Math.ceil(len / multi);
}

const initials = (name) => (/[a-z]/i.test(name) ? name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() : '#');

export default function Messenger({ initialChats, initialMessages, connected }) {
  const router = useRouter();
  const params = useSearchParams();
  const active = params.get('with') || '';
  const composing = params.get('new') === '1';

  const [chats, setChats] = useState(initialChats);
  const [threads, setThreads] = useState(() => (active && initialMessages ? { [active]: initialMessages } : {}));
  const [drafts, setDrafts] = useState({});
  const [sending, setSending] = useState(null); // { phone, body }
  const [error, setError] = useState(null); // { phone, text }
  const [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState(null); // someone chosen in "New message" with no texts yet
  const changes = useRef(0); // goes up on every send, so an older answer never overwrites a newer one
  const box = useRef(null);
  const input = useRef(null);
  const atBottom = useRef(true);

  const apply = useCallback((data, phone) => {
    setChats(data.chats);
    if (phone && data.messages) setThreads((t) => ({ ...t, [phone]: data.messages }));
  }, []);

  // Look for new texts every few seconds, and straight away when a conversation is opened.
  useEffect(() => {
    let stop = false, timer;
    const ctl = new AbortController();
    async function check() {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') {
        const n = changes.current;
        try {
          const res = await fetch(`/api/chats${active ? `?with=${encodeURIComponent(active)}` : ''}`, { cache: 'no-store', signal: ctl.signal });
          if (res.status === 401) { window.location.href = '/login'; return; }
          if (!res.ok) throw new Error();
          const data = await res.json();
          if (stop) return;
          setOffline(false);
          if (n === changes.current) apply(data, active);
        } catch {
          if (stop) return;
          setOffline(true);
        }
      }
      timer = setTimeout(check, EVERY);
    }
    const back = () => { if (document.visibilityState === 'visible') check(); };
    check();
    document.addEventListener('visibilitychange', back);
    return () => { stop = true; ctl.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [active, apply]);

  // Keep the number on the Messages menu item right.
  const unread = chats.reduce((n, c) => n + c.unread, 0);
  const lastUnread = useRef(unread);
  useEffect(() => {
    if (lastUnread.current !== unread) { lastUnread.current = unread; router.refresh(); }
  }, [unread, router]);

  // Stay at the newest text, unless they have scrolled up to read older ones.
  const messages = threads[active];
  const lastId = messages?.at(-1)?.id;
  useEffect(() => { atBottom.current = true; }, [active]);
  useEffect(() => {
    if (box.current && atBottom.current) box.current.scrollTop = box.current.scrollHeight;
  }, [active, lastId, sending]);

  const go = (query) => window.history.pushState(null, '', `/messages${query}`);
  const open = (phone) => go(`?with=${phone}`);

  const draft = drafts[active] || '';
  const setDraft = (v) => setDrafts((d) => ({ ...d, [active]: v }));

  async function send(e) {
    e?.preventDefault();
    const body = draft.trim();
    const phone = active;
    if (!body || sending) return;
    changes.current++;
    atBottom.current = true;
    setError(null);
    setSending({ phone, body });
    setDrafts((d) => ({ ...d, [phone]: '' }));
    const putBack = () => setDrafts((d) => ({ ...d, [phone]: d[phone] || body }));
    try {
      const res = await fetch('/api/chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: phone, body }) });
      const data = await res.json();
      changes.current++;
      if (data.chats) apply(data, phone);
      if (!data.ok) { setError({ phone, text: `Not sent: ${data.error || 'something went wrong'}` }); putBack(); }
    } catch {
      setError({ phone, text: 'The connection dropped, so this text may or may not have gone. Check the conversation before sending it again.' });
      putBack();
    } finally {
      setSending(null);
      input.current?.focus();
    }
  }

  function onKey(e) {
    // Enter sends on a computer; on a phone it starts a new line, and the button sends.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) send(e);
  }

  const f = filter.trim().toLowerCase();
  const fd = f.replace(/\D/g, '').replace(/^0/, '');
  const shown = f ? chats.filter((c) => c.name.toLowerCase().includes(f) || (fd && c.phone.includes(fd))) : chats;
  const chat = chats.find((c) => c.phone === active)
    || (active ? { phone: active, name: picked?.phone === active ? picked.name : `+${active}`, number: picked?.phone === active ? picked.number : '' } : null);

  return (
    <div className={`messenger ${active || composing ? 'open' : ''}`}>
      <aside className="chatlist">
        <div className="chatlist-top">
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name or number" aria-label="Search conversations" />
          <button type="button" className="btn sm" onClick={() => go('?new=1')}>+ New</button>
        </div>
        <div className="chatrows">
          {shown.map((c) => (
            <button type="button" key={c.phone} className={`chatrow ${c.phone === active ? 'on' : ''} ${c.unread ? 'unread' : ''}`} onClick={() => open(c.phone)}>
              <span className="avatar" aria-hidden="true">{initials(c.name)}</span>
              <span className="chatrow-main">
                <span className="chatrow-top"><strong>{c.name}</strong><time>{c.when}</time></span>
                <span className="chatrow-bottom"><span>{c.failed ? '⚠ Not sent · ' : ''}{c.preview}</span>{c.unread > 0 && <span className="count">{c.unread}</span>}</span>
              </span>
            </button>
          ))}
          {!shown.length && <div className="empty chat-empty">{f ? 'No conversation matches.' : 'No texts yet. Press “+ New” to send one.'}</div>}
        </div>
      </aside>

      <section className="chat">
        {composing ? <NewChat onBack={() => go('')} onPick={(p) => { setPicked(p); open(p.phone); }} /> : !chat ? (
          <div className="chat-blank"><strong>Pick a conversation</strong><span className="sub">or press “+ New” to text someone.</span></div>
        ) : (
          <>
            <header className="chat-head">
              <button type="button" className="chat-back" onClick={() => go('')} aria-label="Back to conversations">←</button>
              <span className="avatar" aria-hidden="true">{initials(chat.name)}</span>
              <div className="chat-who"><strong>{chat.name}</strong><span className="sub">{chat.technician ? 'Technician · ' : ''}{chat.number !== chat.name ? chat.number : 'Not saved as a customer'}</span></div>
              {chat.customerId && <Link href={`/leads/${chat.customerId}`} className="btn ghost sm">Customer</Link>}
            </header>
            <div className="chat-body" ref={box} aria-live="polite"
              onScroll={(e) => { const b = e.currentTarget; atBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
              {!messages && <div className="empty chat-empty">Loading…</div>}
              {messages?.length === 0 && !sending && <div className="empty chat-empty">No texts yet. Write the first one below.</div>}
              {messages?.map((m, i) => (
                <div key={m.id} className="bubble-wrap">
                  {m.day !== messages[i - 1]?.day && <div className="chat-day">{m.day}</div>}
                  <div className={`bubble ${m.out ? 'out' : 'in'} ${m.error ? 'bad' : ''}`}>{m.body}</div>
                  <div className={`bubble-meta ${m.out ? 'out' : ''}`}>{m.by ? `${m.by} · ` : ''}{m.time}{m.error && <span className="bad"> · Not sent: {m.error}</span>}</div>
                </div>
              ))}
              {sending?.phone === active && (
                <div className="bubble-wrap"><div className="bubble out pending">{sending.body}</div><div className="bubble-meta out">Sending…</div></div>
              )}
            </div>
            {error?.phone === active && <div className="chat-error" role="alert">{error.text}</div>}
            <form className="chat-write" onSubmit={send}>
              <textarea ref={input} rows={1} value={draft} maxLength={900} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey}
                placeholder={connected ? 'Type a text…' : 'Connect TextMagic in Settings first'} aria-label="Message" disabled={!connected} />
              <button className="btn" disabled={!connected || !draft.trim() || !!sending}>Send</button>
              {draft.length > 100 && <span className="sub chat-count">{draft.length} characters · {parts(draft)} {parts(draft) === 1 ? 'text' : 'texts'}</span>}
            </form>
          </>
        )}
        {offline && <div className="chat-error" role="status">Can’t reach the app right now. Trying again…</div>}
      </section>
    </div>
  );
}

// Pick a customer, or type any number.
function NewChat({ onPick, onBack }) {
  const [text, setText] = useState('');
  const [people, setPeople] = useState([]);
  useEffect(() => {
    if (text.trim().length < 2) { setPeople([]); return undefined; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/chats?find=${encodeURIComponent(text.trim())}`, { signal: ctl.signal });
        if (res.ok) setPeople((await res.json()).people);
      } catch { /* they can still type the number */ }
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [text]);

  let digits = /^[+\d\s().-]+$/.test(text.trim()) ? text.replace(/\D/g, '') : '';
  if (/^0\d{9}$/.test(digits)) digits = `61${digits.slice(1)}`;
  else if (/^4\d{8}$/.test(digits)) digits = `61${digits}`;
  const number = /^[1-9]\d{9,14}$/.test(digits) && !people.some((p) => p.phone === digits) ? digits : '';
  const choose = (e) => {
    e.preventDefault();
    if (number) onPick({ phone: number, name: `+${number}`, number: `+${number}` });
    else if (people.length === 1) onPick(people[0]);
  };
  return (
    <>
      <header className="chat-head">
        <button type="button" className="chat-back" onClick={onBack} aria-label="Back to conversations">←</button>
        <div className="chat-who"><strong>New message</strong></div>
      </header>
      <form className="chat-new" onSubmit={choose}>
        <label htmlFor="chat-to">To</label>
        <input id="chat-to" autoFocus autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="Customer name or mobile number" />
        {number && <button className="chatrow"><span className="avatar" aria-hidden="true">#</span><span className="chatrow-main"><strong>Text +{number}</strong><span className="sub">Number not saved as a customer</span></span></button>}
        {people.map((p) => (
          <button type="button" key={`${p.phone}${p.name}`} className="chatrow" onClick={() => onPick(p)}>
            <span className="avatar" aria-hidden="true">{initials(p.name)}</span>
            <span className="chatrow-main"><strong>{p.name}</strong><span className="sub">{p.number}</span></span>
          </button>
        ))}
      </form>
    </>
  );
}
