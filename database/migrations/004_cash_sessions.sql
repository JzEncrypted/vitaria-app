CREATE TABLE IF NOT EXISTS cash_sessions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  opening_float INTEGER NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
  closing_count INTEGER CHECK (closing_count IS NULL OR closing_count >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_sessions_one_open_per_actor
  ON cash_sessions(actor_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_cash_sessions_opened_at ON cash_sessions(opened_at DESC);
