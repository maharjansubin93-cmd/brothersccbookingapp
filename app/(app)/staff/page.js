import { q } from '@/lib/db';
import { requireUser, ONLINE_SQL } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import Presence from '@/components/Presence';
import { Flash } from '@/components/ui';
import { createStaff, updateStaff, changeOwnPassword } from '../actions';

export default async function Staff({ searchParams }) {
  const sp = await searchParams;
  const me = await requireUser();
  const users = await q(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.is_active, u.last_seen_at, u.created_at, ${ONLINE_SQL} AS online
       FROM users u ORDER BY u.is_active DESC, online DESC, u.name`
  );

  return (
    <>
      <div className="pagehead">
        <div><h1>Staff</h1><div className="sub">Green = signed in and using the app right now. Grey = offline.</div></div>
      </div>
      <Flash sp={sp} />

      <div className="split">
        <div className="stack">
          <div className="card">
            <h2>Who&apos;s online</h2>
            <Presence initial={users} />
          </div>

          {me.role === 'admin' && (
            <div className="card">
              <h2>Team members</h2>
              <div className="list">
                {users.map((u) => (
                  <details key={u.id}>
                    <summary className="row between">
                      <div className="row">
                        <span className={`dot ${u.online ? 'on' : ''}`} />
                        <strong>{u.name}</strong> <span className="sub">{u.email}</span>
                      </div>
                      <div className="row">
                        {u.role === 'admin' && <span className="badge">Admin</span>}
                        {!u.is_active && <span className="badge red">Disabled</span>}
                        <span className="sub">Edit ▾</span>
                      </div>
                    </summary>
                    <form action={updateStaff} style={{ marginTop: 12 }}>
                      <input type="hidden" name="id" value={u.id} />
                      <div className="fields">
                        <div className="field"><label>Name</label><input name="name" defaultValue={u.name} required /></div>
                        <div className="field"><label>Mobile</label><input name="phone" defaultValue={u.phone || ''} /></div>
                        <div className="field"><label>Role</label>
                          <select name="role" defaultValue={u.role}><option value="staff">Staff</option><option value="admin">Admin</option></select>
                        </div>
                        <div className="field"><label>Account</label>
                          <select name="is_active" defaultValue={String(u.is_active)}><option value="true">Active</option><option value="false">Disabled (can&apos;t sign in)</option></select>
                        </div>
                        <div className="field"><label>New password (leave blank to keep)</label><input name="password" type="password" autoComplete="new-password" /></div>
                      </div>
                      <div className="row between">
                        <span className="sub">Added {fmtDateTime(u.created_at)}</span>
                        <button className="btn sm">Save</button>
                      </div>
                    </form>
                  </details>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="stack">
          {me.role === 'admin' && (
            <form action={createStaff} className="card">
              <h2>Add a staff member</h2>
              <div className="field"><label>Name</label><input name="name" required /></div>
              <div className="field"><label>Email (their sign-in; use their Google email to allow Sign in with Google)</label><input name="email" type="email" required /></div>
              <div className="field"><label>Mobile</label><input name="phone" /></div>
              <div className="fields">
                <div className="field"><label>Password (10+ characters)</label><input name="password" type="password" autoComplete="new-password" required minLength={10} /></div>
                <div className="field"><label>Role</label>
                  <select name="role" defaultValue="staff"><option value="staff">Staff</option><option value="admin">Admin (can manage staff &amp; settings)</option></select>
                </div>
              </div>
              <button className="btn">Add staff member</button>
            </form>
          )}

          <form action={changeOwnPassword} className="card">
            <h2>Change my password</h2>
            <div className="field"><label>Current password</label><input name="current" type="password" autoComplete="current-password" required /></div>
            <div className="field"><label>New password</label><input name="next" type="password" autoComplete="new-password" required minLength={10} /></div>
            <button className="btn grey">Change password</button>
          </form>
        </div>
      </div>
    </>
  );
}
