// Turns DATABASE_URL into node-postgres settings, switching SSL on automatically
// for hosted databases (Supabase, Neon, etc.) and off for local/Railway-internal ones.
// Override with PGSSL=true or PGSSL=false if ever needed.
export function pgConfig() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set. Add your database connection string as DATABASE_URL.');
  let url;
  try { url = new URL(raw); } catch { return { connectionString: raw }; }

  // node-postgres treats sslmode in the URL as "verify-full", which fails on some hosted
  // poolers, so we remove it and set SSL ourselves.
  for (const k of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(k);

  const host = url.searchParams.get('host') || url.hostname;
  const local = !host || host.startsWith('/') || ['localhost', '127.0.0.1', '::1'].includes(host) || host.endsWith('.railway.internal');
  const flag = (process.env.PGSSL || '').toLowerCase();
  const useSsl = flag === 'true' ? true : flag === 'false' ? false : !local;

  return { connectionString: url.toString(), ssl: useSsl ? { rejectUnauthorized: false } : undefined };
}
