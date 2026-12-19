'use client';

// Opens the browser's print window, where "Save as PDF" is one of the printers.
export default function PrintButton({ label = 'Print / save as PDF' }) {
  return <button type="button" className="btn ghost" onClick={() => window.print()}>{label}</button>;
}
