-- Core application schema. Safe to run against both new and legacy databases.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','staff','admin','ttk','pharmacist','cashier','owner')),
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS medicines (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, generic_name TEXT, category TEXT,
  dosage_form TEXT DEFAULT 'tablet', strength TEXT, unit TEXT DEFAULT 'strip',
  price INTEGER NOT NULL DEFAULT 0, stock INTEGER NOT NULL DEFAULT 0, min_stock INTEGER NOT NULL DEFAULT 10,
  requires_prescription INTEGER NOT NULL DEFAULT 0, manufacturer TEXT, description TEXT, image_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, customer_email TEXT,
  subtotal INTEGER NOT NULL DEFAULT 0, delivery_fee INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0,
  grand_total INTEGER NOT NULL DEFAULT 0, payment_method TEXT NOT NULL, payment_status TEXT NOT NULL DEFAULT 'pending',
  payment_proof_url TEXT, prescription_url TEXT, paid_at TEXT, delivery_method TEXT NOT NULL,
  shipping_address TEXT, courier_notes TEXT, order_status TEXT NOT NULL DEFAULT 'processing',
  staff_verifier_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), completed_at TEXT
);
CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  medicine_id TEXT, medicine_name TEXT NOT NULL, dosage_form TEXT, strength TEXT,
  quantity INTEGER NOT NULL DEFAULT 1, unit TEXT, unit_price INTEGER NOT NULL DEFAULT 0,
  total_price INTEGER NOT NULL DEFAULT 0, requires_prescription INTEGER NOT NULL DEFAULT 0, instructions TEXT
);
CREATE TABLE IF NOT EXISTS consultation_messages (
  id TEXT PRIMARY KEY, customer_id TEXT DEFAULT 'usr-customer-1', sender TEXT NOT NULL,
  sender_name TEXT NOT NULL, text TEXT, image_url TEXT, image_caption TEXT, audio_url TEXT,
  audio_duration INTEGER, status TEXT DEFAULT 'sent', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS user_medications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  dosage_form TEXT DEFAULT 'tablet', strength TEXT DEFAULT '', category TEXT DEFAULT 'Obat Umum',
  dose_per_take TEXT DEFAULT '1', dose_unit TEXT DEFAULT 'Tablet', frequency TEXT DEFAULT '1x Sehari',
  times TEXT NOT NULL DEFAULT '["08:00"]', instructions TEXT DEFAULT 'Sesudah Makan', start_date TEXT,
  end_date TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'active', notes TEXT DEFAULT '',
  reminder_enabled INTEGER NOT NULL DEFAULT 1, reminder_sound INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS medication_logs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medication_id TEXT NOT NULL REFERENCES user_medications(id) ON DELETE CASCADE,
  schedule_time TEXT, actual_time TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'taken', note TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_consultation_customer ON consultation_messages(customer_id);
CREATE INDEX IF NOT EXISTS idx_user_medications_user ON user_medications(user_id);
CREATE INDEX IF NOT EXISTS idx_medication_logs_user ON medication_logs(user_id, actual_time DESC);
