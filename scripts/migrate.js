// Manual run: `npm run migrate`. The app also does this by itself on start-up.
import { migrate } from '../lib/migrate.js';

try {
  await migrate();
  console.log('[migrate] done');
} catch (e) {
  console.error('[migrate] failed:', e.message);
  process.exit(1);
}
