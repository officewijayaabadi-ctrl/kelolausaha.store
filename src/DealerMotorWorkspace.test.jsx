import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { DealerMotorWorkspace, DriverDeliveryWorkspace } from './DealerMotorWorkspace.jsx';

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
  expect(screen.getAllByText('SPK diproses')).toHaveLength(2);
  expect(screen.getByText('Masuk · Motor masuk')).toBeDefined();
  expect(screen.getByText('Keluar · Terkirim/terjual')).toBeDefined();
  expect(screen.getByText('SPK-WAM-20261123-0001')).toBeDefined();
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
