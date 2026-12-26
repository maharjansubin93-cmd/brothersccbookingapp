'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { moveLead } from '@/app/(app)/actions';

// The leads board. Drag a card to another stage with a mouse, or use the card's "Move" menu
// (phones, tablets and keyboards). The card moves straight away and goes back if saving fails.
export default function LeadBoard({ leads, stages, focus }) {
  const [moves, setMoves] = useState({}); // lead id → stage, for moves the server hasn't sent back yet
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const [toast, setToast] = useState(null);
  const board = useRef(null);

  useEffect(() => {
    // Drop each temporary move once the server's list agrees with it.
    setMoves((m) => Object.fromEntries(Object.entries(m).filter(([id, st]) => leads.some((l) => String(l.id) === id && l.status !== st))));
  }, [leads]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    // Bring the chosen stage into view sideways (phones), without moving the page up or down.
    const el = board.current, col = focus && el?.querySelector(`.s-${focus}`);
    if (col) el.scrollLeft += col.getBoundingClientRect().left - el.getBoundingClientRect().left - 12;
  }, [focus]);

  const label = (k) => stages.find((s) => s.key === k)?.label;
  const stageOf = (l) => moves[l.id] || l.status;

  async function move(lead, to, undoing = false) {
    const from = stageOf(lead);
    if (from === to) return;
    setMoves((m) => ({ ...m, [lead.id]: to }));
    setToast({ lead, from, to, undoing });
    let ok = false;
    try { ok = (await moveLead(lead.id, to)).ok; } catch { /* offline or server error: handled below */ }
    if (!ok) {
      setMoves(({ [lead.id]: _, ...rest }) => rest);
      setToast({ error: `Couldn’t move ${lead.name}. Check your connection and try again.` });
    }
  }

  return (
    <>
      <div className={`board ${dragging ? 'dragging' : ''}`} ref={board}>
        {stages.map((st) => {
          const items = leads.filter((l) => stageOf(l) === st.key);
          return (
            <div key={st.key} className={`col s-${st.key} ${over === st.key ? 'over' : ''} ${focus === st.key ? 'focus' : ''}`}
              onDragOver={(e) => { if (dragging) { e.preventDefault(); setOver(st.key); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); if (dragging) move(dragging, st.key); setDragging(null); setOver(null); }}>
              <h3><span>{st.label}</span><span className="colcount" key={items.length}>{items.length}</span></h3>
              {items.slice(0, 100).map((l) => (
                <div key={l.id} className={`lead ${dragging?.id === l.id ? 'held' : ''}`} draggable
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.name); setDragging(l); }}
                  onDragEnd={() => { setDragging(null); setOver(null); }}>
                  <Link href={`/leads/${l.id}`} draggable={false} className="leadlink">
                    <div className="row between">
                      <span className="nm">{l.name}{l.demo && <span className="badge" style={{ marginLeft: 6 }}>Sample</span>}</span>
                      {l.unread > 0 && <span className="count">{l.unread}</span>}
                    </div>
                    <div className="meta">{l.contact}</div>
                    {l.job && <div className="meta" style={{ color: 'var(--navy)' }}>{l.job}</div>}
                    <div className="meta">{l.origin}</div>
                  </Link>
                  <select className="movesel" aria-label={`Move ${l.name} to another stage`} value="" onChange={(e) => move(l, e.target.value)}>
                    <option value="" disabled>Move to…</option>
                    {stages.filter((s) => s.key !== st.key).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                </div>
              ))}
              {items.length > 100 && <div className="sub">+{items.length - 100} more, use search</div>}
              {!items.length && <div className="dropzone">{dragging ? 'Drop here' : 'No leads'}</div>}
            </div>
          );
        })}
      </div>
      <div className="toastwrap" role="status">
        {toast && (
          <div className={`toast ${toast.error ? 'err' : ''}`} key={toast.error || `${toast.lead.id}${toast.to}`}>
            {toast.error || <span><strong>{toast.lead.name}</strong> moved to {label(toast.to)}</span>}
            {!toast.error && toast.to === 'booked' && !toast.undoing && <Link href={`/bookings/new?customer=${toast.lead.id}`}>Pick a date and time</Link>}
            {!toast.error && !toast.undoing && <button type="button" onClick={() => move({ ...toast.lead, status: toast.to }, toast.from, true)}>Undo</button>}
          </div>
        )}
      </div>
    </>
  );
}
