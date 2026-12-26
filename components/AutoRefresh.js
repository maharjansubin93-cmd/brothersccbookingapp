'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Reloads the page's data every few seconds while the tab is visible, so new messages appear by themselves.
export default function AutoRefresh({ seconds = 15 }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
