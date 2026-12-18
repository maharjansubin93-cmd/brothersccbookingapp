import { q } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { config, integrations } from '@/lib/config';
import { money } from '@/lib/format';
import { Flash } from '@/components/ui';
import { saveService, sendTest } from '../actions';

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
  const services = await q(`SELECT * FROM services ORDER BY is_active DESC, name`);
  const u = config.appUrl;

  return (
    <>
      <div className="pagehead">
        <div><h1>Settings</h1><div className="sub">Passwords and keys are never stored in the code. They are set as environment variables on your host (see README).</div></div>
      </div>
      <Flash sp={sp} />

      <div className="split">
        <div className="stack">
          <div className="card">
            <h2>Connections</h2>
            <div className="list">
              <Check ok={integrations.sms()} label="SMS (TextMagic)" hint={config.textmagic.from ? `Sending from ${config.textmagic.from}` : 'TEXTMAGIC_USERNAME, TEXTMAGIC_API_KEY, TEXTMAGIC_FROM'} />
              <Check ok={!!config.textmagic.webhookSecret} label="SMS replies (TextMagic callback)" hint="TEXTMAGIC_WEBHOOK_SECRET + callback URL below" />
              <Check ok={integrations.email()} label="Email (Resend)" hint={config.email.from || 'RESEND_API_KEY, EMAIL_FROM'} />
              <Check ok={integrations.stripe()} label="Card payments (Stripe)" hint="STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET" />
              <Check ok={integrations.bank()} label="Bank transfer details" hint={integrations.bank() ? `${config.bank.accountName} · BSB ${config.bank.bsb} · ${config.bank.accountNumber}` : 'BANK_ACCOUNT_NAME, BANK_BSB, BANK_ACCOUNT_NUMBER'} />
              <Check ok={integrations.googleAds()} label="Google Ads conversions" hint={`Sends jobs when ${config.googleAds.trigger === 'booked' ? 'booked' : 'paid'} · API ${config.googleAds.apiVersion}`} />
              <Check ok={integrations.googleLogin()} label="Sign in with Google" hint="GOOGLE_LOGIN_CLIENT_ID, GOOGLE_LOGIN_CLIENT_SECRET" />
              <Check ok={config.reminders.enabled} label="Automatic reminders" hint="24 hr and 2 hr before each booking (REMINDERS_ENABLED)" />
            </div>
          </div>

          <div className="card">
            <h2>Addresses to paste into other services</h2>
            <div className="field"><label>TextMagic inbound messages callback</label><code>{u}/api/webhooks/textmagic?secret={config.textmagic.webhookSecret ? '•••• (your TEXTMAGIC_WEBHOOK_SECRET)' : 'SET_TEXTMAGIC_WEBHOOK_SECRET'}</code></div>
            <div className="field"><label>Stripe webhook endpoint</label><code>{u}/api/webhooks/stripe</code></div>
            <div className="field"><label>Google sign-in redirect URI (Google Cloud → Credentials)</label><code>{u}/api/auth/google/callback</code></div>
            {config.leadFormEnabled && <div className="field"><label>Website quote form posts to</label><code>{u}/api/leads/public</code></div>}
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

        <div className="card">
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
      </div>
    </>
  );
}
