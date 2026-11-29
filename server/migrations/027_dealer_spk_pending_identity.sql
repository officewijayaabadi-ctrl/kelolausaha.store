ALTER TABLE dealer_motor_units
  ALTER COLUMN frame_number DROP NOT NULL,
  ALTER COLUMN engine_number DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'dealer_motor_units_identity_pair_check'
      AND conrelid = 'dealer_motor_units'::regclass
  ) THEN
    ALTER TABLE dealer_motor_units
      ADD CONSTRAINT dealer_motor_units_identity_pair_check
      CHECK (
        (frame_number IS NULL AND engine_number IS NULL)
        OR (frame_number IS NOT NULL AND engine_number IS NOT NULL)
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS dealer_motor_units_pending_identity_idx
  ON dealer_motor_units (company_id, stock_intake_id)
  WHERE frame_number IS NULL AND engine_number IS NULL;
