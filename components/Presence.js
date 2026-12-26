'use client';
import { useEffect, useState } from 'react';
import { roleLabel } from '@/lib/roles';

function ago(d) {
  if (!d) return 'never signed in';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'last seen just now';
  if (m < 60) return `last seen ${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `last seen ${h} hr ago`;
  const days = Math.round(h / 24);
  return `last seen ${days} day${days === 1 ? '' : 's'} ago`;
}

// Live staff list: green = online now, grey = offline. Refreshes every 15s.
export default function Presence({ initial = [], compact = false }) {
  const [staff, setStaff] = useState(initial);
  useEffect(() => {
    const load = () => fetch('/api/presence').then((r) => r.ok && r.json()).then((d) => d && setStaff(d.staff)).catch(() => {});
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, []);

  const list = staff.filter((s) => s.is_active);
  const online = list.filter((s) => s.online).length;
  return (
    <div>
      {!compact && <p className="sub">{online} of {list.length} online now</p>}
      <div className="list">
        {list.map((s) => (
          <div key={s.id} className="row between">
            <div className="row">
              <span className={`dot ${s.online ? 'on' : ''}`} />
              <strong>{s.name}</strong>
              <span className="badge">{roleLabel(s.role)}</span>
            </div>
            <span className={s.online ? 'badge green' : 'sub'}>{s.online ? 'Online' : `Offline · ${ago(s.last_seen_at)}`}</span>
          </div>
        ))}
        {!list.length && <div className="empty">No staff yet.</div>}
      </div>
    </div>
  );
}
