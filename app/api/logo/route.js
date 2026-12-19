import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '@/lib/config';

// Serves the logo from this app's own address, cached, so pages don't wait on another website.
// Uses public/logo.png if it exists, otherwise downloads LOGO_URL once and keeps it in memory.
export async function GET() {
  const g = globalThis;
  if (!g.__logo || g.__logo.at < Date.now() - 24 * 3600_000) {
    try {
      const body = await fs.readFile(path.join(process.cwd(), 'public', 'logo.png'));
      g.__logo = { body, type: 'image/png', at: Date.now() };
    } catch {
      if (!config.logoUrl) return new Response('No logo', { status: 404 });
      try {
        const res = await fetch(config.logoUrl, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(String(res.status));
        g.__logo = { body: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || 'image/png', at: Date.now() };
      } catch {
        return new Response('Logo unavailable', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      }
    }
  }
  return new Response(g.__logo.body, {
    headers: { 'Content-Type': g.__logo.type, 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' },
  });
}
