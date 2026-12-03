import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import WhatsAppSettings from './WhatsAppSettings.jsx';

const branch = { id: 'branch-1', name: 'Cabang Utama', isPrimary: true };
const instance = {
  id: 'instance-1',
  branchId: branch.id,
  instanceName: 'ku_privateinstance',
  phoneNumber: '',
  displayName: '',
  status: 'qr_pending',
  isDefault: false,
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('creates a branch-scoped connection and displays the temporary QR', async () => {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url.startsWith('/api/whatsapp/instances?')) {
      return { ok: true, status: 200, json: async () => ({ instances: [] }) };
    }
    if (url === '/api/whatsapp/instances' && options.method === 'POST') {
      return { ok: true, status: 201, json: async () => ({ instance }) };
    }
    if (url.includes('/qr?')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ instance, qr: 'data:image/png;base64,cXItZGF0YQ==' }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<WhatsAppSettings branches={[branch]} initialBranchId={branch.id} />);

  const connectButton = await screen.findByRole('button', { name: /Hubungkan nomor/ });
  await waitFor(() => expect(connectButton.disabled).toBe(false));
  fireEvent.click(connectButton);

  const qrImage = await screen.findByRole('img', { name: 'QR untuk menghubungkan WhatsApp' });
  expect(qrImage.getAttribute('src')).toBe('data:image/png;base64,cXItZGF0YQ==');
  expect(screen.getByText(/Menunggu pemindaian…/)).toBeDefined();
  const qrRequest = fetchMock.mock.calls.find(([url]) => url.includes('/qr?'));
  expect(qrRequest[1]).toEqual({ cache: 'no-store' });
  const createRequest = fetchMock.mock.calls.find(([url, options]) => url === '/api/whatsapp/instances' && options.method === 'POST');
  expect(JSON.parse(createRequest[1].body)).toEqual({ branchId: branch.id });
});

test('enforces the two-number branch limit in the owner interface', async () => {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ instances: [instance, { ...instance, id: 'instance-2' }] }),
  }));
  vi.stubGlobal('fetch', fetchMock);

  render(<WhatsAppSettings branches={[branch]} initialBranchId={branch.id} />);

  await screen.findByText('WhatsApp 1');
  expect(screen.getByRole('button', { name: /Hubungkan nomor/ }).disabled).toBe(true);
  expect(screen.getAllByText('Menunggu scan QR')).toHaveLength(2);
});

test('keeps the provider setup error visible after refreshing the empty instance list', async () => {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url.startsWith('/api/whatsapp/instances?')) {
      return { ok: true, status: 200, json: async () => ({ instances: [] }) };
    }
    if (url === '/api/whatsapp/instances' && options.method === 'POST') {
      return {
        ok: false,
        status: 503,
        json: async () => ({ message: 'Integrasi WhatsApp belum dikonfigurasi di server.' }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<WhatsAppSettings branches={[branch]} initialBranchId={branch.id} />);
  const connectButton = await screen.findByRole('button', { name: /Hubungkan nomor/ });
  await waitFor(() => expect(connectButton.disabled).toBe(false));
  fireEvent.click(connectButton);

  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('Integrasi WhatsApp belum dikonfigurasi di server.');
});

test('refreshes the temporary QR and stops refreshing after the dialog closes', async () => {
  vi.useFakeTimers();
  let qrCount = 0;
  const fetchMock = vi.fn(async (url) => {
    if (url.startsWith('/api/whatsapp/instances?')) {
      return { ok: true, status: 200, json: async () => ({ instances: [instance] }) };
    }
    if (url.includes('/status?')) {
      return { ok: true, status: 200, json: async () => ({ instance: { ...instance, status: 'connecting' } }) };
    }
    if (url.includes('/qr?')) {
      qrCount += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({ instance, qr: `data:image/png;base64,qr-${qrCount}` }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<WhatsAppSettings branches={[branch]} initialBranchId={branch.id} />);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(screen.getByRole('button', { name: 'Tampilkan QR' }));
  await act(async () => { await Promise.resolve(); });

  expect(screen.getByRole('img', { name: 'QR untuk menghubungkan WhatsApp' }).getAttribute('src'))
    .toBe('data:image/png;base64,qr-1');
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(qrCount).toBe(2);
  expect(screen.getByRole('img', { name: 'QR untuk menghubungkan WhatsApp' }).getAttribute('src'))
    .toBe('data:image/png;base64,qr-2');

  fireEvent.click(screen.getByRole('button', { name: 'Tutup QR' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(25_000); });
  expect(qrCount).toBe(2);
});
