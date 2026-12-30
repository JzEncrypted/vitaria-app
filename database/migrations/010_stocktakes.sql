CREATE TABLE IF NOT EXISTS stocktakes (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed')),
  notes TEXT NOT NULL DEFAULT '',
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS stocktake_items (
  id TEXT PRIMARY KEY,
  stocktake_id TEXT NOT NULL REFERENCES stocktakes(id) ON DELETE CASCADE,
  medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE RESTRICT,
  system_quantity INTEGER NOT NULL CHECK (system_quantity >= 0),
  counted_quantity INTEGER NOT NULL CHECK (counted_quantity >= 0),
  difference INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(stocktake_id, medicine_id)
);
CREATE INDEX IF NOT EXISTS idx_stocktakes_created ON stocktakes(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stocktake_items_medicine ON stocktake_items(medicine_id);
