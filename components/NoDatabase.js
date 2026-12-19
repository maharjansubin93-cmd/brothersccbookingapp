// Shown instead of a crash when the database isn't connected yet.
export default function NoDatabase({ error }) {
  return (
    <div className="center">
      <div className="card narrow">
        <h1>Almost there</h1>
        <p>The app is running but can&apos;t reach its database yet.</p>
        <p className="sub">
          In your hosting settings, add one environment variable called <code>DATABASE_URL</code> with your
          PostgreSQL connection string (for example from Supabase → Connect), then restart or redeploy.
        </p>
        {error && <p className="sub" style={{ marginTop: 12 }}>Details: {error}</p>}
      </div>
    </div>
  );
}
