-- Expand the users.role CHECK constraint without changing user IDs or dependent rows.
-- SQLite otherwise applies ON DELETE actions when the parent table is dropped.
-- The migration runner disables foreign-key enforcement around this migration,
-- then validates/restores it after commit.

CREATE TABLE users_role_migration (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer','staff','admin','ttk','pharmacist','cashier','owner')),
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO users_role_migration (id, name, email, phone, password_hash, role, avatar_url, created_at, updated_at)
SELECT id, name, email, phone, password_hash, role, avatar_url, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_role_migration RENAME TO users;
