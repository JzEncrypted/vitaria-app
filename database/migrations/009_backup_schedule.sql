CREATE TABLE IF NOT EXISTS backup_schedule (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  time_of_day TEXT NOT NULL DEFAULT '02:00' CHECK (time_of_day GLOB '[0-2][0-9]:[0-5][0-9]'),
  last_run_date TEXT,
  last_run_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO backup_schedule (id, enabled, time_of_day) VALUES (1, 0, '02:00');
