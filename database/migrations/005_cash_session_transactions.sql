ALTER TABLE cash_transactions ADD COLUMN session_id TEXT REFERENCES cash_sessions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_cash_transactions_session ON cash_transactions(session_id, transacted_at DESC);
