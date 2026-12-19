import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { getAvailability } from '@/lib/availability';

export const dynamic = 'force-dynamic';

// Free start times per technician: /api/availability?date=2026-12-22&duration=120[&technician_id=3][&exclude=45]
export async function GET(req) {
  if (!(await getUser())) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  try {
    return NextResponse.json(await getAvailability({
      date: sp.get('date'),
      duration: sp.get('duration'),
      technicianId: parseInt(sp.get('technician_id'), 10) || null,
      excludeBookingId: parseInt(sp.get('exclude'), 10) || 0,
    }));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
