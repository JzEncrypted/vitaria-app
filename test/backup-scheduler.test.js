import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { startBackupScheduler } from '../server/backup_scheduler.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('scheduled backups run once daily at configured local time and record success', async () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE backup_schedule (id INTEGER PRIMARY KEY,enabled INTEGER,time_of_day TEXT,last_run_date TEXT,last_run_at TEXT,last_error TEXT,updated_at TEXT);
    INSERT INTO backup_schedule VALUES (1,1,'02:00',NULL,NULL,NULL,'now');`);
  let count = 0;
  const stop = startBackupScheduler(db, { now: () => new Date(2026, 11, 3, 2, 1), intervalMs: 60_000, backup: async () => { count += 1; } });
  await tick();
  await tick();
  assert.equal(count, 1);
  assert.equal(db.prepare('SELECT last_run_date FROM backup_schedule').get().last_run_date, '2026-12-03');
  stop();
  db.close();
});

test('scheduled backup failure remains retryable and records an error', async () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE backup_schedule (id INTEGER PRIMARY KEY,enabled INTEGER,time_of_day TEXT,last_run_date TEXT,last_run_at TEXT,last_error TEXT,updated_at TEXT);
    INSERT INTO backup_schedule VALUES (1,1,'02:00',NULL,NULL,NULL,'now');`);
  let count = 0;
  const stop = startBackupScheduler(db, { now: () => new Date(2026, 11, 3, 2, 1), intervalMs: 60_000, backup: async () => { count += 1; throw new Error('disk full'); } });
  await tick();
  assert.equal(count, 1);
  assert.equal(db.prepare('SELECT last_error FROM backup_schedule').get().last_error, 'disk full');
  stop();
  db.close();
});
