ALTER TABLE dealer_motor_unit_events
  DROP CONSTRAINT IF EXISTS dealer_motor_unit_events_event_type_check;

ALTER TABLE dealer_motor_unit_events
  ADD CONSTRAINT dealer_motor_unit_events_event_type_check
  CHECK (event_type IN (
    'opening', 'incoming', 'received', 'inspection_completed',
    'reserved_for_spk', 'reservation_released', 'spk_approved',
    'allocated', 'scratch_started', 'scratch_completed',
    'pdi_started', 'pdi_completed', 'pdi_checklist_updated',
    'approved_for_delivery', 'in_delivery', 'delivered',
    'cancelled', 'returned', 'transfer_created', 'transfer_approved',
    'transfer_in_delivery', 'transfer_delivered', 'transfer_received',
    'transfer_rejected'
  ));

UPDATE dealer_motor_spks AS spk
SET delivery_status = NULL,
    updated_at = now()
FROM dealer_motor_units AS unit
WHERE unit.id = spk.unit_id
  AND unit.company_id = spk.company_id
  AND spk.waybill_status = 'APPROVED'
  AND spk.delivery_status = 'ready'
  AND COALESCE(spk.details -> 'waybillDetails' ->> 'pdiChecklistComplete', 'false') <> 'true';
