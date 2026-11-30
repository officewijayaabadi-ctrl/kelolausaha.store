CREATE TABLE IF NOT EXISTS dealer_motor_workflow_settings (
  company_id UUID PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  default_spk_verifier_id UUID REFERENCES users(id),
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE dealer_motor_spks
  ADD COLUMN IF NOT EXISTS waybill_status TEXT,
  ADD COLUMN IF NOT EXISTS waybill_approved_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS waybill_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS waybill_rejected_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS waybill_rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS waybill_rejection_reason TEXT;

UPDATE dealer_motor_spks
SET waybill_status = 'APPROVED'
WHERE waybill_number IS NOT NULL
  AND waybill_status IS NULL
  AND delivery_status IN ('ready', 'in_delivery', 'delivered');

UPDATE dealer_motor_spks
SET waybill_status = 'PENDING_APPROVAL'
WHERE waybill_number IS NOT NULL
  AND waybill_status IS NULL;

ALTER TABLE dealer_motor_spks
  DROP CONSTRAINT IF EXISTS dealer_motor_spks_waybill_status_check;

ALTER TABLE dealer_motor_spks
  ADD CONSTRAINT dealer_motor_spks_waybill_status_check
    CHECK (waybill_status IS NULL OR waybill_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED'));

ALTER TABLE dealer_motor_units
  DROP CONSTRAINT IF EXISTS dealer_motor_units_stock_status_check;

ALTER TABLE dealer_motor_units
  ADD CONSTRAINT dealer_motor_units_stock_status_check
  CHECK (stock_status IN (
    'waiting_receipt', 'in_inspection', 'available', 'reserved',
    'spk_pending', 'spk_approved', 'allocated', 'awaiting_scratch',
    'scratch_in_progress', 'scratch_completed', 'awaiting_pdi',
    'pdi_in_progress', 'ready_for_handover', 'in_delivery',
    'approved_for_delivery', 'delivered', 'cancelled', 'returned',
    'in_transfer'
  ));

ALTER TABLE dealer_motor_unit_events
  DROP CONSTRAINT IF EXISTS dealer_motor_unit_events_event_type_check;

ALTER TABLE dealer_motor_unit_events
  ADD CONSTRAINT dealer_motor_unit_events_event_type_check
  CHECK (event_type IN (
    'opening', 'incoming', 'received', 'inspection_completed',
    'reserved_for_spk', 'reservation_released', 'spk_approved',
    'allocated', 'scratch_started', 'scratch_completed',
    'pdi_started', 'pdi_completed', 'approved_for_delivery',
    'in_delivery', 'delivered', 'cancelled', 'returned',
    'transfer_created', 'transfer_approved', 'transfer_in_delivery',
    'transfer_delivered', 'transfer_received', 'transfer_rejected'
  ));

CREATE TABLE IF NOT EXISTS dealer_motor_stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  unit_id UUID NOT NULL,
  from_branch_id UUID NOT NULL,
  to_branch_id UUID NOT NULL,
  waybill_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'IN_DELIVERY', 'DELIVERED', 'RECEIVED')),
  created_by UUID NOT NULL REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES users(id),
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  driver_id UUID REFERENCES users(id),
  delivery_photo_path TEXT,
  delivery_latitude NUMERIC(10, 7),
  delivery_longitude NUMERIC(10, 7),
  delivered_at TIMESTAMPTZ,
  received_by UUID REFERENCES users(id),
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (unit_id, company_id) REFERENCES dealer_motor_units(id, company_id),
  FOREIGN KEY (from_branch_id, company_id) REFERENCES business_branches(id, company_id),
  FOREIGN KEY (to_branch_id, company_id) REFERENCES business_branches(id, company_id),
  UNIQUE (company_id, waybill_number),
  CHECK (from_branch_id <> to_branch_id),
  CHECK ((delivery_latitude IS NULL AND delivery_longitude IS NULL)
    OR (delivery_latitude BETWEEN -90 AND 90 AND delivery_longitude BETWEEN -180 AND 180))
);

CREATE UNIQUE INDEX IF NOT EXISTS dealer_motor_stock_transfers_active_unit_idx
  ON dealer_motor_stock_transfers (company_id, unit_id)
  WHERE status IN ('PENDING_APPROVAL', 'APPROVED', 'IN_DELIVERY', 'DELIVERED');

CREATE INDEX IF NOT EXISTS dealer_motor_stock_transfers_delivery_idx
  ON dealer_motor_stock_transfers (company_id, status, created_at DESC);

UPDATE users
SET permissions = permissions || '["waybillApprove"]'::jsonb
WHERE role IN ('SUPER ADMIN', 'ADH')
  AND NOT permissions @> '["waybillApprove"]'::jsonb;
