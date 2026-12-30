import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrate } from '../server/migrations.js';
import { backupDatabase, restoreDatabase } from '../scripts/sqlite_backup.js';

function temporaryDirectory() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vitaria-backup-'));
}

function createDatabase(filePath, userId) {
  const db = new Database(filePath);
  try {
    migrate(db);
    db.prepare('INSERT INTO users (id, name, role) VALUES (?, ?, ?)').run(userId, userId, 'customer');
  } finally {
    db.close();
  }
}

function userIds(filePath) {
  const db = new Database(filePath, { readonly: true });
  try {
    return db.prepare('SELECT id FROM users ORDER BY id').all().map(({ id }) => id);
  } finally {
    db.close();
  }
}

test('backup creates a timestamped, valid SQLite copy including committed WAL data', async () => {
  const directory = temporaryDirectory();
  const active = path.join(directory, 'active.sqlite');
  const backups = path.join(directory, 'backups');
  try {
    createDatabase(active, 'backup-user');
    const result = await backupDatabase({ databasePath: active, backupDirectory: backups });
    assert.equal(path.dirname(result), backups);
    assert.match(path.basename(result), /^vitaria-\d{8}T\d{6}Z\.sqlite$/);
    assert.deepEqual(userIds(result), ['backup-user']);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore requires confirmation, validates before replacement, and saves the previous DB', async () => {
  const directory = temporaryDirectory();
  const active = path.join(directory, 'active.sqlite');
  const source = path.join(directory, 'source.sqlite');
  const backups = path.join(directory, 'backups');
  try {
    createDatabase(active, 'existing-user');
    createDatabase(source, 'restored-user');
    await assert.rejects(restoreDatabase({ databasePath: active, backupPath: source }), /--yes/);
    assert.deepEqual(userIds(active), ['existing-user']);

    const invalid = path.join(directory, 'invalid.sqlite');
    fs.writeFileSync(invalid, 'not a database');
    await assert.rejects(restoreDatabase({ databasePath: active, backupPath: invalid, backupDirectory: backups, confirmed: true }));
    assert.deepEqual(userIds(active), ['existing-user']);

    const result = await restoreDatabase({ databasePath: active, backupPath: source, backupDirectory: backups, confirmed: true });
    assert.deepEqual(userIds(active), ['restored-user']);
    assert.ok(result.safetyBackup);
    assert.deepEqual(userIds(result.safetyBackup), ['existing-user']);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore refuses a valid database missing required application tables', async () => {
  const directory = temporaryDirectory();
  const active = path.join(directory, 'active.sqlite');
  const incomplete = path.join(directory, 'incomplete.sqlite');
  try {
    createDatabase(active, 'keep-me');
    const db = new Database(incomplete);
    db.exec('CREATE TABLE unrelated (id INTEGER PRIMARY KEY)');
    db.close();
    await assert.rejects(restoreDatabase({ databasePath: active, backupPath: incomplete, confirmed: true }), /required tables/);
    assert.deepEqual(userIds(active), ['keep-me']);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
