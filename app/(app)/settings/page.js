import Link from 'next/link';
import { q } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { config, integrations } from '@/lib/config';
import { repliesStatus } from '@/lib/replies';
import { money, displayPhone, timeAgo } from '@/lib/format';
import { addGst } from '@/lib/gst';
import { getSettings } from '@/lib/settings';
import { getTemplates, DEFAULT_TEMPLATES, TEMPLATE_KINDS, PLACEHOLDERS } from '@/lib/templates';
import { WEEKDAYS } from '@/lib/availability';
import { textmagicSenders } from '@/lib/providers';
import { getBusiness, BUSINESS_FIELDS } from '@/lib/business';
import { gcalState, gcalConfigured, listCalendars } from '@/lib/gcal';
import { REMINDER_HOURS } from '@/lib/templates';
import { demoCount } from '@/lib/demo';
import ConfirmButton from '@/components/ConfirmButton';
import { Flash } from '@/components/ui';
import TemplateEditor from '@/components/TemplateEditor';
import {
  saveService, sendTest, saveTechnician, saveBookingTimes, saveTemplate, resetTemplate, saveSmsFrom,
  saveBusiness, saveReminders, chooseCalendarAction, disconnectCalendarAction, addDemoAction, removeDemoAction,
} from '../actions';

const TABS = [
  ['general', 'General'],
  ['business', 'Business details'],
  ['technicians', 'Technicians'],
  ['times', 'Booking times'],
  ['services', 'Services & prices'],
  ['reminders', 'Reminders'],
  ['templates', 'Message templates'],
  ['sms', 'SMS number'],
  ['calendar', 'Google Calendar'],
];

function Check({ ok, label, hint }) {
  return (
    <div className="row between">
      <div><strong>{label}</strong><div className="sub">{hint}</div></div>
      <span className={`badge ${ok ? 'green' : 'amber'}`}>{ok ? 'Connected' : 'Not set up'}</span>
    </div>
  );
}

export default async function Settings({ searchParams }) {
  const sp = await searchParams;
  await requireOwner();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab : 'general';

  return (
    <>
      <div className="pagehead">
        <div><h1>Settings</h1><div className="sub">Only owners can see this page.</div></div>
      </div>
      <nav className="settabs">
        {TABS.map(([k, label]) => <Link key={k} href={`/settings?tab=${k}`} className={tab === k ? 'on' : ''}>{label}</Link>)}
      </nav>
      <Flash sp={sp} />
      {tab === 'general' && <General />}
      {tab === 'technicians' && <Technicians />}
      {tab === 'times' && <Times />}
      {tab === 'services' && <Services />}
      {tab === 'templates' && <Templates selected={sp.t} />}
      {tab === 'sms' && <Sms />}
      {tab === 'business' && <Business />}
      {tab === 'reminders' && <Reminders />}
      {tab === 'calendar' && <Calendar />}
    </>
  );
}

async function General() {
  const u = config.appUrl;
  const replies = repliesStatus();
  const [st, biz, cal, demo] = await Promise.all([getSettings(), getBusiness(), gcalState(), demoCount()]);
  return (
    <div className="split">
      <div className="card">
        <h2>Connections</h2>
        <p className="sub">Keys and passwords are set as environment variables on your host, never in the code. Each feature switches on once its keys are added.</p>
        <div className="list">
          <Check ok={integrations.sms()} label="SMS (TextMagic)" hint={st.sms_from ? `Sending from ${st.sms_from}` : 'TEXTMAGIC_USERNAME, TEXTMAGIC_API_KEY'} />
          <Check ok={integrations.sms() && !!replies && !replies.error} label="SMS replies"
            hint={!integrations.sms() ? 'Starts once SMS is connected' : replies?.error ? `Couldn’t check for replies: ${replies.error}` : replies ? `Last checked ${timeAgo(replies.at)}. New texts appear in Messages.` : 'Checking for the first time…'} />
          <Check ok={integrations.email()} label="Email (Resend)" hint={config.email.from || 'RESEND_API_KEY, EMAIL_FROM'} />
          <Check ok={integrations.stripe()} label="Card payments (Stripe)" hint="STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET" />
          <Check ok={biz.hasBank} label="Bank transfer details" hint={biz.hasBank ? `${biz.bank_account_name} · BSB ${biz.bank_bsb} · ${biz.bank_account_number}` : 'Add them in Business details'} />
          <Check ok={cal.connected && !!cal.calendarId} label="Google Calendar" hint={cal.calendarName ? `Bookings go into “${cal.calendarName}”` : 'Connect it in the Google Calendar tab'} />
          <Check ok={integrations.googleLogin()} label="Sign in with Google" hint="GOOGLE_LOGIN_CLIENT_ID, GOOGLE_LOGIN_CLIENT_SECRET" />
          <Check ok={integrations.googleAds()} label="Google Ads conversions" hint={`Sends jobs when ${config.googleAds.trigger === 'booked' ? 'booked' : 'paid'}`} />
          <Check ok={config.reminders.enabled && st.reminder_hours !== ''} label="Automatic reminders" hint={st.reminder_hours ? `${st.reminder_hours.split(',').map((h) => `${h} hr`).join(', ')} before each job` : 'All off'} />
        </div>
      </div>
      <div className="stack">
        <div className="card">
          <h2>Addresses to paste into other services</h2>
          <div className="field"><label>TextMagic inbound messages callback (optional, makes replies instant)</label><code>{u}/api/webhooks/textmagic?secret={config.textmagic.webhookSecret ? '•••• (your TEXTMAGIC_WEBHOOK_SECRET)' : 'SET_TEXTMAGIC_WEBHOOK_SECRET'}</code></div>
          <div className="field"><label>Stripe webhook endpoint</label><code>{u}/api/webhooks/stripe</code></div>
          <div className="field"><label>Google sign-in redirect URI</label><code>{u}/api/auth/google/callback</code></div>
          <div className="field"><label>Google Calendar redirect URI</label><code>{u}/api/google-calendar/callback</code></div>
        </div>
        <div className="card">
          <h2>Sample data</h2>
          <p className="sub">Adds 10 sample leads (Australian names, Sydney suburbs) and books 5 of them over the next few days, so you can try everything out. They use ACMA&apos;s fictional phone numbers and example.com emails, are marked &quot;Sample&quot;, and never get any texts or emails.</p>
          <p>{demo.leads ? <><strong>{demo.leads}</strong> sample leads and <strong>{demo.bookings}</strong> sample bookings in the system.</> : 'No sample data yet.'}</p>
          <div className="row">
            <form action={addDemoAction}><button className="btn ghost">Add 10 sample leads + 5 bookings</button></form>
            {demo.leads > 0 && (
              <form action={removeDemoAction}><ConfirmButton message="Remove all sample leads and their bookings, invoices and messages?">Remove sample data</ConfirmButton></form>
            )}
          </div>
        </div>
        <form action={sendTest} className="card">
          <h2>Send a test</h2>
          <div className="row">
            <select name="channel" style={{ width: 110 }}><option value="sms">SMS</option><option value="email">Email</option></select>
            <input name="to" placeholder="Your mobile or email" style={{ flex: 1 }} required />
            <button className="btn">Send test</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function TechForm({ t = {} }) {
  const days = (t.work_days || '1,2,3,4,5,6').split(',');
  return (
    <form action={saveTechnician}>
      {t.id && <input type="hidden" name="id" value={t.id} />}
      <div className="fields">
        <div className="field"><label>Name</label><input name="name" defaultValue={t.name || ''} required /></div>
        <div className="field"><label>Mobile (job details are texted here)</label><input name="phone" defaultValue={t.phone || ''} placeholder="04xx xxx xxx" /></div>
        <div className="field"><label>Email (optional)</label><input name="email" type="email" defaultValue={t.email || ''} /></div>
        <div className="field"><label>Calendar colour</label><input name="color" type="color" defaultValue={t.color || '#1f6feb'} style={{ height: 40, padding: 4 }} /></div>
        <div className="field"><label>Starts work</label><input name="work_start" type="time" step="900" defaultValue={t.work_start || '08:00'} required /></div>
        <div className="field"><label>Finishes work</label><input name="work_end" type="time" step="900" defaultValue={t.work_end || '17:00'} required /></div>
      </div>
      <div className="field"><label>Working days</label>
        <div className="daypick">
          {WEEKDAYS.map((d) => (
            <label key={d.n}><input type="checkbox" name="work_days" value={d.n} defaultChecked={days.includes(String(d.n))} />{d.short}</label>
          ))}
        </div>
      </div>
      <div className="row between">
        {t.id ? (
          <select name="is_active" defaultValue={String(t.is_active)} style={{ width: 220 }}>
            <option value="true">Active (can be booked)</option><option value="false">Inactive (hidden from booking)</option>
          </select>
        ) : <span />}
        <button className="btn">{t.id ? 'Save' : 'Add technician'}</button>
      </div>
    </form>
  );
}

async function Technicians() {
  const techs = await q(
    `SELECT t.*, (SELECT count(*)::int FROM bookings b WHERE b.technician_id = t.id AND b.status = 'scheduled' AND b.starts_at > now()) AS upcoming
       FROM technicians t ORDER BY t.is_active DESC, t.name`
  );
  return (
    <div className="split">
      <div className="card">
        <h2>Technicians</h2>
        <p className="sub">Staff assign each job to a technician. A technician can never be double-booked, and only free times inside their working hours are offered.</p>
        <div className="list">
          {techs.map((t) => (
            <details key={t.id}>
              <summary className="row between">
                <div className="row"><span className="tdot" style={{ background: t.color }} /><strong>{t.name}</strong>
                  <span className="sub">{displayPhone(t.phone) || 'no mobile'}</span></div>
                <div className="row">
                  <span className="sub">{t.work_start}–{t.work_end} · {t.work_days.split(',').map((d) => WEEKDAYS[d - 1]?.short).join(' ')}</span>
                  <span className="badge">{t.upcoming} upcoming</span>
                  {!t.is_active && <span className="badge red">Inactive</span>}
                  <span className="sub">Edit ▾</span>
                </div>
              </summary>
              <div style={{ marginTop: 12 }}><TechForm t={t} /></div>
            </details>
          ))}
          {!techs.length && <div className="empty">No technicians yet. Add your first one here.</div>}
        </div>
      </div>
      <div className="card">
        <h2>Add a technician</h2>
        <TechForm />
      </div>
    </div>
  );
}

async function Times() {
  const st = await getSettings();
  return (
    <form action={saveBookingTimes} className="card" style={{ maxWidth: 640 }}>
      <h2>Booking times</h2>
      <div className="field"><label>Offer start times every</label>
        <select name="slot_minutes" defaultValue={st.slot_minutes} style={{ width: 200 }}>
          {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
      </div>
      <div className="field"><label>Travel time to keep free between jobs (minutes)</label>
        <input name="buffer_minutes" type="number" min="0" max="240" step="5" defaultValue={st.buffer_minutes} style={{ width: 200 }} />
        <p className="sub" style={{ marginTop: 4 }}>Only affects which times are suggested. Staff can still type a time closer to another job, but overlapping jobs are always blocked.</p>
      </div>
      <label className="check" style={{ marginBottom: 14 }}>
        <input type="checkbox" name="notify_technician" defaultChecked={st.notify_technician !== 'false'} /> Tick "Text the job to the technician" by default on new bookings
      </label>
      <button className="btn">Save</button>
    </form>
  );
}

async function Services() {
  const { gst } = await getBusiness();
  const services = await q(`SELECT * FROM services ORDER BY is_active DESC, name`);
  return (
    <div className="card" style={{ maxWidth: 820 }}>
      <h2>Services &amp; prices</h2>
      {gst && <p className="sub">Enter prices before GST. 10% GST is added to what the customer pays.</p>}
      <div className="list">
        {services.map((s) => (
          <form key={s.id} action={saveService}>
            <input type="hidden" name="id" value={s.id} />
            <div className="field"><input name="name" defaultValue={s.name} required /></div>
            <div className="row">
              <input name="price" defaultValue={(s.price_cents / 100).toFixed(2)} style={{ width: 100 }} title="Price before GST" />
              <input name="duration_minutes" type="number" defaultValue={s.duration_minutes} style={{ width: 90 }} title="Minutes" />
              <select name="is_active" defaultValue={String(s.is_active)} style={{ width: 110 }}><option value="true">Active</option><option value="false">Hidden</option></select>
              <span className="sub">{gst ? `+ GST = ${money(addGst(s.price_cents))}` : money(s.price_cents)} · {s.duration_minutes} min</span>
            </div>
            <div className="field" style={{ marginTop: 8 }}><label>How the customer should get ready (used in reminders as {'{prep_instructions}'})</label>
              <textarea name="prep_instructions" defaultValue={s.prep_instructions || ''} style={{ minHeight: 60 }}
                placeholder="e.g. Please vacuum, move small items off the floor and keep pets away until the carpet is dry." /></div>
            <button className="btn grey sm">Save</button>
          </form>
        ))}
        <form action={saveService}>
          <h3 style={{ marginTop: 6 }}>Add a service</h3>
          <div className="field"><input name="name" placeholder="e.g. Mattress steam clean" required /></div>
          <div className="row">
            <input name="price" placeholder={gst ? '$ + GST' : 'Price $'} style={{ width: 100 }} />
            <input name="duration_minutes" type="number" placeholder="Minutes" defaultValue={120} style={{ width: 90 }} />
            <button className="btn sm">Add</button>
          </div>
        </form>
      </div>
    </div>
  );
}

async function Templates({ selected }) {
  const current = await getTemplates();
  const kind = TEMPLATE_KINDS.find((k) => k.key === selected) || TEMPLATE_KINDS[0];
  const t = current[kind.key], d = DEFAULT_TEMPLATES[kind.key];
  const edited = t.sms !== d.sms || t.subject !== d.subject || t.email !== d.email;
  const sample = Object.fromEntries(PLACEHOLDERS.map(([k, , ex]) => [k, ex]));
  return (
    <div className="grid" style={{ gridTemplateColumns: '240px 1fr', alignItems: 'start' }}>
      <div className="card" style={{ padding: 8 }}>
        {TEMPLATE_KINDS.map((k) => (
          <Link key={k.key} href={`/settings?tab=templates&t=${k.key}`}
            className={`tplitem ${k.key === kind.key ? 'on' : ''}`}>{k.label}</Link>
        ))}
      </div>
      <div className="card">
        <h2>{kind.label}</h2>
        <p className="sub">{kind.when}</p>
        <TemplateEditor key={kind.key} kind={kind.key} initial={t} placeholders={PLACEHOLDERS} sample={sample}
          smsOnly={kind.smsOnly} action={saveTemplate} resetAction={resetTemplate} isEdited={edited} />
      </div>
    </div>
  );
}

async function Sms() {
  const st = await getSettings();
  let senders = [], error = null;
  if (integrations.sms()) {
    try { senders = await textmagicSenders(); } catch (e) { error = e.message; }
  }
  const current = st.sms_from;
  const isCustom = current && !senders.some((x) => x.value === current);
  return (
    <form action={saveSmsFrom} className="card" style={{ maxWidth: 720 }}>
      <h2>Which number texts are sent from</h2>
      {!integrations.sms() && (
        <div className="flash err">TextMagic isn&apos;t connected yet. Add <code>TEXTMAGIC_USERNAME</code> and <code>TEXTMAGIC_API_KEY</code> on your host, redeploy, and your numbers will appear here.</div>
      )}
      {error && <div className="flash err">Couldn&apos;t load your TextMagic numbers: {error}</div>}
      <p className="sub">Customers see this number and their replies come back to it (and show up in Messages). A sender name like &quot;BrothersCC&quot; can&apos;t receive replies.</p>

      <label className="radio">
        <input type="radio" name="sms_from" value="" defaultChecked={!current} />
        <div><strong>TextMagic default</strong><div className="sub">{config.textmagic.from ? `TEXTMAGIC_FROM: ${config.textmagic.from}` : 'Whatever your TextMagic account uses by default'}</div></div>
      </label>
      {senders.map((x) => (
        <label key={x.value} className="radio">
          <input type="radio" name="sms_from" value={x.value} defaultChecked={current === x.value} />
          <div><strong>{x.label}</strong><div className="sub">{x.kind}{x.note ? ` · ${x.note}` : ''}</div></div>
        </label>
      ))}
      <label className="radio">
        <input type="radio" name="sms_from" value="__custom" defaultChecked={!!isCustom} />
        <div style={{ flex: 1 }}><strong>Another number or sender name</strong>
          <input name="sms_custom" defaultValue={isCustom ? current : ''} placeholder="e.g. 61480000000 or BrothersCC" style={{ marginTop: 6 }} />
        </div>
      </label>
      <button className="btn">Save</button>
    </form>
  );
}

async function Business() {
  const b = await getBusiness();
  const field = (k) => BUSINESS_FIELDS.find((f) => f[0] === k)[1];
  return (
    <form action={saveBusiness} className="split">
      <div className="card">
        <h2>Your business</h2>
        <p className="sub">Shown at the top of every invoice and used in messages.</p>
        <div className="fields">
          {['name', 'legal_name', 'abn', 'phone', 'email', 'website'].map((k) => (
            <div key={k} className="field"><label>{field(k)}</label><input name={k} defaultValue={b[k] || ''} /></div>
          ))}
        </div>
        <div className="field"><label>{field('address')}</label><textarea name="address" defaultValue={b.address || ''} style={{ minHeight: 60 }} /></div>
        <label className="check" style={{ marginBottom: 12 }}><input type="checkbox" name="gst_registered" defaultChecked={b.gst} /> Registered for GST (10% GST is added to every price, and invoices say &quot;Tax invoice&quot;)</label>
      </div>
      <div className="stack">
        <div className="card">
          <h2>Bank details for payments</h2>
          <p className="sub">Printed on invoices and the payment page, with the invoice or booking number as the reference.</p>
          <div className="field"><label>{field('bank_account_name')}</label><input name="bank_account_name" defaultValue={b.bank_account_name || ''} /></div>
          <div className="fields">
            <div className="field"><label>{field('bank_bsb')}</label><input name="bank_bsb" defaultValue={b.bank_bsb || ''} placeholder="062-000" /></div>
            <div className="field"><label>{field('bank_account_number')}</label><input name="bank_account_number" defaultValue={b.bank_account_number || ''} /></div>
          </div>
        </div>
        <div className="card">
          <h2>Invoices</h2>
          <div className="field"><label>{field('invoice_terms_days')}</label><input name="invoice_terms_days" type="number" min="0" max="90" defaultValue={b.invoice_terms_days} style={{ width: 120 }} /></div>
          <div className="field"><label>{field('invoice_notes')}</label><textarea name="invoice_notes" defaultValue={b.invoice_notes || ''} style={{ minHeight: 60 }} /></div>
          <button className="btn">Save business details</button>
        </div>
      </div>
    </form>
  );
}

async function Reminders() {
  const st = await getSettings();
  const on = String(st.reminder_hours || '').split(',').map(Number);
  return (
    <form action={saveReminders} className="card" style={{ maxWidth: 720 }}>
      <h2>Automatic reminders</h2>
      <p className="sub">Sent by SMS and email before every booking. Each one includes how to get ready (from the service) and the access details on the lead. Change the wording in <Link href="/settings?tab=templates&t=reminder_48h">Message templates</Link>.</p>
      {REMINDER_HOURS.map((h) => (
        <label key={h} className="radio">
          <input type="checkbox" name="reminder_hours" value={h} defaultChecked={on.includes(h)} />
          <div><strong>{h} hour{h === 1 ? '' : 's'} before</strong>
            <div className="sub">{{ 48: 'Two days before: what to expect and how to get ready.', 24: 'The day before: preparation and access details.', 8: 'Morning of the job: parking, access and pets.', 1: '“Technician on the way” with arrival time.' }[h]}</div></div>
        </label>
      ))}
      <p className="sub">If a job is booked too late for a reminder (for example 30 hours ahead), that one is skipped and the next one goes out. Moving a booking to a new time sends them again.</p>
      <button className="btn">Save</button>
    </form>
  );
}

async function Calendar() {
  const st = await gcalState();
  const ready = gcalConfigured();
  let cals = [], err = null;
  if (st.connected) { try { cals = await listCalendars(); } catch (e) { err = e.message; } }
  const counts = (await q(`SELECT count(*) FILTER (WHERE gcal_event_id IS NOT NULL)::int AS synced,
                                  count(*) FILTER (WHERE gcal_error IS NOT NULL)::int AS failed
                             FROM bookings WHERE status <> 'cancelled' AND starts_at > now() - interval '30 days'`))[0];
  return (
    <div className="split">
      <div className="card">
        <h2>Google Calendar</h2>
        <p className="sub">Every booking is added to a Google Calendar automatically, and updated or removed when it&apos;s changed or cancelled. Each event has the customer, address, technician, price, job details and a link back to the booking.</p>
        {st.error && <div className="flash err">{st.error}</div>}
        {err && <div className="flash err">Couldn&apos;t load your calendars: {err}</div>}
        {!ready && (
          <div className="flash err">Google isn&apos;t set up yet. Follow the steps on the right, then come back here.</div>
        )}
        {ready && !st.connected && (
          <a className="btn" href="/api/google-calendar/connect">Connect Google Calendar</a>
        )}
        {st.connected && (
          <>
            <p>Connected to <strong>{st.email || 'Google'}</strong>{st.calendarName ? <> · bookings go into <strong>{st.calendarName}</strong></> : ''}</p>
            {st.calendarId && <p className="sub">{counts.synced} upcoming booking{counts.synced === 1 ? '' : 's'} in Google Calendar{counts.failed ? ` · ${counts.failed} couldn’t be copied (retrying every 5 minutes)` : ''}.</p>}
            <form action={chooseCalendarAction} className="stack" style={{ gap: 6, marginBottom: 14 }}>
              <label>Which calendar should bookings go into?</label>
              {cals.map((c) => (
                <label key={c.id} className="radio">
                  <input type="radio" name="calendar_id" value={c.id} defaultChecked={c.id === st.calendarId} />
                  <div><span className="tdot" style={{ background: c.color || '#1f6feb' }} /><strong>{c.name}</strong>{c.primary ? <span className="sub"> (main calendar)</span> : ''}</div>
                </label>
              ))}
              <div><button className="btn">Use this calendar</button></div>
            </form>
            <form action={disconnectCalendarAction}><button className="btn grey sm">Disconnect</button></form>
          </>
        )}
      </div>
      <div className="card">
        <h2>One-time set-up</h2>
        <ol className="steps-list">
          <li>Go to <strong>console.cloud.google.com</strong> and create a project (or use the one for Sign in with Google).</li>
          <li><strong>APIs &amp; Services → Library</strong>: enable <strong>Google Calendar API</strong>.</li>
          <li><strong>OAuth consent screen</strong>: add the scopes <code>calendar.events</code> and <code>calendar.calendarlist.readonly</code>. If you use Google Workspace, choose <strong>Internal</strong>; otherwise add your Google account as a <strong>test user</strong>.</li>
          <li><strong>Credentials → OAuth client ID (Web application)</strong>. Add this redirect URI:<br /><code>{config.appUrl}/api/google-calendar/callback</code></li>
          <li>In Hostinger, add the environment variables <code>GOOGLE_LOGIN_CLIENT_ID</code> and <code>GOOGLE_LOGIN_CLIENT_SECRET</code> (the same ones Sign in with Google uses), then redeploy.</li>
          <li>Come back here and click <strong>Connect Google Calendar</strong>.</li>
        </ol>
      </div>
    </div>
  );
}
