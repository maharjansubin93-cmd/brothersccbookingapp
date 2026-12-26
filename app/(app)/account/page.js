import { requireUser } from '@/lib/auth';
import { roleLabel } from '@/lib/roles';
import { Flash } from '@/components/ui';
import { changeOwnPassword, updateOwnDetails } from '../actions';

export default async function Account({ searchParams }) {
  const sp = await searchParams;
  const me = await requireUser();
  return (
    <>
      <div className="pagehead">
        <div><h1>My account</h1><div className="sub">Your access level: {roleLabel(me.role)}</div></div>
      </div>
      <Flash sp={sp} />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <form action={updateOwnDetails} className="card">
          <h2>My details</h2>
          <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" defaultValue={me.name} required /></div>
          <div className="field"><label htmlFor="phone">Mobile</label><input id="phone" name="phone" defaultValue={me.phone || ''} /></div>
          <div className="field"><label htmlFor="email">Email (you sign in with this)</label><input id="email" name="email" type="email" defaultValue={me.email} required /></div>
          <div className="field"><label htmlFor="confirm">Current password (only needed to change your email)</label><input id="confirm" name="current" type="password" autoComplete="current-password" /></div>
          <button className="btn">Save my details</button>
        </form>

        <form action={changeOwnPassword} className="card">
          <h2>Change my password</h2>
          <div className="field"><label htmlFor="current">Current password</label><input id="current" name="current" type="password" autoComplete="current-password" required /></div>
          <div className="field"><label htmlFor="next">New password (10+ characters)</label><input id="next" name="next" type="password" autoComplete="new-password" required minLength={10} /></div>
          <button className="btn grey">Change password</button>
        </form>
      </div>
    </>
  );
}
