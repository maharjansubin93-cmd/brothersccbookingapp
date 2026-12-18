'use client';
import { useEffect, useRef, useState } from 'react';

// Shows /logo.png from the public folder if it exists, otherwise LOGO_URL.
// If neither loads, shows `fallback` (e.g. the business name) instead of a broken image.
export default function Logo({ src, className, alt = '', fallback = null }) {
  const sources = ['/logo.png', src].filter(Boolean);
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
