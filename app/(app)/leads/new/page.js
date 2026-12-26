import { getBusiness } from '@/lib/business';
import Link from 'next/link';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { LEAD_SOURCES, LEAD_STATUSES, PROPERTY_TYPES } from '@/lib/format';
import { integrations } from '@/lib/config';
import { Flash } from '@/components/ui';
import LeadFields from '@/components/LeadFields';
import { createLead, createLeadAndQuote, createLeadAndBook } from '../../actions';

export default async function NewLead({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser();
  const [services, staff, { gst }] = await Promise.all([
    q(`SELECT * FROM services WHERE is_active ORDER BY name`),
    q(`SELECT id, name FROM users WHERE is_active ORDER BY name`),
    getBusiness(),
  ]);
  const canSend = integrations.sms() || integrations.email();
  return (
    <>
      <div className="pagehead">
        <div><div className="sub"><Link href="/leads">← Leads</Link></div><h1>New lead</h1>
          <div className="sub">Fill in everything you know. Date, time and technician are picked later, when they&apos;re ready to book.</div></div>
      </div>
      <Flash sp={sp} />
      <form action={createLead} className="card" style={{ maxWidth: 900 }}>
        <LeadFields gst={gst} c={{ assigned_to: user.id }} services={services} staff={staff} sources={LEAD_SOURCES}
          propertyTypes={PROPERTY_TYPES} statuses={LEAD_STATUSES} />
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn">Save lead</button>
          <button className="btn ghost" formAction={createLeadAndQuote} disabled={!canSend}
            title={canSend ? 'Saves the lead and sends the quote by SMS and email' : 'Connect SMS or email first'}>Save &amp; send quote</button>
          <button className="btn ghost" formAction={createLeadAndBook}>Save &amp; book now</button>
        </div>
      </form>
    </>
  );
}
