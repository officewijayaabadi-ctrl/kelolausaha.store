import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createOperationsRouter } from './operations.js';

let server;

async function startApi({
  orderStatus = 'washing',
  paymentStatus = 'unpaid',
  role = 'KASIR',
  permissions = ['dashboard', 'attendanceView'],
  businessType = 'laundry',
  notifyCashiers,
  notifyWaiters,
}) {
  const orderId = '33333333-3333-4333-8333-333333333333';
  let mutableOrderStatus = orderStatus;
  const client = {
    query: vi.fn(async (sql, parameters) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes('SELECT id FROM business_branches')) {
        return { rowCount: 1, rows: [{ id: '22222222-2222-4222-8222-222222222222' }] };
      }
      if (sql.includes('SELECT id, name, unit, selling_price, stock, stock_tracked, item_type')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            name: 'Kopi Susu',
            unit: 'gelas',
            selling_price: 17500,
            stock: 0,
            stock_tracked: false,
          }],
        };
      }
      if (sql.includes('INSERT INTO business_orders')) {
        return {
          rowCount: 1,
          rows: [{
            id: orderId,
            order_number: 'RES-20261204-ABC123',
            status: parameters[6],
            payment_status: 'unpaid',
            paymentTiming: parameters[7],
            total: 17500,
            created_at: '2026-12-04T04:30:00.000Z',
          }],
        };
      }
      if (sql.includes('SELECT id, business_type, status, stock_reserved, payment_status')) {
        return {
          rowCount: 1,
          rows: [{
            id: orderId,
            business_type: businessType,
            status: mutableOrderStatus,
            branchId: '22222222-2222-4222-8222-222222222222',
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
            status: mutableOrderStatus,
            business_type: businessType,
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
      if (sql.includes('INSERT INTO business_products')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            name: 'Kopi Susu',
            unit: 'gelas',
            sellingPrice: 18000,
            stock: 0,
            imageUrl: parameters[11],
          }],
        };
      }
      if (sql.includes('SET status = $1')) {
        mutableOrderStatus = parameters[0];
        return {
          rowCount: 1,
          rows: [{
            id: orderId,
            orderNumber: 'RES-20261204-ABC123',
            status: mutableOrderStatus,
            paymentStatus,
            total: 17500,
            details: { tableNumber: '05' },
            updatedAt: '2026-12-04T04:30:00.000Z',
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = {
    connect: vi.fn(async () => client),
    query: vi.fn(async (sql, parameters) => {
      if (sql.includes("'{menuDescription}'")) {
        return { rowCount: 1, rows: [{ id: parameters[1], description: parameters[0] }] };
      }
      if (sql.includes('SET details = jsonb_set')) {
        return {
          rowCount: 1,
          rows: [{
            id: parameters[2],
            isFavorite: parameters[0],
            isBestSeller: parameters[1],
          }],
        };
      }
      if (sql.includes('UPDATE business_products SET category = $1')) {
        return { rowCount: 1, rows: [{ id: parameters[1], category: parameters[0] }] };
      }
      if (sql.includes("o.business_type = 'restaurant'")) {
        return {
          rowCount: 1,
          rows: [{
            id: '77777777-7777-4777-8777-777777777777',
            orderNumber: 'RES-20261204-ABC123',
            status: 'awaiting_cashier',
            paymentStatus: 'unpaid',
            paymentTiming: 'Bayar di kasir',
            customerName: 'Ayu',
            customerPhone: '081234567890',
            total: 18000,
            details: { tableNumber: '05', orderChannel: 'Menu QR' },
            createdAt: '2026-12-04T04:30:00.000Z',
            items: [{ productId: '66666666-6666-4666-8666-666666666666', name: 'Kopi Susu', unit: 'gelas', quantity: 1, unitPrice: 18000, total: 18000 }],
          }],
        };
      }
      if (sql.includes('WITH paid AS')) {
        return {
          rowCount: 1,
          rows: [{
            ordersToday: 0,
            salesToday: 0,
            salesMonth: 0,
            unpaidOrders: 0,
            receivables: 0,
            activeOrders: 0,
            lowStockProducts: 0,
          }],
        };
      }
      return { rowCount: 0, rows: [] };
    }),
  };
  const passthrough = (_req, _res, next) => next();
  const authenticate = (req, _res, next) => {
    req.user = {
      id: '44444444-4444-4444-8444-444444444444',
      company_id: '11111111-1111-4111-8111-111111111111',
      branch_id: '22222222-2222-4222-8222-222222222222',
      role,
      permissions,
      business_type: businessType,
    };
    next();
  };
  const requireRole = (...roles) => (req, res, next) => (
    roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ message: 'Akses tidak diizinkan.' })
  );
  const requirePermission = (...permissions) => (req, res, next) => (
    permissions.some((permission) => req.user.permissions.includes(permission))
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
    requirePermission,
    requireRole,
    notifyCashiers,
    notifyWaiters,
  }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    client,
    orderId,
    pool,
  };
}

test('serves the business dashboard to users with dashboard permission across roles', async () => {
  const { baseUrl, pool } = await startApi({ role: 'DRIVER', permissions: ['dashboard'] });
  const response = await fetch(`${baseUrl}/api/operations/dashboard`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.businessType).toBe('laundry');
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining('WHERE o.company_id = $1 AND ($3::uuid IS NULL OR o.branch_id = $3)'),
    ['11111111-1111-4111-8111-111111111111', expect.any(Array), '22222222-2222-4222-8222-222222222222'],
  );
});

afterEach(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

test('serves persisted restaurant orders to the cashier within the active branch scope', async () => {
  const { baseUrl, pool } = await startApi({ role: 'KASIR', businessType: 'restaurant' });
  const response = await fetch(`${baseUrl}/api/operations/restaurant/orders`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.orders).toMatchObject([{
    orderNumber: 'RES-20261204-ABC123',
    customerName: 'Ayu',
    details: { tableNumber: '05' },
    items: [{ name: 'Kopi Susu', quantity: 1 }],
  }]);
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining("o.business_type = 'restaurant'"),
    ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
  );
});

test('creates restaurant staff orders for waiter verification before cashier handoff', async () => {
  const notifyWaiters = vi.fn();
  const { baseUrl, client } = await startApi({
    role: 'OWNER',
    businessType: 'restaurant',
    notifyWaiters,
  });
  const response = await fetch(`${baseUrl}/api/operations/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Ayu',
      items: [{ productId: '66666666-6666-4666-8666-666666666666', quantity: 1 }],
      paymentTiming: 'Bayar di kasir',
      details: {
        tableNumber: '05',
        orderChannel: 'Meja',
        paymentTiming: 'Bayar di kasir',
      },
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(201);
  expect(result.order.status).toBe('awaiting_waiter');
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO business_orders'),
    expect.arrayContaining(['awaiting_waiter']),
  );
  expect(notifyWaiters).toHaveBeenCalledWith({
    companyId: '11111111-1111-4111-8111-111111111111',
    branchId: '22222222-2222-4222-8222-222222222222',
    orderNumber: 'RES-20261204-ABC123',
    tableNumber: '05',
  });
});

test('requires waiter confirmation before cashier handoff and notifies the cashier after handoff', async () => {
  const notifyCashiers = vi.fn();
  const { baseUrl, orderId } = await startApi({
    role: 'WAITER',
    permissions: ['waiterAccess'],
    businessType: 'restaurant',
    orderStatus: 'awaiting_waiter',
    notifyCashiers,
  });
  const patchStatus = (status) => fetch(`${baseUrl}/api/operations/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });

  const skippedConfirmation = await patchStatus('awaiting_cashier');
  expect(skippedConfirmation.status).toBe(403);
  expect(notifyCashiers).not.toHaveBeenCalled();

  const confirmation = await patchStatus('waiter_confirmed');
  expect(confirmation.status).toBe(200);
  expect((await confirmation.json()).order.status).toBe('waiter_confirmed');
  expect(notifyCashiers).not.toHaveBeenCalled();

  const cashierHandoff = await patchStatus('awaiting_cashier');
  expect(cashierHandoff.status).toBe(200);
  expect(notifyCashiers).toHaveBeenCalledWith({
    companyId: '11111111-1111-4111-8111-111111111111',
    branchId: '22222222-2222-4222-8222-222222222222',
    orderNumber: 'RES-20261204-ABC123',
    tableNumber: '05',
  });
});

test('denies restaurant order access to a waiter without waiter permission', async () => {
  const { baseUrl, pool } = await startApi({
    role: 'WAITER',
    permissions: [],
    businessType: 'restaurant',
  });
  const response = await fetch(`${baseUrl}/api/operations/restaurant/orders`);

  expect(response.status).toBe(403);
  expect(pool.query).not.toHaveBeenCalled();
});

test('allows workspace owners to set a supported restaurant menu category', async () => {
  const { baseUrl, pool, orderId } = await startApi({ role: 'OWNER', businessType: 'restaurant' });
  const updateResponse = await fetch(`${baseUrl}/api/operations/products/${orderId}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'Minuman' }),
  });
  const updateResult = await updateResponse.json();

  expect(updateResponse.status).toBe(200);
  expect(updateResult.product).toEqual({ id: orderId, category: 'Minuman' });
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining('UPDATE business_products SET category = $1'),
    ['Minuman', orderId, '11111111-1111-4111-8111-111111111111'],
  );

  const invalidResponse = await fetch(`${baseUrl}/api/operations/products/${orderId}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'Peralatan' }),
  });
  expect(invalidResponse.status).toBe(400);
});

test('rejects other roles from changing restaurant menu categories', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'ADMIN', businessType: 'restaurant' });
  const forbiddenResponse = await fetch(`${baseUrl}/api/operations/products/${orderId}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'Minuman' }),
  });
  expect(forbiddenResponse.status).toBe(403);
  expect(pool.query).not.toHaveBeenCalled();
});

test('allows Super Admin to set a supported restaurant menu category', async () => {
  const { baseUrl, orderId } = await startApi({ role: 'SUPER ADMIN', businessType: 'restaurant' });
  const response = await fetch(`${baseUrl}/api/operations/products/${orderId}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'Cemilan' }),
  });

  expect(response.status).toBe(200);
  expect((await response.json()).product).toEqual({ id: orderId, category: 'Cemilan' });
});

test('allows owners to update restaurant menu highlight labels', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'OWNER', businessType: 'restaurant' });
  const response = await fetch(`${baseUrl}/api/operations/products/${orderId}/menu-badges`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isFavorite: true, isBestSeller: false }),
  });

  expect(response.status).toBe(200);
  expect((await response.json()).product).toEqual({
    id: orderId,
    isFavorite: true,
    isBestSeller: false,
  });
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining('SET details = jsonb_set'),
    [true, false, orderId, '11111111-1111-4111-8111-111111111111'],
  );
});

test('rejects invalid menu highlight labels and roles without product changes', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'ADMIN', businessType: 'restaurant' });
  const forbiddenResponse = await fetch(`${baseUrl}/api/operations/products/${orderId}/menu-badges`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isFavorite: true, isBestSeller: false }),
  });
  expect(forbiddenResponse.status).toBe(403);
  expect(pool.query).not.toHaveBeenCalled();
});

test('allows workspace owners to set and clear a restaurant menu description', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'OWNER', businessType: 'restaurant' });
  const response = await fetch(`${baseUrl}/api/operations/products/${orderId}/menu-description`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: '  Dimasak dengan bumbu khas.  ' }),
  });

  expect(response.status).toBe(200);
  expect((await response.json()).product).toEqual({ id: orderId, description: 'Dimasak dengan bumbu khas.' });
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining("'{menuDescription}'"),
    ['Dimasak dengan bumbu khas.', orderId, '11111111-1111-4111-8111-111111111111'],
  );

  const clearResponse = await fetch(`${baseUrl}/api/operations/products/${orderId}/menu-description`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: '' }),
  });
  expect(clearResponse.status).toBe(200);
});

test('rejects restaurant menu descriptions longer than 500 characters', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'OWNER', businessType: 'restaurant' });
  const response = await fetch(`${baseUrl}/api/operations/products/${orderId}/menu-description`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: 'A'.repeat(501) }),
  });

  expect(response.status).toBe(400);
  expect(pool.query).not.toHaveBeenCalled();
});

test('rejects unauthorized roles from changing restaurant menu descriptions', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'ADMIN', businessType: 'restaurant' });
  const response = await fetch(`${baseUrl}/api/operations/products/${orderId}/menu-description`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: 'Keterangan menu.' }),
  });

  expect(response.status).toBe(403);
  expect(pool.query).not.toHaveBeenCalled();
});

test('reports when the product is not in the workspace catalog', async () => {
  const { baseUrl, orderId, pool } = await startApi({ role: 'OWNER', businessType: 'restaurant' });
  pool.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
  const response = await fetch(`${baseUrl}/api/operations/products/${orderId}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'Makanan' }),
  });

  expect(response.status).toBe(404);
  expect((await response.json()).message).toBe('Produk tidak ditemukan.');
});

test('stores a workspace-owned product image URL and rejects images from another workspace', async () => {
  const { baseUrl, client } = await startApi({ role: 'ADMIN' });
  const response = await fetch(`${baseUrl}/api/operations/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Kopi Susu',
      unit: 'gelas',
      costPrice: 0,
      sellingPrice: 18000,
      description: 'Kopi susu dengan gula aren.',
      imageUrl: '/uploads/11111111-1111-4111-8111-111111111111/menu.jpg',
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(201);
  expect(result.product.imageUrl).toContain('/uploads/11111111-1111-4111-8111-111111111111/');
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('image_url, details'),
    expect.arrayContaining(['/uploads/11111111-1111-4111-8111-111111111111/menu.jpg']),
  );
  const insertCall = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO business_products'));
  expect(JSON.parse(insertCall[1][12])).toMatchObject({ menuDescription: 'Kopi susu dengan gula aren.' });

  const rejectedResponse = await fetch(`${baseUrl}/api/operations/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Produk Workspace Lain',
      unit: 'pcs',
      costPrice: 0,
      sellingPrice: 1000,
      imageUrl: '/uploads/99999999-9999-4999-8999-999999999999/other.jpg',
    }),
  });
  expect(rejectedResponse.status).toBe(400);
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
