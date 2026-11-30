ALTER TABLE dealer_motor_units
  ADD COLUMN IF NOT EXISTS model_code TEXT,
  ADD COLUMN IF NOT EXISTS color_code TEXT,
  ADD COLUMN IF NOT EXISTS stock_note TEXT;

ALTER TABLE dealer_motor_stock_intakes
  ADD COLUMN IF NOT EXISTS model_code TEXT,
  ADD COLUMN IF NOT EXISTS color_code TEXT,
  ADD COLUMN IF NOT EXISTS stock_note TEXT;
