import Link from 'next/link';
import { LEAD_STATUSES, money } from '@/lib/format';

// How many leads sit at each stage, and what they're worth. Clicking a stage opens it on the leads board.
export default function Pipeline({ rows }) {
  const by = Object.fromEntries(rows.map((r) => [r.status, r]));
  const max = Math.max(1, ...rows.map((r) => r.leads));
  return (
    <div className="pipe">
      {LEAD_STATUSES.map((st, i) => {
        const { leads = 0, value = 0 } = by[st.key] || {};
        return (
          <Link key={st.key} href={`/leads?stage=${st.key}`} className="piperow" style={{ '--i': i }} title={`Open ${st.label} leads`}>
            <span>{st.label}</span>
            <span className="pipetrack"><span className="srcbar" style={{ width: `${(leads / max) * 100}%` }} /></span>
            <strong>{leads}</strong>
            <span className="sub">{value > 0 ? money(value).replace(/\.00$/, '') : '–'}</span>
          </Link>
        );
      })}
    </div>
  );
}
