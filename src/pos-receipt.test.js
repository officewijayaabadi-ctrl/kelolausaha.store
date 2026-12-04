import { afterEach, expect, test, vi } from 'vitest';
import { createPosReceiptPng, createPosReceiptSvg } from './pos-receipt.js';

let originalGetContext;
let originalToBlob;
let originalToDataURL;

afterEach(() => {
  if (originalGetContext) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalGetContext);
  else delete HTMLCanvasElement.prototype.getContext;
  if (originalToBlob) Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', originalToBlob);
  else delete HTMLCanvasElement.prototype.toBlob;
  if (originalToDataURL) Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', originalToDataURL);
  else delete HTMLCanvasElement.prototype.toDataURL;
  originalGetContext = null;
  originalToBlob = null;
  originalToDataURL = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('keeps a single-item receipt compact without clipping its footer', () => {
  const { height, svg } = createPosReceiptSvg({
    receiptNumber: 'LDR-20261204-0001',
    customer: 'Ayu',
    createdAt: '2026-12-04T04:00:00.000Z',
    items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
    total: 25000,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
  }, 'Berkah Laundry');

  expect(height).toBeLessThan(650);
  expect(svg).toContain('Terima kasih atas kepercayaan Anda.');
});

test('renders the configured Laundry receipt layout with order details and attention notes', () => {
  const { height, svg } = createPosReceiptSvg({
    receiptType: 'laundry',
    receiptNumber: 'LDR-20261204-0001',
    customer: 'Ayu',
    customerPhone: '081234567890',
    serviceName: 'Cuci reguler',
    createdAt: '2026-12-04T04:00:00.000Z',
    dueAt: '2026-12-05',
    items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
    total: 25000,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
  }, 'Berkah Laundry', {
    accent: 'royal',
    title: 'NOTA LAUNDRY',
    attentionNote: 'Harap membawa nota saat pengambilan.\nBarang disimpan maksimal 30 hari.',
    footerNote: 'Terima kasih telah menggunakan layanan kami.',
  });

  expect(height).toBeGreaterThan(1000);
  expect(svg).toContain('NAMA PELANGGAN');
  expect(svg).toContain('NOMOR HP');
  expect(svg).toContain('TANGGAL SELESAI');
  expect(svg).toContain('HARGA SATUAN');
  expect(svg).toContain('SUBTOTAL');
  expect(svg).not.toContain('textLength="250"');
  expect(svg).not.toContain('textLength="700"');
  expect(svg).toContain('Barang disimpan maksimal 30 hari.');
  expect(svg).toContain('Terima kasih telah menggunakan layanan kami.');
});

test('embeds the configured uploaded logo into the receipt image', async () => {
  const nativeUrl = URL;
  class TestUrl extends nativeUrl {}
  TestUrl.createObjectURL = vi.fn(() => 'blob:receipt-svg');
  TestUrl.revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', TestUrl);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    blob: async () => new Blob(['logo'], { type: 'image/png' }),
  }));
  vi.stubGlobal('Image', class {
    set src(value) {
      this.onload();
    }
  });
  originalGetContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
  originalToBlob = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob');
  originalToDataURL = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toDataURL');
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => ({ drawImage: vi.fn() })),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: vi.fn((callback) => callback(new Blob(['receipt'], { type: 'image/png' }))),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
    configurable: true,
    value: vi.fn(() => 'data:image/png;base64,bG9nbw=='),
  });

  await createPosReceiptPng({
    receiptNumber: 'LDR-20261204-0001',
    customer: 'Ayu',
    createdAt: '2026-12-04T04:00:00.000Z',
    items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
    total: 25000,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
  }, 'Berkah Laundry', { logoUrl: '/uploads/company/logo.png' });

  const svg = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(TestUrl.createObjectURL.mock.calls[1][0]);
  });
  expect(fetch).toHaveBeenCalledWith('/uploads/company/logo.png', { credentials: 'same-origin' });
  expect(svg).toContain('<image href="data:image/png;base64,bG9nbw=="');
  expect(svg).not.toContain('/uploads/company/logo.png');
});

test('converts an uploaded icon logo to PNG before embedding it in the receipt', async () => {
  const nativeUrl = URL;
  class TestUrl extends nativeUrl {}
  TestUrl.createObjectURL = vi.fn(() => 'blob:receipt-image');
  TestUrl.revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', TestUrl);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    blob: async () => new Blob(['icon'], { type: 'image/x-icon' }),
  }));
  vi.stubGlobal('Image', class {
    set src(value) {
      this.onload();
    }
  });
  originalGetContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
  originalToBlob = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob');
  originalToDataURL = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toDataURL');
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => ({ drawImage: vi.fn() })),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: vi.fn((callback) => callback(new Blob(['receipt'], { type: 'image/png' }))),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
    configurable: true,
    value: vi.fn(() => 'data:image/png;base64,aWNvbg=='),
  });

  await createPosReceiptPng({
    receiptType: 'laundry',
    receiptNumber: 'LDR-20261204-0001',
    customer: 'Ayu',
    createdAt: '2026-12-04T04:00:00.000Z',
    items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
    total: 25000,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
  }, 'Berkah Laundry', { logoUrl: '/uploads/company/logo.ico' });

  const svg = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(TestUrl.createObjectURL.mock.calls[1][0]);
  });
  expect(svg).toContain('<image href="data:image/png;base64,aWNvbg=="');
  expect(svg).not.toContain('data:image/x-icon');
});
