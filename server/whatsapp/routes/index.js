import express from 'express';
import QRCode from 'qrcode';
import { isWhatsAppAvailableForBusiness } from '../../../shared/business-modules.js';
import { EvolutionClient } from '../providers/evolution-client.js';
import { createWhatsAppInstance } from '../services/instance-service.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function preventCaching(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function connectionStatus(payload) {
  const state = String(payload?.instance?.state || payload?.state || '').toLowerCase();
  if (['open', 'connected'].includes(state)) return 'connected';
  if (['connecting', 'pairing'].includes(state)) return 'connecting';
  if (['close', 'closed', 'disconnected'].includes(state)) return 'disconnected';
  if (['qr', 'qrcode', 'qr_pending'].includes(state)) return 'qr_pending';
  throw httpError('Status koneksi dari WhatsApp provider tidak valid.', 502);
}

function publicInstance(row) {
  return {
    id: row.id,
    branchId: row.branch_id,
    instanceName: row.instance_name,
    phoneNumber: row.phone_number,
    displayName: row.display_name,
    status: row.status,
    isDefault: row.is_default,
    lastConnectedAt: row.last_connected_at,
    lastSeenAt: row.last_seen_at,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

async function getQrImage(payload) {
  const qrPayload = payload?.qrcode
    || payload?.qrCode
    || payload?.instance?.qrcode
    || payload?.instance?.qrCode
    || payload;
  const base64 = payload?.base64 || qrPayload?.base64;
  if (typeof base64 === 'string' && base64.trim()) {
    const image = base64.trim();
    return image.startsWith('data:image/') ? image : `data:image/png;base64,${image}`;
  }

  const code = qrPayload?.code || payload?.code || (typeof qrPayload === 'string' ? qrPayload : '');
  if (typeof code === 'string' && code.trim() && code.length <= 4096) {
    return QRCode.toDataURL(code.trim(), { errorCorrectionLevel: 'M', margin: 2, width: 320 });
  }
  return '';
}

export function createWhatsAppRouter({
  pool,
  authenticate,
  requireTenant,
  requireActiveTenant,
  requireRole,
  evolutionClient,
}) {
  const router = express.Router();
  function requireSupportedBusinessType(req, res, next) {
    if (!isWhatsAppAvailableForBusiness(req.user.business_type)) {
      return res.status(403).json({
        message: 'Integrasi WhatsApp hanya tersedia untuk Laundry, Retail, Restoran/Kafe, Salon/Barbershop, dan Jasa/Layanan.',
      });
    }
    return next();
  }

  const ownerAccess = [
    authenticate,
    requireTenant,
    requireActiveTenant,
    requireRole('OWNER'),
    requireSupportedBusinessType,
  ];

  function getEvolutionClient() {
    if (evolutionClient) return evolutionClient;
    try {
      return new EvolutionClient();
    } catch {
      throw httpError('Integrasi WhatsApp belum dikonfigurasi di server.', 503);
    }
  }

  async function getBranch(companyId, branchId) {
    if (!uuidPattern.test(String(branchId || ''))) {
      throw httpError('Cabang WhatsApp tidak valid.', 400);
    }
    const result = await pool.query(
      `SELECT id FROM business_branches
       WHERE id = $1 AND company_id = $2 AND active = true`,
      [branchId, companyId],
    );
    if (!result.rowCount) throw httpError('Cabang tidak ditemukan.', 404);
    return result.rows[0];
  }

  async function getInstance(companyId, branchId, instanceId) {
    if (!uuidPattern.test(String(instanceId || ''))) {
      throw httpError('Koneksi WhatsApp tidak valid.', 400);
    }
    const result = await pool.query(
      `SELECT id, company_id, branch_id, instance_name, phone_number, display_name,
              status, is_default, last_connected_at, last_seen_at, last_error, created_at
       FROM whatsapp_instances
       WHERE id = $1 AND company_id = $2 AND branch_id = $3 AND deleted_at IS NULL`,
      [instanceId, companyId, branchId],
    );
    if (!result.rowCount) throw httpError('Koneksi WhatsApp tidak ditemukan.', 404);
    return result.rows[0];
  }

  async function setStatus(instance, status, extra = {}) {
    const result = await pool.query(
      `UPDATE whatsapp_instances
       SET status = $1,
           last_connected_at = CASE
             WHEN $1 = 'connected' AND status <> 'connected' THEN now()
             ELSE last_connected_at
           END,
           last_seen_at = CASE WHEN $1 = 'connected' THEN now() ELSE last_seen_at END,
           last_error = $2,
           phone_number = COALESCE($3, phone_number),
           display_name = COALESCE($4, display_name),
           updated_at = now()
       WHERE id = $5 AND company_id = $6 AND branch_id = $7 AND deleted_at IS NULL
       RETURNING id, branch_id, instance_name, phone_number, display_name, status,
                 is_default, last_connected_at, last_seen_at, last_error, created_at`,
      [
        status,
        extra.lastError || null,
        extra.phoneNumber || null,
        extra.displayName || null,
        instance.id,
        instance.company_id,
        instance.branch_id,
      ],
    );
    if (!result.rowCount) throw httpError('Koneksi WhatsApp tidak ditemukan.', 404);
    return result.rows[0];
  }

  router.get('/instances', ...ownerAccess, async (req, res, next) => {
    try {
      const branch = await getBranch(req.user.company_id, req.query.branchId);
      const result = await pool.query(
        `SELECT id, branch_id, instance_name, phone_number, display_name, status,
                is_default, last_connected_at, last_seen_at, last_error, created_at
         FROM whatsapp_instances
         WHERE company_id = $1 AND branch_id = $2 AND deleted_at IS NULL
         ORDER BY created_at`,
        [req.user.company_id, branch.id],
      );
      return res.json({ instances: result.rows.map(publicInstance) });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      return next(error);
    }
  });

  router.post('/instances', ...ownerAccess, async (req, res, next) => {
    try {
      const branch = await getBranch(req.user.company_id, req.body.branchId);
      const client = getEvolutionClient();
      const { instance } = await createWhatsAppInstance({
        pool,
        companyId: req.user.company_id,
        branchId: branch.id,
        userId: req.user.id,
      });

      try {
        await client.createInstance(instance.instance_name);
      } catch {
        await setStatus(
          { ...instance, company_id: req.user.company_id, branch_id: branch.id },
          'error',
          { lastError: 'WhatsApp provider gagal membuat koneksi.' },
        );
        return res.status(502).json({ message: 'WhatsApp provider gagal membuat koneksi. Coba lagi.' });
      }

      const updated = await setStatus(
        { ...instance, company_id: req.user.company_id, branch_id: branch.id },
        'qr_pending',
      );
      return res.status(201).json({ instance: publicInstance(updated) });
    } catch (error) {
      if (error.code === '23514') {
        return res.status(409).json({ message: 'Maksimal dua nomor WhatsApp untuk setiap cabang.' });
      }
      if (error.status) return res.status(error.status).json({ message: error.message });
      return next(error);
    }
  });

  router.get('/instances/:instanceId/qr', ...ownerAccess, async (req, res, next) => {
    preventCaching(res);
    try {
      const branch = await getBranch(req.user.company_id, req.query.branchId);
      const instance = await getInstance(req.user.company_id, branch.id, req.params.instanceId);
      const payload = await getEvolutionClient().getQr(instance.instance_name);
      const qr = await getQrImage(payload);
      if (!qr) {
        const statusPayload = await getEvolutionClient().getConnectionState(instance.instance_name);
        const status = connectionStatus(statusPayload);
        if (status === 'connected') {
          await setStatus(instance, status);
          return res.status(409).json({ message: 'Nomor WhatsApp sudah terhubung.' });
        }
        await setStatus(instance, status);
        return res.status(502).json({ message: 'QR WhatsApp belum tersedia. Muat ulang status dan coba lagi.' });
      }
      const updated = await setStatus(instance, 'qr_pending');
      return res.json({
        instance: publicInstance(updated),
        qr,
      });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      if (error instanceof Error && error.message.startsWith('Evolution API returned')) {
        return res.status(502).json({ message: 'QR WhatsApp tidak dapat dimuat. Coba lagi.' });
      }
      return next(error);
    }
  });

  router.get('/instances/:instanceId/status', ...ownerAccess, async (req, res, next) => {
    preventCaching(res);
    try {
      const branch = await getBranch(req.user.company_id, req.query.branchId);
      const instance = await getInstance(req.user.company_id, branch.id, req.params.instanceId);
      const payload = await getEvolutionClient().getConnectionState(instance.instance_name);
      const status = connectionStatus(payload);
      const updated = await setStatus(instance, status);
      return res.json({ instance: publicInstance(updated) });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      if (error instanceof Error && error.message.startsWith('Evolution API returned')) {
        return res.status(502).json({ message: 'Status WhatsApp tidak dapat diperbarui. Coba lagi.' });
      }
      return next(error);
    }
  });

  router.delete('/instances/:instanceId', ...ownerAccess, async (req, res, next) => {
    try {
      const branch = await getBranch(req.user.company_id, req.body.branchId);
      const instance = await getInstance(req.user.company_id, branch.id, req.params.instanceId);
      await getEvolutionClient().deleteInstance(instance.instance_name);
      await pool.query(
        `UPDATE whatsapp_instances
         SET status = 'disconnected', is_default = false, phone_number = NULL,
             deleted_at = now(), last_error = NULL, updated_at = now()
         WHERE id = $1 AND company_id = $2 AND branch_id = $3 AND deleted_at IS NULL`,
        [instance.id, req.user.company_id, branch.id],
      );
      return res.status(204).end();
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      if (error instanceof Error && error.message.startsWith('Evolution API returned')) {
        return res.status(502).json({ message: 'Koneksi tidak dapat dihapus dari provider. Coba lagi.' });
      }
      return next(error);
    }
  });

  return router;
}
