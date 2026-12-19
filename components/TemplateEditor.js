'use client';
import { useRef, useState } from 'react';

const fill = (text, vals) => String(text || '').replace(/\r\n?/g, '\n')
  .replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m))
  .replace(/\(\s*\)/g, '').replace(/[^\S\n]+([.,])/g, '$1')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// Standard SMS = 160 characters (153 per part when longer); emoji/special characters = 70 (67 per part).
function smsParts(text) {
  const gsm = /^[\x20-\x7E\n\r£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¡ÄÖÑÜ§¿äöñüà€]*$/.test(text);
  const single = gsm ? 160 : 70, multi = gsm ? 153 : 67;
  return { len: text.length, parts: text.length <= single ? 1 : Math.ceil(text.length / multi), gsm };
}

// Editor for one message type: SMS + (optionally) email subject/body, with clickable
// placeholders and a live preview using example details.
export default function TemplateEditor({ kind, initial, placeholders, sample, smsOnly, action, resetAction, isEdited }) {
  const [sms, setSms] = useState(initial.sms);
  const [subject, setSubject] = useState(initial.subject);
  const [email, setEmail] = useState(initial.email);
  const [focus, setFocus] = useState('sms');
  const refs = { sms: useRef(null), subject: useRef(null), email: useRef(null) };
  const setters = { sms: setSms, subject: setSubject, email: setEmail };

  const insert = (key) => {
    const el = refs[focus].current;
    const token = `{${key}}`;
    if (!el) return;
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, a) + token + el.value.slice(b);
    setters[focus](next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + token.length, a + token.length); });
  };

  const preview = fill(sms, sample);
  const p = smsParts(preview);

  return (
    <div className="stack">
      <form action={action} className="stack">
        <input type="hidden" name="kind" value={kind} />
        <div>
          <label>Placeholders: click to insert where your cursor is ({focus === 'sms' ? 'SMS' : focus === 'subject' ? 'email subject' : 'email body'})</label>
          <div className="phs">
            {placeholders.map(([k, desc]) => (
              <button key={k} type="button" className="ph" title={desc} onClick={() => insert(k)}>{`{${k}}`}</button>
            ))}
          </div>
        </div>

        <div className="grid g2">
          <div>
            <label>SMS text</label>
            <textarea ref={refs.sms} name="sms" className="mono" rows={7} value={sms} onFocus={() => setFocus('sms')} onChange={(e) => setSms(e.target.value)} />
            <p className="sub" style={{ marginTop: 4 }}>
              About {p.len} characters · {p.parts} SMS part{p.parts === 1 ? '' : 's'} per message
              {!p.gsm && ' · contains emoji/special characters, which shortens each part'}
            </p>
          </div>
          <div>
            <label>SMS preview (example details)</label>
            <div className="preview sms">{preview}</div>
          </div>
        </div>

        {!smsOnly && (
          <div className="grid g2">
            <div>
              <label>Email subject</label>
              <input ref={refs.subject} name="subject" value={subject} onFocus={() => setFocus('subject')} onChange={(e) => setSubject(e.target.value)} />
              <label style={{ marginTop: 10 }}>Email text</label>
              <textarea ref={refs.email} name="email" className="mono" rows={14} value={email} onFocus={() => setFocus('email')} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label>Email preview</label>
              <div className="preview"><strong>{fill(subject, sample)}</strong>{'\n\n'}{fill(email, sample)}</div>
            </div>
          </div>
        )}

        <div className="row">
          <button className="btn">Save template</button>
          {isEdited && <span className="badge blue">Edited</span>}
        </div>
      </form>
      {isEdited && (
        <form action={resetAction}>
          <input type="hidden" name="kind" value={kind} />
          <button className="btn grey sm" onClick={(e) => { if (!confirm('Go back to the original wording for this message?')) e.preventDefault(); }}>Reset to original wording</button>
        </form>
      )}
    </div>
  );
}
