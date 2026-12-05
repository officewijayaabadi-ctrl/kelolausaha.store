import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import {
  configureWebPush,
  createPushNotificationRouter,
  defaultOrderNotificationSettings,
  sendOrderPushNotification,
} from './push-notifications.js';

let server;

function startNotificationApi({ permissions = ['waiterAccess'], pushConfigured = true } = {}) {
  const pool = {
    query: vi.fn(async (sql, parameters) => {
      if (sql.startsWith('SELECT settings')) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.startsWith('INSERT INTO user_notification_settings')) {
        return { rowCount: 1, rows: [{ settings: JSON.parse(parameters[2]) }] };
      }
      return { rowCount: 1, rows: [] };
    }),
  };
  const authenticate = (req, _res, next) => {
    req.user = {
      id: '44444444-4444-4444-8444-444444444444',
      company_id: '11111111-1111-4111-8111-111111111111',
      business_type: 'restaurant',
      permissions,
    };
    next();
  };
  const app = express();
  app.use(express.json());
  app.use('/api/notifications', createPushNotificationRouter({
    pool,
    authenticate,
    publicKey: 'B'.repeat(65),
    pushConfigured,
  }));
  server = app.listen(0, '127.0.0.1');
  return new Promise((resolve) => server.once('listening', () => resolve({
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    pool,
  })));
}

afterEach(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

test('keeps background push optional and disables invalid VAPID configuration without throwing', () => {
  const setVapidDetails = vi.fn();
  const webPush = { setVapidDetails };
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  expect(configureWebPush({ webPush })).toBe(false);
  expect(configureWebPush({ webPush, publicKey: 'public' })).toBe(false);
  setVapidDetails.mockImplementation(() => {
    throw new Error('Invalid public key.');
  });
  expect(configureWebPush({
    webPush,
    publicKey: 'public',
    privateKey: 'private',
    contact: 'mailto:owner@example.test',
  })).toBe(false);

  setVapidDetails.mockImplementation(() => {});
  expect(configureWebPush({
    webPush,
    publicKey: 'public',
    privateKey: 'private',
    contact: 'mailto:owner@example.test',
  })).toBe(true);
  expect(setVapidDetails).toHaveBeenCalledTimes(2);
  expect(errorSpy).toHaveBeenCalledTimes(2);
  errorSpy.mockRestore();
});

test('returns account-specific order notification settings and push capability', async () => {
  const { baseUrl } = await startNotificationApi({ pushConfigured: false });
  const response = await fetch(`${baseUrl}/api/notifications/settings`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(result).toEqual({
    settings: defaultOrderNotificationSettings,
    pushAvailable: false,
    publicKey: '',
  });
});

test('persists validated settings for the authenticated account', async () => {
  const { baseUrl, pool } = await startNotificationApi();
  const settings = {
    orderNotificationsEnabled: false,
    desktopPushEnabled: true,
    soundEnabled: false,
  };
  const response = await fetch(`${baseUrl}/api/notifications/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings }),
  });

  expect(response.status).toBe(200);
  expect((await response.json()).settings).toEqual(settings);
  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining('ON CONFLICT (user_id)'),
    ['44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111', JSON.stringify(settings)],
  );
});

test('rejects notification settings for unauthorized users', async () => {
  const { baseUrl } = await startNotificationApi({ permissions: ['kitchenAccess'] });
  const response = await fetch(`${baseUrl}/api/notifications/settings`);
  expect(response.status).toBe(403);
});

test('rejects enabling push when server keys are not configured', async () => {
  const { baseUrl } = await startNotificationApi({ pushConfigured: false });
  const response = await fetch(`${baseUrl}/api/notifications/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      settings: { ...defaultOrderNotificationSettings, desktopPushEnabled: true },
    }),
  });
  expect(response.status).toBe(503);
});

test('delivers background notifications only through configured active-session subscriptions', async () => {
  const pool = {
    query: vi.fn(async () => ({
      rows: [{
        endpoint: 'https://push.example.test/device',
        p256dh: 'public-key',
        auth: 'auth-key',
        soundEnabled: false,
      }],
    })),
  };
  const webPush = { sendNotification: vi.fn().mockResolvedValue(undefined) };

  await sendOrderPushNotification({
    pool,
    webPush,
    companyId: '11111111-1111-4111-8111-111111111111',
    branchId: '22222222-2222-4222-8222-222222222222',
    eventType: 'waiterOrders',
    title: 'Pesanan baru',
    body: 'Meja 05',
    tag: 'waiter:RES-1',
  });

  expect(pool.query.mock.calls[0][0]).toContain('s.expires_at > now()');
  expect(pool.query.mock.calls[0][0]).toContain('desktopPushEnabled');
  expect(pool.query.mock.calls[0][1]).toEqual([
    '11111111-1111-4111-8111-111111111111',
    JSON.stringify(['waiterAccess']),
    '22222222-2222-4222-8222-222222222222',
  ]);
  expect(webPush.sendNotification).toHaveBeenCalledWith(
    {
      endpoint: 'https://push.example.test/device',
      keys: { p256dh: 'public-key', auth: 'auth-key' },
    },
    JSON.stringify({
      title: 'Pesanan baru',
      body: 'Meja 05',
      tag: 'waiter:RES-1',
      url: '/#/Pesanan',
      silent: true,
    }),
  );
});
