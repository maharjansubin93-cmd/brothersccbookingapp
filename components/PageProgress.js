'use client';
import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

// A thin moving bar at the top from the moment a link is clicked until its page is ready.
// Used instead of a loading.js file: with one, pages sometimes went blank after a form was saved
// (the save's redirect and the loading placeholder clash in Next.js 15.5).
export default function PageProgress() {
  const here = `${usePathname()}?${useSearchParams()}`;
  const [busy, setBusy] = useState(false);

  useEffect(() => setBusy(false), [here]);

  useEffect(() => {
    const click = (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
      const to = new URL(a.href);
      if (to.origin === location.origin && to.pathname + to.search !== location.pathname + location.search) setBusy(true);
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);

  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), 15_000); // never left running if a page fails to load
    return () => clearTimeout(t);
  }, [busy]);

  return busy ? <div className="progress" role="progressbar" aria-label="Loading page" /> : null;
}
