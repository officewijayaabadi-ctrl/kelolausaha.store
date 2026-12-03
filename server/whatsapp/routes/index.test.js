import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createWhatsAppRouter } from './index.js';

const companyId = '7a000000-0000-4000-8000-000000000001';
const branchId = '7a000000-0000-4000-8000-000000000002';
const instanceId = '7a000000-0000-4000-8000-000000000003';
const storedInstance = {
  id: instanceId,
  company_id: companyId,
  branch_id: branchId,
  instance_name: 'ku_testinstance',
  phone_number: null,
  display_name: null,
  status: 'qr_pending',
  is_default: false,
  last_connected_at: null,
  last_seen_at: null,
  last_error: null,
  created_at: '2026-12-03T00:00:00.000Z',
};
const openServers = new Set();

afterEach(async () => {
  await Promise.all([...openServers].map((server) => new Promise((resolve) => {
    server.close(resolve);
    openServers.delete(server);
  })));
});

async function startRouter({ pool, provider, role = 'OWNER', businessType = 'laundry' }) {
  const app = express();
  app.use(express.json());
  const authenticate = (req, res, next) => {
    req.user = {
      id: '7a000000-0000-4000-8000-000000000004',
      company_id: companyId,
      role,
      business_type: businessType,
    };
    next();
  };
  const requireTenant = (req, res, next) => (req.user.company_id
    ? next()
    : res.status(403).json({ message: 'Akun ini tidak terikat ke workspace usaha.' }));
  const requireActiveTenant = (req, res, next) => next();
  const requireRole = (...roles) => (req, res, next) => (roles.includes(req.user.role)
    ? next()
    : res.status(403).json({ message: 'Akses tidak diizinkan.' }));

  app.use('/api/whatsapp', createWhatsAppRouter({
    pool,
    authenticate,
    requireTenant,
    requireActiveTenant,
    requireRole,
    evolutionClient: provider,
  }));
  const server = app.listen(0);
  openServers.add(server);
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${server.address().port}/api/whatsapp`;
}

test('returns a non-cacheable QR only for the authenticated owner and selected branch', async () => {
  const pool = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id FROM business_branches')) return { rowCount: 1, rows: [{ id: branchId }] };
      if (sql.includes('FROM whatsapp_instances')) return { rowCount: 1, rows: [storedInstance] };
      if (sql.includes('UPDATE whatsapp_instances')) return { rowCount: 1, rows: [storedInstance] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const provider = {
    getQr: vi.fn(async () => ({ base64: 'cXItZGF0YQ==' })),
  };
  const baseUrl = await startRouter({ pool, provider });

  const response = await fetch(`${baseUrl}/instances/${instanceId}/qr?branchId=${branchId}`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(result.qr).toBe('data:image/png;base64,cXItZGF0YQ==');
  expect(result.instance.id).toBe(instanceId);
  expect(result.instance).not.toHaveProperty('webhook_secret_hash');
  expect(provider.getQr).toHaveBeenCalledWith('ku_testinstance');
});

test('builds a temporary QR image from Evolution API code payloads without persisting the code', async () => {
  const pairingCode = 'temporary-pairing-code';
  const pool = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id FROM business_branches')) return { rowCount: 1, rows: [{ id: branchId }] };
      if (sql.includes('FROM whatsapp_instances')) return { rowCount: 1, rows: [storedInstance] };
      if (sql.includes('UPDATE whatsapp_instances')) return { rowCount: 1, rows: [storedInstance] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const provider = { getQr: vi.fn(async () => ({ code: pairingCode })) };
  const baseUrl = await startRouter({ pool, provider });

  const response = await fetch(`${baseUrl}/instances/${instanceId}/qr?branchId=${branchId}`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(result.qr).toMatch(/^data:image\/png;base64,/);
  expect(JSON.stringify(result)).not.toContain(pairingCode);
  expect(JSON.stringify(pool.query.mock.calls)).not.toContain(pairingCode);
});

test('does not request a QR when the selected branch is outside the owner company', async () => {
  const pool = {
    query: vi.fn(async () => ({ rowCount: 0, rows: [] })),
  };
  const provider = { getQr: vi.fn() };
  const baseUrl = await startRouter({ pool, provider });

  const response = await fetch(`${baseUrl}/instances/${instanceId}/qr?branchId=${branchId}`);

  expect(response.status).toBe(404);
  expect(provider.getQr).not.toHaveBeenCalled();
});

test('creates the provider session only after saving an owner-scoped instance', async () => {
  const pool = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id FROM business_branches')) return { rowCount: 1, rows: [{ id: branchId }] };
      if (sql.includes('INSERT INTO whatsapp_instances')) {
        return { rowCount: 1, rows: [{ ...storedInstance, status: 'creating' }] };
      }
      if (sql.includes('UPDATE whatsapp_instances')) return { rowCount: 1, rows: [storedInstance] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const provider = { createInstance: vi.fn(async () => ({ instance: { instanceName: 'ku_testinstance' } })) };
  const baseUrl = await startRouter({ pool, provider });

  const response = await fetch(`${baseUrl}/instances`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ branchId }),
  });
  const result = await response.json();

  expect(response.status).toBe(201);
  expect(result.instance.status).toBe('qr_pending');
  expect(result.instance).not.toHaveProperty('webhook_secret_hash');
  expect(provider.createInstance).toHaveBeenCalledWith(storedInstance.instance_name);
});

test('translates the database branch limit into a conflict and does not create a provider session', async () => {
  const limitError = Object.assign(new Error('branch cap'), { code: '23514' });
  const pool = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id FROM business_branches')) return { rowCount: 1, rows: [{ id: branchId }] };
      if (sql.includes('INSERT INTO whatsapp_instances')) throw limitError;
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const provider = { createInstance: vi.fn() };
  const baseUrl = await startRouter({ pool, provider });

  const response = await fetch(`${baseUrl}/instances`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ branchId }),
  });
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/dua nomor WhatsApp.*cabang/i);
  expect(provider.createInstance).not.toHaveBeenCalled();
});

test('only allows the owner role to manage WhatsApp connections', async () => {
  const pool = { query: vi.fn() };
  const provider = { getQr: vi.fn() };
  const baseUrl = await startRouter({ pool, provider, role: 'KASIR' });

  const response = await fetch(`${baseUrl}/instances?branchId=${branchId}`);

  expect(response.status).toBe(403);
  expect(pool.query).not.toHaveBeenCalled();
});

test('rejects WhatsApp connections for business types outside the supported list', async () => {
  const pool = { query: vi.fn() };
  const provider = { getQr: vi.fn() };
  const baseUrl = await startRouter({ pool, provider, businessType: 'dealer_motor' });

  const response = await fetch(`${baseUrl}/instances?branchId=${branchId}`);
  const result = await response.json();

  expect(response.status).toBe(403);
  expect(result.message).toMatch(/hanya tersedia untuk Laundry/);
  expect(pool.query).not.toHaveBeenCalled();
  expect(provider.getQr).not.toHaveBeenCalled();
});
