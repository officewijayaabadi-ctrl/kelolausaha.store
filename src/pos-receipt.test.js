import { afterEach, expect, test, vi } from 'vitest';
import { createPosReceiptPng } from './pos-receipt.js';

let originalGetContext;
let originalToBlob;

afterEach(() => {
  if (originalGetContext) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalGetContext);
  else delete HTMLCanvasElement.prototype.getContext;
  if (originalToBlob) Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', originalToBlob);
  else delete HTMLCanvasElement.prototype.toBlob;
  originalGetContext = null;
  originalToBlob = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => ({ drawImage: vi.fn() })),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: vi.fn((callback) => callback(new Blob(['receipt'], { type: 'image/png' }))),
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
    reader.readAsText(TestUrl.createObjectURL.mock.calls[0][0]);
  });
  expect(fetch).toHaveBeenCalledWith('/uploads/company/logo.png', { credentials: 'same-origin' });
  expect(svg).toContain('<image href="data:image/png;base64,bG9nbw=="');
  expect(svg).not.toContain('/uploads/company/logo.png');
});
