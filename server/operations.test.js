import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createOperationsRouter } from './operations.js';

let server;

async function startApi({ orderStatus, paymentStatus = 'unpaid' }) {
  const orderId = '33333333-3333-4333-8333-333333333333';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes('SELECT id, business_type, status, stock_reserved, payment_status')) {
        return {
          rowCount: 1,
          rows: [{
            id: orderId,
            business_type: 'laundry',
            status: orderStatus,
            stock_reserved: false,
            payment_status: paymentStatus,
          }],
        };
      }
      if (sql.includes('SELECT id, total, payment_status, status, business_type, payment_timing')) {
        return {
          rowCount: 1,
          rows: [{
            id: orderId,
            total: 17500,
            payment_status: paymentStatus,
            status: orderStatus,
            business_type: 'laundry',
            payment_timing: 'after_completion',
          }],
        };
      }
      if (sql.includes('SELECT COALESCE(sum(amount), 0)')) {
        return { rowCount: 1, rows: [{ paid: 0 }] };
      }
      if (sql.includes('UPDATE business_orders SET payment_status')) {
        return {
          rowCount: 1,
          rows: [{ id: orderId, orderNumber: 'LDR-0001', total: 17500, paymentStatus: 'paid' }],
        };
      }
      if (sql.includes('SET status = $1')) {
        return {
          rowCount: 1,
          rows: [{
            id: orderId,
            orderNumber: 'LDR-0001',
            status: 'picked_up',
            paymentStatus,
            total: 17500,
            updatedAt: '2026-12-04T04:30:00.000Z',
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = { connect: vi.fn(async () => client) };
  const passthrough = (_req, _res, next) => next();
  const authenticate = (req, _res, next) => {
    req.user = {
      id: '44444444-4444-4444-8444-444444444444',
      company_id: '11111111-1111-4111-8111-111111111111',
      branch_id: '22222222-2222-4222-8222-222222222222',
      role: 'KASIR',
    };
    next();
  };
  const requireRole = (...roles) => (req, res, next) => (
    roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ message: 'Akses tidak diizinkan.' })
  );
  const app = express();
  app.use(express.json());
  app.use('/api/operations', createOperationsRouter({
    pool,
    authenticate,
    requireTenant: passthrough,
    requireActiveTenant: passthrough,
    requireRole,
  }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    client,
    orderId,
  };
}

afterEach(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

test('rejects deferred laundry payment until the order is ready for pickup', async () => {
  const { baseUrl, client, orderId } = await startApi({ orderStatus: 'washing' });
  const response = await fetch(`${baseUrl}/api/operations/orders/${orderId}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: 17500, method: 'Tunai' }),
  });
  const result = await response.json();

  expect(response.status).toBe(400);
  expect(result.message).toMatch(/setelah cucian siap diambil/i);
  expect(client.query).not.toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO business_payments'),
    expect.anything(),
  );
});

test('allows deferred laundry payment once the order is ready for pickup', async () => {
  const { baseUrl, client, orderId } = await startApi({ orderStatus: 'ready' });
  const response = await fetch(`${baseUrl}/api/operations/orders/${orderId}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: 17500, method: 'Tunai' }),
  });
  const result = await response.json();

  expect(response.status).toBe(201);
  expect(result.order.paymentStatus).toBe('paid');
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO business_payments'),
    expect.anything(),
  );
});

test('rejects laundry pickup before full payment', async () => {
  const { baseUrl, client, orderId } = await startApi({ orderStatus: 'ready' });
  const response = await fetch(`${baseUrl}/api/operations/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'picked_up' }),
  });
  const result = await response.json();

  expect(response.status).toBe(400);
  expect(result.message).toMatch(/pembayaran harus lunas/i);
  expect(client.query).not.toHaveBeenCalledWith(
    expect.stringContaining('SET status = $1'),
    expect.anything(),
  );
});

test('allows laundry pickup after full payment', async () => {
  const { baseUrl, client, orderId } = await startApi({
    orderStatus: 'ready',
    paymentStatus: 'paid',
  });
  const response = await fetch(`${baseUrl}/api/operations/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'picked_up' }),
  });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.order.status).toBe('picked_up');
  expect(result.order.updatedAt).toBe('2026-12-04T04:30:00.000Z');
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('SET status = $1'),
    expect.anything(),
  );
});
