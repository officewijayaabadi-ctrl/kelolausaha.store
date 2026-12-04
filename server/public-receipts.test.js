import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createOperationsRouter, createPublicOperationsRouter } from './operations.js';

let server;

async function startReceiptApi() {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const branchId = '22222222-2222-4222-8222-222222222222';
  const orderId = '33333333-3333-4333-8333-333333333333';
  const linkId = '55555555-5555-4555-8555-555555555555';
  const expiresAt = String(Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60);
  const pool = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id FROM business_orders')) {
        return { rowCount: 1, rows: [{ id: orderId }] };
      }
      if (sql.includes('INSERT INTO business_order_receipt_links')) {
        return { rowCount: 1, rows: [{ id: linkId, expiresAt }] };
      }
      if (sql.includes('FROM business_order_receipt_links l')) {
        return {
          rowCount: 1,
          rows: [{
            id: linkId,
            expiresAt,
            receiptNumber: 'LDR-20261204-0001',
            customer: 'Ayu',
            customerPhone: '081234567890',
            createdAt: '2026-12-04T04:00:00.000Z',
            serviceName: 'Cuci reguler',
            dueAt: '2026-12-05',
            total: 25000,
            paymentStatus: 'paid',
            businessName: 'Berkah Laundry',
            logoUrl: '/uploads/company/logo.png',
            receiptSettings: { mode: 'thermal', accent: 'emerald' },
            items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
            paymentMethod: 'Tunai',
          }],
        };
      }
      throw new Error(`Unexpected query: ${sql}`);
    }),
  };
  const passthrough = (_req, _res, next) => next();
  const authenticate = (req, _res, next) => {
    req.user = {
      id: '44444444-4444-4444-8444-444444444444',
      company_id: companyId,
      branch_id: branchId,
      role: 'KASIR',
    };
    next();
  };
  const requireRole = (...roles) => (req, res, next) => (
    roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ message: 'Akses tidak diizinkan.' })
  );
  const requirePermission = (..._permissions) => (_req, _res, next) => next();
  const app = express();
  app.use(express.json());
  app.use('/api/operations', createOperationsRouter({
    pool, authenticate, requireTenant: passthrough, requireActiveTenant: passthrough, requirePermission, requireRole,
  }));
  app.use('/api/public', createPublicOperationsRouter({ pool }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    linkId,
    pool,
  };
}

afterEach(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
    server = undefined;
  }
  vi.unstubAllEnvs();
});

test('issues a 30-day receipt link and serves only the receipt data to its bearer', async () => {
  vi.stubEnv('SESSION_SECRET', 'receipt-link-test-secret');
  vi.stubEnv('APP_ORIGIN', 'https://kelolausaha.store');
  const { baseUrl, linkId, pool } = await startReceiptApi();
  const issueResponse = await fetch(`${baseUrl}/api/operations/orders/33333333-3333-4333-8333-333333333333/receipt-link`, {
    method: 'POST',
  });
  const issued = await issueResponse.json();
  const receiptUrl = new URL(issued.url);
  const token = new URLSearchParams(receiptUrl.hash.slice(1)).get('receipt');

  expect(issueResponse.status).toBe(201);
  expect(receiptUrl.origin).toBe('https://kelolausaha.store');
  expect(receiptUrl.search).toBe('');
  expect(token).toMatch(new RegExp(`^${linkId}\\.[\\w-]{43}$`));
  expect(new Date(issued.expiresAt).getTime()).toBeGreaterThan(Date.now());

  const receiptResponse = await fetch(`${baseUrl}/api/public/receipts/${token}`);
  const result = await receiptResponse.json();
  expect(receiptResponse.status).toBe(200);
  expect(receiptResponse.headers.get('cache-control')).toBe('no-store');
  expect(result.receipt).toMatchObject({
    receiptNumber: 'LDR-20261204-0001',
    customer: 'Ayu',
    customerPhone: '081234567890',
    serviceName: 'Cuci reguler',
    dueAt: '2026-12-05',
    businessName: 'Berkah Laundry',
    paymentMethod: 'Tunai',
    receiptSettings: { mode: 'thermal', accent: 'emerald', logoUrl: '/uploads/company/logo.png' },
    items: [{ name: 'Cuci reguler', unit: 'kg', quantity: 2, price: 12500 }],
  });
  expect(result.receipt).not.toHaveProperty('payments');
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining('now() + interval \'30 days\''),
    ['11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333'],
  );
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining("payment_status = 'paid'"),
    ['33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
  );
  const receiptQuery = pool.query.mock.calls.find(([sql]) => sql.includes('FROM business_order_receipt_links l'))[0];
  expect(receiptQuery).toContain("c.theme_settings ->> 'dashboardLogoUrl'");
});

test('rejects malformed or forged public receipt tokens', async () => {
  vi.stubEnv('SESSION_SECRET', 'receipt-link-test-secret');
  const { baseUrl, pool } = await startReceiptApi();
  const malformedResponse = await fetch(`${baseUrl}/api/public/receipts/not-a-token`);
  expect(malformedResponse.status).toBe(404);
  expect(pool.query).not.toHaveBeenCalled();

  const forgedResponse = await fetch(
    `${baseUrl}/api/public/receipts/55555555-5555-4555-8555-555555555555.${'a'.repeat(43)}`,
  );
  expect(forgedResponse.status).toBe(404);
});
