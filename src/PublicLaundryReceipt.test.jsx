import { afterEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PublicLaundryReceipt from './PublicLaundryReceipt.jsx';
import { createPosReceiptAssets, downloadPosReceipt } from './pos-receipt.js';

vi.mock('./pos-receipt.js', () => ({
  createPosReceiptAssets: vi.fn(),
  downloadPosReceipt: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('shows the receipt and downloads a PNG using the configured receipt settings', async () => {
  const image = new Blob(['receipt image'], { type: 'image/png' });
  createPosReceiptAssets.mockResolvedValue({
    blob: image,
    svgDataUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E',
  });
  const expiresAt = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      receipt: {
        receiptNumber: 'LDR-20261204-0001',
        customer: 'Ayu',
        customerPhone: '081234567890',
        serviceName: 'Cuci reguler',
        createdAt: '2026-12-04T04:00:00.000Z',
        dueAt: '2026-12-05',
        total: 25000,
        paymentStatus: 'paid',
        paymentMethod: 'Tunai',
        businessName: 'Berkah Laundry',
        expiresAt,
        receiptSettings: { mode: 'thermal', accent: 'royal' },
        items: [{ name: 'Cuci reguler', unit: 'kg', quantity: '2', price: '12500' }],
      },
    }),
  }));
  render(<PublicLaundryReceipt token="receipt-token" />);
  const receiptImage = await screen.findByRole('img', { name: 'Nota LDR-20261204-0001' });
  expect(receiptImage.getAttribute('src')).toContain('data:image/svg+xml;charset=utf-8,');
  expect(screen.getByText('Berkah Laundry')).toBeDefined();
  expect(screen.getByText(/berlaku sampai/i)).toBeDefined();
  expect(createPosReceiptAssets).toHaveBeenCalledWith(
    expect.objectContaining({
      receiptNumber: 'LDR-20261204-0001',
      receiptType: 'laundry',
      customerPhone: '081234567890',
      serviceName: 'Cuci reguler',
      paymentStatus: 'LUNAS',
      items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
    }),
    'Berkah Laundry',
    expect.objectContaining({ mode: 'thermal', accent: 'royal' }),
  );

  fireEvent.click(screen.getByRole('button', { name: 'Download nota PNG' }));
  expect(downloadPosReceipt).toHaveBeenCalledWith(image, 'LDR-20261204-0001');
});

test('shows a clear message when the public receipt link has expired', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: false,
    json: async () => ({ message: 'Nota tidak ditemukan atau tautan sudah kedaluwarsa.' }),
  }));
  render(<PublicLaundryReceipt token="expired-token" />);

  expect((await screen.findByRole('alert')).textContent).toMatch(/tautan sudah kedaluwarsa/i);
});
