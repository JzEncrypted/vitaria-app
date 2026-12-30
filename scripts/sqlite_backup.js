import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const defaultDatabasePath = path.resolve(process.env.SQLITE_PATH || path.join(projectRoot, 'vitaria.sqlite'));
export const defaultBackupDirectory = path.join(projectRoot, 'backups');

// These tables are foundational to the current application schema. A file with
// these tables and a clean integrity check is a valid restore candidate.
const requiredTables = [
  'users', 'medicines', 'orders', 'order_items', 'consultation_messages',
  'user_medications', 'medication_logs', 'suppliers', 'categories', 'batches',
  'stock_movements', 'purchases', 'purchase_items', 'sales', 'sale_items',
  'audit_log', 'prescriptions', 'cash_transactions', 'password_reset_tokens',
  'cash_sessions', 'schema_migrations',
];

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function ensureDatabaseExists(databasePath) {
  if (!fs.existsSync(databasePath)) throw new Error(`Database does not exist: ${databasePath}`);
}

function validateDatabase(databasePath) {
  const db = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    const integrity = db.pragma('integrity_check').map((row) => Object.values(row)[0]);
    if (integrity.length !== 1 || integrity[0] !== 'ok') {
      throw new Error(`SQLite integrity check failed: ${integrity.join('; ')}`);
    }
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => name));
    const missing = requiredTables.filter((table) => !tables.has(table));
    if (missing.length) throw new Error(`Database is missing required tables: ${missing.join(', ')}`);
  } finally {
    db.close();
  }
}

async function snapshot(sourcePath, targetPath) {
  const source = new Database(sourcePath, { fileMustExist: true });
  try {
    source.pragma('busy_timeout = 5000');
    source.pragma('wal_checkpoint(FULL)');
    await source.backup(targetPath);
  } finally {
    source.close();
  }
}

export async function backupDatabase({ databasePath = defaultDatabasePath, backupDirectory = defaultBackupDirectory } = {}) {
  ensureDatabaseExists(databasePath);
  fs.mkdirSync(backupDirectory, { recursive: true });
  const destination = path.join(backupDirectory, `vitaria-${timestamp()}.sqlite`);
  await snapshot(databasePath, destination);
  validateDatabase(destination);
  return destination;
}

export async function restoreDatabase({ databasePath = defaultDatabasePath, backupPath, backupDirectory = defaultBackupDirectory, confirmed = false } = {}) {
  if (!confirmed) throw new Error('Restore is destructive. Re-run with the explicit --yes confirmation flag.');
  if (!backupPath) throw new Error('Specify a backup file with --backup <path>.');
  ensureDatabaseExists(backupPath);
  const active = path.resolve(databasePath);
  const source = path.resolve(backupPath);
  if (active === source) throw new Error('The backup file must not be the active database.');
  validateDatabase(source);
  fs.mkdirSync(path.dirname(active), { recursive: true });

  // Build and validate a standalone staged copy before touching the active DB.
  const stagePath = `${active}.restore-${process.pid}-${Date.now()}`;
  try {
    await snapshot(source, stagePath);
    validateDatabase(stagePath);

    let safetyBackup;
    if (fs.existsSync(active)) {
      safetyBackup = await backupDatabase({ databasePath: active, backupDirectory });
    }

    // WAL/SHM files belong to the old database. Checkpoint and close it before
    // removing sidecars, then replace via same-volume rename.
    if (fs.existsSync(active)) {
      const current = new Database(active, { fileMustExist: true });
      try {
        current.pragma('busy_timeout = 5000');
        const checkpoint = current.pragma('wal_checkpoint(TRUNCATE)')[0];
        if (checkpoint?.busy) throw new Error('Cannot restore while the database is busy (WAL checkpoint was blocked).');
      } finally {
        current.close();
      }
    }
    for (const suffix of ['-wal', '-shm']) fs.rmSync(`${active}${suffix}`, { force: true });
    fs.renameSync(stagePath, active);
    return { databasePath: active, safetyBackup };
  } finally {
    fs.rmSync(stagePath, { force: true });
    fs.rmSync(`${stagePath}-wal`, { force: true });
    fs.rmSync(`${stagePath}-shm`, { force: true });
  }
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--yes') options.confirmed = true;
    else if (arg === '--db') options.databasePath = args[++index];
    else if (arg === '--backup') options.backupPath = args[++index];
    else if (arg === '--backup-dir') options.backupDirectory = args[++index];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

async function main() {
  const command = process.argv[2];
  const options = parseArgs(process.argv.slice(3));
  if (command === 'backup') {
    console.log(`Backup created: ${await backupDatabase(options)}`);
  } else if (command === 'restore') {
    const result = await restoreDatabase(options);
    console.log(`Database restored: ${result.databasePath}`);
    if (result.safetyBackup) console.log(`Safety backup created: ${result.safetyBackup}`);
  } else {
    throw new Error('Usage: node scripts/sqlite_backup.js <backup|restore> [--db <path>] [--backup-dir <path>] [--backup <file>] [--yes]');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`SQLite ${process.argv[2] || 'backup'} failed: ${error.message}`);
    process.exitCode = 1;
  });
}
