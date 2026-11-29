import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createWorkspaceOperationsRouter } from './workspace-operations.js';

let server;

async function startApi({ role, pool }) {
  const app = express();
  const passthrough = (_req, _res, next) => next();
  const authenticate = (req, _res, next) => {
    req.user = {
      id: '44444444-4444-4444-8444-444444444444',
      company_id: '11111111-1111-4111-8111-111111111111',
      branch_id: '22222222-2222-4222-8222-222222222222',
      role,
    };
    next();
  };
  const requireRole = (...roles) => (req, res, next) => (
    roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ message: 'Akses tidak diizinkan.' })
  );
  app.use('/api/workspace/operations', createWorkspaceOperationsRouter({
    pool,
    authenticate,
    requireTenant: passthrough,
    requireActiveTenant: passthrough,
    requireRole,
    upload: { single: () => passthrough },
    privateAttendanceDirectory: '',
    fileTypeFromBuffer: vi.fn(),
  }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

afterEach(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

test('allows PDI employees to access their own attendance', async () => {
  const pool = {
    query: vi.fn(async () => ({
      rowCount: 1,
      rows: [{ workDate: '2026-11-30', checkInAt: null, checkOutAt: null }],
    })),
  };
  const baseUrl = await startApi({ role: 'PDI', pool });
  const response = await fetch(`${baseUrl}/api/workspace/operations/attendance/today`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result.attendance.workDate).toBe('2026-11-30');
});
