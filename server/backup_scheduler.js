import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Starts an opt-in, once-daily SQLite backup scheduler. Returns a stop function for tests/shutdown. */
export function startBackupScheduler(db, { now = () => new Date(), intervalMs = 30_000, backup = () => execFileAsync(process.execPath, [path.join(projectRoot, 'scripts', 'sqlite_backup.js'), 'backup']) } = {}) {
  let running = false;
  const check = async () => {
    if (running) return;
    const schedule = db.prepare('SELECT enabled,time_of_day,last_run_date FROM backup_schedule WHERE id=1').get();
    if (!schedule?.enabled) return;
    const current = now();
    const date = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`;
    const time = `${String(current.getHours()).padStart(2, '0')}:${String(current.getMinutes()).padStart(2, '0')}`;
    if (schedule.last_run_date === date || time < schedule.time_of_day) return;
    running = true;
    try {
      await backup();
      db.prepare("UPDATE backup_schedule SET last_run_date=?,last_run_at=datetime('now','localtime'),last_error=NULL,updated_at=datetime('now') WHERE id=1 AND enabled=1").run(date);
      console.log(`[Apotek Vitaria Backup] Scheduled backup completed for ${date}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      db.prepare("UPDATE backup_schedule SET last_error=?,updated_at=datetime('now') WHERE id=1").run(message.slice(0, 1000));
      console.error('[Apotek Vitaria Backup] Scheduled backup failed:', message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => { void check(); }, intervalMs);
  timer.unref?.();
  void check();
  return () => clearInterval(timer);
}
