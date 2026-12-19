'use client';
import { useEffect, useRef, useState } from 'react';

// Shows the logo through /api/logo (served and cached by this app).
// If it can't load, shows `fallback` (e.g. the business name) instead of a broken image.
export default function Logo({ className, alt = '', fallback = null }) {
  const sources = ['/api/logo'];
  const [i, setI] = useState(0);
  const ref = useRef(null);

  // An image can fail before the page becomes interactive, so check once mounted too.
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setI((n) => n + 1);
  }, [i]);

  if (i >= sources.length) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} key={sources[i]} src={sources[i]} alt={alt} className={className} onError={() => setI(i + 1)} />
  );
}
