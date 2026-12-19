// Your business details (shown on invoices, payment pages and in messages).
// Edited on Settings → Business details; environment variables are used as starting values.
import { q } from './db.js';
import { config } from './config.js';

export const BUSINESS_FIELDS = [
  ['name', 'Business / trading name', () => config.business.name],
  ['legal_name', 'Legal entity name (optional)', () => ''],
  ['abn', 'ABN', () => process.env.BUSINESS_ABN || ''],
  ['address', 'Business address', () => process.env.BUSINESS_ADDRESS || ''],
  ['phone', 'Phone', () => config.business.phone],
  ['email', 'Email', () => config.business.email],
  ['website', 'Website', () => process.env.BUSINESS_WEBSITE || 'brotherscc.com.au'],
  ['bank_account_name', 'Bank account name', () => config.bank.accountName],
  ['bank_bsb', 'BSB', () => config.bank.bsb],
  ['bank_account_number', 'Account number', () => config.bank.accountNumber],
  ['invoice_terms_days', 'Invoice due after (days)', () => '7'],
  ['invoice_notes', 'Note at the bottom of every invoice', () => 'Thank you for your business! Please use the invoice number as your payment reference.'],
  ['gst_registered', 'Registered for GST', () => 'true'],
];

export async function getBusiness() {
  const g = globalThis;
  if (g.__biz && g.__biz.at > Date.now() - 30_000) return g.__biz.value;
  const rows = await q(`SELECT key, value FROM app_settings WHERE key LIKE 'biz.%'`);
  const saved = Object.fromEntries(rows.map((r) => [r.key.slice(4), r.value]));
  const b = {};
  for (const [k, , def] of BUSINESS_FIELDS) b[k] = saved[k] ?? def() ?? '';
  b.gst = b.gst_registered !== 'false';
  b.hasBank = !!(b.bank_bsb && b.bank_account_number);
  g.__biz = { value: b, at: Date.now() };
  return b;
}

export function clearBusinessCache() {
  globalThis.__biz = null;
}

export function bankLine(b, reference) {
  if (!b.hasBank) return '';
  return `Bank transfer: ${b.bank_account_name ? b.bank_account_name + ', ' : ''}BSB ${b.bank_bsb}, Acc ${b.bank_account_number}${reference ? `, Ref ${reference}` : ''}`;
}
