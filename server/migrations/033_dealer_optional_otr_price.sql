ALTER TABLE dealer_motor_units
  ALTER COLUMN otr_price DROP NOT NULL;

ALTER TABLE dealer_motor_stock_intakes
  ALTER COLUMN otr_price DROP NOT NULL;
