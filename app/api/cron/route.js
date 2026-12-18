import { NextResponse } from 'next/server';
import { config } from '@/lib/config';
import { runJobs } from '@/lib/jobs';

// Optional: the app already runs these jobs every 5 minutes by itself.
// Use this if you'd rather trigger them from a Railway cron service:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-APP/api/cron
export async function GET(req) {
  const auth = req.headers.get('authorization') || '';
  if (!config.cronSecret || auth !== `Bearer ${config.cronSecret}`) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  return NextResponse.json(await runJobs());
}
export const POST = GET;
