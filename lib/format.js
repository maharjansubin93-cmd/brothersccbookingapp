import { config } from './config.js';
import { removeGst } from './gst.js';

export function money(cents) {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: config.currency }).format((cents || 0) / 100);
}

// A job's price as staff see it: "$220.00 + GST" from the stored total of $242.00.
export function priceEx(totalCents, gst) {
  return gst ? `${money(removeGst(totalCents || 0))} + GST` : money(totalCents);
}

export function dollarsToCents(v) {
  const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function fmtDateTime(d) {
  if (!d) return '';
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: config.timezone, weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit',
  }).format(new Date(d));
}

export function fmtDate(d) {
  if (!d) return '';
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: config.timezone, weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date(d));
}

export function fmtTime(d) {
  if (!d) return '';
  return new Intl.DateTimeFormat('en-AU', { timeZone: config.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(d));
}

// Value for <input type="datetime-local"> in the business timezone.
export function toLocalInput(d) {
  if (!d) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(d)).map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

// Local calendar day key (YYYY-MM-DD) in the business timezone.
export function dayKey(d) {
  return toLocalInput(d).slice(0, 10);
}

export function timeAgo(d) {
  if (!d) return 'never';
  const s = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.round(h / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

// Australian numbers → international format without "+", as TextMagic expects (61412345678).
export function normalisePhone(p) {
  if (!p) return '';
  let s = String(p).replace(/[^0-9+]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('0') && s.length === 10) s = '61' + s.slice(1);
  if (s.length === 9 && s.startsWith('4')) s = '61' + s;
  return s;
}

export function displayPhone(p) {
  const s = normalisePhone(p);
  if (s.startsWith('614') && s.length === 11) return `0${s.slice(2, 5)} ${s.slice(5, 8)} ${s.slice(8)}`;
  return p || '';
}

export function firstName(name) {
  return (name || '').trim().split(/\s+/)[0] || 'there';
}

export const LEAD_STATUSES = [
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'quoted', label: 'Quoted' },
  { key: 'booked', label: 'Booked' },
  { key: 'completed', label: 'Completed' },
  { key: 'lost', label: 'Lost' },
];

// Where a lead came from. Staff pick one for every lead; the dashboard chart groups by it.
export const LEAD_SOURCES = [
  { key: 'google_ads', label: 'Google Ads' },
  { key: 'google', label: 'Google search / Maps' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'website', label: 'Website' },
  { key: 'referral', label: 'Referral / word of mouth' },
  { key: 'repeat', label: 'Repeat customer' },
  { key: 'sms', label: 'Text message' },
  { key: 'phone', label: 'Phone (source unknown)' },
  { key: 'other', label: 'Other' },
];
export const SOURCE_KEYS = LEAD_SOURCES.map((s) => s.key);
export function sourceLabel(k) {
  return LEAD_SOURCES.find((s) => s.key === k)?.label || (k ? k[0].toUpperCase() + k.slice(1) : 'Unknown');
}

export function bookingRef(id) {
  return id ? 'BK' + String(id).padStart(5, '0') : '';
}

export const PROPERTY_TYPES = ['House', 'Unit / apartment', 'Townhouse', 'Office / commercial', 'Rental / end of lease', 'Other'];

export function durationLabel(mins) {
  const m = parseInt(mins, 10) || 0;
  if (!m) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return [h ? `${h} hr${h === 1 ? '' : 's'}` : '', r ? `${r} min` : ''].filter(Boolean).join(' ');
}

// Formats a plain 'YYYY-MM-DD' date (no time) e.g. "Friday 26 December 2026".
export function fmtDay(d, opts = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!d) return '';
  const [y, m, day] = String(d).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day, 12)).toLocaleDateString('en-AU', { timeZone: 'UTC', ...opts });
}
