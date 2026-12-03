import express from 'express';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { createDealerMotorRouter } from './dealer-motor.js';

const companyId = '11111111-1111-4111-8111-111111111111';
const branchId = '22222222-2222-4222-8222-222222222222';
const otherBranchId = '33333333-3333-4333-8333-333333333333';
const userId = '44444444-4444-4444-8444-444444444444';
const passedWaybillChecklist = {
  motorcycle: 'yes',
  ignitionKeys: 'yes',
  mirrors: 'yes',
  helmet: 'yes',
  plateHolder: 'yes',
  serviceBook: 'yes',
};
let server;
let spkTestDirectory;

async function startApi({
  permissions,
  role = 'OWNER',
  pool,
  fileTypeFromBuffer = async () => ({ mime: 'application/pdf' }),
}) {
  spkTestDirectory = await mkdtemp(join(tmpdir(), 'dealer-motor-spk-test-'));
  const app = express();
  app.use(express.json());
  const passthrough = (_req, _res, next) => next();
  const authenticate = (req, _res, next) => {
    req.user = {
      id: userId,
      company_id: companyId,
      branch_id: branchId,
      role,
      permissions,
    };
    next();
  };
  const requirePermission = (...required) => (req, res, next) => {
    if (!required.some((permission) => req.user.permissions.includes(permission))) {
      return res.status(403).json({ message: 'Akses tidak diizinkan.' });
    }
    next();
  };
  const requireRole = (...required) => (req, res, next) => {
    if (!required.includes(req.user.role)) return res.status(403).json({ message: 'Akses tidak diizinkan.' });
    next();
  };
  app.use('/api/dealer-motor', createDealerMotorRouter({
    pool,
    authenticate,
    requireTenant: passthrough,
    requireActiveTenant: passthrough,
    requirePermission,
    requireRole,
    upload: { single: () => passthrough },
    privateDeliveryDirectory: '',
    privateSpkDirectory: spkTestDirectory,
    fileTypeFromBuffer,
  }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

function createSpkSubmissionForm(stockField, stockId, salesUserId, deliveryOrderStatus = 'KIRIM') {
  const boundary = `----spk-test-${Math.random().toString(16).slice(2)}`;
  const parts = [];
  const appendField = (name, value) => {
    parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
  };
  const fields = {
    ...(stockField && stockId ? { [stockField]: stockId } : {}),
    customerName: 'Pelanggan A',
    customerNik: '1234567890123456',
    customerPhone: '081234567890',
    customerAddress: 'Bojonegoro',
    salesUserId,
    details: JSON.stringify({
      date: '2026-11-29',
      deliveryOrderStatus,
      marketing: 'Sales A',
      occupation: 'Wiraswasta',
      socialMedia: 'pelanggan-a',
      stnkName: 'Pelanggan A',
      motor: 'Honda Beat Deluxe',
      color: 'Hitam',
      modelYear: 2026,
      purchaseType: 'TUNAI',
      paymentMethod: 'Tunai',
      shippingMethod: 'Dikirim',
      ownershipCount: '1',
      otrPrice: 20000000,
      dpPricelist: 1000000,
      installment: 500000,
      tenor: 24,
      discount: 0,
      depositPaid: 5000000,
      bookingFee: 500000,
      email: 'pelanggan@example.com',
    }),
  };
  Object.entries(fields).forEach(([key, value]) => appendField(key, value));
  for (const field of ['ktp', 'kk', 'paymentProof']) {
    parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${field}.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\r\n`);
  }
  parts.push(`--${boundary}--\r\n`);
  return {
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.from(parts.join('')),
  };
}

afterEach(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
    server = undefined;
  }
  if (spkTestDirectory) {
    const directory = spkTestDirectory;
    spkTestDirectory = undefined;
    await rm(directory, { recursive: true, force: true });
  }
});

test('limits reports to the signed-in user branch', async () => {
  const query = vi.fn();
  const baseUrl = await startApi({ permissions: ['reportsView'], pool: { query } });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/sales-report?from=2026-11-01&to=2026-11-30&branchId=${otherBranchId}`,
  );

  expect(response.status).toBe(403);
  expect(query).not.toHaveBeenCalled();
});

test('saves a branch target with normalized sales identity', async () => {
  const insertQuery = vi.fn(async () => ({ rowCount: 1, rows: [{ id: 'target-id' }] }));
  const pool = {
    query: vi.fn(async (sql, params) => {
      if (sql.includes('SELECT id FROM business_branches')) return { rowCount: 1, rows: [{ id: branchId }] };
      return insertQuery(sql, params);
    }),
  };
  const baseUrl = await startApi({ permissions: ['targetManage'], pool });
  const response = await fetch(`${baseUrl}/api/dealer-motor/sales-targets`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      month: '2026-11',
      scopeType: 'branch_salesperson',
      branchId,
      salesName: '  Sari Putri  ',
      unitTarget: 8,
      revenueTarget: 180000000,
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.salesName).toBe('Sari Putri');
  expect(insertQuery.mock.calls[0][1][3]).toBe(`branch:${branchId}:sales:sari putri`);
});

test('returns report totals scoped to the signed-in branch', async () => {
  const pool = {
    query: vi.fn(async (sql, params) => {
      if (sql.includes('SELECT COUNT(*)::int AS "spkCount"')) {
        return { rows: [{ spkCount: 3, salesCount: 2, revenue: '40000000', deliveredCount: 1, rejectedCount: 0, pendingCount: 1 }] };
      }
      if (sql.includes('SELECT to_char(s.created_at')) return { rows: [] };
      if (sql.includes('SELECT s.branch_id AS')) return { rows: [] };
      if (sql.includes('SELECT COALESCE(sales_user.name, s.sales_name) AS "salesName"')) return { rows: [] };
      if (sql.includes('SELECT s.id, s.spk_number')) return { rows: [] };
      throw new Error('Unexpected sales-report query.');
    }),
  };
  const baseUrl = await startApi({ permissions: ['reportsView'], pool });
  const response = await fetch(`${baseUrl}/api/dealer-motor/sales-report?from=2026-11-01&to=2026-11-30`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.summary.salesCount).toBe(2);
  expect(result.branchId).toBe(branchId);
  expect(pool.query).toHaveBeenCalledTimes(5);
  expect(pool.query.mock.calls.every(([, params]) => params[3] === branchId)).toBe(true);
});

test('requires PDI access before querying unit data', async () => {
  const query = vi.fn();
  const baseUrl = await startApi({ permissions: ['spkViewOwn'], pool: { query } });
  const response = await fetch(`${baseUrl}/api/dealer-motor/units`);

  expect(response.status).toBe(403);
  expect(query).not.toHaveBeenCalled();
});

test('imports fully identified stock units atomically and preserves stock codes', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('INSERT INTO dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{
            id: `unit-${client.query.mock.calls.filter(([query]) => query.includes('INSERT INTO dealer_motor_units')).length}`,
            branchId,
            brand: 'Honda',
            model: 'Honda Beat',
            modelCode: 'H1B02',
            color: 'BLACK',
            colorCode: 'BK',
            stockNote: 'DEALER',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
            otrPrice: 19000000,
            stockOrigin: 'incoming',
            stockStatus: 'available',
            stockEntryDate: '2026-11-20',
          }],
        };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) {
        return { rowCount: 1, rows: [{ id: 'event-1', eventType: 'incoming', note: 'Motor masuk' }] };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = {
    query: vi.fn(async () => ({ rowCount: 1, rows: [{ id: branchId, name: 'Cabang Utama' }] })),
    connect: vi.fn(async () => client),
  };
  const baseUrl = await startApi({ permissions: ['unitManage'], pool });
  const response = await fetch(`${baseUrl}/api/dealer-motor/units/bulk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      units: [{
        branchId,
        brand: 'Honda',
        model: 'Honda Beat',
        modelCode: 'H1B02',
        specification: 'Matic',
        modelYear: 2026,
        color: 'BLACK',
        colorCode: 'BK',
        stockNote: 'DEALER',
        frameNumber: 'FRAME-1',
        engineNumber: 'ENGINE-1',
        otrPrice: 19000000,
        stockOrigin: 'incoming',
        stockEntryDate: '2026-11-20',
      }],
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(201);
  expect(result.units).toHaveLength(1);
  expect(result.movements).toHaveLength(1);
  const insertCall = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dealer_motor_units'));
  expect(insertCall[0]).toContain('model_code');
  expect(insertCall[1][5]).toBe('H1B02');
  expect(insertCall[1][9]).toBe('BK');
  expect(insertCall[1][10]).toBe('DEALER');
  expect(client.query).toHaveBeenCalledWith('COMMIT');
});

test('creates a stock unit without an OTR price', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('INSERT INTO dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{
            id: 'unit-no-otr',
            branchId,
            brand: 'Honda',
            model: 'Honda Beat',
            specification: 'Matic',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: 'FRAME-NO-OTR',
            engineNumber: 'ENGINE-NO-OTR',
            otrPrice: null,
            stockOrigin: 'incoming',
            stockStatus: 'available',
            stockEntryDate: '2026-11-30',
          }],
        };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) {
        return { rowCount: 1, rows: [{ id: 'event-no-otr', eventType: 'incoming' }] };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = {
    query: vi.fn(async () => ({ rowCount: 1, rows: [{ id: branchId, name: 'Dealer Utama' }] })),
    connect: vi.fn(async () => client),
  };
  const baseUrl = await startApi({ permissions: ['unitManage'], pool });
  const response = await fetch(`${baseUrl}/api/dealer-motor/units`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      branchId,
      brand: 'Honda',
      model: 'Honda Beat',
      specification: 'Matic',
      modelYear: 2026,
      color: 'Hitam',
      frameNumber: 'FRAME-NO-OTR',
      engineNumber: 'ENGINE-NO-OTR',
      otrPrice: null,
      stockOrigin: 'incoming',
      stockEntryDate: '2026-11-30',
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(201);
  expect(result.unit.otrPrice).toBeNull();
  const insertCall = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dealer_motor_units'));
  expect(insertCall[1][13]).toBeNull();
});

test('rejects duplicate stock identities in a bulk import before writing', async () => {
  const query = vi.fn();
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { query, connect: vi.fn() },
  });
  const unit = {
    branchId,
    brand: 'Honda',
    model: 'Honda Beat',
    specification: 'Matic',
    modelYear: 2026,
    color: 'BLACK',
    frameNumber: 'FRAME-1',
    engineNumber: 'ENGINE-1',
    otrPrice: 19000000,
    stockOrigin: 'incoming',
    stockEntryDate: '2026-11-20',
  };
  const response = await fetch(`${baseUrl}/api/dealer-motor/units/bulk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ units: [unit, { ...unit, frameNumber: 'FRAME-2' }] }),
  });
  const result = await response.json();

  expect(response.status).toBe(400);
  expect(result.message).toMatch(/duplikat/i);
  expect(query).not.toHaveBeenCalled();
});

test('starts a branch-scoped PDI and records the unit event', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id, branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: '55555555-5555-4555-8555-555555555555',
            branchId,
            stockStatus: 'reserved',
            pdiStatus: 'pending',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{ id: '55555555-5555-4555-8555-555555555555', branchId, stockStatus: 'reserved', pdiStatus: 'in_progress' }],
        };
      }
      if (sql.includes('FROM dealer_motor_spks')) return { rowCount: 0, rows: [] };
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['pdiManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/units/55555555-5555-4555-8555-555555555555/pdi`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.unit.pdiStatus).toBe('in_progress');
  expect(client.query.mock.calls.some(([sql, params]) => (
    sql.includes('INSERT INTO dealer_motor_unit_events') && params[3] === 'pdi_started'
  ))).toBe(true);
});

test('requires final frame and engine verification before completing PDI', async () => {
  const connect = vi.fn();
  const baseUrl = await startApi({
    permissions: ['pdiManage'],
    pool: { connect },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/units/55555555-5555-4555-8555-555555555555/pdi`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'complete' }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(400);
  expect(result.message).toMatch(/Verifikasi nomor rangka dan nomor mesin/i);
  expect(connect).not.toHaveBeenCalled();
});

test('makes an approved waybill available to drivers only after PDI is complete', async () => {
  const unitId = '55555555-5555-4555-8555-555555555555';
  const client = {
    query: vi.fn(async (sql, params) => {
      if (sql.includes('SELECT id, branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            stockStatus: 'approved_for_delivery',
            pdiStatus: 'in_progress',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
          }],
        };
      }
      if (sql.includes('SELECT status, waybill_status AS "waybillStatus"')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            status: 'DISETUJUI',
            waybillStatus: 'APPROVED',
            waybillNumber: 'SJ-WAM-20261123-0001',
            details: { waybillDetails: {} },
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            stockStatus: 'approved_for_delivery',
            pdiStatus: 'completed',
            frameNumber: 'FRAME-FINAL',
            engineNumber: 'ENGINE-FINAL',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            waybillDetails: {
              ...JSON.parse(params[2]),
            },
            deliveryStatus: params[3] ? 'ready' : null,
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['pdiManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/units/${unitId}/pdi`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'complete',
      note: 'Unit lolos pemeriksaan',
      frameNumber: ' frame-final ',
      engineNumber: ' engine-final ',
      checklist: passedWaybillChecklist,
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.unit.frameNumber).toBe('FRAME-FINAL');
  expect(result.unit.engineNumber).toBe('ENGINE-FINAL');
  expect(result.unit.pdiChecklistComplete).toBe(true);
  expect(result.deliveryStatus).toBe('ready');
  const pdiUpdate = client.query.mock.calls.find(([sql]) => sql.includes('UPDATE dealer_motor_units'));
  expect(pdiUpdate[0]).toContain('frame_number = CASE WHEN $4::boolean THEN $5');
  expect(pdiUpdate[1]).toEqual([
    'completed',
    unitId,
    companyId,
    true,
    'FRAME-FINAL',
    'ENGINE-FINAL',
  ]);
  const readyUpdate = client.query.mock.calls.find(([sql]) => (
    sql.includes('UPDATE dealer_motor_spks') && sql.includes('SET delivery_status = CASE')
  ));
  expect(readyUpdate[1][0]).toBe('66666666-6666-4666-8666-666666666666');
  expect(readyUpdate[1][1]).toBe(companyId);
  expect(JSON.parse(readyUpdate[1][2])).toEqual(expect.objectContaining({
    pdiChecklistComplete: true,
    frameNumber: 'FRAME-FINAL',
    engineNumber: 'ENGINE-FINAL',
  }));
  expect(readyUpdate[1][3]).toBe(true);
  expect(readyUpdate[0]).toContain("waybill_status = 'APPROVED'");
  expect(readyUpdate[0]).toContain("'{waybillDetails}'");
});

test('saves a failed waybill checklist without releasing the unit to drivers', async () => {
  const unitId = '55555555-5555-4555-8555-555555555555';
  const checklist = { ...passedWaybillChecklist, mirrors: 'no' };
  const client = {
    query: vi.fn(async (sql, params) => {
      if (sql.includes('SELECT id, branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            stockStatus: 'approved_for_delivery',
            pdiStatus: 'in_progress',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
          }],
        };
      }
      if (sql.includes('SELECT status, waybill_status AS "waybillStatus"')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            status: 'DISETUJUI',
            waybillStatus: 'APPROVED',
            waybillNumber: 'SJ-WAM-20261123-0001',
            details: { waybillDetails: {} },
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{ id: unitId, branchId, stockStatus: 'approved_for_delivery', pdiStatus: 'in_progress' }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            waybillDetails: JSON.parse(params[2]),
            deliveryStatus: params[3] ? 'ready' : null,
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['pdiManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/units/${unitId}/pdi`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'save_checklist', checklist }),
  });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.unit.pdiChecklistComplete).toBe(false);
  expect(result.deliveryStatus).toBeNull();
  const waybillUpdate = client.query.mock.calls.find(([sql]) => sql.includes('UPDATE dealer_motor_spks'));
  expect(waybillUpdate[1][3]).toBe(false);
  expect(JSON.parse(waybillUpdate[1][2]).pdiChecklist).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'mirrors', result: 'no' }),
  ]));
});

test('blocks PDI completion while any approved-waybill checklist item is not Yes', async () => {
  const unitId = '55555555-5555-4555-8555-555555555555';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id, branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            stockStatus: 'approved_for_delivery',
            pdiStatus: 'in_progress',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
          }],
        };
      }
      if (sql.includes('SELECT status, waybill_status AS "waybillStatus"')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            status: 'DISETUJUI',
            waybillStatus: 'APPROVED',
            waybillNumber: 'SJ-WAM-20261123-0001',
            details: { waybillDetails: {} },
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['pdiManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/units/${unitId}/pdi`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'complete',
      frameNumber: 'FRAME-1',
      engineNumber: 'ENGINE-1',
      checklist: { ...passedWaybillChecklist, mirrors: 'no' },
    }),
  });
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/Semua kelengkapan harus ditandai Ya/i);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('UPDATE dealer_motor_units'))).toBe(false);
});

test('does not allow scheduling an approved waybill before PDI is complete', async () => {
  const client = {
    query: vi.fn(async () => ({ rowCount: 0, rows: [] })),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['deliveryScheduleManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/delivery-schedule`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduledAt: new Date(Date.now() + 3600000).toISOString() }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/Jadwal hanya dapat diubah/i);
  const scheduleCheck = client.query.mock.calls.find(([sql]) => sql.includes('SELECT delivery_scheduled_at'));
  expect(scheduleCheck[0]).toContain("pdi_status = 'completed'");
});

test('reassigns an SPK to the available unit with matching frame and engine numbers', async () => {
  const sourceUnitId = '55555555-5555-4555-8555-555555555555';
  const matchingUnitId = '66666666-6666-4666-8666-666666666666';
  const spkId = '77777777-7777-4777-8777-777777777777';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id, unit_id AS "unitId", status')) {
        return { rowCount: 1, rows: [{ id: spkId, unitId: sourceUnitId, status: 'DISETUJUI' }] };
      }
      if (sql.includes('SELECT u.id, u.branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: sourceUnitId,
            branchId,
            branchName: 'Cabang Utama',
            brand: 'Honda',
            model: 'Beat',
            modelCode: 'H1B02',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: null,
            engineNumber: null,
            stockStatus: 'reserved',
            inspectionStatus: 'pending',
          }],
        };
      }
      if (sql.includes('AND id <> $2')) {
        return {
          rowCount: 1,
          rows: [{
            id: matchingUnitId,
            branchId,
            brand: 'Honda',
            model: 'Beat',
            modelCode: 'H1B02',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
            stockStatus: 'available',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return { rowCount: 1, rows: [{ id: spkId, unitId: matchingUnitId }] };
      }
      if (sql.includes("SET stock_status = 'available'")) {
        return {
          rowCount: 1,
          rows: [{ id: sourceUnitId, branchId, stockStatus: 'available', frameNumber: null, engineNumber: null }],
        };
      }
      if (sql.includes("SET stock_status = $1, inspection_status = 'inspected'")) {
        return {
          rowCount: 1,
          rows: [{
            id: matchingUnitId,
            branchId,
            brand: 'Honda',
            model: 'Beat',
            modelCode: 'H1B02',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
            stockStatus: 'reserved',
            inspectionStatus: 'inspected',
          }],
        };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) {
        return {
          rowCount: 1,
          rows: [{ id: `event-${client.query.mock.calls.length}`, eventType: 'reserved_for_spk' }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['pdiManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/units/${sourceUnitId}/inspection`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frameNumber: 'FRAME-1', engineNumber: 'ENGINE-1' }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.reassigned).toBe(true);
  expect(result.unit.id).toBe(matchingUnitId);
  expect(result.unit.stockStatus).toBe('reserved');
  expect(result.releasedUnit.id).toBe(sourceUnitId);
  expect(result.releasedUnit.stockStatus).toBe('available');
  expect(result.spk.unitId).toBe(matchingUnitId);
});

test('creates an SPK for an available unit while PDI is still pending', async () => {
  const unitId = '55555555-5555-4555-8555-555555555555';
  const salesUserId = '88888888-8888-4888-8888-888888888888';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT u.id, u.branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            branchName: 'Cabang Utama',
            stockStatus: 'available',
            pdiStatus: 'pending',
            brand: 'Honda',
            model: 'Beat',
            specification: 'Deluxe',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: 'MH1TEST12345678901',
            engineNumber: 'ENGTEST123456',
            otrPrice: 20000000,
          }],
        };
      }
      if (sql.includes('role = ANY($3::text[])') || sql.includes('role = ANY($4::text[])')) {
        return { rowCount: 1, rows: [{ id: salesUserId, name: 'Sales A', branchId }] };
      }
      if (sql.includes('MAX(substring(spk_number')) {
        return { rows: [{ nextNumber: 1 }] };
      }
      if (sql.includes('INSERT INTO dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '99999999-9999-4999-8999-999999999999',
            spkNumber: 'SPK-WAM-20261129-0001',
            customerName: 'Pelanggan A',
            customerPhone: '081234567890',
            customerAddress: 'Bojonegoro',
            salesUserId,
            salesName: 'Sales A',
            amount: 20000000,
            status: 'SUBMITTED',
            createdDate: '29 Nov 2026',
            unitId,
            branchId,
            details: {},
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ stockStatus: 'reserved' }] };
      }
      return { rowCount: 1, rows: [{ id: 'event-id', eventType: 'reserved_for_spk' }] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['spkCreate'],
    pool: { connect: vi.fn(async () => client) },
  });
  const submission = createSpkSubmissionForm('unitId', unitId, salesUserId);
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks`, {
    method: 'POST',
    headers: submission.headers,
    body: submission.body,
  });
  const responseBody = await response.text();
  expect(response.status, responseBody).toBe(201);
  const result = JSON.parse(responseBody);

  expect(result.spk.status).toBe('SUBMITTED');
  const insertCall = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dealer_motor_spks'));
  expect(insertCall).toBeDefined();
  expect(insertCall[1][3]).toBe('SPK-WAM-20261129-0001');
  expect(submission.body.toString()).not.toContain('spkNumber');
});

test('creates an indent SPK without reserving an unavailable unit', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('FROM business_branches')) {
        return { rowCount: 1, rows: [{ id: branchId, name: 'Dealer Utama' }] };
      }
      if (sql.includes('MAX(substring(spk_number')) return { rows: [{ nextNumber: 1 }] };
      if (sql.includes('INSERT INTO dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '99999999-9999-4999-8999-999999999999',
            spkNumber: 'SPK-WAM-20261129-0001',
            customerName: 'Pelanggan A',
            customerPhone: '081234567890',
            customerAddress: 'Bojonegoro',
            salesUserId: null,
            salesName: 'Sales A',
            amount: 20000000,
            status: 'SUBMITTED',
            createdDate: '29 Nov 2026',
            unitId: null,
            branchId,
            details: { deliveryOrderStatus: 'INDENT', motor: 'Honda Beat Deluxe', modelYear: 2026 },
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['spkCreate'],
    pool: { connect: vi.fn(async () => client) },
  });
  const submission = createSpkSubmissionForm(null, null, '', 'INDENT');
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks`, {
    method: 'POST',
    headers: submission.headers,
    body: submission.body,
  });
  const responseBody = await response.text();

  expect(response.status, responseBody).toBe(201);
  const result = JSON.parse(responseBody);
  expect(result.spk.unitId).toBeNull();
  expect(result.spk.details.deliveryOrderStatus).toBe('INDENT');
  expect(client.query.mock.calls.some(([sql]) => sql.includes('FROM dealer_motor_units'))).toBe(false);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('UPDATE dealer_motor_units'))).toBe(false);
});

test('creates an SPK from pending intake stock before identity inspection', async () => {
  const unitId = '55555555-5555-4555-8555-555555555555';
  const intakeId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const salesUserId = '88888888-8888-4888-8888-888888888888';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT i.id, i.branch_id AS "branchId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: intakeId,
            branchId,
            branchName: 'Cabang Utama',
            brand: 'Honda',
            model: 'Beat',
            modelCode: 'H1B02N4154A/T',
            specification: 'Deluxe',
            modelYear: 2026,
            color: 'Hitam',
            colorCode: 'BK',
            stockNote: 'DEALER',
            otrPrice: 20000000,
            stockOrigin: 'incoming',
            stockEntryDate: '2026-11-29',
            vehicleCategory: 'motor',
            quantityRemaining: 2,
          }],
        };
      }
      if (sql.includes('INSERT INTO dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            brand: 'Honda',
            model: 'Beat',
            specification: 'Deluxe',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: null,
            engineNumber: null,
            otrPrice: 20000000,
            stockOrigin: 'incoming',
            stockStatus: 'available',
            inspectionStatus: 'pending',
            stockIntakeId: intakeId,
            stockEntryDate: '2026-11-29',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_stock_intakes')) {
        return { rowCount: 1, rows: [{ quantityReceived: 2, quantityRemaining: 1, status: 'pending' }] };
      }
      if (sql.includes('role = ANY($3::text[])') || sql.includes('role = ANY($4::text[])')) {
        return { rowCount: 1, rows: [{ id: salesUserId, name: 'Sales A', branchId }] };
      }
      if (sql.includes('MAX(substring(spk_number')) return { rows: [{ nextNumber: 1 }] };
      if (sql.includes('INSERT INTO dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '99999999-9999-4999-8999-999999999999',
            spkNumber: 'SPK-WAM-20261129-0001',
            customerName: 'Pelanggan A',
            customerPhone: '081234567890',
            customerAddress: 'Bojonegoro',
            salesUserId,
            salesName: 'Sales A',
            amount: 20000000,
            status: 'SUBMITTED',
            createdDate: '29 Nov 2026',
            unitId,
            branchId,
            details: {},
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ stockStatus: 'reserved' }] };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) {
        return { rowCount: 1, rows: [{ id: 'event-id', eventType: 'reserved_for_spk' }] };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['spkCreate'],
    pool: { connect: vi.fn(async () => client) },
  });
  const submission = createSpkSubmissionForm('stockIntakeId', intakeId, salesUserId);
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks`, {
    method: 'POST',
    headers: submission.headers,
    body: submission.body,
  });
  const responseBody = await response.text();
  expect(response.status, responseBody).toBe(201);
  const result = JSON.parse(responseBody);

  expect(result.spk.unitId).toBe(unitId);
  expect(result.unit.frameNumber).toBeNull();
  expect(result.unit.stockStatus).toBe('reserved');
  expect(result.intake.quantityRemaining).toBe(1);
  const unitInsert = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dealer_motor_units'));
  expect(unitInsert[0]).toContain('model_code');
  expect(unitInsert[1][5]).toBe('H1B02N4154A/T');
  expect(unitInsert[1][9]).toBe('BK');
  expect(unitInsert[1][10]).toBe('DEALER');
});

test('creates a waybill that waits for ADH approval before delivery is ready', async () => {
  const waybillDetails = {
    recipientName: 'Pelanggan A',
    recipientPhone: '081234567890',
    recipientAddress: 'Jalan Merdeka 10',
    deliveryDate: '2026-11-23',
    vehicleName: 'Honda Beat Deluxe',
    modelYear: '2026',
    color: 'Hitam',
    frameNumber: 'FRAME-ADMIN',
    engineNumber: 'ENGINE-ADMIN',
    notes: '',
  };
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT s.id, s.spk_number AS "spkNumber"')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            waybillNumber: null,
            waybillStatus: null,
            unitId: '55555555-5555-4555-8555-555555555555',
            pdiStatus: 'pending',
            frameNumber: null,
            engineNumber: null,
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ id: '55555555-5555-4555-8555-555555555555' }] };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            deliveryStatus: null,
            waybillNumber: 'SJ-WAM-20261123-0001',
            waybillIssuedAt: '2026-11-23T12:00:00.000Z',
            waybillStatus: 'PENDING_APPROVAL',
            waybillDetails,
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['waybillManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/waybill`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ waybillDetails }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.waybillNumber).toBe('SJ-WAM-20261123-0001');
  expect(result.spk.waybillStatus).toBe('PENDING_APPROVAL');
  expect(result.spk.deliveryStatus).toBeNull();
  expect(result.spk.pdiStatus).toBe('pending');
  expect(result.spk.waybillDetails).toEqual(waybillDetails);
  const identityUpdate = client.query.mock.calls.find(([sql]) => sql.includes('UPDATE dealer_motor_units'));
  expect(identityUpdate[1]).toEqual([
    'FRAME-ADMIN',
    'ENGINE-ADMIN',
    '55555555-5555-4555-8555-555555555555',
    companyId,
  ]);
  const update = client.query.mock.calls.find(([sql]) => sql.includes('UPDATE dealer_motor_spks'));
  expect(update[0]).toContain("'{waybillDetails}'");
  expect(JSON.parse(update[1][3])).toEqual(waybillDetails);
});

test('reassigns a waybill SPK to a matching available stock unit and updates its vehicle details', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const currentUnitId = '55555555-5555-4555-8555-555555555555';
  const replacementUnitId = '77777777-7777-4777-8777-777777777777';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT s.id, s.spk_number AS "spkNumber", s.status, s.unit_id')) {
        return {
          rowCount: 1,
          rows: [{
            id: spkId,
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            unitId: currentUnitId,
            branchId,
            details: {
              deliveryOrderStatus: 'KIRIM',
              motor: 'Honda PCX160 4-Langkah 4-Valve eSP+',
              color: 'Hitam',
              modelYear: 2026,
              waybillDetails: { recipientName: 'Pelanggan A' },
            },
            waybillStatus: 'PENDING_APPROVAL',
            deliveryStatus: null,
            driverId: null,
            brand: 'Honda',
            model: 'PCX160',
            specification: '4-Langkah 4-Valve eSP+',
            modelYear: 2026,
            color: 'Hitam',
            stockStatus: 'approved_for_delivery',
          }],
        };
      }
      if (sql.includes('FROM dealer_motor_units u') && sql.includes("u.stock_status = 'available'")) {
        return {
          rowCount: 1,
          rows: [{
            id: replacementUnitId,
            branchId,
            branchName: 'Dealer Utama',
            brand: 'Honda',
            model: 'PCX160',
            modelCode: 'PCX160',
            specification: '4-Langkah 4-Valve eSP+',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: 'FRAME-NEW',
            engineNumber: 'ENGINE-NEW',
            stockStatus: 'available',
            pdiStatus: 'pending',
          }],
        };
      }
      if (sql.includes("SET stock_status = 'approved_for_delivery'")) {
        return { rowCount: 1, rows: [{ id: replacementUnitId, stockStatus: 'approved_for_delivery' }] };
      }
      if (sql.includes('SET unit_id = $1')) {
        return { rowCount: 1, rows: [{ id: spkId, unitId: replacementUnitId }] };
      }
      if (sql.includes("SET stock_status = 'available'")) {
        return { rowCount: 1, rows: [{ id: currentUnitId, stockStatus: 'available' }] };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) {
        return {
          rowCount: 1,
          rows: [{ id: `event-${client.query.mock.calls.length}`, eventType: 'approved_for_delivery' }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage', 'waybillManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/${spkId}/waybill/assign-stock`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId: replacementUnitId }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.unitId).toBe(replacementUnitId);
  expect(result.spk.waybillDetails.frameNumber).toBe('FRAME-NEW');
  expect(result.spk.waybillDetails.engineNumber).toBe('ENGINE-NEW');
  expect(result.unit.stockStatus).toBe('approved_for_delivery');
  expect(result.releasedUnit).toEqual(expect.objectContaining({
    id: currentUnitId,
    stockStatus: 'available',
  }));
  expect(result.movements).toHaveLength(2);
  const updateWaybillSpk = client.query.mock.calls.find(([sql]) => (
    sql.includes('SET unit_id = $1')
  ));
  expect(updateWaybillSpk[0]).toContain("jsonb_set");
  expect(updateWaybillSpk[0]).toContain("WHEN COALESCE(details, '{}'::jsonb) ? 'waybillDetails'");
  expect(updateWaybillSpk[0]).toContain("ELSE $2::jsonb");
});

test('locks stock reassignment once ADH has approved the waybill', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT s.id, s.spk_number AS "spkNumber", s.status, s.unit_id')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            unitId: '55555555-5555-4555-8555-555555555555',
            branchId,
            details: {},
            waybillStatus: 'APPROVED',
            deliveryStatus: 'ready',
            driverId: null,
            stockStatus: 'approved_for_delivery',
          }],
        };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage', 'waybillManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/waybill/assign-stock`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId: '77777777-7777-4777-8777-777777777777' }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/sebelum Surat Jalan disetujui/i);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('FROM dealer_motor_units u'))).toBe(false);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('SET unit_id = $1'))).toBe(false);
});

test.each([
  ['pending', 'true', null],
  ['completed', 'false', null],
  ['completed', 'true', 'ready'],
])('ADH approval sets delivery status for PDI status %s and checklist %s', async (
  pdiStatus,
  pdiChecklistComplete,
  expectedDeliveryStatus,
) => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id, spk_number AS "spkNumber", status, waybill_number')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            waybillNumber: 'SJ-WAM-20261123-0001',
            waybillStatus: 'PENDING_APPROVAL',
            pdiStatus,
            pdiChecklistComplete,
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            waybillNumber: 'SJ-WAM-20261123-0001',
            waybillStatus: 'APPROVED',
            deliveryStatus: expectedDeliveryStatus,
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    role: 'ADH',
    permissions: ['waybillApprove'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/waybill/review`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve' }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.waybillStatus).toBe('APPROVED');
  expect(result.spk.deliveryStatus).toBe(expectedDeliveryStatus);
  const approvalUpdate = client.query.mock.calls.find(([sql]) => sql.includes('UPDATE dealer_motor_spks'));
  expect(approvalUpdate[0]).toContain('delivery_status = $5');
  expect(approvalUpdate[1]).toEqual([
    'APPROVED',
    userId,
    null,
    null,
    expectedDeliveryStatus,
    '66666666-6666-4666-8666-666666666666',
    companyId,
  ]);
});

test('allows admins to correct waybill details only while ADH approval is pending', async () => {
  const waybillDetails = {
    recipientName: 'Pelanggan Baru',
    recipientPhone: '081234567890',
    recipientAddress: 'Alamat baru',
    deliveryDate: '2026-11-24',
    vehicleName: 'Honda Scoopy',
    modelYear: '2026',
    color: 'Merah',
    frameNumber: 'FRAME-1',
    engineNumber: 'ENGINE-1',
    notes: 'Hubungi sebelum tiba',
  };
  const client = {
    query: vi.fn(async (sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rowCount: 0, rows: [] };
      if (sql.includes('SELECT s.status, s.waybill_status AS "waybillStatus"')) {
        return {
          rowCount: 1,
          rows: [{
            status: 'DISETUJUI',
            waybillStatus: 'PENDING_APPROVAL',
            unitId: '55555555-5555-4555-8555-555555555555',
            pdiStatus: 'pending',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ id: '55555555-5555-4555-8555-555555555555' }] };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            spkNumber: 'SPK-WAM-20261123-0001',
            status: 'DISETUJUI',
            deliveryStatus: null,
            waybillNumber: 'SJ-WAM-20261123-0001',
            waybillIssuedAt: '2026-11-23T12:00:00.000Z',
            waybillStatus: 'PENDING_APPROVAL',
            waybillDetails,
          }],
        };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['waybillManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/waybill`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ waybillDetails }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.waybillDetails).toEqual(waybillDetails);
  expect(client.query.mock.calls.some(([sql]) => sql.includes("'{waybillDetails}'"))).toBe(true);
});

test('limits the waybill management list to the current branch unless stock access is granted', async () => {
  const pool = {
    query: vi.fn(async () => ({ rowCount: 0, rows: [] })),
  };
  const baseUrl = await startApi({ permissions: ['waybillManage'], pool });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks?scope=waybillManage`);

  expect(response.status).toBe(200);
  expect(pool.query.mock.calls[0][0]).toContain('($2::boolean OR s.branch_id = $3)');
  expect(pool.query.mock.calls[0][1]).toEqual([companyId, false, branchId]);
});

test.each([
  ['ADH', ['waybillApprove'], true, ''],
  ['ADMIN', ['waybillManage'], false, '081234567890'],
])('lists the waybill collection for %s with branch and personal-data scoping', async (
  role,
  permissions,
  canViewAllBranches,
  expectedCustomerPhone,
) => {
  const pool = {
    query: vi.fn(async () => ({
      rowCount: 1,
      rows: [{
        id: '66666666-6666-4666-8666-666666666666',
        spkNumber: 'SPK-WAM-20261123-0001',
        customerName: 'Pelanggan Dealer',
        customerNik: '1234567890123456',
        customerPhone: '081234567890',
        customerAddress: 'Alamat Dealer',
        salesName: 'Sales Dealer',
        amount: 25000000,
        status: 'DISETUJUI',
        createdDate: '23 Nov 2026',
        branchId,
        branchName: 'Cabang Utama',
        details: {
          waybillDetails: {
            recipientName: 'Pelanggan Dealer',
            recipientPhone: '081234567890',
            recipientAddress: 'Alamat Dealer',
          },
        },
        waybillNumber: 'SJ-WAM-20261123-0001',
        waybillStatus: 'APPROVED',
        deliveryScheduleHistory: [],
      }],
    })),
  };
  const baseUrl = await startApi({ role, permissions, pool });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks?scope=waybillCollection`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(pool.query.mock.calls[0][0]).toContain('s.waybill_number IS NOT NULL');
  expect(pool.query.mock.calls[0][1]).toEqual([companyId, canViewAllBranches, branchId]);
  expect(result.spks).toHaveLength(1);
  expect(result.spks[0].waybillDetails.recipientAddress).toBe('Alamat Dealer');
  expect(result.spks[0].customerPhone).toBe(expectedCustomerPhone);
  expect(result.spks[0].customerNik).toBe('');
});

test('does not allow a driver to claim a waybill before PDI is complete', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('FROM dealer_motor_spks s') && sql.includes('FOR UPDATE OF s, u')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            unitId: '55555555-5555-4555-8555-555555555555',
            pdiStatus: 'pending',
          }],
        };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['deliveryManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/claim-delivery`,
    { method: 'PATCH' },
  );
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/PDI sebelum driver/i);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('SET delivery_status ='))).toBe(false);
});

test('does not allow a driver to claim a waybill until its PDI checklist passes', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('FOR UPDATE OF s, u')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            unitId: '55555555-5555-4555-8555-555555555555',
            pdiStatus: 'completed',
            pdiChecklistComplete: 'false',
          }],
        };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['deliveryManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/claim-delivery`,
    { method: 'PATCH' },
  );
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/checklist PDI dengan hasil Ya/i);
  expect(client.query.mock.calls.some(([sql]) => sql.includes("SET delivery_status = 'in_delivery'"))).toBe(false);
});

test('allows a driver to claim a waybill after PDI is complete', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('FOR UPDATE OF s, u')) {
        return {
          rowCount: 1,
          rows: [{
            id: '66666666-6666-4666-8666-666666666666',
            unitId: '55555555-5555-4555-8555-555555555555',
            pdiStatus: 'completed',
            pdiChecklistComplete: 'true',
          }],
        };
      }
      if (sql.includes('SELECT id FROM dealer_motor_spks')) return { rowCount: 0, rows: [] };
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ id: '55555555-5555-4555-8555-555555555555' }] };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) return { rowCount: 1, rows: [{ id: 'event-1' }] };
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['deliveryManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/claim-delivery`,
    { method: 'PATCH' },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.delivery.deliveryStatus).toBe('in_delivery');
  expect(client.query.mock.calls.some(([sql]) => sql.includes("SET stock_status = 'in_delivery'"))).toBe(true);
});

test('rejects a submitted SPK when the request has no body', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const unitId = '55555555-5555-4555-8555-555555555555';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT default_spk_verifier_id')) {
        return { rowCount: 1, rows: [{ defaultSpkVerifierId: userId }] };
      }
      if (sql.includes('SELECT id, unit_id AS "unitId", status')) {
        return { rowCount: 1, rows: [{ id: spkId, unitId, status: 'SUBMITTED' }] };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return { rowCount: 1, rows: [{ id: spkId, spkNumber: 'SPK-WAM-20261129-0001', status: 'DITOLAK' }] };
      }
      if (sql.includes('SELECT id, stock_status AS "stockStatus"')) {
        return { rowCount: 1, rows: [{ id: unitId, stockStatus: 'reserved' }] };
      }
      if (sql.includes('SELECT 1 FROM dealer_motor_spks')) return { rowCount: 0, rows: [] };
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ stockStatus: 'available', statusUpdatedAt: '2026-11-29T10:00:00.000Z' }] };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['spkVerify'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks/${spkId}/reject`, { method: 'PATCH' });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.status).toBe('DITOLAK');
  expect(result.spk.unitStatus.stockStatus).toBe('available');
  expect(client.query.mock.calls.some(([sql]) => sql.includes("'reservation_released'"))).toBe(true);
});

test('rejects an indent without a unit without querying stock', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT default_spk_verifier_id')) {
        return { rowCount: 1, rows: [{ defaultSpkVerifierId: userId }] };
      }
      if (sql.includes('SELECT id, unit_id AS "unitId", status')) {
        return { rowCount: 1, rows: [{ id: spkId, unitId: null, status: 'SUBMITTED' }] };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return { rowCount: 1, rows: [{ id: spkId, spkNumber: 'SPK-WAM-20261129-0002', status: 'DITOLAK' }] };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['spkVerify'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks/${spkId}/reject`, { method: 'PATCH' });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.status).toBe('DITOLAK');
  expect(result.spk.unitStatus).toBeNull();
  expect(client.query.mock.calls.some(([sql]) => sql.includes('FROM dealer_motor_units'))).toBe(false);
});

test('approves an indent without a unit and marks it as waiting for stock', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT id, spk_number AS "spkNumber", unit_id')) {
        return {
          rowCount: 1,
          rows: [{ id: spkId, spkNumber: 'SPK-WAM-20261129-0003', unit_id: null }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{ waybillNumber: null, waybillIssuedAt: null, deliveryStatus: null }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['spkApprove'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks/${spkId}/approve`, { method: 'PATCH' });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.status).toBe('DISETUJUI');
  expect(result.spk.waitingForStock).toBe(true);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('FROM dealer_motor_units'))).toBe(false);
});

test('assigns a matching available unit to an indent and reserves it', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const unitId = '55555555-5555-4555-8555-555555555555';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT s.id, s.spk_number AS "spkNumber"')) {
        return {
          rowCount: 1,
          rows: [{
            id: spkId,
            spkNumber: 'SPK-WAM-20261129-0004',
            customerName: 'Pelanggan A',
            customerNik: '1234567890123456',
            customerPhone: '081234567890',
            customerAddress: 'Bojonegoro',
            salesName: 'Sales A',
            salesUserId: null,
            amount: 20000000,
            status: 'SUBMITTED',
            createdDate: '29 Nov 2026',
            unitId: null,
            branchId,
            branchName: 'Dealer Utama',
            details: {
              deliveryOrderStatus: 'INDENT',
              motor: 'Honda Beat Deluxe',
              color: 'Hitam',
              modelYear: 2026,
              otrPrice: 20000000,
            },
            deliveryStatus: null,
          }],
        };
      }
      if (sql.includes('FROM dealer_motor_units u')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            branchName: 'Dealer Utama',
            brand: 'Honda',
            model: 'Beat',
            specification: 'Deluxe',
            modelYear: 2026,
            color: 'Hitam',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
            otrPrice: 20000000,
            stockStatus: 'available',
            pdiStatus: 'pending',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return { rowCount: 1, rows: [{ stockStatus: 'reserved', statusUpdatedAt: '2026-11-29T10:00:00.000Z' }] };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return { rowCount: 1, rows: [{ unitId }] };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) {
        return {
          rowCount: 1,
          rows: [{ id: 'event-1', eventType: 'reserved_for_spk', note: 'Unit stok ditetapkan pada SPK inden' }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks/${spkId}/assign-stock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unitId }),
  });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.unitId).toBe(unitId);
  expect(result.unit.stockStatus).toBe('reserved');
  expect(client.query.mock.calls.find(([sql]) => sql.includes('UPDATE dealer_motor_units'))[1][0]).toBe('reserved');
});

test('does not assign a stock unit with a different color to an indent', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const unitId = '55555555-5555-4555-8555-555555555555';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT s.id, s.spk_number AS "spkNumber"')) {
        return {
          rowCount: 1,
          rows: [{
            id: spkId,
            status: 'SUBMITTED',
            unitId: null,
            branchId,
            branchName: 'Dealer Utama',
            details: { deliveryOrderStatus: 'INDENT', motor: 'Honda Beat Deluxe', color: 'Hitam', modelYear: 2026 },
          }],
        };
      }
      if (sql.includes('FROM dealer_motor_units u')) {
        return {
          rowCount: 1,
          rows: [{
            id: unitId,
            branchId,
            model: 'Beat',
            specification: 'Deluxe',
            modelYear: 2026,
            color: 'Merah',
            stockStatus: 'available',
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks/${spkId}/assign-stock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unitId }),
  });
  const result = await response.json();

  expect(response.status).toBe(409);
  expect(result.message).toMatch(/warna unit tidak sesuai/i);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('UPDATE dealer_motor_units'))).toBe(false);
});

test('allows an authorized admin to set an indent purchase-order date', async () => {
  const spkId = '66666666-6666-4666-8666-666666666666';
  const poDate = '2026-11-30';
  const client = {
    query: vi.fn(async (sql, params) => {
      if (sql.includes('SELECT branch_id AS "branchId", details')) {
        return {
          rowCount: 1,
          rows: [{ branchId, details: { deliveryOrderStatus: 'INDENT', poDate: null } }],
        };
      }
      if (sql.includes("RETURNING id, details ->> 'poDate'")) {
        return { rowCount: 1, rows: [{ id: spkId, poDate: params[0] }] };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(`${baseUrl}/api/dealer-motor/spks/${spkId}/indent-po-date`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ poDate }),
  });
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk).toEqual({ id: spkId, poDate });
  expect(client.query.mock.calls.some(([sql]) => sql.includes('UPDATE dealer_motor_spks'))).toBe(true);
});

test('rejects invalid indent purchase-order dates before starting a transaction', async () => {
  const query = vi.fn();
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { connect: vi.fn(async () => ({ query, release: vi.fn() })) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/66666666-6666-4666-8666-666666666666/indent-po-date`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ poDate: '2026-02-31' }),
    },
  );
  const result = await response.json();

  expect(response.status).toBe(400);
  expect(result.message).toMatch(/Tanggal PO tidak valid/);
  expect(query).not.toHaveBeenCalled();
});

test('creates a waybill for an approved SPK that still needs ADH approval', async () => {
  const client = {
    query: vi.fn(async (sql) => {
      if (sql.includes('SELECT s.id, s.spk_number AS "spkNumber"')) {
        return {
          rowCount: 1,
          rows: [{
            id: '77777777-7777-4777-8777-777777777777',
            spkNumber: 'SPK-WAM-20261123-0002',
            status: 'DISETUJUI',
            waybillNumber: null,
            waybillStatus: null,
            pdiStatus: 'completed',
            frameNumber: 'FRAME-1',
            engineNumber: 'ENGINE-1',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_spks')) {
        return {
          rowCount: 1,
          rows: [{
            id: '77777777-7777-4777-8777-777777777777',
            spkNumber: 'SPK-WAM-20261123-0002',
            status: 'DISETUJUI',
            deliveryStatus: null,
            waybillNumber: 'SJ-WAM-20261123-0002',
            waybillIssuedAt: '2026-11-23T12:00:00.000Z',
            waybillStatus: 'PENDING_APPROVAL',
          }],
        };
      }
      return { rowCount: 1, rows: [] };
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['waybillManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/spks/77777777-7777-4777-8777-777777777777/waybill`,
    { method: 'POST' },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.spk.waybillNumber).toBe('SJ-WAM-20261123-0002');
  expect(result.spk.waybillStatus).toBe('PENDING_APPROVAL');
  expect(result.spk.deliveryStatus).toBeNull();
});

test('confirms stock transfer receipt with parameterized branch and unit updates', async () => {
  const transferId = '55555555-5555-4555-8555-555555555555';
  const unitId = '66666666-6666-4666-8666-666666666666';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rowCount: 0, rows: [] };
      if (sql.includes('SELECT t.id, t.unit_id AS "unitId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: transferId,
            unitId,
            fromBranchId: otherBranchId,
            toBranchId: branchId,
            status: 'DELIVERED',
            stockStatus: 'in_delivery',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_stock_transfers')) {
        return {
          rowCount: 1,
          rows: [{
            id: transferId,
            unitId,
            fromBranchId: otherBranchId,
            toBranchId: branchId,
            status: 'RECEIVED',
            receivedAt: '2026-11-29T10:00:00.000Z',
          }],
        };
      }
      if (sql.includes('UPDATE dealer_motor_units')) {
        return {
          rowCount: 1,
          rows: [{ id: unitId, branchId, stockStatus: 'available' }],
        };
      }
      if (sql.includes('INSERT INTO dealer_motor_unit_events')) return { rowCount: 1, rows: [] };
      throw new Error('Unexpected transfer receipt query.');
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/stock-transfers/${transferId}/receive`,
    { method: 'PATCH' },
  );
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.transfer.status).toBe('RECEIVED');
  expect(result.transfer.unit).toEqual({ id: unitId, branchId, stockStatus: 'available' });
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('SET branch_id = $1, stock_status = \'available\''),
    [branchId, unitId, companyId],
  );
});

test('prevents a non-destination branch from confirming stock transfer receipt', async () => {
  const transferId = '55555555-5555-4555-8555-555555555555';
  const client = {
    query: vi.fn(async (sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rowCount: 0, rows: [] };
      if (sql.includes('SELECT t.id, t.unit_id AS "unitId"')) {
        return {
          rowCount: 1,
          rows: [{
            id: transferId,
            unitId: '66666666-6666-4666-8666-666666666666',
            fromBranchId: branchId,
            toBranchId: otherBranchId,
            status: 'DELIVERED',
            stockStatus: 'in_delivery',
          }],
        };
      }
      throw new Error('Transfer receipt must stop before any update.');
    }),
    release: vi.fn(),
  };
  const baseUrl = await startApi({
    permissions: ['unitManage'],
    pool: { connect: vi.fn(async () => client) },
  });
  const response = await fetch(
    `${baseUrl}/api/dealer-motor/stock-transfers/${transferId}/receive`,
    { method: 'PATCH' },
  );

  expect(response.status).toBe(403);
  expect(client.query.mock.calls.some(([sql]) => sql.includes('UPDATE dealer_motor_'))).toBe(false);
  expect(client.query).toHaveBeenCalledWith('ROLLBACK');
});
