import { q } from '@/lib/db';
import { requireOwner, ONLINE_SQL } from '@/lib/auth';
import { ROLES, roleLabel } from '@/lib/roles';
import { fmtDateTime } from '@/lib/format';
import Presence from '@/components/Presence';
import { Flash } from '@/components/ui';
import { createStaff, updateStaff } from '../actions';

function RoleSelect({ value }) {
  return <select name="role" defaultValue={value}>{ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>;
}

export default async function Staff({ searchParams }) {
  const sp = await searchParams;
  await requireOwner();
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
                      <span className="badge">{roleLabel(u.role)}</span>
                      {!u.is_active && <span className="badge red">Disabled</span>}
                      <span className="sub">Edit ▾</span>
                    </div>
                  </summary>
                  <form action={updateStaff} style={{ marginTop: 12 }}>
                    <input type="hidden" name="id" value={u.id} />
                    <div className="fields">
                      <div className="field"><label>Name</label><input name="name" defaultValue={u.name} required /></div>
                      <div className="field"><label>Mobile</label><input name="phone" defaultValue={u.phone || ''} /></div>
                      <div className="field"><label>Access level</label>
                        <RoleSelect value={u.role} />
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
        </div>

        <div className="stack">
          <form action={createStaff} className="card">
            <h2>Add a staff member</h2>
            <div className="field"><label>Name</label><input name="name" required /></div>
            <div className="field"><label>Email (their sign-in; use their Google email to allow Sign in with Google)</label><input name="email" type="email" required /></div>
            <div className="field"><label>Mobile</label><input name="phone" /></div>
            <div className="fields">
              <div className="field"><label>Password (10+ characters)</label><input name="password" type="password" autoComplete="new-password" required minLength={10} /></div>
              <div className="field"><label>Access level</label>
                <RoleSelect value="staff" />
              </div>
            </div>
            {ROLES.map((r) => <p key={r.key} className="sub"><strong>{r.label}:</strong> {r.can}</p>)}
            <button className="btn">Add staff member</button>
          </form>
        </div>
      </div>
    </>
  );
}
