UPDATE dealer_motor_spks AS spk
SET delivery_status = NULL,
    updated_at = now()
FROM dealer_motor_units AS unit
WHERE unit.id = spk.unit_id
  AND unit.company_id = spk.company_id
  AND spk.waybill_status = 'APPROVED'
  AND spk.delivery_status = 'ready'
  AND unit.pdi_status <> 'completed';
