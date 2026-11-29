ALTER TABLE dealer_motor_spks
  ADD COLUMN IF NOT EXISTS sales_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dealer_motor_spks_company_sales_user_idx
  ON dealer_motor_spks (company_id, sales_user_id);

WITH unique_sales AS (
  SELECT company_id, lower(btrim(name)) AS normalized_name, min(id::text)::uuid AS user_id
  FROM users
  WHERE role = 'SALES'
  GROUP BY company_id, lower(btrim(name))
  HAVING count(*) = 1
)
UPDATE dealer_motor_spks AS spk
SET sales_user_id = sales.user_id
FROM unique_sales AS sales
WHERE spk.company_id = sales.company_id
  AND lower(btrim(spk.sales_name)) = sales.normalized_name
  AND spk.sales_user_id IS NULL;
