import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, ready } from './db.js';

// Versioned SQL migrations: migrations/NNN_name.sql run once each, in order, inside a transaction.
// (The older inline ALTERs in db.js stay as they are; every NEW schema change goes in a migration file.)
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function runMigrations() {
  await ready;                                            // base tables exist first
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(727274)');     // two servers starting together must not race
    await c.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT NOW())`);
    const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    const applied = [];
    for (const f of files) {
      if (done.has(f)) continue;
      try {
        await c.query('BEGIN');
        await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
        await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
        await c.query('COMMIT');
        applied.push(f);
      } catch (err) {
        await c.query('ROLLBACK');
        throw new Error(`Migration ${f} failed: ${err.message}`);
      }
    }
    return applied;
  } finally {
    try { await c.query('SELECT pg_advisory_unlock(727274)'); } catch { /* connection closing */ }
    c.release();
  }
}
