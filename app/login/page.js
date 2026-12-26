import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { config, integrations } from '@/lib/config';
import Logo from '@/components/Logo';
import Steam from '@/components/Steam';
import NoDatabase from '@/components/NoDatabase';
import { one } from '@/lib/db';
import { getUser } from '@/lib/auth';
import { activeUserByEmail, clientIp, isLockedOut, recordAttempt, startSession } from '@/lib/login';

export const dynamic = 'force-dynamic';

// Compared against when the email doesn't exist, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = '$2b$12$nwRsT0d2UE9hRxODsGciJeSPjyfqj0Ex/komnXpuSU5MHJEIgQfDW';

async function login(fd) {
  'use server';
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  const ip = await clientIp();
  if (await isLockedOut(email, ip)) redirect('/login?err=locked');

  const user = await activeUserByEmail(email);
  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.is_active || !ok) {
    await recordAttempt(email, ip, false);
    redirect('/login?err=1');
  }
  await recordAttempt(email, ip, true);
  await startSession(user.id);
  redirect('/');
}

const ERRORS = {
  1: 'Wrong email or password.',
  locked: 'Too many attempts. Please wait 15 minutes and try again, or ask an admin to reset your password.',
  google_noaccount: "That Google account isn't set up in the system. Ask an admin to add your Google email on the Staff page.",
  google_failed: 'Google sign-in didn’t work. Please try again.',
  google_state: 'Your sign-in expired. Please try again.',
  google_cancel: 'Google sign-in was cancelled.',
  google_off: 'Sign in with Google isn’t switched on yet.',
};

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
    </svg>
  );
}

export default async function LoginPage({ searchParams }) {
  let users;
  try {
    users = (await one(`SELECT count(*)::int AS n FROM users`)).n;
  } catch (e) {
    return <NoDatabase error={e.message} />;
  }
  if (users === 0) redirect('/setup'); // brand-new install: create the first admin
  if (await getUser()) redirect('/');
  const sp = await searchParams;
  const err = ERRORS[sp?.err];
  return (
    <div className="auth">
      <section className="auth-brand glow">
        <Steam />
        <div className="auth-topbar">#1 rated in Sydney · Carpet cleaning &amp; pest control</div>
        <div className="auth-brand-inner">
          <Logo src={config.logoUrl} className="auth-logo" alt={config.business.name} />
          <h1>{config.appName.replace(/ System$/, '')} <span>System</span></h1>
          <p>Leads, bookings, payments and your team, all in one place.</p>
          <ul>
            <li>Every lead and where it came from</li>
            <li>Bookings with automatic SMS &amp; email reminders</li>
            <li>Card and bank transfer payments</li>
            <li>See who on the team is online</li>
          </ul>
        </div>
      </section>

      <section className="auth-form">
        <div className="auth-card">
          <h2>Staff sign in</h2>
          <p className="sub" style={{ marginBottom: 20 }}>{config.appName}</p>
          {err && <div className="flash err">{err}</div>}

          {integrations.googleLogin() && (
            <>
              <a href="/api/auth/google" className="btn google">
                <GoogleG /> Sign in with Google
              </a>
              <div className="or"><span>or use your email</span></div>
            </>
          )}

          <form action={login}>
            <div className="field"><label>Email</label><input name="email" type="email" autoComplete="username" required /></div>
            <div className="field"><label>Password</label><input name="password" type="password" autoComplete="current-password" required /></div>
            <button className="btn block">Sign in</button>
          </form>
          <p className="sub" style={{ marginTop: 18, fontSize: '.8rem' }}>
            Accounts are created by an admin. Forgotten your password? Ask an admin to reset it.
          </p>
        </div>
      </section>
    </div>
  );
}
