ALTER TABLE medicines ADD COLUMN barcode TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_medicines_barcode ON medicines(barcode) WHERE barcode IS NOT NULL AND barcode <> '';
