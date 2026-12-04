import { afterEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import IndustryDashboard from './IndustryDashboard';

afterEach(() => {
  vi.unstubAllGlobals();
});
test('renders weekly sales when PostgreSQL sends a serialized date value', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      summary: {},
      statuses: [],
      weeklySales: [
        { date: '2026-11-22T00:00:00.000Z', total: '1200' },
        { date: 'not-a-date', total: '0' },
      ],
      recentOrders: [],
    }),
  }));

  render(
    <IndustryDashboard
      businessType="dealer_motor"
      workspaceName="Toko Rani"
      role="OWNER"
    />,
  );

  expect(await screen.findByText('Penjualan 7 hari terakhir')).toBeDefined();
  expect(screen.getByTitle(/22 Nov 2026: Rp\s1\.200/)).toBeDefined();
  expect(screen.getByTitle(/Tanggal tidak tersedia: Rp\s0/)).toBeDefined();
});

test('shows dealer stock totals and keeps inventory actions out of the dashboard', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      summary: {},
      statuses: [],
      weeklySales: [],
      recentOrders: [],
      dealerMetrics: {
        totalUnits: 12,
        availableUnits: 8,
        incomingThisMonth: 3,
        incomingUnits: 4,
        spksAwaitingApproval: 2,
        approvedSpks: 9,
        readyDeliveryUnits: 1,
      },
    }),
  }));
  const { container } = render(
    <IndustryDashboard
      businessType="dealer_motor"
      workspaceName="Toko Rani"
      role="OWNER"
    />,
  );

  expect(await screen.findByText('Total stok kendaraan')).toBeDefined();
  expect(screen.getByText('12')).toBeDefined();
  expect(screen.getByText('Stok masuk bulan ini')).toBeDefined();
  expect(screen.getByText('3')).toBeDefined();
  const processCounts = Array.from(container.querySelectorAll('.dealer-process-grid article b'))
    .map((element) => element.textContent);
  expect(processCounts).toEqual(['2', '8', '4', '1']);
  expect(screen.queryByRole('button', { name: /Input stok tambahan/ })).toBeNull();
});

test('shows dashboard stock totals separately for the dealer and each POS', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      summary: {},
      statuses: [],
      weeklySales: [],
      recentOrders: [],
    }),
  }));
  render(
    <IndustryDashboard
      businessType="dealer_motor"
      workspaceName="Wijaya Abadi Mulia"
      role="OWNER"
      stockSummaryEnabled
      branches={[
        { id: 'dealer', name: 'Dealer Wijaya Abadi Mulia', isPrimary: true },
        { id: 'pos-bandung', name: 'POS Bandung', isPrimary: false },
      ]}
      units={[
        {
          branchId: 'dealer',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'DEALER',
          frameNumber: 'FRAME-MAIN',
          engineNumber: 'ENGINE-MAIN',
        },
        {
          branchId: 'dealer',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'PAMERAN KANTOR DINAS SOSIAL PR',
          frameNumber: 'FRAME-FAIR',
          engineNumber: 'ENGINE-FAIR',
        },
        {
          branchId: 'pos-bandung',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'DEALER',
          frameNumber: 'FRAME-POS',
          engineNumber: 'ENGINE-POS',
        },
      ]}
      intakes={[]}
    />,
  );

  const recap = await screen.findByRole(
    'heading',
    { name: 'Rekap stok Dealer dan masing-masing POS' },
    { timeout: 5000 },
  );
  const rows = Array.from(recap.closest('section').querySelectorAll('tbody tr'));
  expect(rows).toHaveLength(3);
  expect(rows[0].textContent).toContain('Dealer utama');
  expect(rows[1].textContent).toContain('POS Bandung');
  expect(rows[2].textContent).toContain('PAMERAN KANTOR DINAS SOSIAL PR');
  expect(rows[2].textContent).toContain('POS dari keterangan stok');
});

test('uses the selected business label and live statuses outside the dealer workflow registry', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      summary: {},
      statuses: [{ status: 'in_progress', count: 2 }],
      weeklySales: [],
      recentOrders: [],
    }),
  }));
  render(
    <IndustryDashboard
      businessType="pharmacy"
      workspaceName="Apotek Sehat"
      role="OWNER"
    />,
  );

  expect(await screen.findByText('Ringkasan khusus Apotek.')).toBeDefined();
  expect(screen.getByText('in progress')).toBeDefined();
  expect(screen.queryByText(/Tahapan spk/i)).toBeNull();
});
