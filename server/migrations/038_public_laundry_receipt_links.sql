CREATE TABLE IF NOT EXISTS business_order_receipt_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  order_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, order_id),
  FOREIGN KEY (order_id, company_id)
    REFERENCES business_orders(id, company_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS business_order_receipt_links_expiry_idx
  ON business_order_receipt_links (expires_at);
