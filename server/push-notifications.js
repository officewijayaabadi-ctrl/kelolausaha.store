import express from 'express';

export const defaultOrderNotificationSettings = Object.freeze({
  orderNotificationsEnabled: true,
  desktopPushEnabled: false,
  soundEnabled: true,
});

export function configureWebPush({ webPush, publicKey = '', privateKey = '', contact }) {
  const hasPublicKey = Boolean(publicKey);
  const hasPrivateKey = Boolean(privateKey);
  if (!hasPublicKey && !hasPrivateKey) return false;
  if (hasPublicKey !== hasPrivateKey) {
    console.error('Web Push keys must be configured together; background notifications are disabled.');
    return false;
  }
  try {
    webPush.setVapidDetails(contact, publicKey, privateKey);
    return true;
  } catch (error) {
    console.error(`Web Push configuration is invalid; background notifications are disabled: ${error.message}`);
    return false;
  }
}

function isRestaurantOrderUser(user) {
  return user?.business_type === 'restaurant'
    && (user.permissions?.includes('waiterAccess') || user.permissions?.includes('posAccess'));
}

function normalizeSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
  const keys = Object.keys(defaultOrderNotificationSettings);
  if (keys.some((key) => typeof settings[key] !== 'boolean')
    || Object.keys(settings).some((key) => !keys.includes(key))) return null;
  return settings;
}

export function createPushNotificationRouter({ pool, authenticate, publicKey = '', pushConfigured = false }) {
  const router = express.Router();

  router.get('/settings', authenticate, async (req, res, next) => {
    if (!isRestaurantOrderUser(req.user)) {
      return res.status(403).json({ message: 'Pengaturan notifikasi pesanan hanya tersedia untuk staf restoran.' });
    }
    try {
      const result = await pool.query(
        'SELECT settings FROM user_notification_settings WHERE user_id = $1 AND company_id = $2',
        [req.user.id, req.user.company_id],
      );
      res.json({
        settings: result.rows[0]?.settings || defaultOrderNotificationSettings,
        pushAvailable: pushConfigured,
        publicKey: pushConfigured ? publicKey : '',
      });
    } catch (error) {
      next(error);
    }
  });

  router.put('/settings', authenticate, async (req, res, next) => {
    if (!isRestaurantOrderUser(req.user)) {
      return res.status(403).json({ message: 'Pengaturan notifikasi pesanan hanya tersedia untuk staf restoran.' });
    }
    const settings = normalizeSettings(req.body?.settings);
    if (!settings) return res.status(400).json({ message: 'Pengaturan notifikasi tidak valid.' });
    if (settings.desktopPushEnabled && !pushConfigured) {
      return res.status(503).json({ message: 'Notifikasi latar belakang belum dikonfigurasi pada server.' });
    }
    try {
      const result = await pool.query(
        `INSERT INTO user_notification_settings (user_id, company_id, settings)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()
         RETURNING settings`,
        [req.user.id, req.user.company_id, JSON.stringify(settings)],
      );
      res.json({ settings: result.rows[0].settings });
    } catch (error) {
      next(error);
    }
  });

  router.post('/subscriptions', authenticate, async (req, res, next) => {
    if (!isRestaurantOrderUser(req.user)) {
      return res.status(403).json({ message: 'Akun ini tidak dapat mendaftarkan notifikasi pesanan.' });
    }
    if (!pushConfigured) return res.status(503).json({ message: 'Notifikasi latar belakang belum dikonfigurasi pada server.' });
    const subscription = req.body?.subscription;
    let endpoint;
    try {
      endpoint = new URL(subscription?.endpoint);
    } catch {
      return res.status(400).json({ message: 'Alamat perangkat notifikasi tidak valid.' });
    }
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;
    if (endpoint.protocol !== 'https:'
      || typeof p256dh !== 'string'
      || !/^[A-Za-z0-9_-]{20,}$/.test(p256dh)
      || typeof auth !== 'string'
      || !/^[A-Za-z0-9_-]{16,}$/.test(auth)) {
      return res.status(400).json({ message: 'Data perangkat notifikasi tidak valid.' });
    }
    try {
      await pool.query(
        `INSERT INTO push_subscriptions (user_id, company_id, endpoint, p256dh, auth)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id, company_id = EXCLUDED.company_id,
             p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = now()`,
        [req.user.id, req.user.company_id, endpoint.toString(), p256dh, auth],
      );
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/subscriptions', authenticate, async (req, res, next) => {
    if (!isRestaurantOrderUser(req.user)) {
      return res.status(403).json({ message: 'Akun ini tidak dapat mengelola notifikasi pesanan.' });
    }
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length > 2048) {
      return res.status(400).json({ message: 'Alamat perangkat notifikasi tidak valid.' });
    }
    try {
      await pool.query(
        'DELETE FROM push_subscriptions WHERE user_id = $1 AND company_id = $2 AND endpoint = $3',
        [req.user.id, req.user.company_id, endpoint],
      );
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export async function sendOrderPushNotification({
  pool,
  webPush,
  companyId,
  branchId,
  eventType,
  title,
  body,
  tag,
}) {
  if (!webPush || !['waiterOrders', 'cashierOrders'].includes(eventType)) return;
  const permission = eventType === 'waiterOrders' ? 'waiterAccess' : 'posAccess';
  const recipients = await pool.query(
    `SELECT ps.endpoint, ps.p256dh, ps.auth,
            COALESCE((ns.settings ->> 'soundEnabled')::boolean, true) AS "soundEnabled"
     FROM push_subscriptions ps
     JOIN users u ON u.id = ps.user_id AND u.company_id = ps.company_id AND u.active = true
     JOIN companies c ON c.id = u.company_id
     JOIN user_notification_settings ns ON ns.user_id = u.id AND ns.company_id = u.company_id
     WHERE ps.company_id = $1
       AND c.business_type = 'restaurant'
       AND ($3::uuid IS NULL OR u.branch_id IS NULL OR u.branch_id = $3)
       AND u.permissions @> $2::jsonb
       AND ns.settings @> '{"orderNotificationsEnabled": true, "desktopPushEnabled": true}'::jsonb
       AND EXISTS (
         SELECT 1 FROM sessions s
         WHERE s.user_id = u.id AND s.expires_at > now()
       )`,
    [companyId, JSON.stringify([permission]), branchId || null],
  );
  await Promise.all(recipients.rows.map(async (recipient) => {
    const subscription = {
      endpoint: recipient.endpoint,
      keys: { p256dh: recipient.p256dh, auth: recipient.auth },
    };
    try {
      await webPush.sendNotification(subscription, JSON.stringify({
        title,
        body,
        tag,
        url: '/#/Pesanan',
        silent: !recipient.soundEnabled,
      }));
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) {
        try {
          await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [recipient.endpoint]);
        } catch (deleteError) {
          console.error('Expired push subscription cleanup failed:', deleteError.message);
        }
      } else {
        console.error('Order push delivery failed:', error.statusCode || error.message);
      }
    }
  }));
}
