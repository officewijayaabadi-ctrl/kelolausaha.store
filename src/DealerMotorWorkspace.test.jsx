import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  DealerMotorWorkspace,
  DriverDeliveryWorkspace,
  getDealerMotorStockGroups,
} from './DealerMotorWorkspace.jsx';

test('shows reserved units and incoming/outgoing movement records', () => {
  render(
    <DealerMotorWorkspace
      branches={[]}
      canManage={false}
      movements={[
        {
          id: 'movement-in',
          eventType: 'incoming',
          createdAt: '2026-11-23T01:00:00.000Z',
          brand: 'Honda',
          model: 'Beat',
          specification: 'CBS',
          frameNumber: 'FRAME-IN',
          branchName: 'Cabang Utama',
          createdByName: 'Owner',
          note: 'Motor masuk',
        },
        {
          id: 'movement-out',
          eventType: 'delivered',
          createdAt: '2026-11-23T02:00:00.000Z',
          brand: 'Honda',
          model: 'Beat',
          specification: 'CBS',
          frameNumber: 'FRAME-OUT',
          branchName: 'Cabang Utama',
          createdByName: 'Driver',
          spkNumber: 'SPK-WAM-20261123-0001',
          note: 'Terkirim dan terjual',
        },
      ]}
      notice=""
      onCreate={async () => {}}
      units={[
        {
          id: 'reserved-unit',
          stockStatus: 'reserved',
          stockOrigin: 'incoming',
          stockEntryDate: '2026-11-22',
          statusUpdatedAt: '2026-11-23T01:00:00.000Z',
          branchName: 'Cabang Utama',
          brand: 'Honda',
          model: 'Beat',
          specification: 'CBS',
          modelYear: 2026,
          color: 'Hitam',
          frameNumber: 'FRAME-IN',
          engineNumber: 'ENGINE-IN',
          otrPrice: 19000000,
        },
      ]}
    />,
  );

  expect(screen.getByText('Motor keluar')).toBeDefined();
  expect(Array.from(document.querySelectorAll('.dealer-unit-inventory tbody td'))
    .filter((cell) => cell.textContent === 'SPK diproses')).toHaveLength(1);
  expect(screen.getByText('Masuk · Motor masuk')).toBeDefined();
  expect(screen.getByText('Keluar · Terkirim/terjual')).toBeDefined();
  expect(screen.getByText('SPK-WAM-20261123-0001')).toBeDefined();
});

test('groups POS stock by its branch name when branch metadata is scoped to the main location', () => {
  const groups = getDealerMotorStockGroups(
    [{ id: 'dealer', name: 'Dealer Utama', isPrimary: true }],
    [
      {
        branchId: 'dealer',
        branchName: 'Dealer Utama',
        stockOrigin: 'incoming',
        stockStatus: 'available',
        stockNote: 'DEALER',
      },
      {
        branchId: 'pos-surabaya',
        branchName: 'POS Surabaya',
        stockOrigin: 'incoming',
        stockStatus: 'available',
        stockNote: 'DEALER',
      },
    ],
    [],
  );

  expect(groups.map((group) => group.name)).toEqual(['Dealer Utama', 'POS Surabaya']);
  expect(groups[0].stockSummary.find(([label]) => label === 'Stok akhir')[1]).toBe(1);
  expect(groups[1].stockSummary.find(([label]) => label === 'Stok akhir')[1]).toBe(1);
});

test('shows POS stock in the main account stock recap', () => {
  const { container } = render(
    <DealerMotorWorkspace
      branches={[{ id: 'dealer', name: 'Dealer Utama', isPrimary: true }]}
      canManage={false}
      isDealerPosWorkspace
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      units={[
        {
          id: 'dealer-unit',
          branchId: 'dealer',
          branchName: 'Dealer Utama',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'DEALER',
        },
        {
          id: 'pos-unit',
          branchId: 'pos-surabaya',
          branchName: 'POS Surabaya',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'DEALER',
        },
      ]}
    />,
  );
  const recap = screen.getByRole('heading', { name: 'Stok Dealer dan masing-masing POS' });
  const rows = Array.from(recap.closest('section').querySelectorAll('tbody tr'));

  expect(rows).toHaveLength(2);
  expect(rows[0].textContent).toContain('Dealer Utama');
  expect(rows[1].textContent).toContain('POS Surabaya');
  expect(rows[1].textContent).toContain('1');
});

test('shows POS stock notes as unit locations and filters the list with a total', () => {
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'dealer', name: 'Dealer Wijaya Abadi Mulia', isPrimary: true }]}
      canManage={false}
      isDealerPosWorkspace
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      units={[
        {
          id: 'dealer-unit',
          branchId: 'dealer',
          branchName: 'Dealer Wijaya Abadi Mulia',
          brand: 'Honda',
          model: 'BeAT',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'DEALER',
        },
        {
          id: 'majalaya-unit',
          branchId: 'dealer',
          branchName: 'Dealer Wijaya Abadi Mulia',
          brand: 'Honda',
          model: 'BEAT SPORTY CBS',
          frameNumber: 'FRAME-MAJALAYA',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'POS MAJALAYA',
        },
        {
          id: 'cibaduyut-unit',
          branchId: 'dealer',
          branchName: 'Dealer Wijaya Abadi Mulia',
          brand: 'Honda',
          model: 'ADV160',
          frameNumber: 'FRAME-CIBADUYUT',
          stockOrigin: 'incoming',
          stockStatus: 'reserved',
          stockNote: 'POS CIBADUYUT',
        },
      ]}
    />,
  );

  const inventory = document.querySelector('.dealer-unit-inventory');
  const majalayaRow = Array.from(inventory.querySelectorAll('tbody tr'))
    .find((row) => row.textContent.includes('BEAT SPORTY CBS'));
  expect(majalayaRow.cells[1].textContent).toBe('POS MAJALAYA');
  expect(majalayaRow.cells[3].textContent).not.toContain('POS MAJALAYA');
  expect(screen.getByText('Total: 3 unit')).toBeDefined();

  fireEvent.change(screen.getByRole('combobox', { name: 'Filter lokasi stok' }), {
    target: { value: 'stock-note-posmajalaya' },
  });
  expect(inventory.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(screen.getByText('Total: 1 unit')).toBeDefined();
  expect(inventory.textContent).toContain('BEAT SPORTY CBS');

  fireEvent.change(screen.getByRole('combobox', { name: 'Filter lokasi stok' }), {
    target: { value: 'all' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter status stok' }), {
    target: { value: 'reserved' },
  });
  expect(inventory.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(inventory.textContent).toContain('ADV160');
  expect(screen.getByText('Total: 1 unit')).toBeDefined();
});

test('opens the stock intake form from the inventory menu', () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ products: [] }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[]}
      canManage
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      units={[]}
    />,
  );

  expect(screen.queryByRole('heading', { name: 'Tambah unit motor' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Input stok tambahan/ }));
  expect(screen.getByRole('heading', { name: 'Tambah unit motor' })).toBeDefined();
  expect(document.querySelector('#dealer-stock-entry-form')).not.toBeNull();
  expect(Array.from(document.querySelector('select[name="stockOrigin"]').options).map((option) => option.value))
    .toEqual(['opening', 'incoming']);
  vi.unstubAllGlobals();
});

test('allows a manually entered model and groups Rupiah digits in the stock form', () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ products: [] }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Cabang Utama' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onCompleteInspection={vi.fn()}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Input stok tambahan/ }));
  fireEvent.change(document.querySelector('input[name="model"]'), { target: { value: 'Model manual' } });
  fireEvent.change(document.querySelector('input[name="otrPrice"]'), { target: { value: '19000000' } });
  fireEvent.change(document.querySelector('input[name="quantity"]'), { target: { value: '3' } });

  expect(document.querySelector('input[name="model"]').value).toBe('Model manual');
  expect(document.querySelector('input[name="otrPrice"]').value).toBe('19.000.000');
  expect(document.querySelector('input[name="quantity"]').value).toBe('3');
  vi.unstubAllGlobals();
});

test('captures stock sheet codes, age, notes, and known unit identifiers', async () => {
  const onCreate = vi.fn(async () => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ products: [] }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Cabang Utama' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={onCreate}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Input stok tambahan/ }));
  const expectedEntryDate = new Date();
  expectedEntryDate.setHours(0, 0, 0, 0);
  expectedEntryDate.setDate(expectedEntryDate.getDate() - 10);
  const expectedDate = [
    expectedEntryDate.getFullYear(),
    String(expectedEntryDate.getMonth() + 1).padStart(2, '0'),
    String(expectedEntryDate.getDate()).padStart(2, '0'),
  ].join('-');
  fireEvent.change(document.querySelector('input[name="stockAgeDays"]'), { target: { value: '10' } });
  fireEvent.change(document.querySelector('input[name="model"]'), { target: { value: 'ADV160 ABS' } });
  fireEvent.change(document.querySelector('input[name="modelCode"]'), { target: { value: 'N1N2Q033L2A/T' } });
  fireEvent.change(document.querySelector('input[name="brand"]'), { target: { value: 'Honda' } });
  fireEvent.change(document.querySelector('input[name="specification"]'), { target: { value: 'ADV160 ABS' } });
  fireEvent.change(document.querySelector('input[name="color"]'), { target: { value: 'BLACK' } });
  fireEvent.change(document.querySelector('input[name="colorCode"]'), { target: { value: 'BK' } });
  fireEvent.change(document.querySelector('input[name="otrPrice"]'), { target: { value: '37000000' } });
  fireEvent.change(document.querySelector('input[name="frameNumber"]'), { target: { value: 'FRAME-1' } });
  fireEvent.change(document.querySelector('input[name="engineNumber"]'), { target: { value: 'ENGINE-1' } });
  fireEvent.change(document.querySelector('input[name="stockNote"]'), { target: { value: 'DEALER' } });
  fireEvent.submit(document.querySelector('#dealer-stock-entry-form'));

  await waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
    modelCode: 'N1N2Q033L2A/T',
    colorCode: 'BK',
    stockNote: 'DEALER',
    stockEntryDate: expectedDate,
    frameNumber: 'FRAME-1',
    engineNumber: 'ENGINE-1',
    quantity: 1,
    identifiersPending: false,
  })));
  vi.unstubAllGlobals();
});

test('uses the CSV stock field order and defaults for the Wijaya Abadi Mulia workspace', async () => {
  const onCreate = vi.fn(async () => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ products: [] }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Dealer Wijaya Abadi Mulia' }]}
      canManage
      isDealerPosWorkspace
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={onCreate}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Input stok tambahan/ }));

  const form = document.querySelector('#dealer-stock-entry-form');
  expect(screen.getByRole('heading', { name: 'Input stok motor' })).toBeDefined();
  expect(Array.from(form.querySelectorAll('.form-grid > .field > span'), (label) => label.textContent.replace('*', '').trim()))
    .toEqual(['No Mesin', 'No Rangka', 'Tahun', 'DAY', 'Kode Motor', 'Nama Motor', 'Kode Warna', 'Nama Warna', 'Supplier', 'Keterangan', 'Harga OTR (opsional)']);
  expect(form.querySelector('input[name="engineNumber"]').required).toBe(true);
  expect(form.querySelector('input[name="frameNumber"]').required).toBe(true);
  expect(form.querySelector('input[name="otrPrice"]').required).toBe(false);
  expect(form.querySelector('input[name="stockEntryDate"]')).toBeNull();
  expect(form.querySelector('input[name="quantity"]')).toBeNull();
  expect(form.querySelector('select[name="stockOrigin"]')).toBeNull();

  const expectedEntryDate = new Date();
  expectedEntryDate.setHours(0, 0, 0, 0);
  expectedEntryDate.setDate(expectedEntryDate.getDate() - 8);
  const expectedDate = [
    expectedEntryDate.getFullYear(),
    String(expectedEntryDate.getMonth() + 1).padStart(2, '0'),
    String(expectedEntryDate.getDate()).padStart(2, '0'),
  ].join('-');
  fireEvent.change(form.querySelector('input[name="engineNumber"]'), { target: { value: 'ENGINE-CSV-1' } });
  fireEvent.change(form.querySelector('input[name="frameNumber"]'), { target: { value: 'FRAME-CSV-1' } });
  fireEvent.change(form.querySelector('input[name="modelYear"]'), { target: { value: '2026' } });
  fireEvent.change(form.querySelector('input[name="stockAgeDays"]'), { target: { value: '8' } });
  fireEvent.change(form.querySelector('input[name="modelCode"]'), { target: { value: 'N1N2Q033L2A/T' } });
  fireEvent.change(form.querySelector('input[name="model"]'), { target: { value: 'ADV160 ABS' } });
  fireEvent.change(form.querySelector('input[name="colorCode"]'), { target: { value: 'BK' } });
  fireEvent.change(form.querySelector('input[name="color"]'), { target: { value: 'Hitam' } });
  fireEvent.change(form.querySelector('input[name="supplierName"]'), { target: { value: 'Main Dealer' } });
  fireEvent.change(form.querySelector('input[name="stockNote"]'), { target: { value: 'Keterangan unit' } });
  fireEvent.submit(form);

  await waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
    branchId: 'branch-1',
    brand: 'Honda',
    model: 'ADV160 ABS',
    specification: 'ADV160 ABS',
    modelCode: 'N1N2Q033L2A/T',
    color: 'Hitam',
    colorCode: 'BK',
    supplierName: 'Main Dealer',
    stockNote: 'Keterangan unit',
    stockEntryDate: expectedDate,
    stockOrigin: 'incoming',
    vehicleCategory: 'motor',
    quantity: 1,
    frameNumber: 'FRAME-CSV-1',
    engineNumber: 'ENGINE-CSV-1',
    identifiersPending: false,
    otrPrice: null,
  })));
  vi.unstubAllGlobals();
});

test('previews CSV stock and imports units using an exact Honda catalog match', async () => {
  const onCreateBulk = vi.fn(async () => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      products: [{
        slug: 'beat',
        name: 'Honda Beat',
        category: 'Matic',
        modelYear: 2026,
        price: 19000000,
      }],
    }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Cabang Utama' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onCreateBulk={onCreateBulk}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Impor stok CSV' }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const csv = [
    'No Mesin,No Rangka,Tahun,DAY,Kode Motor,Nama Motor,Kode Warna,Nama Warna,Supplier,Keterangan,Harga OTR',
    'ENGINE-1,FRAME-1,2026,10,H1B02,Honda Beat,BK,BLACK,PT Dealer,DEALER,',
  ].join('\r\n');
  const file = new File([csv], 'stok.csv', { type: 'text/csv' });
  if (!file.text) Object.defineProperty(file, 'text', { value: async () => csv });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });

  await waitFor(() => expect(screen.getByText(/0 baris perlu diperbaiki/)).toBeDefined());
  await waitFor(() => expect(screen.queryByText(/Model katalog \(opsional\)/)).toBeNull());
  expect(screen.getByText('2026 / 10')).toBeDefined();
  expect(screen.getByText('Honda Beat')).toBeDefined();
  expect(screen.getByText(/19\.000\.000/)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Impor 1 unit' }));

  const expectedEntryDate = new Date();
  expectedEntryDate.setHours(0, 0, 0, 0);
  expectedEntryDate.setDate(expectedEntryDate.getDate() - 10);
  const expectedDate = [
    expectedEntryDate.getFullYear(),
    String(expectedEntryDate.getMonth() + 1).padStart(2, '0'),
    String(expectedEntryDate.getDate()).padStart(2, '0'),
  ].join('-');
  await waitFor(() => expect(onCreateBulk).toHaveBeenCalledWith([
    expect.objectContaining({
      branchId: 'branch-1',
      model: 'Honda Beat',
      otrPrice: 19000000,
      stockEntryDate: expectedDate,
      frameNumber: 'FRAME-1',
      engineNumber: 'ENGINE-1',
      identifiersPending: false,
    }),
  ]));
  vi.unstubAllGlobals();
});

test('imports matching CSV stock with an empty OTR price', async () => {
  const onCreateBulk = vi.fn(async () => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      products: [{
        slug: 'beat',
        name: 'Honda Beat',
        category: 'Matic',
        modelYear: 2026,
        price: 0,
      }],
    }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Cabang Utama' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onCreateBulk={onCreateBulk}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Impor stok CSV' }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const csv = [
    'No Mesin,No Rangka,Tahun,DAY,Kode Motor,Nama Motor,Kode Warna,Nama Warna,Supplier,Keterangan,Harga OTR',
    'ENGINE-2,FRAME-2,2026,10,H1B02,Honda Beat,BK,BLACK,PT Dealer,DEALER,',
  ].join('\r\n');
  const file = new File([csv], 'stok-tanpa-otr.csv', { type: 'text/csv' });
  if (!file.text) Object.defineProperty(file, 'text', { value: async () => csv });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });

  await waitFor(() => expect(screen.getByText(/0 baris perlu diperbaiki/)).toBeDefined());
  fireEvent.click(screen.getByRole('button', { name: 'Impor 1 unit' }));
  await waitFor(() => expect(onCreateBulk).toHaveBeenCalledWith([
    expect.objectContaining({ frameNumber: 'FRAME-2', engineNumber: 'ENGINE-2', otrPrice: null }),
  ]));
  vi.unstubAllGlobals();
});

test('automatically maps 141 stock rows with Honda model variants to catalog families', async () => {
  const onCreateBulk = vi.fn(async () => {});
  const products = [
    { slug: 'adv160', name: 'ADV160', category: 'Matic', price: 0 },
    { slug: 'beat', name: 'BeAT', category: 'Matic', price: 0 },
    { slug: 'beat-street', name: 'BeAT Street', category: 'Matic', price: 0 },
    { slug: 'genio', name: 'Genio', category: 'Matic', price: 0 },
    { slug: 'scoopy', name: 'Scoopy', category: 'Matic', price: 0 },
    { slug: 'vario-125', name: 'Vario 125', category: 'Matic', price: 0 },
    { slug: 'vario-125-street', name: 'Vario 125 Street', category: 'Matic', price: 0 },
    { slug: 'vario-evo-160', name: 'Vario Evo 160', category: 'Matic', price: 0 },
    { slug: 'pcx160', name: 'PCX160', category: 'Matic', price: 0 },
    { slug: 'cb150r-streetfire', name: 'CB150R Streetfire', category: 'Sport', price: 0 },
    { slug: 'supra-x-125-fi', name: 'Supra X 125 FI', category: 'Bebek', price: 0 },
    { slug: 'icon-e', name: 'ICON e:', category: 'Electric', price: 0 },
  ];
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ products }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Dealer Wijaya Abadi Mulia' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onCreateBulk={onCreateBulk}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Impor stok CSV' }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());

  const modelVariants = [
    ['ADV160 ABS', 2],
    ['ADV160 CBS', 4],
    ['BEAT SPORTY CBS ISS', 10],
    ['BEAT SPORTY CBS', 16],
    ['BEAT SPORTY DLX SMART KEY', 11],
    ['BEAT STREET', 12],
    ['CB150R STREETFIRE SP', 1],
    ['GENIO CBS-ISS', 1],
    ['ICON E:', 3],
    ['PCX 160 ABS', 5],
    ['PCX160 ABS', 5],
    ['PCX160 CBS', 5],
    ['PCX160 HONDA ROADSYNC', 1],
    ['PCX160 RoadSync', 1],
    ['SCOOPY FASHION', 3],
    ['SCOOPY PRESTIGE', 6],
    ['SCOOPY STYLISH', 10],
    ['SUPRA X 125 CW', 1],
    ['VARIO 125 CBS ISS', 21],
    ['VARIO 125 CBS', 6],
    ['VARIO 125 STREET', 7],
    ['VARIO EVO 160 ABS', 2],
    ['VARIO EVO 160 CBS NITRO', 2],
    ['VARIO EVO 160 CBS', 6],
  ];
  let unitNumber = 0;
  const csvRows = modelVariants.flatMap(([model, count]) => (
    Array.from({ length: count }, () => {
      unitNumber += 1;
      return `ENGINE-${unitNumber},FRAME-${unitNumber},2026,1,CODE,${model},BK,BLACK,Dealer,,`;
    })
  ));
  const csv = [
    'No Mesin,No Rangka,Tahun,DAY,Kode Motor,Nama Motor,Kode Warna,Nama Warna,Supplier,Keterangan,Harga OTR',
    ...csvRows,
  ].join('\r\n');
  const file = new File([csv], 'stok-141-unit.csv', { type: 'text/csv' });
  if (!file.text) Object.defineProperty(file, 'text', { value: async () => csv });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });

  await waitFor(() => expect(screen.getByText(/141 baris dibaca; 0 baris perlu diperbaiki/)).toBeDefined());
  await waitFor(() => expect(screen.queryByText(/Model katalog \(opsional\)/)).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Impor 141 unit' }));
  await waitFor(() => expect(onCreateBulk).toHaveBeenCalled());
  const importedUnits = onCreateBulk.mock.calls[0][0];
  expect(importedUnits).toHaveLength(141);
  expect(importedUnits.find((unit) => unit.model === 'SUPRA X 125 CW')).toEqual(
    expect.objectContaining({ model: 'SUPRA X 125 CW', specification: 'Bebek' }),
  );
  vi.unstubAllGlobals();
});

test('allows importing a model without selecting a catalog mapping', async () => {
  const onCreateBulk = vi.fn(async () => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      products: [{ slug: 'beat', name: 'BeAT', category: 'Matic', price: 0 }],
    }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Dealer Wijaya Abadi Mulia' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onCreateBulk={onCreateBulk}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Impor stok CSV' }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const csv = [
    'No Mesin,No Rangka,Tahun,DAY,Kode Motor,Nama Motor,Kode Warna,Nama Warna,Supplier,Keterangan,Harga OTR',
    'ENGINE-UNKNOWN,FRAME-UNKNOWN,2026,1,CUSTOM,MODEL VARIAN BARU,BK,BLACK,Dealer,,',
  ].join('\r\n');
  const file = new File([csv], 'model-custom.csv', { type: 'text/csv' });
  if (!file.text) Object.defineProperty(file, 'text', { value: async () => csv });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });

  await waitFor(() => expect(screen.getByText(/1 baris dibaca; 0 baris perlu diperbaiki/)).toBeDefined());
  fireEvent.click(screen.getByRole('button', { name: 'Impor 1 unit' }));
  await waitFor(() => expect(onCreateBulk).toHaveBeenCalledWith([
    expect.objectContaining({ model: 'MODEL VARIAN BARU', specification: 'MODEL VARIAN BARU' }),
  ]));
  vi.unstubAllGlobals();
});

test('fills vehicle details when a Honda model is selected from the catalog', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => (url.endsWith('/catalog')
      ? {
        products: [{
          id: 'beat',
          slug: 'beat',
          name: 'Honda Beat',
          category: 'Matic',
          modelYear: 2026,
          price: 19000000,
          colors: ['Hitam'],
        }],
      }
      : { product: { specification: '109 cc' } }),
  })));
  render(
    <DealerMotorWorkspace
      branches={[{ id: 'branch-1', name: 'Cabang Utama' }]}
      canManage
      intakes={[]}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onCompleteInspection={vi.fn()}
      units={[]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Input stok tambahan/ }));
  await waitFor(() => expect(document.querySelector('datalist option[value="Honda Beat"]')).not.toBeNull());
  fireEvent.change(document.querySelector('input[name="model"]'), { target: { value: 'Honda Beat' } });

  await waitFor(() => expect(document.querySelector('input[name="specification"]').value).toBe('109 cc'));
  expect(document.querySelector('input[name="brand"]').value).toBe('Honda');
  expect(document.querySelector('input[name="modelYear"]').value).toBe('2026');
  expect(document.querySelector('select[name="color"]').value).toBe('Hitam');
  expect(document.querySelector('input[name="otrPrice"]').value).toBe('19.000.000');
  vi.unstubAllGlobals();
});

test('hides stock intake action from users without inventory access', () => {
  render(
    <DealerMotorWorkspace
      branches={[]}
      canManage={false}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      units={[]}
    />,
  );

  expect(screen.queryByRole('button', { name: /Input stok tambahan/ })).toBeNull();
  expect(document.querySelector('#dealer-stock-entry-form')).toBeNull();
});

test('prioritizes SPK units in PDI while leaving other stock available for inspection', async () => {
  const onUpdatePdi = vi.fn();
  const { container } = render(
    <DealerMotorWorkspace
      branches={[]}
      canInspectPdi
      canManage={false}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onUpdatePdi={onUpdatePdi}
      pdiOnly
      units={[
        {
          id: 'other-stock',
          stockStatus: 'available',
          pdiStatus: 'pending',
          stockEntryDate: '2026-11-23',
          brand: 'Honda',
          model: 'Beat',
          specification: 'CBS',
          color: 'Hitam',
          frameNumber: 'FRAME-BEAT',
          engineNumber: 'ENGINE-BEAT',
        },
        {
          id: 'spk-stock',
          stockStatus: 'reserved',
          pdiStatus: 'pending',
          spkNumber: 'SPK-WAM-20261123-0001',
          waybillStatus: 'APPROVED',
          stockEntryDate: '2026-11-22',
          brand: 'Honda',
          model: 'Vario',
          specification: 'CBS',
          color: 'Merah',
          frameNumber: 'FRAME-VARIO',
          engineNumber: 'ENGINE-VARIO',
        },
      ]}
    />,
  );
  const rows = [...container.querySelectorAll('tbody tr')];

  expect(screen.getByRole('heading', { name: 'Inspeksi unit (PDI)' })).toBeDefined();
  expect(rows[0].textContent).toContain('SPK-WAM-20261123-0001');
  expect(rows[0].textContent).toContain('Vario');
  expect(rows[1].textContent).toContain('Beat');
  expect(screen.getAllByRole('button', { name: 'Mulai inspeksi' })).toHaveLength(2);
  expect(screen.getByText('Unit yang sudah masuk SPK diprioritaskan; Anda tetap dapat memilih unit stok lain untuk diperiksa.')).toBeDefined();
  fireEvent.click(screen.getAllByRole('button', { name: 'Mulai inspeksi' })[0]);
  await waitFor(() => expect(onUpdatePdi).toHaveBeenCalledWith('spk-stock', 'start', ''));
});

test('requires PDI to submit the final verified frame and engine numbers', async () => {
  const onUpdatePdi = vi.fn(async () => {});
  render(
    <DealerMotorWorkspace
      branches={[]}
      canInspectPdi
      canManage={false}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onUpdatePdi={onUpdatePdi}
      pdiOnly
      units={[{
        id: 'spk-in-pdi',
        stockStatus: 'approved_for_delivery',
        pdiStatus: 'in_progress',
        waybillStatus: 'APPROVED',
        waybillNumber: 'SJ-001',
        pdiChecklist: {
          motorcycle: 'yes',
          ignitionKeys: 'yes',
          mirrors: 'yes',
          helmet: 'yes',
          plateHolder: 'yes',
          serviceBook: 'yes',
        },
        spkNumber: 'SPK-001',
        stockEntryDate: '2026-11-29',
        brand: 'Honda',
        model: 'Beat',
        specification: 'CBS',
        color: 'Hitam',
        frameNumber: 'FRAME-ADMIN',
        engineNumber: 'ENGINE-ADMIN',
      }]}
    />,
  );

  expect(screen.queryByRole('textbox', { name: 'Verifikasi nomor rangka *' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Isi checklist' }));
  expect(screen.getByRole('region', { name: 'Pemeriksaan PDI Beat' })).toBeDefined();
  expect(screen.getByRole('group', { name: 'Kelengkapan Surat Jalan' })
    .querySelector('.pdi-checklist-grid')?.children).toHaveLength(6);
  fireEvent.change(screen.getByRole('textbox', { name: 'Verifikasi nomor rangka *' }), {
    target: { value: 'FRAME-FINAL' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Verifikasi nomor mesin *' }), {
    target: { value: 'ENGINE-FINAL' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Selesaikan PDI' }));

  await waitFor(() => expect(onUpdatePdi).toHaveBeenCalledWith('spk-in-pdi', 'complete', '', {
    frameNumber: 'FRAME-FINAL',
    engineNumber: 'ENGINE-FINAL',
  }, {
    motorcycle: 'yes',
    ignitionKeys: 'yes',
    mirrors: 'yes',
    helmet: 'yes',
    plateHolder: 'yes',
    serviceBook: 'yes',
  }));
});

test('allows saving a failed PDI checklist but keeps completion disabled', async () => {
  const onUpdatePdi = vi.fn(async () => {});
  render(
    <DealerMotorWorkspace
      branches={[]}
      canInspectPdi
      canManage={false}
      movements={[]}
      notice=""
      onCreate={vi.fn()}
      onUpdatePdi={onUpdatePdi}
      pdiOnly
      units={[{
        id: 'spk-in-pdi',
        stockStatus: 'approved_for_delivery',
        pdiStatus: 'in_progress',
        waybillStatus: 'APPROVED',
        waybillNumber: 'SJ-001',
        stockEntryDate: '2026-11-29',
        brand: 'Honda',
        model: 'Beat',
        specification: 'CBS',
        color: 'Hitam',
        frameNumber: 'FRAME-1',
        engineNumber: 'ENGINE-1',
      }]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Isi checklist' }));
  const mirrorResult = screen.getByRole('combobox', { name: 'Spion PDI Beat' });
  fireEvent.change(mirrorResult, { target: { value: 'no' } });

  expect(screen.getByRole('button', { name: 'Selesaikan PDI' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Simpan checklist' }));

  await waitFor(() => expect(onUpdatePdi).toHaveBeenCalledWith('spk-in-pdi', 'save_checklist', '', undefined, {
    motorcycle: '',
    ignitionKeys: '',
    mirrors: 'no',
    helmet: '',
    plateHolder: '',
    serviceBook: '',
  }));
});

test('shows uninspected stock intakes in the PDI queue', async () => {
  const onCompleteInspection = vi.fn(async () => ({ quantityRemaining: 0 }));
  render(
    <DealerMotorWorkspace
      branches={[]}
      canInspectPdi
      canManage={false}
      intakes={[{
        id: 'intake-pending',
        stockEntryDate: '2026-11-29',
        branchName: 'Cabang Utama',
        brand: 'Honda',
        model: 'Beat',
        specification: 'CBS',
        modelYear: 2026,
        color: 'Hitam',
        quantityReceived: 2,
        quantityRemaining: 1,
        otrPrice: 19000000,
      }]}
      movements={[]}
      notice=""
      onCompleteInspection={onCompleteInspection}
      onCreate={vi.fn()}
      pdiOnly
      units={[]}
    />,
  );

  expect(screen.getByRole('heading', { name: 'Stok menunggu inspeksi identitas' })).toBeDefined();
  expect(screen.getByText('Honda Beat CBS')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Inspeksi unit' }));
  fireEvent.change(screen.getByLabelText(/Nomor rangka/), { target: { value: 'FRAME-1' } });
  fireEvent.change(screen.getByLabelText(/Nomor mesin/), { target: { value: 'ENGINE-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Selesaikan inspeksi 1 unit' }));

  await waitFor(() => expect(onCompleteInspection).toHaveBeenCalledWith('intake-pending', {
    frameNumber: 'FRAME-1',
    engineNumber: 'ENGINE-1',
  }));
});

test('lets PDI identify a reserved unit before starting PDI', async () => {
  const onCompleteUnitInspection = vi.fn(async () => ({}));
  render(
    <DealerMotorWorkspace
      branches={[]}
      canInspectPdi
      canManage={false}
      intakes={[]}
      movements={[]}
      notice=""
      onCompleteUnitInspection={onCompleteUnitInspection}
      onCreate={vi.fn()}
      pdiOnly
      units={[{
        id: 'reserved-pending-identity',
        stockStatus: 'reserved',
        pdiStatus: 'pending',
        stockEntryDate: '2026-11-29',
        brand: 'Honda',
        model: 'Beat',
        specification: 'CBS',
        color: 'Hitam',
        frameNumber: null,
        engineNumber: null,
      }]}
    />,
  );

  expect(screen.queryByRole('button', { name: 'Mulai inspeksi' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Lengkapi identitas' }));
  fireEvent.change(screen.getByLabelText(/Nomor rangka/), { target: { value: 'FRAME-2' } });
  fireEvent.change(screen.getByLabelText(/Nomor mesin/), { target: { value: 'ENGINE-2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Simpan identitas unit' }));

  await waitFor(() => expect(onCompleteUnitInspection).toHaveBeenCalledWith('reserved-pending-identity', {
    frameNumber: 'FRAME-2',
    engineNumber: 'ENGINE-2',
  }));
});

test('lets drivers print and share a waybill before claiming its delivery', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      deliveries: [{
        id: 'spk-1',
        spkNumber: 'SPK-WAM-20261123-0001',
        waybillNumber: 'SJ-WAM-20261123-0001',
        waybillIssuedAt: '2026-11-23T01:00:00.000Z',
        customerName: 'Budi Santoso',
        customerPhone: '081234567890',
        customerAddress: 'Jl. Merdeka',
        brand: 'Honda',
        model: 'Beat',
        specification: 'CBS',
        deliveryStatus: 'ready',
      }],
    }),
  })));
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  render(<DriverDeliveryWorkspace isAuthenticated notice="" workspaceName="Dealer WAM" />);

  expect(await screen.findByRole('heading', {
    name: 'SPK-WAM-20261123-0001 · Budi Santoso',
  })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Cetak surat jalan' }));
  expect(print).toHaveBeenCalledOnce();
  expect(document.querySelector('.waybill-print-document[data-printing="true"]').textContent)
    .toContain('Budi Santoso');
  expect(screen.getByRole('link', { name: 'Bagikan surat jalan via WhatsApp' }).href)
    .toContain('https://wa.me/6281234567890');

  print.mockRestore();
  vi.unstubAllGlobals();
});

test('shows consumer map links from SPK details to drivers', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      deliveries: [{
        id: 'spk-map',
        spkNumber: 'SPK-WAM-20261123-0002',
        customerName: 'Siti Aminah',
        customerPhone: '081234567890',
        customerAddress: 'Jl. Merdeka',
        brand: 'Honda',
        model: 'Beat',
        specification: 'CBS',
        color: 'Hitam',
        deliveryStatus: 'ready',
        shareLocation: 'https://maps.google.com/?q=-6.2,106.8',
      }],
    }),
  })));
  render(<DriverDeliveryWorkspace isAuthenticated notice="" view="map" />);

  expect(await screen.findByRole('heading', { name: 'Siti Aminah' })).toBeDefined();
  const mapLink = screen.getByRole('link', { name: /Buka lokasi konsumen di Google Maps/ });
  expect(mapLink.href).toBe('https://maps.google.com/?q=-6.2,106.8');
  expect(mapLink.target).toBe('_blank');

  vi.unstubAllGlobals();
});
