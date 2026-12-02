import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import DealerWaybillWorkspace from './DealerWaybillWorkspace.jsx';

const spk = {
  id: 'spk-1',
  spkNumber: 'SPK-001',
  status: 'DISETUJUI',
  branchId: 'branch-1',
  unitId: 'unit-1',
  brand: 'Honda',
  model: 'PCX160',
  specification: '4-Langkah, 4-Valve, eSP+',
  year: 2026,
  color: 'Hitam',
  frameNumber: 'FRAME-OLD',
  engineNumber: 'ENGINE-OLD',
  customer: 'Pelanggan',
};

const stockUnits = [
  {
    id: 'unit-1',
    branchId: 'branch-1',
    brand: 'Honda',
    model: 'PCX160',
    specification: '4-Langkah, 4-Valve, eSP+',
    modelYear: 2026,
    color: 'Hitam',
    frameNumber: 'FRAME-OLD',
    engineNumber: 'ENGINE-OLD',
    stockStatus: 'approved_for_delivery',
  },
  {
    id: 'unit-2',
    branchId: 'branch-1',
    brand: 'Honda',
    model: 'PCX160',
    specification: '4-Langkah, 4-Valve, eSP+',
    modelYear: 2026,
    color: 'Hitam',
    frameNumber: 'FRAME-NEW',
    engineNumber: 'ENGINE-NEW',
    stockStatus: 'available',
  },
  {
    id: 'unit-other-color',
    branchId: 'branch-1',
    brand: 'Honda',
    model: 'PCX160',
    specification: '4-Langkah, 4-Valve, eSP+',
    modelYear: 2026,
    color: 'Merah',
    frameNumber: 'FRAME-RED',
    engineNumber: 'ENGINE-RED',
    stockStatus: 'available',
  },
];

test('offers compatible stock units and updates waybill vehicle identifiers on reassignment', async () => {
  const onAssignStock = vi.fn(async () => {});
  render(
    <DealerWaybillWorkspace
      canAssignStock
      canManage
      isAuthenticated
      onAssignStock={onAssignStock}
      onPrint={vi.fn()}
      onSave={vi.fn()}
      printingWaybill=""
      spks={[spk]}
      stockUnits={stockUnits}
      workspaceName="Dealer Contoh"
    />,
  );

  const stockSelect = await screen.findByRole('combobox', { name: 'Kendaraan dari stok' });
  expect(Array.from(stockSelect.options).map((option) => option.value))
    .toEqual(['unit-1', 'unit-2']);

  fireEvent.change(stockSelect, { target: { value: 'unit-2' } });

  await waitFor(() => expect(onAssignStock).toHaveBeenCalledWith(spk, stockUnits[1]));
  expect(screen.getByRole('textbox', { name: 'Nomor rangka' }).value).toBe('FRAME-NEW');
  expect(screen.getByRole('textbox', { name: 'Nomor mesin' }).value).toBe('ENGINE-NEW');
});
