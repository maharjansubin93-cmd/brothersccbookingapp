const PATHS = {
  jobs: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18M9 15.5l2 2 4-4" /></>,
  leads: <><circle cx="10" cy="8" r="4" /><path d="M3 21c0-4 3-6.5 7-6.5 1.6 0 3 .4 4.2 1.1M18 14v6M15 17h6" /></>,
  owed: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  paid: <><rect x="2.5" y="6" width="19" height="12.5" rx="3" /><path d="M2.5 10.5h19M6.5 15h4" /></>,
};

export default function StatIcon({ name }) {
  return (
    <svg className="staticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
