import Link from 'next/link';
import { q } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { config, integrations } from '@/lib/config';
import { money, displayPhone } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { getTemplates, DEFAULT_TEMPLATES, TEMPLATE_KINDS, PLACEHOLDERS } from '@/lib/templates';
import { WEEKDAYS } from '@/lib/availability';
import { textmagicSenders } from '@/lib/providers';
import { Flash } from '@/components/ui';
import TemplateEditor from '@/components/TemplateEditor';
import {
  saveService, sendTest, saveTechnician, saveBookingTimes, saveTemplate, resetTemplate, saveSmsFrom,
} from '../actions';

const TABS = [
  ['general', 'General'],
  ['technicians', 'Technicians'],
  ['times', 'Booking times'],
  ['services', 'Services & prices'],
  ['templates', 'Message templates'],
  ['sms', 'SMS number'],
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
  await requireAdmin();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab : 'general';

  return (
    <>
      <div className="pagehead">
        <div><h1>Settings</h1><div className="sub">Only admins can see this page.</div></div>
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
    </>
  );
}

async function General() {
  const u = config.appUrl;
  const st = await getSettings();
  return (
    <div className="split">
      <div className="card">
        <h2>Connections</h2>
        <p className="sub">Keys and passwords are set as environment variables on your host, never in the code. Each feature switches on once its keys are added.</p>
        <div className="list">
          <Check ok={integrations.sms()} label="SMS (TextMagic)" hint={st.sms_from ? `Sending from ${st.sms_from}` : 'TEXTMAGIC_USERNAME, TEXTMAGIC_API_KEY'} />
          <Check ok={!!config.textmagic.webhookSecret} label="SMS replies (TextMagic callback)" hint="TEXTMAGIC_WEBHOOK_SECRET + callback address below" />
          <Check ok={integrations.email()} label="Email (Resend)" hint={config.email.from || 'RESEND_API_KEY, EMAIL_FROM'} />
          <Check ok={integrations.stripe()} label="Card payments (Stripe)" hint="STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET" />
          <Check ok={integrations.bank()} label="Bank transfer details" hint={integrations.bank() ? `${config.bank.accountName} · BSB ${config.bank.bsb} · ${config.bank.accountNumber}` : 'BANK_ACCOUNT_NAME, BANK_BSB, BANK_ACCOUNT_NUMBER'} />
          <Check ok={integrations.googleLogin()} label="Sign in with Google" hint="GOOGLE_LOGIN_CLIENT_ID, GOOGLE_LOGIN_CLIENT_SECRET" />
          <Check ok={integrations.googleAds()} label="Google Ads conversions" hint={`Sends jobs when ${config.googleAds.trigger === 'booked' ? 'booked' : 'paid'}`} />
          <Check ok={config.reminders.enabled} label="Automatic reminders" hint="24 hr and 2 hr before each booking" />
        </div>
      </div>
      <div className="stack">
        <div className="card">
          <h2>Addresses to paste into other services</h2>
          <div className="field"><label>TextMagic inbound messages callback</label><code>{u}/api/webhooks/textmagic?secret={config.textmagic.webhookSecret ? '•••• (your TEXTMAGIC_WEBHOOK_SECRET)' : 'SET_TEXTMAGIC_WEBHOOK_SECRET'}</code></div>
          <div className="field"><label>Stripe webhook endpoint</label><code>{u}/api/webhooks/stripe</code></div>
          <div className="field"><label>Google sign-in redirect URI</label><code>{u}/api/auth/google/callback</code></div>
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
  const services = await q(`SELECT * FROM services ORDER BY is_active DESC, name`);
  return (
    <div className="card" style={{ maxWidth: 820 }}>
      <h2>Services &amp; prices</h2>
      <div className="list">
        {services.map((s) => (
          <form key={s.id} action={saveService}>
            <input type="hidden" name="id" value={s.id} />
            <div className="field"><input name="name" defaultValue={s.name} required /></div>
            <div className="row">
              <input name="price" defaultValue={(s.price_cents / 100).toFixed(2)} style={{ width: 100 }} title="Price $" />
              <input name="duration_minutes" type="number" defaultValue={s.duration_minutes} style={{ width: 90 }} title="Minutes" />
              <select name="is_active" defaultValue={String(s.is_active)} style={{ width: 110 }}><option value="true">Active</option><option value="false">Hidden</option></select>
              <button className="btn grey sm">Save</button>
              <span className="sub">{money(s.price_cents)} · {s.duration_minutes} min</span>
            </div>
          </form>
        ))}
        <form action={saveService}>
          <h3 style={{ marginTop: 6 }}>Add a service</h3>
          <div className="field"><input name="name" placeholder="e.g. Mattress steam clean" required /></div>
          <div className="row">
            <input name="price" placeholder="Price $" style={{ width: 100 }} />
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
