// Minimal Cloudflare D1 emulation on node:sqlite for settlement tests (batch = one atomic transaction).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs'; import path from 'node:path';
export function createD1(migrationsDir) {
  const raw = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(migrationsDir).filter((x) => x.endsWith('.sql')).sort()) raw.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    _run: () => { const r = raw.prepare(sql).run(...args); return { success: true, results: [], meta: { changes: Number(r.changes) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args), success: true, meta: {} }),
    run: async function () { return this._run(); }
  });
  return { raw, prepare: (sql) => stmt(sql), batch: async (list) => {
    raw.exec('BEGIN');
    try { const out = list.map((s) => s._run()); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; }
  } };
}
