import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { q, one } from '@/lib/db';
import { config } from '@/lib/config';
import { startSession } from '@/lib/login';
import Logo from '@/components/Logo';
import NoDatabase from '@/components/NoDatabase';

export const dynamic = 'force-dynamic';

// First-run page: creates the first admin account. Disappears for good once any account exists.
async function createFirstAdmin(fd) {
  'use server';
  const name = String(fd.get('name') || '').trim();
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  if (!name || !email.includes('@')) redirect('/setup?err=details');
  if (password.length < 10) redirect('/setup?err=short');
  if (password !== String(fd.get('password2') || '')) redirect('/setup?err=match');

  // Only inserts if there are still no users, so this can never add a second "first admin".
  const row = await one(
    `INSERT INTO users (name, email, password_hash, role)
     SELECT $1, $2, $3, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING id`,
    [name, email, await bcrypt.hash(password, 12)]
  );
  if (!row) redirect('/login');
  await startSession(row.id);
  redirect('/?ok=' + encodeURIComponent('Welcome! Add your team on the Staff page.'));
}

const ERR = {
  details: 'Please enter your name and email.',
  short: 'Password must be at least 10 characters.',
  match: "The two passwords don't match.",
};

export default async function Setup({ searchParams }) {
  let count;
  try {
    count = (await one(`SELECT count(*)::int AS n FROM users`)).n;
  } catch (e) {
    return <NoDatabase error={e.message} />;
  }
  if (count > 0) redirect('/login');
  const sp = await searchParams;

  return (
    <div className="center">
      <div className="auth-card">
        <Logo src={config.logoUrl} className="setup-logo" alt={config.business.name} />
        <h2>Welcome to {config.appName}</h2>
        <p className="sub" style={{ marginBottom: 18 }}>
          Create the main admin account. You&apos;ll add the rest of your team after this.
        </p>
        {ERR[sp?.err] && <div className="flash err">{ERR[sp.err]}</div>}
        <form action={createFirstAdmin}>
          <div className="field"><label>Your name</label><input name="name" required /></div>
          <div className="field"><label>Email (use your Google email if you want Sign in with Google later)</label><input name="email" type="email" autoComplete="username" required /></div>
          <div className="field"><label>Password (10+ characters)</label><input name="password" type="password" autoComplete="new-password" minLength={10} required /></div>
          <div className="field"><label>Password again</label><input name="password2" type="password" autoComplete="new-password" minLength={10} required /></div>
          <button className="btn block">Create admin account</button>
        </form>
      </div>
    </div>
  );
}
