import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const migrationsPath = path.join(projectRoot, 'database', 'migrations');

/** Apply ordered SQL migrations exactly once; each migration and its version record commit atomically. */
export function migrate(db, directory = migrationsPath) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  const files = fs.readdirSync(directory)
    .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
    .sort((a, b) => Number(a.match(/^\d+/)[0]) - Number(b.match(/^\d+/)[0]));

  for (const file of files) {
    const version = Number(file.match(/^\d+/)[0]);
    if (db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(version)) continue;
    const sql = fs.readFileSync(path.join(directory, file), 'utf8');
    // SQLite requires foreign-key enforcement to be disabled before a transaction
    // when replacing a referenced parent table. Validate integrity before restoring it.
    const replacesUsers = version === 3 && /DROP\s+TABLE\s+users\b/i.test(sql);
    const foreignKeysWereEnabled = replacesUsers && db.pragma('foreign_keys', { simple: true });
    if (replacesUsers && foreignKeysWereEnabled) db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        db.exec(sql);
        if (replacesUsers) {
          const violations = db.pragma('foreign_key_check');
          if (violations.length) throw new Error(`Foreign key violations after ${file}: ${JSON.stringify(violations)}`);
        }
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(version, file);
      })();
    } finally {
      if (replacesUsers && foreignKeysWereEnabled) db.pragma('foreign_keys = ON');
    }
  }
}
