import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrate } from '../server/migrations.js';

function temporaryDirectory() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vitaria-migrations-'));
}

test('migrations create current application and pharmacy operation tables once', () => {
  const directory = temporaryDirectory();
  const db = new Database(path.join(directory, 'test.sqlite'));
  db.pragma('foreign_keys = ON');
  try {
    migrate(db);
    migrate(db);
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => name));
    for (const name of [
      'users', 'medicines', 'orders', 'order_items', 'consultation_messages', 'user_medications',
      'medication_logs', 'suppliers', 'categories', 'batches', 'stock_movements', 'purchases',
      'purchase_items', 'sales', 'sale_items', 'audit_log', 'prescriptions', 'cash_transactions',
      'password_reset_tokens', 'cash_sessions', 'sale_returns', 'purchase_payments', 'purchase_returns', 'backup_schedule', 'stocktakes', 'stocktake_items', 'stocktake_batch_items', 'inventory_disposals', 'schema_migrations',
    ]) assert.ok(tables.has(name), `missing ${name}`);
    assert.deepEqual(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => row.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('cash session migration preserves existing cash transactions and limits open sessions per actor', () => {
  const directory = temporaryDirectory();
  const db = new Database(path.join(directory, 'cash-sessions.sqlite'));
  db.pragma('foreign_keys = ON');
  try {
    migrate(db);
    db.prepare('INSERT INTO users (id, name, role) VALUES (?, ?, ?)').run('cashier-1', 'Cashier', 'cashier');
    db.prepare(`INSERT INTO cash_transactions
      (id, transaction_type, amount, actor_id, description) VALUES (?, ?, ?, ?, ?)`)
      .run('transaction-1', 'in', 1250, 'cashier-1', 'Opening transaction');

    // Re-run migration 004 against an already populated database, as in an upgrade.
    db.prepare('DELETE FROM schema_migrations WHERE version = 4').run();
    migrate(db);

    assert.deepEqual(db.prepare('SELECT id, amount, actor_id FROM cash_transactions').all(), [
      { id: 'transaction-1', amount: 1250, actor_id: 'cashier-1' },
    ]);
    db.prepare(`INSERT INTO cash_sessions (id, actor_id, opening_float) VALUES (?, ?, ?)`)
      .run('session-1', 'cashier-1', 5000);
    assert.throws(() => db.prepare(`INSERT INTO cash_sessions (id, actor_id) VALUES (?, ?)`)
      .run('session-2', 'cashier-1'), /UNIQUE constraint failed/);
    db.prepare(`UPDATE cash_sessions SET status = 'closed', closing_count = 5000, closed_at = datetime('now')
      WHERE id = 'session-1'`).run();
    db.prepare(`INSERT INTO cash_sessions (id, actor_id) VALUES (?, ?)`)
      .run('session-2', 'cashier-1');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('role migration upgrades a populated current database and preserves foreign keys', () => {
  const directory = temporaryDirectory();
  const db = new Database(path.join(directory, 'populated.sqlite'));
  db.pragma('foreign_keys = ON');
  try {
    db.exec(`CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO schema_migrations (version, name) VALUES (1, '001_core.sql'), (2, '002_pharmacy_operations.sql'), (4, '004_cash_sessions.sql'), (5, '005_cash_session_transactions.sql'), (6, '006_returns_supplier_payments.sql'), (7, '007_barcode.sql'), (8, '008_purchase_returns.sql'), (9, '009_backup_schedule.sql'), (10, '010_stocktakes.sql'), (11, '011_batch_stock_controls.sql');
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT,
        password_hash TEXT, role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','staff','admin')),
        avatar_url TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE cash_transactions (id TEXT PRIMARY KEY, transaction_type TEXT NOT NULL, amount INTEGER NOT NULL, category TEXT, description TEXT, reference_type TEXT, reference_id TEXT, actor_id TEXT REFERENCES users(id) ON DELETE SET NULL, transacted_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE dependent_records (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE);
      INSERT INTO users (id, name, role) VALUES ('customer-1', 'Customer', 'customer'),
        ('staff-1', 'Staff', 'staff'), ('admin-1', 'Admin', 'admin');
      INSERT INTO cash_transactions (id, transaction_type, amount, actor_id) VALUES ('cash-1', 'in', 1, 'customer-1');
      INSERT INTO dependent_records (id, user_id) VALUES ('dependent-1', 'customer-1');`);

    migrate(db);

    assert.deepEqual(db.prepare('SELECT id, role FROM users ORDER BY id').all(), [
      { id: 'admin-1', role: 'admin' },
      { id: 'customer-1', role: 'customer' },
      { id: 'staff-1', role: 'staff' },
    ]);
    for (const role of ['ttk', 'pharmacist', 'cashier', 'owner']) {
      db.prepare('INSERT INTO users (id, name, role) VALUES (?, ?, ?)').run(`user-${role}`, role, role);
    }
    assert.deepEqual(db.prepare('SELECT id, user_id FROM dependent_records').all(), [
      { id: 'dependent-1', user_id: 'customer-1' },
    ]);
    assert.deepEqual(db.prepare('SELECT id, actor_id FROM cash_transactions').all(), [
      { id: 'cash-1', actor_id: 'customer-1' },
    ]);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_list(dependent_records)').all().map((fk) => fk.table), ['users']);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count, 11);
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('migration upgrades a populated legacy database without losing existing data', () => {
  const directory = temporaryDirectory();
  const db = new Database(path.join(directory, 'legacy.sqlite'));
  db.pragma('foreign_keys = ON');
  try {
    db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT,
      password_hash TEXT, role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','staff','admin')),
      avatar_url TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE medicines (id TEXT PRIMARY KEY, name TEXT NOT NULL, generic_name TEXT, category TEXT,
      dosage_form TEXT DEFAULT 'tablet', strength TEXT, unit TEXT DEFAULT 'strip', price INTEGER NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0, min_stock INTEGER NOT NULL DEFAULT 10, requires_prescription INTEGER NOT NULL DEFAULT 0,
      manufacturer TEXT, description TEXT, image_url TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO users (id, name, email) VALUES ('legacy-user', 'Legacy User', 'legacy@example.test');`);
    migrate(db);
    assert.equal(db.prepare('SELECT name FROM users WHERE id = ?').get('legacy-user').name, 'Legacy User');
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='suppliers'").get().count, 1);
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
