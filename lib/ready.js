// Makes sure the database tables exist before the first query (runs once per server start).
import { migrate } from './migrate.js';

export function ensureMigrated() {
  if (!globalThis.__dbReady) {
    globalThis.__dbReady = migrate().catch((e) => {
      globalThis.__dbReady = null; // try again on the next request
      throw e;
    });
  }
  return globalThis.__dbReady;
}
