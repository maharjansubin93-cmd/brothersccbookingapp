'use client';
import { useEffect } from 'react';

// Tells the server "I'm here" every 30s while this tab is visible.
export default function Heartbeat() {
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === 'visible') fetch('/api/heartbeat', { method: 'POST' }).catch(() => {});
    };
    beat();
    const t = setInterval(beat, 30_000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); };
  }, []);
  return null;
}
