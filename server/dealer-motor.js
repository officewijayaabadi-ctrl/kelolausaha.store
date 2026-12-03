import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import express from 'express';
import multer from 'multer';
import { dealerSalesRoles, isDealerSalesRole } from '../shared/dealer-sales-roles.js';
import {
  isWaybillPdiChecklistComplete,
  normalizeWaybillPdiChecklist,
} from '../shared/waybill-pdi-checklist.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const spkPurchaseTypes = new Set(['TUNAI', 'FIF', 'ADIRA', 'OTO', 'MCF', 'Mega Finance', 'MUF', 'BCA FINANCE']);
const spkPaymentMethods = new Set(['Tunai', 'Transfer', 'Debit BCA', 'Cek / Giro']);
const spkDocumentTypes = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/heic', 'heic'],
  ['image/heif', 'heif'],
  ['image/tiff', 'tif'],
  ['image/bmp', 'bmp'],
  ['application/msword', 'doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
]);
const spkImageDocumentTypes = new Set([
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'image/heic', 'image/heif', 'image/tiff', 'image/bmp',
]);
const spkOfficeDocumentTypes = new Set([
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const spkDocumentFields = ['ktp', 'kk', 'poLeasing', 'paymentProof', 'mediatorKtp'];
const hondaCatalogCache = { products: [], fetchedAt: 0, specifications: new Map() };
const hondaCatalogUrl = 'https://www.astra-honda.com/api/v1';
const hondaCatalogCacheDuration = 24 * 60 * 60 * 1000;

async function fetchHondaJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Katalog Honda merespons HTTP ${response.status}.`);
  return response.json();
}

function normalizeHondaProduct(product) {
  if (!product || !['string', 'number'].includes(typeof product.id)
    || typeof product.slug !== 'string' || typeof product.title !== 'string') return null;
  const modelYear = Array.isArray(product.years)
    ? Number(product.years.find((year) => /^\d{4}$/.test(String(year))))
    : NaN;
  return {
    id: String(product.id),
    slug: product.slug,
    name: product.title.trim(),
    category: typeof product.category?.title === 'string' ? product.category.title.trim() : 'Honda',
    modelYear: Number.isInteger(modelYear) ? modelYear : new Date().getFullYear(),
    price: Number.isSafeInteger(Number(product.prices?.value)) ? Number(product.prices.value) : 0,
    colors: Array.isArray(product.colors)
      ? product.colors
        .map((color) => typeof color?.title === 'string' ? color.title.trim() : '')
        .filter(Boolean)
      : [],
  };
}

function getHondaSpecification(detail) {
  const sections = detail?.spesifications || detail?.specifications;
  if (!Array.isArray(sections)) return '';
  const entries = sections.flatMap((section) => (
    Array.isArray(section?.details) ? section.details : [section]
  ));
  const entry = entries.find((item) => {
    const label = String(item?.title || item?.name || '').toLowerCase();
    return /volume|langkah|kapasitas|mesin|cc/.test(label);
  });
  const value = entry?.summary || entry?.value || entry?.description;
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

async function loadHondaCatalog() {
  if (hondaCatalogCache.products.length
    && Date.now() - hondaCatalogCache.fetchedAt < hondaCatalogCacheDuration) {
    return { products: hondaCatalogCache.products, stale: false };
  }

  try {
    const categories = await fetchHondaJson(`${hondaCatalogUrl}/product/category`);
    if (!Array.isArray(categories)) throw new Error('Daftar kategori katalog Honda tidak valid.');
    const activeCategories = categories.filter((category) => (
      ['string', 'number'].includes(typeof category?.id) && category.redirectUrl == null
    ));
    const productLists = await Promise.all(activeCategories.map(async (category) => {
      const products = await fetchHondaJson(
        `${hondaCatalogUrl}/product?category=${encodeURIComponent(category.id)}`,
      );
      if (!Array.isArray(products)) throw new Error('Daftar model katalog Honda tidak valid.');
      return products.map(normalizeHondaProduct).filter(Boolean);
    }));
    const products = productLists.flat();
    if (!products.length) throw new Error('Katalog Honda tidak memiliki model yang dapat dipilih.');
    hondaCatalogCache.products = products;
    hondaCatalogCache.fetchedAt = Date.now();
    hondaCatalogCache.specifications.clear();
    return { products, stale: false };
  } catch (error) {
    if (hondaCatalogCache.products.length) {
      return { products: hondaCatalogCache.products, stale: true };
    }
    throw error;
  }
}

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validDate(value) {
  return typeof value === 'string'
    && datePattern.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function normalizeWaybillDetails(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw invalid('Data surat jalan tidak valid.');
  }
  const fieldLimits = {
    recipientName: 160,
    recipientPhone: 30,
    recipientAddress: 500,
    deliveryDate: 10,
    vehicleName: 200,
    modelYear: 4,
    color: 80,
    frameNumber: 100,
    engineNumber: 100,
    notes: 500,
  };
  const details = {};
  for (const [field, maxLength] of Object.entries(fieldLimits)) {
    const value = input[field] === undefined || input[field] === null ? '' : input[field];
    if (typeof value !== 'string' || value.length > maxLength) {
      throw invalid(`Data ${field} surat jalan tidak valid.`);
    }
    details[field] = ['frameNumber', 'engineNumber'].includes(field)
      ? value.trim().toUpperCase()
      : value.trim();
  }
  const requiredFields = [
    'recipientName', 'recipientAddress', 'deliveryDate', 'vehicleName',
    'color', 'frameNumber', 'engineNumber',
  ];
  if (requiredFields.some((field) => !details[field])) {
    throw invalid('Lengkapi nama dan alamat penerima, tanggal, kendaraan, warna, nomor rangka, serta nomor mesin.');
  }
  if (!validDate(details.deliveryDate)) throw invalid('Tanggal surat jalan tidak valid.');
  if (details.modelYear && !/^\d{4}$/.test(details.modelYear)) {
    throw invalid('Tahun kendaraan harus terdiri dari empat angka.');
  }
  if (details.recipientPhone) {
    const phoneDigits = details.recipientPhone.replace(/\D/g, '');
    if (!/^[+0-9\s()-]+$/.test(details.recipientPhone)
      || phoneDigits.length < 10 || phoneDigits.length > 15) {
      throw invalid('Nomor telepon penerima tidak valid.');
    }
  }
  return details;
}

async function updateWaybillUnitIdentifiers(client, companyId, unitId, waybillDetails) {
  const updated = await client.query(
    `UPDATE dealer_motor_units
     SET frame_number = $1, engine_number = $2, updated_at = now()
     WHERE id = $3 AND company_id = $4
       AND pdi_status IS DISTINCT FROM 'completed'
     RETURNING id`,
    [waybillDetails.frameNumber.toUpperCase(), waybillDetails.engineNumber.toUpperCase(), unitId, companyId],
  );
  if (!updated.rowCount) {
    throw invalid('Nomor rangka dan mesin hanya dapat diubah sebelum PDI selesai.', 409);
  }
}

function normalizeSpkLabel(value) {
  return String(value || '').toLowerCase().replace(/^honda\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function indentModelMatchesStock(motor, stock) {
  const requestedTokens = normalizeSpkLabel(motor).split(' ').filter(Boolean);
  const stockTokens = new Set(
    normalizeSpkLabel(`${stock.model} ${stock.specification}`).split(' ').filter(Boolean),
  );
  return requestedTokens.length > 0 && requestedTokens.every((token) => stockTokens.has(token));
}

export async function allocateSpkNumber(client, companyId, spkDate) {
  const dateCode = spkDate.replaceAll('-', '');
  const numberPattern = `^SPK-WAM-${dateCode}-([0-9]+)$`;
  await client.query(
    'SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))',
    [companyId, dateCode],
  );
  const result = await client.query(
    `SELECT COALESCE(MAX(substring(spk_number FROM $2)::bigint), 0) + 1 AS "nextNumber"
     FROM dealer_motor_spks
     WHERE company_id = $1 AND spk_number ~ $2`,
    [companyId, numberPattern],
  );
  return `SPK-WAM-${dateCode}-${String(result.rows[0].nextNumber).padStart(4, '0')}`;
}

function normalizeUnit(body) {
  const brand = typeof body.brand === 'string' ? body.brand.trim() : '';
  const model = typeof body.model === 'string' ? body.model.trim() : '';
  const modelCode = typeof body.modelCode === 'string' ? body.modelCode.trim() : '';
  const specification = typeof body.specification === 'string' ? body.specification.trim() : '';
  const color = typeof body.color === 'string' ? body.color.trim() : '';
  const colorCode = typeof body.colorCode === 'string' ? body.colorCode.trim() : '';
  const stockNote = typeof body.stockNote === 'string' ? body.stockNote.trim() : '';
  const vehicleCategory = body.vehicleCategory === 'mobil' ? 'mobil' : 'motor';
  const receivingInvoice = typeof body.receivingInvoice === 'string'
    ? body.receivingInvoice.trim().slice(0, 100) : '';
  const supplierName = typeof body.supplierName === 'string'
    ? body.supplierName.trim().slice(0, 160) : '';
  const frameNumber = typeof body.frameNumber === 'string' ? body.frameNumber.trim().toUpperCase() : '';
  const engineNumber = typeof body.engineNumber === 'string' ? body.engineNumber.trim().toUpperCase() : '';
  const modelYear = Number(body.modelYear);
  const otrPrice = body.otrPrice == null || body.otrPrice === ''
    ? null
    : Number(body.otrPrice);
  const quantity = Number(body.quantity ?? 1);
  const identifiersPending = body.identifiersPending === true;
  if (!brand || brand.length > 80 || !model || model.length > 120
    || modelCode.length > 80 || colorCode.length > 80 || stockNote.length > 500
    || !specification || specification.length > 120 || !color || color.length > 80
    || (!identifiersPending && (!frameNumber || frameNumber.length > 80 || !engineNumber || engineNumber.length > 80))
    || (identifiersPending && (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000))
    || (!identifiersPending && quantity !== 1)
    || !Number.isInteger(modelYear) || modelYear < 1980 || modelYear > 2100
    || (otrPrice !== null && (!Number.isSafeInteger(otrPrice) || otrPrice < 0))
    || !uuidPattern.test(String(body.branchId || ''))
    || !['opening', 'incoming'].includes(body.stockOrigin)
    || !validDate(body.stockEntryDate)) {
    throw invalid('Lengkapi nama, spesifikasi, warna, cabang, tanggal masuk, dan jumlah unit dengan benar.');
  }
  return {
    brand,
    model,
    modelCode: modelCode || null,
    specification,
    modelYear,
    color,
    colorCode: colorCode || null,
    stockNote: stockNote || null,
    frameNumber,
    engineNumber,
    otrPrice,
    branchId: body.branchId,
    stockOrigin: body.stockOrigin,
    stockEntryDate: body.stockEntryDate,
    quantity: identifiersPending ? quantity : 1,
    identifiersPending,
    vehicleCategory,
    receivingInvoice: receivingInvoice || null,
    supplierName: supplierName || null,
  };
}

async function withTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function shapeSpk(row) {
  const details = row.details || {};
  return {
    id: row.id,
    spkNumber: row.spkNumber,
    customer: row.customerName,
    sales: row.salesName,
    salesUserId: row.salesUserId,
    amount: Number(row.amount),
    status: row.status,
    date: row.createdDate,
    saleDate: row.saleDate || details.date || '',
    paymentType: row.paymentType || details.paymentType || '',
    leasing: row.leasing || details.leasing || '',
    unitId: row.unitId,
    branchName: row.branchName,
    brand: row.brand || details.brand || 'Honda',
    model: row.model || details.model || details.motor || '',
    modelCode: row.modelCode || details.modelCode || '',
    specification: row.specification || details.specification || '',
    motor: details.motor || [row.brand, row.model, row.specification].filter(Boolean).join(' ')
      || details.model || '',
    type: row.specification || details.specification || '',
    color: details.color || row.color || '',
    year: row.modelYear || details.modelYear || '',
    frameNumber: row.frameNumber || details.frameNumber || '',
    engineNumber: row.engineNumber || details.engineNumber || '',
    waybillDetails: details.waybillDetails || {},
    otrPrice: Number(details.otrPrice ?? row.otrPrice),
    customerNik: row.customerNik,
    branchId: row.branchId,
    customerPhone: row.customerPhone,
    customerAddress: row.customerAddress,
    details: row.details,
    waybillNumber: row.waybillNumber,
    waybillIssuedAt: row.waybillIssuedAt,
    waybillStatus: row.waybillStatus,
    waybillRejectionReason: row.waybillRejectionReason,
    deliveryScheduledAt: row.deliveryScheduledAt,
    deliveryScheduleHistory: row.deliveryScheduleHistory || [],
    deliveryStatus: row.deliveryStatus,
    pdiStatus: row.pdiStatus,
    driverId: row.driverId,
    driverName: row.driverName,
    deliveryLatitude: row.deliveryLatitude,
    deliveryLongitude: row.deliveryLongitude,
    deliveredAt: row.deliveredAt,
  };
}

export function createDealerMotorRouter({
  pool,
  authenticate,
  requireTenant,
  requireActiveTenant,
  requirePermission,
  requireRole,
  upload,
  privateSpkDirectory,
  privateDeliveryDirectory,
  fileTypeFromBuffer,
}) {
  const router = express.Router();
  const photoUpload = upload.single('photo');
  const spkDocumentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: spkDocumentFields.length },
  }).fields(spkDocumentFields.map((name) => ({ name, maxCount: 1 })));
  const receiveSpkDocuments = (req, res, next) => {
    spkDocumentUpload(req, res, (error) => {
      if (!error) return next();
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      return res.status(tooLarge ? 413 : 400).json({
        message: tooLarge ? 'Setiap dokumen SPK maksimal 10 MB.' : 'Dokumen SPK tidak valid.',
      });
    });
  };

  router.get('/workflow-settings', authenticate, requireTenant, requireActiveTenant,
    requirePermission('spkVerify', 'spkApprove', 'waybillManage', 'waybillApprove'), async (req, res, next) => {
      try {
        const result = await pool.query(
          `SELECT settings.default_spk_verifier_id AS "defaultSpkVerifierId",
                  verifier.name AS "defaultSpkVerifierName",
                  verifier.role AS "defaultSpkVerifierRole"
           FROM companies company
           LEFT JOIN dealer_motor_workflow_settings settings ON settings.company_id = company.id
           LEFT JOIN users verifier
             ON verifier.id = settings.default_spk_verifier_id
            AND verifier.company_id = company.id
           WHERE company.id = $1`,
          [req.user.company_id],
        );
        if (!result.rowCount) throw invalid('Workspace usaha tidak ditemukan.', 404);
        res.json({ settings: result.rows[0] });
      } catch (error) {
        next(error);
      }
    });

  router.put('/workflow-settings', authenticate, requireTenant, requireActiveTenant,
    requireRole('SUPER ADMIN'), async (req, res, next) => {
      const verifierId = String(req.body?.defaultSpkVerifierId || '');
      if (!uuidPattern.test(verifierId)) {
        return res.status(400).json({ message: 'Pilih akun verifikator SPK yang valid.' });
      }
      try {
        const verifier = await pool.query(
          `SELECT id, name, role
           FROM users
           WHERE id = $1 AND company_id = $2 AND active = true
             AND COALESCE(permissions, '[]'::jsonb) @> '["spkVerify"]'::jsonb`,
          [verifierId, req.user.company_id],
        );
        if (!verifier.rowCount) {
          return res.status(400).json({ message: 'Verifikator harus berupa akun aktif di workspace yang memiliki hak Verifikasi SPK.' });
        }
        await pool.query(
          `INSERT INTO dealer_motor_workflow_settings
             (company_id, default_spk_verifier_id, updated_by, updated_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (company_id) DO UPDATE
             SET default_spk_verifier_id = EXCLUDED.default_spk_verifier_id,
                 updated_by = EXCLUDED.updated_by,
                 updated_at = now()`,
          [req.user.company_id, verifierId, req.user.id],
        );
        res.json({
          settings: {
            defaultSpkVerifierId: verifier.rows[0].id,
            defaultSpkVerifierName: verifier.rows[0].name,
            defaultSpkVerifierRole: verifier.rows[0].role,
          },
        });
      } catch (error) {
        next(error);
      }
    });

  router.get('/catalog', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage', 'spkCreate'), async (req, res) => {
      try {
        const catalog = await loadHondaCatalog();
        res.json(catalog);
      } catch (error) {
        console.error('Dealer Honda catalog unavailable:', error.message);
        res.status(502).json({ message: 'Katalog Honda belum dapat dimuat. Coba lagi atau ketik nama motor secara manual.' });
      }
    });

  router.get('/catalog/:slug', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage'), async (req, res) => {
      try {
        const catalog = await loadHondaCatalog();
        const product = catalog.products.find((item) => item.slug === req.params.slug);
        if (!product) return res.status(404).json({ message: 'Model tidak ditemukan di katalog Honda.' });
        let specification = hondaCatalogCache.specifications.get(product.slug);
        if (!specification) {
          const detail = await fetchHondaJson(
            `${hondaCatalogUrl}/product/${encodeURIComponent(product.slug)}`,
          );
          specification = getHondaSpecification(detail) || product.category;
          hondaCatalogCache.specifications.set(product.slug, specification);
        }
        res.json({ product: { ...product, specification } });
      } catch (error) {
        console.error('Dealer Honda model specification unavailable:', error.message);
        res.status(502).json({ message: 'Spesifikasi model belum dapat dimuat dari katalog Honda.' });
      }
    });

  router.get('/units', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage', 'spkCreate', 'pdiManage'), async (req, res, next) => {
      try {
        const canViewAllBranches = req.user.permissions.includes('unitManage');
        const result = await pool.query(
          `SELECT u.id, u.branch_id AS "branchId", b.name AS "branchName",
                  u.brand, u.model, u.model_code AS "modelCode", u.specification,
                  u.model_year AS "modelYear", u.color, u.color_code AS "colorCode",
                  u.stock_note AS "stockNote", u.frame_number AS "frameNumber",
                  u.engine_number AS "engineNumber",
                  u.otr_price AS "otrPrice", u.stock_origin AS "stockOrigin",
                  u.stock_status AS "stockStatus",
                  u.vehicle_category AS "vehicleCategory",
                  u.receiving_invoice AS "receivingInvoice",
                  u.supplier_name AS "supplierName",
                  u.stock_intake_id AS "stockIntakeId",
                  u.inspection_status AS "inspectionStatus",
                  u.scratch_status AS "scratchStatus",
                  u.pdi_status AS "pdiStatus",
                  u.handover_status AS "handoverStatus",
                  active_spk.spk_number AS "spkNumber",
                  active_spk.status AS "spkStatus",
                  active_spk.waybill_status AS "waybillStatus",
                  active_spk.waybill_number AS "waybillNumber",
                  active_spk.pdi_checklist AS "pdiChecklist",
                  active_spk.pdi_checklist_complete AS "pdiChecklistComplete",
                  to_char(u.stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                  u.status_updated_at AS "statusUpdatedAt", u.created_at AS "createdAt"
           FROM dealer_motor_units u
           JOIN business_branches b ON b.id = u.branch_id AND b.company_id = u.company_id
           LEFT JOIN LATERAL (
             SELECT s.spk_number, s.status, s.waybill_status, s.waybill_number,
                    s.details -> 'waybillDetails' -> 'pdiChecklist' AS pdi_checklist,
                    s.details -> 'waybillDetails' ->> 'pdiChecklistComplete' = 'true'
                      AS pdi_checklist_complete
             FROM dealer_motor_spks s
             WHERE s.company_id = u.company_id AND s.unit_id = u.id
               AND s.status IN ('SUBMITTED', 'APPROVAL SVP', 'DISETUJUI')
             ORDER BY s.created_at DESC
             LIMIT 1
           ) active_spk ON true
           WHERE u.company_id = $1 AND ($2::boolean OR u.branch_id = $3)
           ORDER BY u.created_at DESC LIMIT 1000`,
          [req.user.company_id, canViewAllBranches, req.user.branch_id],
        );
        const summary = await pool.query(
          `SELECT (COUNT(*) FILTER (WHERE stock_origin = 'opening')
                    + COALESCE((SELECT SUM(quantity_remaining) FROM dealer_motor_stock_intakes
                                WHERE company_id = $1 AND ($2::boolean OR branch_id = $3)
                                  AND stock_origin = 'opening'), 0))::int AS "openingStock",
                  (COUNT(*) FILTER (WHERE stock_origin = 'incoming')
                    + COALESCE((SELECT SUM(quantity_remaining) FROM dealer_motor_stock_intakes
                                WHERE company_id = $1 AND ($2::boolean OR branch_id = $3)
                                  AND stock_origin = 'incoming'), 0))::int AS "incomingStock",
                  (COUNT(*) FILTER (WHERE stock_status = 'in_inspection')
                    + COALESCE((SELECT SUM(quantity_remaining) FROM dealer_motor_stock_intakes
                                WHERE company_id = $1 AND ($2::boolean OR branch_id = $3)), 0))::int AS "awaitingInspection",
                  COUNT(*) FILTER (WHERE stock_status = 'reserved')::int AS "reservedStock",
                  COUNT(*) FILTER (WHERE stock_status = 'available')::int AS "availableStock",
                  COUNT(*) FILTER (WHERE stock_status = 'approved_for_delivery')::int AS "readyForDelivery",
                  COUNT(*) FILTER (WHERE stock_status = 'in_delivery')::int AS "inDelivery",
                  COUNT(*) FILTER (WHERE stock_status = 'delivered')::int AS "deliveredStock"
           FROM dealer_motor_units
           WHERE company_id = $1 AND ($2::boolean OR branch_id = $3)`,
          [req.user.company_id, canViewAllBranches, req.user.branch_id],
        );
        const intakes = await pool.query(
          `SELECT i.id, i.branch_id AS "branchId", b.name AS "branchName",
                  i.brand, i.model, i.model_code AS "modelCode", i.specification,
                  i.model_year AS "modelYear", i.color, i.color_code AS "colorCode",
                  i.stock_note AS "stockNote",
                  i.otr_price AS "otrPrice", i.stock_origin AS "stockOrigin",
                  i.vehicle_category AS "vehicleCategory",
                  i.receiving_invoice AS "receivingInvoice", i.supplier_name AS "supplierName",
                  i.quantity_received AS "quantityReceived",
                  i.quantity_remaining AS "quantityRemaining", i.status,
                  to_char(i.stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                  i.created_at AS "createdAt", actor.name AS "createdByName"
           FROM dealer_motor_stock_intakes i
           JOIN business_branches b ON b.id = i.branch_id AND b.company_id = i.company_id
           LEFT JOIN users actor ON actor.id = i.created_by AND actor.company_id = i.company_id
           WHERE i.company_id = $1 AND ($2::boolean OR i.branch_id = $3)
           ORDER BY i.created_at DESC LIMIT 1000`,
          [req.user.company_id, canViewAllBranches, req.user.branch_id],
        );
        const movements = await pool.query(
          `SELECT e.id, e.event_type AS "eventType", e.note, e.details,
                  e.created_at AS "createdAt", u.brand, u.model, u.specification,
                  u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                  b.name AS "branchName", actor.name AS "createdByName",
                  s.spk_number AS "spkNumber"
           FROM dealer_motor_unit_events e
           JOIN dealer_motor_units u ON u.id = e.unit_id AND u.company_id = e.company_id
           JOIN business_branches b ON b.id = u.branch_id AND b.company_id = u.company_id
           LEFT JOIN users actor ON actor.id = e.created_by AND actor.company_id = e.company_id
           LEFT JOIN dealer_motor_spks s ON s.id = e.spk_id AND s.company_id = e.company_id
           WHERE e.company_id = $1 AND ($2::boolean OR u.branch_id = $3)
           ORDER BY e.created_at DESC, e.id DESC LIMIT 500`,
          [req.user.company_id, canViewAllBranches, req.user.branch_id],
        );
        const intakeMovements = intakes.rows.map((intake) => ({
          id: `intake-${intake.id}`,
          eventType: 'received',
          note: `Penerimaan ${intake.quantityReceived} unit; ${intake.quantityRemaining} menunggu inspeksi.`,
          details: { quantityReceived: intake.quantityReceived, quantityRemaining: intake.quantityRemaining },
          quantity: intake.quantityReceived,
          createdAt: intake.createdAt,
          brand: intake.brand,
          model: intake.model,
          specification: intake.specification,
          frameNumber: null,
          branchName: intake.branchName,
          createdByName: intake.createdByName,
          spkNumber: null,
        }));
        const movementRows = [...movements.rows, ...intakeMovements]
          .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
          .slice(0, 500);
        res.json({
          units: result.rows,
          intakes: intakes.rows,
          summary: summary.rows[0],
          movements: movementRows,
        });
      } catch (error) {
        next(error);
      }
    });

  router.patch('/units/:id/pdi', authenticate, requireTenant, requireActiveTenant,
    requirePermission('pdiManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'Unit tidak valid.' });
      const { action } = req.body || {};
      if (!['start', 'save_checklist', 'complete'].includes(action)) {
        return res.status(400).json({ message: 'Tindakan PDI tidak valid.' });
      }
      const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
      if (note.length > 500) return res.status(400).json({ message: 'Catatan PDI maksimal 500 karakter.' });
      const frameNumber = typeof req.body.frameNumber === 'string'
        ? req.body.frameNumber.trim().toUpperCase() : '';
      const engineNumber = typeof req.body.engineNumber === 'string'
        ? req.body.engineNumber.trim().toUpperCase() : '';
      const checklistInput = req.body.checklist;
      if (action === 'complete'
        && (!frameNumber || frameNumber.length > 80 || !engineNumber || engineNumber.length > 80)) {
        return res.status(400).json({
          message: 'Verifikasi nomor rangka dan nomor mesin sebelum menyelesaikan PDI.',
        });
      }
      try {
        const result = await withTransaction(pool, async (client) => {
          const canViewAllBranches = req.user.permissions.includes('unitManage')
            || req.user.permissions.includes('branchManage');
          const current = await client.query(
            `SELECT id, branch_id AS "branchId", stock_status AS "stockStatus",
                    pdi_status AS "pdiStatus", frame_number AS "frameNumber",
                    engine_number AS "engineNumber"
             FROM dealer_motor_units
             WHERE id = $1 AND company_id = $2 AND ($3::boolean OR branch_id = $4)
             FOR UPDATE`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!current.rowCount) throw invalid('Unit tidak ditemukan atau di luar cabang Anda.', 404);
          const existing = current.rows[0];
          if (!existing.frameNumber || !existing.engineNumber) {
            throw invalid('Lengkapi nomor rangka dan nomor mesin sebelum memulai PDI.', 409);
          }
          const allowedStockStatuses = ['available', 'reserved', 'approved_for_delivery'];
          if (!allowedStockStatuses.includes(existing.stockStatus)) {
            throw invalid('PDI hanya dapat dilakukan pada unit stok yang belum dikirim.', 409);
          }
          const activeSpk = await client.query(
            `SELECT status, waybill_status AS "waybillStatus", id,
                    waybill_number AS "waybillNumber", details
             FROM dealer_motor_spks
             WHERE company_id = $1 AND unit_id = $2
               AND status IN ('SUBMITTED', 'APPROVAL SVP', 'DISETUJUI')
             ORDER BY created_at DESC
             LIMIT 1`,
            [req.user.company_id, req.params.id],
          );
          if (activeSpk.rowCount
            && (activeSpk.rows[0].status !== 'DISETUJUI'
              || activeSpk.rows[0].waybillStatus !== 'APPROVED')) {
            throw invalid('PDI dapat dimulai setelah Surat Jalan disetujui ADH.', 409);
          }
          const hasApprovedWaybill = Boolean(
            activeSpk.rowCount
            && activeSpk.rows[0].status === 'DISETUJUI'
            && activeSpk.rows[0].waybillStatus === 'APPROVED'
            && activeSpk.rows[0].waybillNumber,
          );
          if (action === 'save_checklist' && !hasApprovedWaybill) {
            throw invalid('Checklist PDI hanya dapat disimpan setelah Surat Jalan disetujui ADH.', 409);
          }
          if (action === 'save_checklist'
            && !['in_progress', 'completed'].includes(existing.pdiStatus)) {
            throw invalid('Mulai PDI sebelum menyimpan checklist kelengkapan.', 409);
          }
          const checklist = action === 'save_checklist' || (action === 'complete' && hasApprovedWaybill)
            ? normalizeWaybillPdiChecklist(checklistInput)
            : null;
          if ((action === 'save_checklist' || (action === 'complete' && hasApprovedWaybill)) && !checklist) {
            throw invalid('Pilih Ya atau Tidak untuk setiap item kelengkapan PDI.');
          }
          if (action === 'complete' && hasApprovedWaybill
            && !isWaybillPdiChecklistComplete(checklist)) {
            throw invalid('Semua kelengkapan harus ditandai Ya sebelum unit dapat diserahkan kepada driver.', 409);
          }
          if (action === 'start' && existing.pdiStatus !== 'pending') {
            throw invalid('PDI hanya dapat dimulai dari status menunggu.', 409);
          }
          if (action === 'complete' && existing.pdiStatus !== 'in_progress') {
            throw invalid('Mulai PDI sebelum menyelesaikan inspeksi.', 409);
          }
          const nextStatus = action === 'start'
            ? 'in_progress'
            : action === 'complete' ? 'completed' : existing.pdiStatus;
          const updated = await client.query(
            `UPDATE dealer_motor_units
             SET frame_number = CASE WHEN $4::boolean THEN $5 ELSE frame_number END,
                 engine_number = CASE WHEN $4::boolean THEN $6 ELSE engine_number END,
                 pdi_status = $1, status_updated_at = now(), updated_at = now()
             WHERE id = $2 AND company_id = $3
             RETURNING id, branch_id AS "branchId", stock_status AS "stockStatus",
                       pdi_status AS "pdiStatus",
                       frame_number AS "frameNumber", engine_number AS "engineNumber"`,
            [nextStatus, req.params.id, req.user.company_id, action === 'complete', frameNumber, engineNumber],
          );
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              req.user.company_id,
              req.params.id,
              req.user.id,
              action === 'start' ? 'pdi_started'
                : action === 'complete' ? 'pdi_completed' : 'pdi_checklist_updated',
              action === 'start' ? 'PDI dimulai'
                : action === 'complete' ? (note || 'PDI selesai')
                  : (note || 'Checklist kelengkapan Surat Jalan diperbarui'),
              JSON.stringify({
                ...(note ? { note } : {}),
                ...(action === 'complete' ? { frameNumber, engineNumber } : {}),
                ...(checklist ? { pdiChecklist: checklist } : {}),
              }),
            ],
          );
          let waybillDetails;
          let pdiChecklistComplete = false;
          let deliveryStatus = null;
          if (checklist && hasApprovedWaybill) {
            const completedAt = new Date().toISOString();
            const passed = isWaybillPdiChecklistComplete(checklist);
            const previousWaybillDetails = activeSpk.rows[0].details?.waybillDetails;
            const checklistDetails = {
              pdiChecklist: checklist,
              pdiChecklistComplete: passed,
              pdiChecklistUpdatedAt: completedAt,
              pdiChecklistUpdatedBy: req.user.name || req.user.email || 'PDI',
              pdiNote: note,
              ...(action === 'complete' ? {
                pdiCompletedAt: completedAt,
                pdiCompletedBy: req.user.name || req.user.email || 'PDI',
                frameNumber,
                engineNumber,
              } : {}),
            };
            const releaseForDelivery = action === 'complete'
              || (existing.pdiStatus === 'completed' && passed);
            const updatedSpk = await client.query(
              `UPDATE dealer_motor_spks
               SET delivery_status = CASE WHEN $4::boolean THEN 'ready' ELSE NULL END,
                   details = jsonb_set(
                     COALESCE(details, '{}'::jsonb),
                     '{waybillDetails}',
                     CASE WHEN jsonb_typeof(details->'waybillDetails') = 'object'
                       THEN details->'waybillDetails' ELSE '{}'::jsonb END || $3::jsonb,
                     true
                   ),
                   updated_at = now()
               WHERE id = $1 AND company_id = $2
                 AND status = 'DISETUJUI' AND waybill_status = 'APPROVED'
                 AND waybill_number IS NOT NULL
               RETURNING details->'waybillDetails' AS "waybillDetails",
                         delivery_status AS "deliveryStatus"`,
              [activeSpk.rows[0].id, req.user.company_id, JSON.stringify(checklistDetails), releaseForDelivery],
            );
            if (!updatedSpk.rowCount) throw invalid('Surat Jalan berubah; muat ulang sebelum memperbarui PDI.', 409);
            waybillDetails = updatedSpk.rows[0].waybillDetails
              || { ...(previousWaybillDetails || {}), ...checklistDetails };
            pdiChecklistComplete = passed;
            deliveryStatus = updatedSpk.rows[0].deliveryStatus;
          }
          return {
            unit: {
              ...updated.rows[0],
              ...(checklist ? {
                pdiChecklist: waybillDetails.pdiChecklist,
                pdiChecklistComplete,
                waybillDetails,
              } : {}),
            },
            ...(waybillDetails ? { waybillDetails, deliveryStatus } : {}),
          };
        });
        res.json(result);
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat pada unit lain.' });
        }
        next(error);
      }
    });

  router.post('/units', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage'), async (req, res, next) => {
      try {
        const unit = normalizeUnit(req.body);
        const branch = await pool.query(
          'SELECT id, name FROM business_branches WHERE id = $1 AND company_id = $2 AND active = true',
          [unit.branchId, req.user.company_id],
        );
        if (!branch.rowCount) return res.status(400).json({ message: 'Cabang unit motor tidak valid.' });
        if (unit.identifiersPending) {
          const intake = await pool.query(
            `INSERT INTO dealer_motor_stock_intakes
               (company_id, branch_id, created_by, brand, model, model_code, specification, model_year,
                color, color_code, stock_note, otr_price, stock_origin, stock_entry_date, vehicle_category,
                receiving_invoice, supplier_name, quantity_received, quantity_remaining)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
             RETURNING id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                       specification, model_year AS "modelYear", color, color_code AS "colorCode",
                       stock_note AS "stockNote", otr_price AS "otrPrice",
                       stock_origin AS "stockOrigin",
                       to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                       vehicle_category AS "vehicleCategory",
                       receiving_invoice AS "receivingInvoice", supplier_name AS "supplierName",
                       quantity_received AS "quantityReceived",
                       quantity_remaining AS "quantityRemaining", status,
                       created_at AS "createdAt"`,
            [req.user.company_id, unit.branchId, req.user.id, unit.brand, unit.model,
              unit.modelCode, unit.specification, unit.modelYear, unit.color, unit.colorCode,
              unit.stockNote, unit.otrPrice, unit.stockOrigin, unit.stockEntryDate,
              unit.vehicleCategory, unit.receivingInvoice, unit.supplierName, unit.quantity],
          );
          const savedIntake = {
            ...intake.rows[0],
            branchName: branch.rows[0].name,
            createdByName: req.user.name,
          };
          res.status(201).json({
            intake: savedIntake,
            movement: {
              ...savedIntake,
              id: `intake-${savedIntake.id}`,
              eventType: 'received',
              note: `Penerimaan ${savedIntake.quantityReceived} unit; menunggu inspeksi.`,
              details: { quantityReceived: savedIntake.quantityReceived },
              quantity: savedIntake.quantityReceived,
              createdAt: savedIntake.createdAt,
              spkNumber: null,
            },
          });
          return;
        }
        const result = await withTransaction(pool, async (client) => {
          const inserted = await client.query(
            `INSERT INTO dealer_motor_units
               (company_id, branch_id, created_by, brand, model, model_code, specification, model_year,
                color, color_code, stock_note, frame_number, engine_number, otr_price, stock_origin,
                stock_entry_date, vehicle_category, receiving_invoice, supplier_name)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
             RETURNING id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                       specification, model_year AS "modelYear", color, color_code AS "colorCode",
                       stock_note AS "stockNote", frame_number AS "frameNumber",
                       engine_number AS "engineNumber", otr_price AS "otrPrice",
                       stock_origin AS "stockOrigin", stock_status AS "stockStatus",
                       vehicle_category AS "vehicleCategory",
                       receiving_invoice AS "receivingInvoice",
                       supplier_name AS "supplierName",
                       to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                       status_updated_at AS "statusUpdatedAt", created_at AS "createdAt"`,
            [req.user.company_id, unit.branchId, req.user.id, unit.brand, unit.model,
              unit.modelCode, unit.specification, unit.modelYear, unit.color, unit.colorCode,
              unit.stockNote, unit.frameNumber, unit.engineNumber, unit.otrPrice,
              unit.stockOrigin, unit.stockEntryDate, unit.vehicleCategory,
              unit.receivingInvoice, unit.supplierName],
          );
          const event = await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, unit_id AS "unitId", event_type AS "eventType",
                       note, details, created_at AS "createdAt"`,
            [req.user.company_id, inserted.rows[0].id, req.user.id, unit.stockOrigin,
              unit.stockOrigin === 'opening' ? 'Saldo stok awal' : 'Motor masuk'],
          );
          return { ...inserted.rows[0], movement: event.rows[0] };
        });
        const { movement, ...insertedUnit } = result;
        res.status(201).json({
          unit: { ...insertedUnit, branchName: branch.rows[0].name },
          movement: {
            ...movement,
            ...insertedUnit,
            branchName: branch.rows[0].name,
            createdByName: req.user.name,
            spkNumber: null,
          },
        });
      } catch (error) {
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat di workspace ini.' });
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.post('/units/bulk', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage'), async (req, res, next) => {
      try {
        const rows = req.body?.units;
        if (!Array.isArray(rows) || rows.length < 1 || rows.length > 200) {
          return res.status(400).json({ message: 'Impor harus berisi 1 sampai 200 unit.' });
        }
        const units = rows.map((row, index) => {
          try {
            const unit = normalizeUnit({ ...row, quantity: 1, identifiersPending: false });
            if (!unit.frameNumber || !unit.engineNumber) {
              throw invalid('Nomor rangka dan nomor mesin wajib diisi untuk setiap unit.');
            }
            return unit;
          } catch (error) {
            if (error.status) throw invalid(`Baris ${index + 2}: ${error.message}`);
            throw error;
          }
        });
        const frameNumbers = new Set();
        const engineNumbers = new Set();
        for (const unit of units) {
          const frameNumber = unit.frameNumber.toUpperCase();
          const engineNumber = unit.engineNumber.toUpperCase();
          if (frameNumbers.has(frameNumber) || engineNumbers.has(engineNumber)) {
            throw invalid('File impor berisi nomor rangka atau nomor mesin yang duplikat.');
          }
          frameNumbers.add(frameNumber);
          engineNumbers.add(engineNumber);
        }
        const branchId = units[0].branchId;
        if (units.some((unit) => unit.branchId !== branchId)) {
          throw invalid('Semua unit dalam satu impor harus berasal dari cabang yang sama.');
        }
        const branch = await pool.query(
          'SELECT id, name FROM business_branches WHERE id = $1 AND company_id = $2 AND active = true',
          [branchId, req.user.company_id],
        );
        if (!branch.rowCount) return res.status(400).json({ message: 'Cabang unit motor tidak valid.' });
        const result = await withTransaction(pool, async (client) => {
          const createdUnits = [];
          const movements = [];
          for (const unit of units) {
            const inserted = await client.query(
              `INSERT INTO dealer_motor_units
                 (company_id, branch_id, created_by, brand, model, model_code, specification, model_year,
                  color, color_code, stock_note, frame_number, engine_number, otr_price, stock_origin,
                  stock_entry_date, vehicle_category, receiving_invoice, supplier_name)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
               RETURNING id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                         specification, model_year AS "modelYear", color, color_code AS "colorCode",
                         stock_note AS "stockNote", frame_number AS "frameNumber",
                         engine_number AS "engineNumber", otr_price AS "otrPrice",
                         stock_origin AS "stockOrigin", stock_status AS "stockStatus",
                         vehicle_category AS "vehicleCategory",
                         receiving_invoice AS "receivingInvoice",
                         supplier_name AS "supplierName",
                         to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                         status_updated_at AS "statusUpdatedAt", created_at AS "createdAt"`,
              [req.user.company_id, unit.branchId, req.user.id, unit.brand, unit.model,
                unit.modelCode, unit.specification, unit.modelYear, unit.color, unit.colorCode,
                unit.stockNote, unit.frameNumber, unit.engineNumber, unit.otrPrice,
                unit.stockOrigin, unit.stockEntryDate, unit.vehicleCategory,
                unit.receivingInvoice, unit.supplierName],
            );
            const savedUnit = { ...inserted.rows[0], branchName: branch.rows[0].name };
            const event = await client.query(
              `INSERT INTO dealer_motor_unit_events
                 (company_id, unit_id, created_by, event_type, note)
               VALUES ($1, $2, $3, $4, $5)
               RETURNING id, unit_id AS "unitId", event_type AS "eventType",
                         note, details, created_at AS "createdAt"`,
              [req.user.company_id, savedUnit.id, req.user.id, unit.stockOrigin,
                unit.stockOrigin === 'opening' ? 'Saldo stok awal' : 'Motor masuk'],
            );
            createdUnits.push(savedUnit);
            movements.push({
              ...event.rows[0],
              ...savedUnit,
              quantity: 1,
              branchName: branch.rows[0].name,
              createdByName: req.user.name,
              spkNumber: null,
            });
          }
          return { units: createdUnits, movements };
        });
        res.status(201).json(result);
      } catch (error) {
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat di workspace ini.' });
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.post('/intakes/:id/units', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage', 'pdiManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'Penerimaan stok tidak valid.' });
      const frameNumber = typeof req.body.frameNumber === 'string'
        ? req.body.frameNumber.trim().toUpperCase() : '';
      const engineNumber = typeof req.body.engineNumber === 'string'
        ? req.body.engineNumber.trim().toUpperCase() : '';
      if (!frameNumber || frameNumber.length > 80 || !engineNumber || engineNumber.length > 80) {
        return res.status(400).json({ message: 'Nomor rangka dan nomor mesin wajib diisi.' });
      }
      try {
        const result = await withTransaction(pool, async (client) => {
          const canViewAllBranches = req.user.permissions.includes('unitManage')
            || req.user.permissions.includes('branchManage');
          const intakeResult = await client.query(
            `SELECT id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                    specification, model_year AS "modelYear", color,
                    color_code AS "colorCode", stock_note AS "stockNote", otr_price AS "otrPrice",
                    stock_origin AS "stockOrigin",
                    to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                    vehicle_category AS "vehicleCategory",
                    receiving_invoice AS "receivingInvoice", supplier_name AS "supplierName",
                    quantity_remaining AS "quantityRemaining"
             FROM dealer_motor_stock_intakes
             WHERE id = $1 AND company_id = $2 AND status = 'pending'
               AND ($3::boolean OR branch_id = $4)
             FOR UPDATE`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!intakeResult.rowCount || intakeResult.rows[0].quantityRemaining < 1) {
            throw invalid('Penerimaan ini tidak memiliki unit yang menunggu inspeksi.', 409);
          }
          const intake = intakeResult.rows[0];
          const inserted = await client.query(
            `INSERT INTO dealer_motor_units
               (company_id, branch_id, created_by, brand, model, model_code, specification, model_year,
                color, color_code, stock_note, frame_number, engine_number, otr_price, stock_origin, stock_entry_date,
                vehicle_category, receiving_invoice, supplier_name, stock_intake_id, inspection_status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, 'inspected')
             RETURNING id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                       specification, model_year AS "modelYear", color, color_code AS "colorCode",
                       stock_note AS "stockNote", frame_number AS "frameNumber",
                       engine_number AS "engineNumber", otr_price AS "otrPrice",
                       stock_origin AS "stockOrigin", stock_status AS "stockStatus",
                       inspection_status AS "inspectionStatus", vehicle_category AS "vehicleCategory",
                       stock_intake_id AS "stockIntakeId",
                       receiving_invoice AS "receivingInvoice", supplier_name AS "supplierName",
                       to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                       status_updated_at AS "statusUpdatedAt", created_at AS "createdAt"`,
            [req.user.company_id, intake.branchId, req.user.id, intake.brand, intake.model,
              intake.modelCode, intake.specification, intake.modelYear, intake.color,
              intake.colorCode, intake.stockNote, frameNumber, engineNumber,
              intake.otrPrice, intake.stockOrigin, intake.stockEntryDate, intake.vehicleCategory,
              intake.receivingInvoice, intake.supplierName, intake.id],
          );
          const remaining = intake.quantityRemaining - 1;
          const updatedIntake = await client.query(
            `UPDATE dealer_motor_stock_intakes
             SET quantity_remaining = $1, status = $2, updated_at = now()
             WHERE id = $3 AND company_id = $4
             RETURNING id, quantity_received AS "quantityReceived",
                       quantity_remaining AS "quantityRemaining", status`,
            [remaining, remaining === 0 ? 'completed' : 'pending', req.params.id, req.user.company_id],
          );
          const event = await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note)
             VALUES ($1, $2, $3, 'inspection_completed', 'Inspeksi selesai; nomor rangka dan mesin telah dicatat.')
             RETURNING id, event_type AS "eventType", note, details, created_at AS "createdAt"`,
            [req.user.company_id, inserted.rows[0].id, req.user.id],
          );
          const branch = await client.query(
            'SELECT name FROM business_branches WHERE id = $1 AND company_id = $2',
            [intake.branchId, req.user.company_id],
          );
          const unit = { ...inserted.rows[0], branchName: branch.rows[0].name };
          return {
            unit,
            intake: { id: req.params.id, ...updatedIntake.rows[0] },
            movement: {
              ...event.rows[0],
              ...unit,
              createdByName: req.user.name,
              spkNumber: null,
            },
          };
        });
        res.status(201).json(result);
      } catch (error) {
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat di workspace ini.' });
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/units/:id/inspection', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage', 'pdiManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'Unit tidak valid.' });
      const frameNumber = typeof req.body.frameNumber === 'string'
        ? req.body.frameNumber.trim().toUpperCase() : '';
      const engineNumber = typeof req.body.engineNumber === 'string'
        ? req.body.engineNumber.trim().toUpperCase() : '';
      if (!frameNumber || frameNumber.length > 80 || !engineNumber || engineNumber.length > 80) {
        return res.status(400).json({ message: 'Nomor rangka dan nomor mesin wajib diisi.' });
      }
      try {
        const result = await withTransaction(pool, async (client) => {
          const canViewAllBranches = req.user.permissions.includes('unitManage')
            || req.user.permissions.includes('branchManage');
          const activeSpk = await client.query(
            `SELECT id, unit_id AS "unitId", status
             FROM dealer_motor_spks
             WHERE company_id = $1 AND unit_id = $2
               AND status IN ('SUBMITTED', 'VERIFIKASI ADMIN', 'APPROVAL SVP', 'DISETUJUI')
             FOR UPDATE`,
            [req.user.company_id, req.params.id],
          );
          const current = await client.query(
            `SELECT u.id, u.branch_id AS "branchId", b.name AS "branchName",
                    u.brand, u.model, u.model_code AS "modelCode",
                    u.model_year AS "modelYear", u.color,
                    u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                    u.stock_status AS "stockStatus", u.inspection_status AS "inspectionStatus"
             FROM dealer_motor_units u
             JOIN business_branches b ON b.id = u.branch_id AND b.company_id = u.company_id
             WHERE u.id = $1 AND u.company_id = $2
               AND ($3::boolean OR u.branch_id = $4)
             FOR UPDATE OF u`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!current.rowCount) throw invalid('Unit tidak ditemukan atau di luar cabang Anda.', 404);
          const unit = current.rows[0];
          if (unit.frameNumber || unit.engineNumber) {
            throw invalid('Identitas unit ini sudah tercatat.', 409);
          }
          if (!['available', 'reserved', 'approved_for_delivery'].includes(unit.stockStatus)) {
            throw invalid('Identitas unit tidak dapat diubah pada status stok ini.', 409);
          }
          const matchingUnits = await client.query(
            `SELECT id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                    model_year AS "modelYear", color,
                    frame_number AS "frameNumber", engine_number AS "engineNumber",
                    stock_status AS "stockStatus"
             FROM dealer_motor_units
             WHERE company_id = $1 AND id <> $2
               AND (upper(frame_number) = $3 OR upper(engine_number) = $4)
             FOR UPDATE`,
            [req.user.company_id, req.params.id, frameNumber, engineNumber],
          );
          if (matchingUnits.rowCount) {
            const matchingUnit = matchingUnits.rows.find((candidate) => (
              candidate.frameNumber?.toUpperCase() === frameNumber
              && candidate.engineNumber?.toUpperCase() === engineNumber
            ));
            if (!matchingUnit) {
              throw invalid('Nomor rangka atau nomor mesin cocok sebagian dengan unit stok lain.', 409);
            }
            if (!activeSpk.rowCount || !['reserved', 'approved_for_delivery'].includes(unit.stockStatus)) {
              throw invalid('Nomor rangka dan mesin sudah terdaftar pada unit stok lain yang tidak dapat dialihkan.', 409);
            }
            const sameModel = (left, right) => String(left || '').trim().toUpperCase()
              === String(right || '').trim().toUpperCase();
            if (matchingUnit.branchId !== unit.branchId
              || !sameModel(matchingUnit.brand, unit.brand)
              || !sameModel(matchingUnit.model, unit.model)
              || matchingUnit.modelYear !== unit.modelYear
              || !sameModel(matchingUnit.color, unit.color)
              || (matchingUnit.modelCode && unit.modelCode
                && !sameModel(matchingUnit.modelCode, unit.modelCode))) {
              throw invalid('Unit dengan nomor tersebut memiliki cabang atau model yang berbeda dari SPK.', 409);
            }
            if (matchingUnit.stockStatus !== 'available') {
              throw invalid('Unit dengan nomor tersebut tidak tersedia untuk dialihkan dari stok.', 409);
            }
            const movedSpk = await client.query(
              `UPDATE dealer_motor_spks
               SET unit_id = $1, updated_at = now()
               WHERE id = $2 AND company_id = $3 AND unit_id = $4
               RETURNING id, unit_id AS "unitId"`,
              [matchingUnit.id, activeSpk.rows[0].id, req.user.company_id, unit.id],
            );
            if (!movedSpk.rowCount) throw invalid('SPK sudah berubah; muat ulang lalu coba lagi.', 409);
            const released = await client.query(
              `UPDATE dealer_motor_units
               SET stock_status = 'available', status_updated_at = now(), updated_at = now()
               WHERE id = $1 AND company_id = $2 AND stock_status = $3
               RETURNING id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                         model_year AS "modelYear", color, frame_number AS "frameNumber",
                         engine_number AS "engineNumber", stock_status AS "stockStatus",
                         inspection_status AS "inspectionStatus",
                         status_updated_at AS "statusUpdatedAt"`,
              [unit.id, req.user.company_id, unit.stockStatus],
            );
            if (!released.rowCount) throw invalid('Unit SPK sudah berubah status; muat ulang lalu coba lagi.', 409);
            const reassigned = await client.query(
              `UPDATE dealer_motor_units
               SET stock_status = $1, inspection_status = 'inspected',
                   status_updated_at = now(), updated_at = now()
               WHERE id = $2 AND company_id = $3 AND stock_status = 'available'
               RETURNING id, branch_id AS "branchId", brand, model,
                         model_code AS "modelCode", specification,
                         model_year AS "modelYear", color, color_code AS "colorCode",
                         stock_note AS "stockNote", frame_number AS "frameNumber",
                         engine_number AS "engineNumber", otr_price AS "otrPrice",
                         stock_origin AS "stockOrigin", stock_status AS "stockStatus",
                         vehicle_category AS "vehicleCategory",
                         receiving_invoice AS "receivingInvoice",
                         supplier_name AS "supplierName",
                         inspection_status AS "inspectionStatus",
                         pdi_status AS "pdiStatus",
                         to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                         status_updated_at AS "statusUpdatedAt", created_at AS "createdAt"`,
              [unit.stockStatus, matchingUnit.id, req.user.company_id],
            );
            if (!reassigned.rowCount) throw invalid('Unit yang cocok sudah berubah status; muat ulang lalu coba lagi.', 409);
            const releasedEvent = await client.query(
              `INSERT INTO dealer_motor_unit_events
                 (company_id, unit_id, spk_id, created_by, event_type, note)
               VALUES ($1, $2, $3, $4, 'reservation_released',
                       'SPK dialihkan ke unit dengan nomor rangka dan mesin yang sesuai')
               RETURNING id, event_type AS "eventType", note, created_at AS "createdAt"`,
              [req.user.company_id, unit.id, activeSpk.rows[0].id, req.user.id],
            );
            const assignedEvent = await client.query(
              `INSERT INTO dealer_motor_unit_events
                 (company_id, unit_id, spk_id, created_by, event_type, note)
               VALUES ($1, $2, $3, $4, $5, 'Unit yang sesuai nomor rangka dan mesin dialihkan ke SPK')
               RETURNING id, event_type AS "eventType", note, created_at AS "createdAt"`,
              [req.user.company_id, matchingUnit.id, activeSpk.rows[0].id, req.user.id,
                unit.stockStatus === 'approved_for_delivery' ? 'spk_approved' : 'reserved_for_spk'],
            );
            const releasedUnit = {
              ...released.rows[0],
              branchName: unit.branchName,
            };
            const assignedUnit = {
              ...reassigned.rows[0],
              branchName: unit.branchName,
            };
            return {
              unit: assignedUnit,
              releasedUnit,
              spk: { ...movedSpk.rows[0], pdiStatus: assignedUnit.pdiStatus },
              reassigned: true,
              movement: {
                ...assignedEvent.rows[0],
                ...assignedUnit,
                branchName: unit.branchName,
                createdByName: req.user.name,
                quantity: 1,
                spkNumber: null,
              },
              releasedMovement: {
                ...releasedEvent.rows[0],
                ...releasedUnit,
                branchName: unit.branchName,
                createdByName: req.user.name,
                quantity: 1,
                spkNumber: null,
              },
            };
          }
          const updated = await client.query(
            `UPDATE dealer_motor_units
             SET frame_number = $1, engine_number = $2, inspection_status = 'inspected',
                 status_updated_at = now(), updated_at = now()
             WHERE id = $3 AND company_id = $4
             RETURNING id, branch_id AS "branchId", frame_number AS "frameNumber",
                       engine_number AS "engineNumber", inspection_status AS "inspectionStatus",
                       stock_status AS "stockStatus", status_updated_at AS "statusUpdatedAt"`,
            [frameNumber, engineNumber, req.params.id, req.user.company_id],
          );
          const event = await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note)
             VALUES ($1, $2, $3, 'inspection_completed',
                     'Nomor rangka dan mesin telah dicatat setelah SPK dibuat')
             RETURNING id, event_type AS "eventType", note, created_at AS "createdAt"`,
            [req.user.company_id, req.params.id, req.user.id],
          );
          return {
            unit: { ...unit, ...updated.rows[0] },
            movement: {
              ...event.rows[0],
              ...updated.rows[0],
              branchName: unit.branchName,
              createdByName: req.user.name,
              quantity: 1,
              spkNumber: null,
            },
          };
        });
        res.json(result);
      } catch (error) {
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat di workspace ini.' });
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.get('/spks', authenticate, requireTenant, requireActiveTenant, async (req, res, next) => {
    const scope = String(req.query.scope || 'all');
    const requiredPermissions = {
      all: ['spkViewAll'],
      mine: ['spkViewOwn'],
      verify: ['spkVerify'],
      approval: ['spkApprove'],
      waybillManage: ['waybillManage'],
      waybillApproval: ['waybillApprove'],
      waybillCollection: ['waybillManage', 'waybillApprove'],
    }[scope];
    if (!requiredPermissions) return res.status(400).json({ message: 'Filter SPK tidak valid.' });
    if (!requiredPermissions.some((permission) => req.user.permissions.includes(permission))) {
      return res.status(403).json({ message: 'Akses daftar SPK tidak diizinkan.' });
    }
    const scopeClause = {
      all: 'true',
      mine: 's.submitted_by = $2',
      verify: "s.status = 'SUBMITTED'",
      approval: "s.status = 'APPROVAL SVP'",
      waybillManage: "s.status = 'DISETUJUI' AND s.unit_id IS NOT NULL AND ($2::boolean OR s.branch_id = $3)",
      waybillApproval: "s.waybill_status = 'PENDING_APPROVAL'",
      waybillCollection: "s.waybill_number IS NOT NULL AND ($2::boolean OR s.branch_id = $3)",
    }[scope];
    try {
      if (scope === 'verify') {
        const settings = await pool.query(
          `SELECT default_spk_verifier_id AS "defaultSpkVerifierId"
           FROM dealer_motor_workflow_settings WHERE company_id = $1`,
          [req.user.company_id],
        );
        if (settings.rows[0]?.defaultSpkVerifierId !== req.user.id) {
          return res.status(403).json({ message: 'Akun ini bukan verifikator default SPK.' });
        }
      }
      const canViewAllBranches = req.user.permissions.includes('unitManage')
        || req.user.permissions.includes('branchManage')
        || (scope === 'waybillCollection' && req.user.permissions.includes('waybillApprove'));
      const queryValues = scope === 'mine'
        ? [req.user.company_id, req.user.id]
        : ['waybillManage', 'waybillCollection'].includes(scope)
          ? [req.user.company_id, canViewAllBranches, req.user.branch_id]
          : [req.user.company_id];
      const result = await pool.query(
        `SELECT s.id, s.spk_number AS "spkNumber", s.customer_name AS "customerName",
                s.customer_nik AS "customerNik",
                s.customer_phone AS "customerPhone", s.customer_address AS "customerAddress",
                COALESCE(sales_user.name, s.sales_name) AS "salesName",
                s.sales_user_id AS "salesUserId", s.amount, s.status,
                to_char(s.created_at, 'DD Mon YYYY') AS "createdDate",
                to_char(s.created_at, 'YYYY-MM-DD') AS "saleDate",
                s.details ->> 'paymentType' AS "paymentType",
                s.details ->> 'leasing' AS leasing,
                s.unit_id AS "unitId", s.branch_id AS "branchId", b.name AS "branchName", s.details,
                s.delivery_status AS "deliveryStatus", s.driver_id AS "driverId",
                s.waybill_number AS "waybillNumber", s.waybill_issued_at AS "waybillIssuedAt",
                s.waybill_status AS "waybillStatus",
                s.waybill_rejection_reason AS "waybillRejectionReason",
                s.delivery_scheduled_at AS "deliveryScheduledAt",
                u.pdi_status AS "pdiStatus",
                COALESCE((
                  SELECT jsonb_agg(jsonb_build_object(
                    'previousScheduledAt', h.previous_scheduled_at,
                    'scheduledAt', h.scheduled_at,
                    'createdAt', h.created_at,
                    'changedByName', actor.name
                  ) ORDER BY h.created_at DESC)
                  FROM dealer_motor_delivery_schedule_history h
                  LEFT JOIN users actor
                    ON actor.id = h.changed_by AND actor.company_id = h.company_id
                  WHERE h.company_id = s.company_id AND h.spk_id = s.id
                ), '[]'::jsonb) AS "deliveryScheduleHistory",
                driver.name AS "driverName", s.delivery_latitude AS "deliveryLatitude",
                s.delivery_longitude AS "deliveryLongitude", s.delivered_at AS "deliveredAt",
                u.brand, u.model, u.model_code AS "modelCode", u.specification,
                u.model_year AS "modelYear",
                u.color, u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                u.otr_price AS "otrPrice"
         FROM dealer_motor_spks s
         LEFT JOIN dealer_motor_units u ON u.id = s.unit_id AND u.company_id = s.company_id
         JOIN business_branches b ON b.id = s.branch_id AND b.company_id = s.company_id
         LEFT JOIN users sales_user
           ON sales_user.id = s.sales_user_id AND sales_user.company_id = s.company_id
         LEFT JOIN users driver ON driver.id = s.driver_id AND driver.company_id = s.company_id
         WHERE s.company_id = $1 AND ${scopeClause}
         ORDER BY s.created_at DESC LIMIT 1000`,
        queryValues,
      );
      const spks = result.rows.map(shapeSpk);
      res.json({
        spks: ['waybillApproval', 'waybillManage', 'waybillCollection'].includes(scope)
          ? spks.map((spk) => ({
            ...spk,
            customerNik: '',
            details: {},
            ...(scope === 'waybillApproval'
              || (scope === 'waybillCollection' && !req.user.permissions.includes('waybillManage'))
              ? { customerPhone: '', customerAddress: '' }
              : {}),
          }))
          : spks,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/salespeople', authenticate, requireTenant, requireActiveTenant,
    requirePermission('salesManage', 'spkCreate'), async (req, res, next) => {
      try {
        const canViewAllBranches = req.user.permissions.includes('branchManage');
        const result = await pool.query(
          `SELECT u.id, u.name, u.branch_id AS "branchId", b.name AS "branchName"
           FROM users u
           LEFT JOIN business_branches b
             ON b.id = u.branch_id AND b.company_id = u.company_id
           WHERE u.company_id = $1 AND u.role = ANY($4::text[]) AND u.active = true
             AND ($2::boolean OR u.branch_id = $3)
           ORDER BY lower(u.name), u.id`,
          [req.user.company_id, canViewAllBranches, req.user.branch_id, dealerSalesRoles],
        );
        res.json({ salespeople: result.rows });
      } catch (error) {
        next(error);
      }
    });

  router.get('/sales-targets', authenticate, requireTenant, requireActiveTenant,
    requirePermission('targetManage'), async (req, res, next) => {
      const month = String(req.query.month || '');
      const periodStart = `${month}-01`;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !validDate(periodStart)) {
        return res.status(400).json({ message: 'Periode target tidak valid.' });
      }
      const canViewAllBranches = req.user.permissions.includes('branchManage');
      try {
        const [targets, salespeople] = await Promise.all([
          pool.query(
            `SELECT t.id, to_char(t.period_start, 'YYYY-MM') AS month,
                    t.scope_type AS "scopeType", t.branch_id AS "branchId",
                    b.name AS "branchName", t.sales_name AS "salesName",
                    t.unit_target AS "unitTarget", t.revenue_target AS "revenueTarget",
                    COALESCE(actual.unit_count, 0)::int AS "actualUnitCount",
                    COALESCE(actual.revenue, 0)::text AS "actualRevenue"
             FROM dealer_motor_sales_targets t
             LEFT JOIN business_branches b
               ON b.id = t.branch_id AND b.company_id = t.company_id
             LEFT JOIN LATERAL (
               SELECT COUNT(*)::int AS unit_count, COALESCE(SUM(s.amount), 0) AS revenue
               FROM dealer_motor_spks s
               LEFT JOIN users sales_user
                 ON sales_user.id = s.sales_user_id AND sales_user.company_id = s.company_id
               WHERE s.company_id = t.company_id
                 AND s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')
                 AND s.created_at >= (t.period_start::timestamp AT TIME ZONE 'Asia/Jakarta')
                 AND s.created_at < ((t.period_start + interval '1 month')::timestamp
                                     AT TIME ZONE 'Asia/Jakarta')
                 AND (t.branch_id IS NULL OR s.branch_id = t.branch_id)
                 AND ($3::boolean OR s.branch_id = $4)
                 AND (t.sales_name IS NULL OR lower(btrim(COALESCE(sales_user.name, s.sales_name)))
                   = lower(btrim(t.sales_name)))
             ) actual ON true
             WHERE t.company_id = $1 AND t.period_start = $2::date
               AND ($3::boolean OR t.branch_id IS NULL OR t.branch_id = $4)
             ORDER BY t.scope_type, b.name NULLS FIRST, t.sales_name NULLS FIRST`,
            [req.user.company_id, periodStart, canViewAllBranches, req.user.branch_id],
          ),
          pool.query(
            `SELECT u.name
             FROM users u
             WHERE u.company_id = $1 AND u.role = ANY($4::text[]) AND u.active = true
               AND ($2::boolean OR u.branch_id = $3)
             UNION
             SELECT DISTINCT COALESCE(sales_user.name, s.sales_name) AS name
             FROM dealer_motor_spks s
             LEFT JOIN users sales_user
               ON sales_user.id = s.sales_user_id AND sales_user.company_id = s.company_id
             WHERE s.company_id = $1 AND ($2::boolean OR s.branch_id = $3)
             ORDER BY name`,
            [req.user.company_id, canViewAllBranches, req.user.branch_id, dealerSalesRoles],
          ),
        ]);
        res.json({ month, targets: targets.rows, salespeople: salespeople.rows.map((row) => row.name) });
      } catch (error) {
        next(error);
      }
    });

  router.put('/sales-targets', authenticate, requireTenant, requireActiveTenant,
    requirePermission('targetManage'), async (req, res, next) => {
      const {
        month,
        scopeType,
        branchId: requestedBranchId,
        salesName: requestedSalesName,
        unitTarget: rawUnitTarget,
        revenueTarget: rawRevenueTarget,
      } = req.body || {};
      const periodStart = `${String(month || '')}-01`;
      const validScopeTypes = ['company', 'branch', 'salesperson', 'branch_salesperson'];
      const needsBranch = ['branch', 'branch_salesperson'].includes(scopeType);
      const needsSalesperson = ['salesperson', 'branch_salesperson'].includes(scopeType);
      const branchId = needsBranch ? String(requestedBranchId || '') : null;
      const salesName = needsSalesperson
        ? (typeof requestedSalesName === 'string' ? requestedSalesName.trim() : '')
        : null;
      const unitTarget = Number(rawUnitTarget);
      const revenueTarget = Number(rawRevenueTarget);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))
        || !validDate(periodStart)
        || !validScopeTypes.includes(scopeType)
        || (needsBranch && !uuidPattern.test(branchId))
        || (needsSalesperson && (!salesName || salesName.length > 160))
        || !Number.isSafeInteger(unitTarget) || unitTarget < 0
        || !Number.isSafeInteger(revenueTarget) || revenueTarget < 0) {
        return res.status(400).json({ message: 'Data target penjualan tidak valid.' });
      }
      const canManageAllBranches = req.user.permissions.includes('branchManage');
      if (!canManageAllBranches && ['company', 'salesperson'].includes(scopeType)) {
        return res.status(403).json({ message: 'Cakupan target seluruh perusahaan hanya dapat diatur pengelola workspace.' });
      }
      if (branchId && !canManageAllBranches && branchId !== req.user.branch_id) {
        return res.status(403).json({ message: 'Anda hanya dapat mengatur target cabang sendiri.' });
      }
      try {
        if (branchId) {
          const branch = await pool.query(
            'SELECT id FROM business_branches WHERE id = $1 AND company_id = $2',
            [branchId, req.user.company_id],
          );
          if (!branch.rowCount) return res.status(404).json({ message: 'Cabang tidak ditemukan di workspace ini.' });
        }
        const scopeKey = scopeType === 'company'
          ? 'company'
          : scopeType === 'branch'
            ? `branch:${branchId}`
            : scopeType === 'salesperson'
              ? `sales:${salesName.toLowerCase()}`
              : `branch:${branchId}:sales:${salesName.toLowerCase()}`;
        const result = await pool.query(
          `INSERT INTO dealer_motor_sales_targets
             (company_id, period_start, scope_type, scope_key, branch_id, sales_name,
              unit_target, revenue_target, created_by, updated_by)
           VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $9)
           ON CONFLICT (company_id, period_start, scope_key)
           DO UPDATE SET scope_type = EXCLUDED.scope_type,
                         branch_id = EXCLUDED.branch_id,
                         sales_name = EXCLUDED.sales_name,
                         unit_target = EXCLUDED.unit_target,
                         revenue_target = EXCLUDED.revenue_target,
                         updated_by = EXCLUDED.updated_by,
                         updated_at = now()
           RETURNING id`,
          [
            req.user.company_id, periodStart, scopeType, scopeKey, branchId, salesName,
            unitTarget, revenueTarget, req.user.id,
          ],
        );
        res.json({ id: result.rows[0].id, month, scopeType, branchId, salesName, unitTarget, revenueTarget });
      } catch (error) {
        next(error);
      }
    });

  router.get('/sales-report', authenticate, requireTenant, requireActiveTenant,
    requirePermission('reportsView'), async (req, res, next) => {
      const from = String(req.query.from || '');
      const to = String(req.query.to || '');
      const requestedBranchId = String(req.query.branchId || '');
      if (!validDate(from) || !validDate(to) || from > to) {
        return res.status(400).json({ message: 'Rentang tanggal laporan tidak valid.' });
      }
      if (requestedBranchId && !uuidPattern.test(requestedBranchId)) {
        return res.status(400).json({ message: 'Filter cabang tidak valid.' });
      }
      const canViewAllBranches = req.user.permissions.includes('branchManage');
      if (!canViewAllBranches && !req.user.branch_id) {
        return res.status(403).json({ message: 'Akun ini belum memiliki cabang untuk melihat laporan.' });
      }
      if (!canViewAllBranches && requestedBranchId && requestedBranchId !== req.user.branch_id) {
        return res.status(403).json({ message: 'Anda hanya dapat melihat laporan cabang sendiri.' });
      }
      const branchId = canViewAllBranches ? (requestedBranchId || null) : req.user.branch_id;
      try {
        if (requestedBranchId) {
          const branch = await pool.query(
            'SELECT id FROM business_branches WHERE id = $1 AND company_id = $2',
            [requestedBranchId, req.user.company_id],
          );
          if (!branch.rowCount) return res.status(404).json({ message: 'Cabang tidak ditemukan di workspace ini.' });
        }
        const params = [req.user.company_id, from, to, branchId];
        const dateBounds = `s.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
          AND s.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
          AND ($4::uuid IS NULL OR s.branch_id = $4)`;
        const [summary, daily, branches, salespeople, records] = await Promise.all([
          pool.query(
            `SELECT COUNT(*)::int AS "spkCount",
                    COUNT(*) FILTER (WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI'))::int
                      AS "salesCount",
                    COALESCE(SUM(s.amount) FILTER (
                      WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')), 0)::text AS revenue,
                    COUNT(*) FILTER (WHERE s.status = 'SELESAI')::int AS "deliveredCount",
                    COUNT(*) FILTER (WHERE s.status = 'DITOLAK')::int AS "rejectedCount",
                    COUNT(*) FILTER (WHERE s.status IN ('SUBMITTED', 'APPROVAL SVP'))::int AS "pendingCount"
             FROM dealer_motor_spks s
             WHERE s.company_id = $1 AND ${dateBounds}`,
            params,
          ),
          pool.query(
            `SELECT to_char(s.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS date,
                    COUNT(*)::int AS "spkCount",
                    COUNT(*) FILTER (WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI'))::int
                      AS "salesCount",
                    COALESCE(SUM(s.amount) FILTER (
                      WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')), 0)::text AS revenue
             FROM dealer_motor_spks s
             WHERE s.company_id = $1 AND ${dateBounds}
             GROUP BY date ORDER BY date`,
            params,
          ),
          pool.query(
            `SELECT s.branch_id AS "branchId", b.name AS "branchName",
                    COUNT(*)::int AS "spkCount",
                    COUNT(*) FILTER (WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI'))::int
                      AS "salesCount",
                    COALESCE(SUM(s.amount) FILTER (
                      WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')), 0)::text AS revenue
             FROM dealer_motor_spks s
             JOIN business_branches b ON b.id = s.branch_id AND b.company_id = s.company_id
             WHERE s.company_id = $1 AND ${dateBounds}
             GROUP BY s.branch_id, b.name
             ORDER BY COALESCE(SUM(s.amount) FILTER (
               WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')), 0) DESC, b.name`,
            params,
          ),
          pool.query(
            `SELECT COALESCE(sales_user.name, s.sales_name) AS "salesName",
                    s.branch_id AS "branchId", b.name AS "branchName",
                    COUNT(*)::int AS "spkCount",
                    COUNT(*) FILTER (WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI'))::int
                      AS "salesCount",
                    COALESCE(SUM(s.amount) FILTER (
                      WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')), 0)::text AS revenue
             FROM dealer_motor_spks s
             JOIN business_branches b ON b.id = s.branch_id AND b.company_id = s.company_id
             LEFT JOIN users sales_user
               ON sales_user.id = s.sales_user_id AND sales_user.company_id = s.company_id
             WHERE s.company_id = $1 AND ${dateBounds}
             GROUP BY COALESCE(sales_user.name, s.sales_name), s.branch_id, b.name
             ORDER BY COALESCE(SUM(s.amount) FILTER (
               WHERE s.status IN ('DISETUJUI', 'DALAM PENGIRIMAN', 'SELESAI')), 0) DESC,
               COALESCE(sales_user.name, s.sales_name)`,
            params,
          ),
          pool.query(
            `SELECT s.id, s.spk_number AS "spkNumber", s.customer_name AS "customerName",
                    COALESCE(sales_user.name, s.sales_name) AS "salesName",
                    s.sales_user_id AS "salesUserId", s.status, s.amount,
                    to_char(s.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS date,
                    b.name AS "branchName",
                    COALESCE(u.brand, s.details ->> 'brand', 'Honda') AS brand,
                    COALESCE(u.model, s.details ->> 'model', s.details ->> 'motor') AS model,
                    COALESCE(u.specification, s.details ->> 'specification') AS specification
             FROM dealer_motor_spks s
             JOIN business_branches b ON b.id = s.branch_id AND b.company_id = s.company_id
             LEFT JOIN dealer_motor_units u ON u.id = s.unit_id AND u.company_id = s.company_id
             LEFT JOIN users sales_user
               ON sales_user.id = s.sales_user_id AND sales_user.company_id = s.company_id
             WHERE s.company_id = $1 AND ${dateBounds}
             ORDER BY s.created_at DESC, s.id DESC LIMIT 1000`,
            params,
          ),
        ]);
        res.json({
          from,
          to,
          branchId,
          summary: summary.rows[0],
          daily: daily.rows,
          branches: branches.rows,
          salespeople: salespeople.rows,
          records: records.rows,
        });
      } catch (error) {
        next(error);
      }
    });

  router.post('/spks', authenticate, requireTenant, requireActiveTenant,
    requirePermission('spkCreate'), receiveSpkDocuments, async (req, res, next) => {
      const {
        unitId, stockIntakeId, customerName, customerNik, customerPhone, customerAddress,
        salesUserId,
      } = req.body;
      let details;
      try {
        details = typeof req.body.details === 'string'
          ? JSON.parse(req.body.details)
          : req.body.details;
      } catch {
        return res.status(400).json({ message: 'Data SPK tidak valid.' });
      }
      const isIndent = details?.deliveryOrderStatus === 'INDENT';
      const hasUnitId = uuidPattern.test(String(unitId || ''));
      const hasStockIntakeId = uuidPattern.test(String(stockIntakeId || ''));
      const hasRawStockReference = Boolean(String(unitId || '').trim() || String(stockIntakeId || '').trim());
      const requiredTextFields = [
        ['deliveryOrderStatus', 20],
        ['marketing', 120],
        ['occupation', 120],
        ['socialMedia', 200],
        ['stnkName', 160],
        ['motor', 200],
        ['color', 80],
        ['purchaseType', 40],
        ['paymentMethod', 40],
        ['shippingMethod', 40],
        ['ownershipCount', 20],
      ];
      const textFieldsAreValid = Array.isArray(requiredTextFields)
        && requiredTextFields.every(([field, maxLength]) => (
          typeof details?.[field] === 'string'
          && details[field].trim().length > 0
          && details[field].trim().length <= maxLength
        ));
      const amountFields = [
        'otrPrice', 'dpPricelist', 'installment', 'discount', 'depositPaid', 'bookingFee',
      ];
      const amountsAreValid = amountFields.every((field) => {
        const value = details?.[field];
        if (value === '' || value === null || value === undefined) return false;
        const amount = Number(value);
        return Number.isSafeInteger(amount) && amount >= 0 && amount <= 1000000000;
      });
      const tenor = Number(details?.tenor);
      const indentModelYear = Number(details?.modelYear);
      const normalizedNik = typeof customerNik === 'string' && customerNik ? customerNik.trim() : '';
      const email = typeof details?.email === 'string' ? details.email.trim().toLowerCase() : '';
      const shareLocation = typeof details?.shareLocation === 'string'
        ? details.shareLocation.trim()
        : '';
      let validShareLocation = !shareLocation;
      if (shareLocation) {
        try {
          const parsedLocation = new URL(shareLocation);
          validShareLocation = ['http:', 'https:'].includes(parsedLocation.protocol);
        } catch {
          validShareLocation = false;
        }
      }
      if ((!isIndent && hasUnitId === hasStockIntakeId)
        || (isIndent && hasRawStockReference)
        || typeof customerName !== 'string' || !customerName.trim() || customerName.trim().length > 160
        || (normalizedNik && !/^\d{16}$/.test(normalizedNik))
        || typeof customerPhone !== 'string' || !/^\+?[0-9][0-9\s()-]{7,29}$/.test(customerPhone.trim())
        || typeof customerAddress !== 'string' || !customerAddress.trim() || customerAddress.trim().length > 500
        || (salesUserId && !uuidPattern.test(String(salesUserId)))
        || !details || typeof details !== 'object' || Array.isArray(details)
        || !validDate(details.date)
        || !textFieldsAreValid
        || !['KIRIM', 'INDENT'].includes(details.deliveryOrderStatus)
        || (isIndent && (!Number.isInteger(indentModelYear)
          || indentModelYear < 1980 || indentModelYear > 2100))
        || !spkPurchaseTypes.has(details.purchaseType)
        || !spkPaymentMethods.has(details.paymentMethod)
        || !['Dikirim', 'Diambil Sendiri'].includes(details.shippingMethod)
        || !['1', '2', 'Lebih Dari 2'].includes(details.ownershipCount)
        || !amountsAreValid
        || !Number.isSafeInteger(tenor) || tenor < 1 || tenor > 120
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
        || !validShareLocation
        || (details.purchaseType === 'TUNAI' && !req.files?.paymentProof?.length)) {
        return res.status(400).json({ message: 'Data SPK tidak valid.' });
      }
      for (const [field, maxLength] of [
        ['program', 200], ['orderSource', 200], ['mediatorName', 200], ['notes', 500],
      ]) {
        if (details[field] !== undefined
          && (typeof details[field] !== 'string' || details[field].trim().length > maxLength)) {
          return res.status(400).json({ message: 'Data SPK tidak valid.' });
        }
      }
      if (details.mediatorFee !== undefined && details.mediatorFee !== '') {
        const mediatorFee = Number(details.mediatorFee);
        if (!Number.isSafeInteger(mediatorFee) || mediatorFee < 0 || mediatorFee > 1000000000) {
          return res.status(400).json({ message: 'Data SPK tidak valid.' });
        }
      }
      if (!req.files?.ktp?.length || !req.files?.kk?.length) {
        return res.status(400).json({ message: 'Upload KTP dan Kartu Keluarga wajib diisi.' });
      }

      const storedDocumentPaths = [];
      try {
        const documentFiles = [];
        for (const field of spkDocumentFields) {
          const file = req.files?.[field]?.[0];
          if (!file) continue;
          const detectedType = await fileTypeFromBuffer(file.buffer);
          const extension = spkDocumentTypes.get(detectedType?.mime);
          if (!extension || (!spkImageDocumentTypes.has(detectedType.mime)
            && (!['kk', 'poLeasing'].includes(field)
              || !spkOfficeDocumentTypes.has(detectedType.mime)))) {
            throw invalid('Gunakan dokumen PDF atau gambar yang valid.');
          }
          documentFiles.push({ field, file, extension, mimeType: detectedType.mime });
        }
        const documentDirectory = resolve(privateSpkDirectory, req.user.company_id);
        await mkdir(documentDirectory, { recursive: true });
        const attachments = {};
        for (const document of documentFiles) {
          const fileName = `${randomUUID()}.${document.extension}`;
          const storedPath = resolve(documentDirectory, fileName);
          storedDocumentPaths.push(storedPath);
          await writeFile(storedPath, document.file.buffer, { flag: 'wx', mode: 0o640 });
          attachments[document.field] = { fileName, mimeType: document.mimeType };
        }
        details = {
          ...details,
          email,
          shareLocation,
          otrPrice: Number(details.otrPrice),
          dpPricelist: Number(details.dpPricelist),
          installment: Number(details.installment),
          tenor,
          discount: Number(details.discount),
          depositPaid: Number(details.depositPaid),
          bookingFee: Number(details.bookingFee),
          mediatorFee: details.mediatorFee ? Number(details.mediatorFee) : 0,
          paymentType: details.purchaseType === 'TUNAI' ? 'CASH' : 'CREDIT',
          leasing: details.purchaseType === 'TUNAI' ? '' : details.purchaseType,
          promo: details.program || '',
          downPayment: Number(details.depositPaid),
          receiptAmount: Number(details.depositPaid),
          attachments,
        };
        const result = await withTransaction(pool, async (client) => {
          let unit = null;
          let intake = null;
          let branchId;
          let branchName;
          if (isIndent) {
            const branchResult = await client.query(
              `SELECT id, name
               FROM business_branches
               WHERE company_id = $1 AND ($2::uuid IS NULL OR id = $2)
               ORDER BY is_primary DESC
               LIMIT 1`,
              [req.user.company_id, req.user.branch_id || null],
            );
            if (!branchResult.rowCount) throw invalid('Cabang untuk SPK inden tidak ditemukan.', 409);
            branchId = branchResult.rows[0].id;
            branchName = branchResult.rows[0].name;
          } else if (hasStockIntakeId) {
            const intakeResult = await client.query(
              `SELECT i.id, i.branch_id AS "branchId", b.name AS "branchName",
                      i.brand, i.model, i.model_code AS "modelCode", i.specification,
                      i.model_year AS "modelYear", i.color, i.color_code AS "colorCode",
                      i.stock_note AS "stockNote", i.otr_price AS "otrPrice",
                      i.stock_origin AS "stockOrigin",
                      i.stock_entry_date AS "stockEntryDate",
                      i.vehicle_category AS "vehicleCategory",
                      i.receiving_invoice AS "receivingInvoice",
                      i.supplier_name AS "supplierName",
                      i.quantity_remaining AS "quantityRemaining"
               FROM dealer_motor_stock_intakes i
               JOIN business_branches b ON b.id = i.branch_id AND b.company_id = i.company_id
               WHERE i.id = $1 AND i.company_id = $2 AND i.status = 'pending'
                 AND i.quantity_remaining > 0
                 AND ($3::boolean OR i.branch_id = $4)
               FOR UPDATE OF i`,
              [stockIntakeId, req.user.company_id,
                req.user.permissions.includes('unitManage'), req.user.branch_id],
            );
            if (!intakeResult.rowCount) {
              throw invalid('Penerimaan stok tidak memiliki unit yang dapat dipesan.', 409);
            }
            const stockIntake = intakeResult.rows[0];
            const insertedUnit = await client.query(
              `INSERT INTO dealer_motor_units
                 (company_id, branch_id, created_by, brand, model, model_code, specification, model_year,
                  color, color_code, stock_note, frame_number, engine_number, otr_price, stock_origin,
                  stock_entry_date, vehicle_category, receiving_invoice, supplier_name, stock_intake_id,
                  stock_status, inspection_status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, NULL, $12, $13, $14, $15, $16, $17,
                       'available', 'pending')
               RETURNING id, branch_id AS "branchId", brand, model, model_code AS "modelCode",
                         specification, model_year AS "modelYear", color,
                         color_code AS "colorCode", stock_note AS "stockNote",
                         frame_number AS "frameNumber",
                         engine_number AS "engineNumber", otr_price AS "otrPrice",
                         stock_origin AS "stockOrigin", stock_status AS "stockStatus",
                         inspection_status AS "inspectionStatus",
                         vehicle_category AS "vehicleCategory", stock_intake_id AS "stockIntakeId",
                         receiving_invoice AS "receivingInvoice", supplier_name AS "supplierName",
                         to_char(stock_entry_date, 'YYYY-MM-DD') AS "stockEntryDate",
                         status_updated_at AS "statusUpdatedAt", created_at AS "createdAt"`,
              [req.user.company_id, stockIntake.branchId, req.user.id, stockIntake.brand,
                stockIntake.model, stockIntake.modelCode, stockIntake.specification,
                stockIntake.modelYear, stockIntake.color, stockIntake.colorCode,
                stockIntake.stockNote, stockIntake.otrPrice, stockIntake.stockOrigin,
                stockIntake.stockEntryDate, stockIntake.vehicleCategory,
                stockIntake.receivingInvoice, stockIntake.supplierName, stockIntake.id],
            );
            unit = { ...insertedUnit.rows[0], branchName: stockIntake.branchName };
            const remaining = stockIntake.quantityRemaining - 1;
            const updatedIntake = await client.query(
              `UPDATE dealer_motor_stock_intakes
               SET quantity_remaining = $1, status = $2, updated_at = now()
               WHERE id = $3 AND company_id = $4
               RETURNING id, quantity_received AS "quantityReceived",
                         quantity_remaining AS "quantityRemaining", status`,
              [remaining, remaining === 0 ? 'completed' : 'pending',
                stockIntake.id, req.user.company_id],
            );
            intake = { id: stockIntake.id, ...updatedIntake.rows[0] };
          } else {
            const unitResult = await client.query(
              `SELECT u.id, u.branch_id AS "branchId", b.name AS "branchName",
                      u.brand, u.model, u.specification, u.model_year AS "modelYear",
                      u.color, u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                      u.otr_price AS "otrPrice", u.stock_status AS "stockStatus"
               FROM dealer_motor_units u
               JOIN business_branches b ON b.id = u.branch_id AND b.company_id = u.company_id
               WHERE u.id = $1 AND u.company_id = $2
                 AND ($3::boolean OR u.branch_id = $4)
               FOR UPDATE OF u`,
              [unitId, req.user.company_id,
                req.user.permissions.includes('unitManage'), req.user.branch_id],
            );
            if (!unitResult.rowCount || unitResult.rows[0].stockStatus !== 'available') {
              throw invalid('Unit motor tidak tersedia untuk SPK.', 409);
            }
            unit = unitResult.rows[0];
          }
          if (!isIndent) {
            branchId = unit.branchId;
            branchName = unit.branchName;
          }
          const selectedSalesId = isDealerSalesRole(req.user.role) ? req.user.id : (salesUserId || null);
          let salesperson = null;
          if (selectedSalesId) {
            const salesResult = await client.query(
              `SELECT id, name, branch_id AS "branchId"
               FROM users
               WHERE id = $1 AND company_id = $2 AND role = ANY($3::text[]) AND active = true
               FOR SHARE`,
              [selectedSalesId, req.user.company_id, dealerSalesRoles],
            );
            if (!salesResult.rowCount) throw invalid('Marketing yang dipilih tidak aktif.', 400);
            salesperson = salesResult.rows[0];
            if (!req.user.permissions.includes('branchManage')
              && salesperson.branchId !== branchId) {
              throw invalid('Marketing yang dipilih harus ditempatkan pada cabang unit SPK.', 400);
            }
          }
          if (!isIndent) {
            const submittedMotor = normalizeSpkLabel(details.motor);
            const inventoryMotor = normalizeSpkLabel(`${unit.model} ${unit.specification}`);
            if (submittedMotor !== inventoryMotor && !submittedMotor.startsWith(`${inventoryMotor} `)) {
              throw invalid('Motor yang dipilih tidak sesuai dengan stok tersedia.', 409);
            }
            if (normalizeSpkLabel(details.color) !== normalizeSpkLabel(unit.color)) {
              throw invalid('Warna motor yang dipilih tidak sesuai dengan stok tersedia.', 409);
            }
          }
          const storedDetails = {
            ...details,
            marketing: isDealerSalesRole(req.user.role) ? req.user.name : details.marketing.trim(),
            motor: details.motor.trim(),
            color: details.color.trim(),
            brand: unit?.brand || details.brand || 'Honda',
            model: unit?.model || details.model || details.motor.trim(),
            specification: unit?.specification || details.specification || '',
            modelYear: unit?.modelYear || indentModelYear,
            frameNumber: unit?.frameNumber || '',
            engineNumber: unit?.engineNumber || '',
            receiptCity: branchName,
          };
          const spkNumber = await allocateSpkNumber(client, req.user.company_id, details.date);
          const inserted = await client.query(
            `INSERT INTO dealer_motor_spks
               (company_id, branch_id, unit_id, spk_number, submitted_by, sales_user_id, sales_name,
                customer_name, customer_nik, customer_phone, customer_address, amount, details)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
             RETURNING id, spk_number AS "spkNumber", customer_name AS "customerName",
                       customer_phone AS "customerPhone", customer_address AS "customerAddress",
                       sales_user_id AS "salesUserId", sales_name AS "salesName", amount, status,
                       to_char(created_at, 'DD Mon YYYY') AS "createdDate",
                       unit_id AS "unitId", branch_id AS "branchId", details,
                       delivery_status AS "deliveryStatus", driver_id AS "driverId",
                       delivery_latitude AS "deliveryLatitude",
                       delivery_longitude AS "deliveryLongitude", delivered_at AS "deliveredAt"`,
            [req.user.company_id, branchId, unit?.id || null, spkNumber, req.user.id,
              salesperson?.id || null, storedDetails.marketing,
              customerName.trim(), normalizedNik, customerPhone.trim(), customerAddress.trim(),
              details.otrPrice, JSON.stringify(storedDetails)],
          );
          let reserved = null;
          let movement = null;
          if (unit) {
            reserved = await client.query(
              `UPDATE dealer_motor_units
               SET stock_status = 'reserved', status_updated_at = now(), updated_at = now()
               WHERE id = $1 AND company_id = $2 AND stock_status = 'available'
               RETURNING id, stock_status AS "stockStatus", status_updated_at AS "statusUpdatedAt"`,
              [unit.id, req.user.company_id],
            );
            if (!reserved.rowCount) throw invalid('Unit motor sudah dipakai pada SPK lain.', 409);
            movement = await client.query(
              `INSERT INTO dealer_motor_unit_events
                 (company_id, unit_id, spk_id, created_by, event_type, note)
               VALUES ($1, $2, $3, $4, 'reserved_for_spk', 'Unit direservasi untuk SPK menunggu verifikasi')
               RETURNING id, event_type AS "eventType", note, details, created_at AS "createdAt"`,
              [req.user.company_id, unit.id, inserted.rows[0].id, req.user.id],
            );
          }
          return {
            spk: shapeSpk({ ...(unit || {}), ...inserted.rows[0], unitId: unit?.id || null, branchId, branchName }),
            unit: unit ? { ...unit, ...reserved.rows[0] } : null,
            intake,
            unitStatus: reserved?.rows?.[0] || null,
            movement: movement ? {
              ...movement.rows[0],
              ...unit,
              branchName: unit.branchName,
              createdByName: req.user.name,
              spkNumber,
            } : null,
          };
        });
        res.status(201).json(result);
      } catch (error) {
        await Promise.all(storedDocumentPaths.map((filePath) => unlink(filePath).catch((unlinkError) => {
          if (unlinkError.code !== 'ENOENT') throw unlinkError;
        })));
        if (error.code === '23505') return res.status(409).json({ message: 'Nomor SPK sudah digunakan.' });
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.get('/spks/:id/attachments/:field', authenticate, requireTenant, requireActiveTenant,
    requirePermission('spkViewAll', 'spkViewOwn'), async (req, res, next) => {
      try {
        const { id, field } = req.params;
        if (!uuidPattern.test(id) || !spkDocumentFields.includes(field)) {
          return res.status(404).json({ message: 'Dokumen SPK tidak ditemukan.' });
        }
        const canViewAll = req.user.permissions.includes('spkViewAll');
        const result = await pool.query(
          `SELECT details -> 'attachments' -> $3 AS attachment
           FROM dealer_motor_spks
           WHERE id = $1 AND company_id = $2
             AND ($4::boolean OR submitted_by = $5)`,
          [id, req.user.company_id, field, canViewAll, req.user.id],
        );
        const attachment = result.rows[0]?.attachment;
        if (!attachment || typeof attachment.fileName !== 'string'
          || !/^[0-9a-f-]{36}\.(pdf|jpg|png|webp|gif|heic|heif|tif|bmp|doc|docx)$/i.test(attachment.fileName)) {
          return res.status(404).json({ message: 'Dokumen SPK tidak ditemukan.' });
        }
        const filePath = resolve(privateSpkDirectory, req.user.company_id, attachment.fileName);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.type(attachment.mimeType || 'application/octet-stream');
        res.download(filePath, `spk-${field}.${attachment.fileName.split('.').pop()}`, (error) => {
          if (error) next(error);
        });
      } catch (error) {
        next(error);
      }
    });

  router.patch('/spks/:id/verify', authenticate, requireTenant, requireActiveTenant,
    requirePermission('spkVerify'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      try {
        const settings = await pool.query(
          `SELECT default_spk_verifier_id AS "defaultSpkVerifierId"
           FROM dealer_motor_workflow_settings WHERE company_id = $1`,
          [req.user.company_id],
        );
        if (settings.rows[0]?.defaultSpkVerifierId !== req.user.id) {
          throw invalid('Super Admin belum menetapkan akun ini sebagai verifikator default SPK.', 403);
        }
        const result = await pool.query(
          `UPDATE dealer_motor_spks
           SET status = 'APPROVAL SVP', verified_by = $1, updated_at = now()
           WHERE id = $2 AND company_id = $3 AND status = 'SUBMITTED'
           RETURNING spk_number AS "spkNumber", status`,
          [req.user.id, req.params.id, req.user.company_id],
        );
        if (!result.rowCount) return res.status(409).json({ message: 'SPK sudah diproses atau tidak ditemukan.' });
        res.json({ spk: result.rows[0] });
      } catch (error) {
        next(error);
      }
    });

  router.patch('/spks/:id/reject', authenticate, requireTenant, requireActiveTenant,
    requirePermission('spkVerify', 'spkApprove'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length > 300) return res.status(400).json({ message: 'Alasan penolakan terlalu panjang.' });
      try {
        const rejected = await withTransaction(pool, async (client) => {
          const result = await client.query(
            `SELECT id, unit_id AS "unitId", status
             FROM dealer_motor_spks
             WHERE id = $1 AND company_id = $2
             FOR UPDATE`,
            [req.params.id, req.user.company_id],
          );
          if (!result.rowCount) throw invalid('SPK tidak ditemukan.', 404);
          const spk = result.rows[0];
          if (spk.status === 'SUBMITTED') {
            const settings = await client.query(
              `SELECT default_spk_verifier_id AS "defaultSpkVerifierId"
               FROM dealer_motor_workflow_settings WHERE company_id = $1`,
              [req.user.company_id],
            );
            if (settings.rows[0]?.defaultSpkVerifierId !== req.user.id) {
              throw invalid('Hanya verifikator default yang dapat menolak SPK pada tahap ini.', 403);
            }
          }
          const canReject = (spk.status === 'SUBMITTED' && req.user.permissions.includes('spkVerify'))
            || (spk.status === 'APPROVAL SVP' && req.user.permissions.includes('spkApprove'));
          if (!canReject) throw invalid('SPK tidak dapat ditolak pada tahap ini.', 403);

          const updated = await client.query(
            `UPDATE dealer_motor_spks
             SET status = 'DITOLAK', updated_at = now()
             WHERE id = $1 AND company_id = $2 AND status = $3
             RETURNING id, spk_number AS "spkNumber", status`,
            [spk.id, req.user.company_id, spk.status],
          );
          if (!updated.rowCount) throw invalid('Status SPK sudah berubah.', 409);

          let unitStatus = null;
          if (spk.unitId) {
            const unit = await client.query(
              `SELECT id, stock_status AS "stockStatus"
               FROM dealer_motor_units
               WHERE id = $1 AND company_id = $2
               FOR UPDATE`,
              [spk.unitId, req.user.company_id],
            );
            if (!unit.rowCount) throw invalid('Unit motor tidak ditemukan.', 404);
            const otherPendingSpk = await client.query(
              `SELECT 1 FROM dealer_motor_spks
               WHERE company_id = $1 AND unit_id = $2 AND id <> $3
                 AND status IN ('SUBMITTED', 'APPROVAL SVP')
               LIMIT 1`,
              [req.user.company_id, spk.unitId, spk.id],
            );
            if (!otherPendingSpk.rowCount && unit.rows[0].stockStatus === 'reserved') {
              const released = await client.query(
                `UPDATE dealer_motor_units
                 SET stock_status = 'available', status_updated_at = now(), updated_at = now()
                 WHERE id = $1 AND company_id = $2 AND stock_status = 'reserved'
                 RETURNING stock_status AS "stockStatus", status_updated_at AS "statusUpdatedAt"`,
                [spk.unitId, req.user.company_id],
              );
              if (released.rowCount) {
                unitStatus = released.rows[0];
                await client.query(
                  `INSERT INTO dealer_motor_unit_events
                     (company_id, unit_id, spk_id, created_by, event_type, note, details)
                   VALUES ($1, $2, $3, $4, 'reservation_released',
                           'Unit dikembalikan ke stok setelah SPK ditolak', $5)`,
                  [req.user.company_id, spk.unitId, spk.id, req.user.id, JSON.stringify({ reason })],
                );
              }
            }
          }
          return { ...updated.rows[0], unitStatus };
        });
        res.json({ spk: rejected });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/spks/:id/approve', authenticate, requireTenant, requireActiveTenant,
    requirePermission('spkApprove'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      try {
        const result = await withTransaction(pool, async (client) => {
          const spkResult = await client.query(
            `SELECT id, spk_number AS "spkNumber", unit_id FROM dealer_motor_spks
             WHERE id = $1 AND company_id = $2 AND status = 'APPROVAL SVP'
             FOR UPDATE`,
            [req.params.id, req.user.company_id],
          );
          if (!spkResult.rowCount) throw invalid('SPK sudah diproses atau tidak ditemukan.', 409);
          if (!spkResult.rows[0].unit_id) {
            const approvedIndent = await client.query(
              `UPDATE dealer_motor_spks
               SET status = 'DISETUJUI', approved_by = $1, updated_at = now()
               WHERE id = $2 AND company_id = $3 AND status = 'APPROVAL SVP'
               RETURNING waybill_number AS "waybillNumber",
                         waybill_issued_at AS "waybillIssuedAt",
                         delivery_status AS "deliveryStatus"`,
              [req.user.id, req.params.id, req.user.company_id],
            );
            if (!approvedIndent.rowCount) throw invalid('Status SPK sudah berubah.', 409);
            return {
              id: spkResult.rows[0].id,
              spkNumber: spkResult.rows[0].spkNumber,
              ...approvedIndent.rows[0],
              status: 'DISETUJUI',
              waitingForStock: true,
            };
          }
          const unitResult = await client.query(
            `SELECT id FROM dealer_motor_units
             WHERE id = $1 AND company_id = $2 AND stock_status = 'reserved'
             FOR UPDATE`,
            [spkResult.rows[0].unit_id, req.user.company_id],
          );
          if (!unitResult.rowCount) throw invalid('Unit sudah digunakan oleh SPK lain.', 409);
          const updatedUnit = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'approved_for_delivery', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = 'reserved'
             RETURNING id`,
            [unitResult.rows[0].id, req.user.company_id],
          );
          if (!updatedUnit.rowCount) throw invalid('Unit motor sudah berubah status.', 409);
          const waybill = await client.query(
            `UPDATE dealer_motor_spks
             SET status = 'DISETUJUI', approved_by = $1, updated_at = now()
             WHERE id = $2 AND company_id = $3
             RETURNING waybill_number AS "waybillNumber",
                       waybill_issued_at AS "waybillIssuedAt",
                       delivery_status AS "deliveryStatus"`,
            [req.user.id, req.params.id, req.user.company_id],
          );
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, spk_id, created_by, event_type, note)
             VALUES ($1, $2, $3, $4, 'approved_for_delivery', 'SPK disetujui; menunggu driver')`,
            [req.user.company_id, unitResult.rows[0].id, req.params.id, req.user.id],
          );
          return {
            id: spkResult.rows[0].id,
            spkNumber: spkResult.rows[0].spkNumber,
            waybillNumber: waybill.rows[0].waybillNumber,
            waybillIssuedAt: waybill.rows[0].waybillIssuedAt,
            status: 'DISETUJUI',
            deliveryStatus: waybill.rows[0].deliveryStatus,
          };
        });
        res.json({ spk: result });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.post('/spks/:id/assign-stock', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id) || !uuidPattern.test(String(req.body?.unitId || ''))) {
        return res.status(400).json({ message: 'SPK dan unit stok harus valid.' });
      }
      try {
        const assigned = await withTransaction(pool, async (client) => {
          const currentResult = await client.query(
            `SELECT s.id, s.spk_number AS "spkNumber", s.customer_name AS "customerName",
                    s.customer_nik AS "customerNik", s.customer_phone AS "customerPhone",
                    s.customer_address AS "customerAddress", s.sales_name AS "salesName",
                    s.sales_user_id AS "salesUserId", s.amount, s.status,
                    to_char(s.created_at, 'DD Mon YYYY') AS "createdDate",
                    s.unit_id AS "unitId", s.branch_id AS "branchId", b.name AS "branchName",
                    s.details, s.delivery_status AS "deliveryStatus"
             FROM dealer_motor_spks s
             JOIN business_branches b ON b.id = s.branch_id AND b.company_id = s.company_id
             WHERE s.id = $1 AND s.company_id = $2
             FOR UPDATE OF s`,
            [req.params.id, req.user.company_id],
          );
          if (!currentResult.rowCount) throw invalid('SPK tidak ditemukan.', 404);
          const spk = currentResult.rows[0];
          if (!req.user.permissions.includes('branchManage') && spk.branchId !== req.user.branch_id) {
            throw invalid('Anda hanya dapat memilih stok dari cabang sendiri.', 403);
          }
          if (spk.unitId || spk.details?.deliveryOrderStatus !== 'INDENT'
            || !['SUBMITTED', 'APPROVAL SVP', 'DISETUJUI'].includes(spk.status)
            || spk.deliveryStatus || !spk.details?.motor || !spk.details?.color) {
            throw invalid('SPK inden ini tidak menunggu penempatan stok.', 409);
          }
          const unitResult = await client.query(
            `SELECT u.id, u.branch_id AS "branchId", b.name AS "branchName",
                    u.brand, u.model, u.specification, u.model_year AS "modelYear",
                    u.color, u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                    u.otr_price AS "otrPrice", u.stock_status AS "stockStatus",
                    u.pdi_status AS "pdiStatus"
             FROM dealer_motor_units u
             JOIN business_branches b ON b.id = u.branch_id AND b.company_id = u.company_id
             WHERE u.id = $1 AND u.company_id = $2 AND u.branch_id = $3
               AND u.stock_status = 'available'
             FOR UPDATE OF u`,
            [req.body.unitId, req.user.company_id, spk.branchId],
          );
          if (!unitResult.rowCount) throw invalid('Unit tidak tersedia pada cabang SPK ini.', 409);
          const unit = unitResult.rows[0];
          const requestedYear = spk.details.modelYear == null || spk.details.modelYear === ''
            ? null
            : Number(spk.details.modelYear);
          if (!indentModelMatchesStock(spk.details.motor, unit)
            || normalizeSpkLabel(spk.details.color) !== normalizeSpkLabel(unit.color)
            || (Number.isInteger(requestedYear) && requestedYear !== unit.modelYear)) {
            throw invalid('Model, tahun, atau warna unit tidak sesuai dengan SPK inden.', 409);
          }
          const stockStatus = spk.status === 'DISETUJUI' ? 'approved_for_delivery' : 'reserved';
          const reserved = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = $1, status_updated_at = now(), updated_at = now()
             WHERE id = $2 AND company_id = $3 AND stock_status = 'available'
             RETURNING stock_status AS "stockStatus", status_updated_at AS "statusUpdatedAt"`,
            [stockStatus, unit.id, req.user.company_id],
          );
          if (!reserved.rowCount) throw invalid('Unit motor sudah dipakai pada SPK lain.', 409);
          const updatedSpk = await client.query(
            `UPDATE dealer_motor_spks
             SET unit_id = $1, updated_at = now()
             WHERE id = $2 AND company_id = $3 AND unit_id IS NULL
             RETURNING unit_id AS "unitId"`,
            [unit.id, spk.id, req.user.company_id],
          );
          if (!updatedSpk.rowCount) throw invalid('SPK sudah mendapatkan unit lain.', 409);
          const eventType = stockStatus === 'approved_for_delivery'
            ? 'approved_for_delivery'
            : 'reserved_for_spk';
          const movement = await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, spk_id, created_by, event_type, note)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, event_type AS "eventType", note, details, created_at AS "createdAt"`,
            [
              req.user.company_id,
              unit.id,
              spk.id,
              req.user.id,
              eventType,
              stockStatus === 'approved_for_delivery'
                ? 'Unit stok ditetapkan pada SPK inden yang sudah disetujui'
                : 'Unit stok ditetapkan pada SPK inden',
            ],
          );
          const assignedSpk = shapeSpk({
            ...spk,
            ...unit,
            ...updatedSpk.rows[0],
            details: spk.details,
            unitId: unit.id,
          });
          return {
            spk: assignedSpk,
            unit: { ...unit, ...reserved.rows[0] },
            movement: {
              ...movement.rows[0],
              ...unit,
              createdByName: req.user.name,
              spkNumber: spk.spkNumber,
            },
          };
        });
        res.json(assigned);
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/spks/:id/indent-po-date', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      if (req.body?.poDate !== null && typeof req.body?.poDate !== 'string') {
        return res.status(400).json({ message: 'Tanggal PO tidak valid.' });
      }
      const poDate = typeof req.body.poDate === 'string' ? req.body.poDate.trim() : null;
      if (poDate && !validDate(poDate)) return res.status(400).json({ message: 'Tanggal PO tidak valid.' });
      try {
        const updated = await withTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT branch_id AS "branchId", details
             FROM dealer_motor_spks
             WHERE id = $1 AND company_id = $2
             FOR UPDATE`,
            [req.params.id, req.user.company_id],
          );
          if (!current.rowCount) throw invalid('SPK tidak ditemukan.', 404);
          if (current.rows[0].details?.deliveryOrderStatus !== 'INDENT') {
            throw invalid('Tanggal PO hanya dapat diubah pada SPK INDENT.', 409);
          }
          if (!req.user.permissions.includes('branchManage')
            && current.rows[0].branchId !== req.user.branch_id) {
            throw invalid('Anda hanya dapat mengubah data inden cabang sendiri.', 403);
          }
          const result = await client.query(
            `UPDATE dealer_motor_spks
             SET details = CASE
                   WHEN $1::text IS NULL THEN details - 'poDate'
                   ELSE jsonb_set(details, '{poDate}', to_jsonb($1::text), true)
                 END,
                 updated_at = now()
             WHERE id = $2 AND company_id = $3
             RETURNING id, details ->> 'poDate' AS "poDate"`,
            [poDate || null, req.params.id, req.user.company_id],
          );
          if (!result.rowCount) throw invalid('Tanggal PO tidak dapat disimpan.', 409);
          return result.rows[0];
        });
        res.json({ spk: updated });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.post('/spks/:id/waybill', authenticate, requireTenant, requireActiveTenant,
    requirePermission('waybillManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      try {
        const waybillDetails = req.body?.waybillDetails === undefined
          ? null
          : normalizeWaybillDetails(req.body.waybillDetails);
        const spk = await withTransaction(pool, async (client) => {
          const canViewAllBranches = req.user.permissions.includes('unitManage')
            || req.user.permissions.includes('branchManage');
          const current = await client.query(
            `SELECT s.id, s.spk_number AS "spkNumber", s.status,
                    s.waybill_number AS "waybillNumber", s.waybill_status AS "waybillStatus",
                    s.delivery_status AS "deliveryStatus", s.driver_id AS "driverId",
                    s.unit_id AS "unitId",
                    u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                    u.pdi_status AS "pdiStatus"
             FROM dealer_motor_spks s
             JOIN dealer_motor_units u ON u.id = s.unit_id AND u.company_id = s.company_id
             WHERE s.id = $1 AND s.company_id = $2
               AND ($3::boolean OR s.branch_id = $4)
             FOR UPDATE OF s, u`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!current.rowCount) throw invalid('SPK tidak ditemukan atau di luar cabang Anda.', 404);
          const row = current.rows[0];
          if (row.status !== 'DISETUJUI') {
            throw invalid('Surat jalan hanya dapat dibuat setelah SPK disetujui.', 409);
          }
          if (!waybillDetails && (!row.frameNumber || !row.engineNumber)) {
            throw invalid('Lengkapi nomor rangka dan nomor mesin unit sebelum membuat surat jalan.', 409);
          }
          if (waybillDetails) {
            if (row.deliveryStatus || row.driverId || row.pdiStatus === 'completed') {
              throw invalid('Nomor rangka dan mesin tidak dapat diubah setelah PDI atau pengiriman dimulai.', 409);
            }
            await updateWaybillUnitIdentifiers(
              client, req.user.company_id, row.unitId, waybillDetails,
            );
          }
          if (row.waybillStatus === 'PENDING_APPROVAL' || row.waybillStatus === 'APPROVED') {
            throw invalid('Surat jalan untuk SPK ini sudah dibuat atau telah disetujui.', 409);
          }
          const updated = await client.query(
            `UPDATE dealer_motor_spks
             SET details = CASE WHEN $4::jsonb IS NULL THEN COALESCE(details, '{}'::jsonb)
                                ELSE jsonb_set(COALESCE(details, '{}'::jsonb), '{waybillDetails}', $4::jsonb, true) END,
                 delivery_status = NULL, waybill_status = 'PENDING_APPROVAL',
                 waybill_number = COALESCE(waybill_number, 'SJ-' || substring(spk_number FROM 5)),
                 waybill_issued_at = now(), waybill_issued_by = $1,
                 waybill_approved_by = NULL, waybill_approved_at = NULL,
                 waybill_rejected_by = NULL, waybill_rejected_at = NULL,
                 waybill_rejection_reason = NULL, updated_at = now()
             WHERE id = $2 AND company_id = $3
               AND status = 'DISETUJUI'
               AND (waybill_status IS NULL OR waybill_status = 'REJECTED')
             RETURNING id, spk_number AS "spkNumber", status,
                       delivery_status AS "deliveryStatus",
                       waybill_number AS "waybillNumber",
                       waybill_issued_at AS "waybillIssuedAt",
                       waybill_status AS "waybillStatus",
                       details -> 'waybillDetails' AS "waybillDetails"`,
            [req.user.id, req.params.id, req.user.company_id, waybillDetails && JSON.stringify(waybillDetails)],
          );
          if (!updated.rowCount) throw invalid('SPK sudah berubah atau surat jalan telah dibuat.', 409);
          return { ...updated.rows[0], pdiStatus: row.pdiStatus };
        });
        res.json({ spk });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat pada unit lain.' });
        }
        next(error);
      }
    });

  router.post('/spks/:id/waybill/assign-stock', authenticate, requireTenant, requireActiveTenant,
    requirePermission('waybillManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id) || !uuidPattern.test(String(req.body?.unitId || ''))) {
        return res.status(400).json({ message: 'SPK dan unit stok harus valid.' });
      }
      if (!req.user.permissions.includes('unitManage')) {
        return res.status(403).json({ message: 'Akun ini tidak memiliki hak untuk mengganti unit stok.' });
      }
      try {
        const assigned = await withTransaction(pool, async (client) => {
          const currentResult = await client.query(
            `SELECT s.id, s.spk_number AS "spkNumber", s.status, s.unit_id AS "unitId",
                    s.branch_id AS "branchId", s.details, s.waybill_status AS "waybillStatus",
                    s.delivery_status AS "deliveryStatus", s.driver_id AS "driverId",
                    current_unit.brand, current_unit.model,
                    current_unit.specification, current_unit.model_year AS "modelYear",
                    current_unit.color, current_unit.stock_status AS "stockStatus"
             FROM dealer_motor_spks s
             JOIN dealer_motor_units current_unit
               ON current_unit.id = s.unit_id AND current_unit.company_id = s.company_id
             WHERE s.id = $1 AND s.company_id = $2
             FOR UPDATE OF s, current_unit`,
            [req.params.id, req.user.company_id],
          );
          if (!currentResult.rowCount) throw invalid('SPK atau unit kendaraan tidak ditemukan.', 404);
          const spk = currentResult.rows[0];
          if (!req.user.permissions.includes('branchManage') && spk.branchId !== req.user.branch_id) {
            throw invalid('Anda hanya dapat memilih stok dari cabang sendiri.', 403);
          }
          if (spk.status !== 'DISETUJUI'
            || spk.waybillStatus === 'APPROVED'
            || spk.deliveryStatus !== null
            || spk.driverId
            || !['reserved', 'approved_for_delivery'].includes(spk.stockStatus)) {
            throw invalid('Unit hanya dapat diganti sebelum Surat Jalan disetujui dan sebelum pengiriman dimulai.', 409);
          }
          const unitResult = await client.query(
            `SELECT u.id, u.branch_id AS "branchId", b.name AS "branchName",
                    u.brand, u.model, u.model_code AS "modelCode", u.specification,
                    u.model_year AS "modelYear", u.color, u.color_code AS "colorCode",
                    u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                    u.otr_price AS "otrPrice", u.stock_status AS "stockStatus",
                    u.pdi_status AS "pdiStatus", u.stock_entry_date AS "stockEntryDate",
                    u.vehicle_category AS "vehicleCategory", u.inspection_status AS "inspectionStatus"
             FROM dealer_motor_units u
             JOIN business_branches b ON b.id = u.branch_id AND b.company_id = u.company_id
             WHERE u.id = $1 AND u.company_id = $2 AND u.branch_id = $3
               AND u.stock_status = 'available'
               AND u.frame_number IS NOT NULL AND u.engine_number IS NOT NULL
             FOR UPDATE OF u`,
            [req.body.unitId, req.user.company_id, spk.branchId],
          );
          if (!unitResult.rowCount) throw invalid('Unit stok tidak tersedia atau identitasnya belum lengkap.', 409);
          const unit = unitResult.rows[0];
          const referenceModel = spk.details?.motor || [
            spk.brand, spk.model, spk.specification,
          ].filter(Boolean).join(' ');
          const referenceColor = spk.details?.color || spk.color;
          const requestedYear = spk.details?.modelYear || spk.modelYear;
          if (!indentModelMatchesStock(referenceModel, unit)
            || normalizeSpkLabel(referenceColor) !== normalizeSpkLabel(unit.color)
            || (requestedYear && Number(requestedYear) !== Number(unit.modelYear))) {
            throw invalid('Model, tahun, atau warna unit stok tidak sesuai dengan kendaraan pada SPK.', 409);
          }
          const reserved = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'approved_for_delivery', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = 'available'
             RETURNING id, stock_status AS "stockStatus", status_updated_at AS "statusUpdatedAt"`,
            [unit.id, req.user.company_id],
          );
          if (!reserved.rowCount) throw invalid('Unit stok sudah dipakai pada SPK lain.', 409);
          const movedSpk = await client.query(
            `UPDATE dealer_motor_spks
             SET unit_id = $1,
                 details = jsonb_set(
                   COALESCE(details, '{}'::jsonb),
                   '{waybillDetails}',
                   CASE WHEN COALESCE(details, '{}'::jsonb) ? 'waybillDetails'
                     THEN (COALESCE(details, '{}'::jsonb)->'waybillDetails') || $2::jsonb
                     ELSE $2::jsonb
                   END,
                   true
                 ),
                 updated_at = now()
             WHERE id = $3 AND company_id = $4 AND unit_id = $5
               AND waybill_status IS DISTINCT FROM 'APPROVED'
               AND delivery_status IS NULL AND driver_id IS NULL
             RETURNING id, unit_id AS "unitId"`,
            [
              unit.id,
              JSON.stringify({
                vehicleName: [unit.brand, unit.model, unit.specification].filter(Boolean).join(' '),
                modelYear: String(unit.modelYear),
                color: unit.color,
                frameNumber: unit.frameNumber,
                engineNumber: unit.engineNumber,
              }),
              spk.id,
              req.user.company_id,
              spk.unitId,
            ],
          );
          if (!movedSpk.rowCount) throw invalid('SPK sudah berubah; muat ulang lalu coba lagi.', 409);
          const released = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'available', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = $3
             RETURNING id, stock_status AS "stockStatus", status_updated_at AS "statusUpdatedAt"`,
            [spk.unitId, req.user.company_id, spk.stockStatus],
          );
          if (!released.rowCount) throw invalid('Unit lama sudah berubah status; muat ulang lalu coba lagi.', 409);
          const releasedEvent = await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, spk_id, created_by, event_type, note)
             VALUES ($1, $2, $3, $4, 'reservation_released', 'Unit SPK diganti melalui pengelolaan Surat Jalan')
             RETURNING id, event_type AS "eventType", note, created_at AS "createdAt"`,
            [req.user.company_id, spk.unitId, spk.id, req.user.id],
          );
          const assignedEvent = await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, spk_id, created_by, event_type, note)
             VALUES ($1, $2, $3, $4, 'approved_for_delivery', 'Unit stok yang sesuai ditetapkan pada SPK')
             RETURNING id, event_type AS "eventType", note, created_at AS "createdAt"`,
            [req.user.company_id, unit.id, spk.id, req.user.id],
          );
          return {
            unit: { ...unit, ...reserved.rows[0] },
            releasedUnit: {
              id: spk.unitId,
              branchId: spk.branchId,
              stockStatus: released.rows[0].stockStatus,
              statusUpdatedAt: released.rows[0].statusUpdatedAt,
            },
            spk: {
              id: spk.id,
              unitId: unit.id,
              brand: unit.brand,
              model: unit.model,
              specification: unit.specification,
              year: unit.modelYear,
              color: unit.color,
              frameNumber: unit.frameNumber,
              engineNumber: unit.engineNumber,
              pdiStatus: unit.pdiStatus,
              waybillDetails: spk.details?.waybillDetails
                ? {
                  ...spk.details.waybillDetails,
                  vehicleName: [unit.brand, unit.model, unit.specification].filter(Boolean).join(' '),
                  modelYear: String(unit.modelYear),
                  color: unit.color,
                  frameNumber: unit.frameNumber,
                  engineNumber: unit.engineNumber,
                }
                : {},
            },
            movements: [
              { ...releasedEvent.rows[0], unitId: spk.unitId, spkNumber: spk.spkNumber },
              { ...assignedEvent.rows[0], unitId: unit.id, spkNumber: spk.spkNumber },
            ],
          };
        });
        res.json(assigned);
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Identitas unit stok sudah tercatat pada unit lain.' });
        }
        next(error);
      }
    });

  router.patch('/spks/:id/waybill', authenticate, requireTenant, requireActiveTenant,
    requirePermission('waybillManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      try {
        const waybillDetails = normalizeWaybillDetails(req.body?.waybillDetails);
        const spk = await withTransaction(pool, async (client) => {
          const canViewAllBranches = req.user.permissions.includes('unitManage')
            || req.user.permissions.includes('branchManage');
          const current = await client.query(
            `SELECT s.status, s.waybill_status AS "waybillStatus",
                    s.unit_id AS "unitId", s.delivery_status AS "deliveryStatus",
                    s.driver_id AS "driverId", u.pdi_status AS "pdiStatus"
             FROM dealer_motor_spks s
             JOIN dealer_motor_units u ON u.id = s.unit_id AND u.company_id = s.company_id
             WHERE s.id = $1 AND s.company_id = $2
               AND ($3::boolean OR s.branch_id = $4)
             FOR UPDATE OF s, u`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!current.rowCount) throw invalid('SPK tidak ditemukan atau di luar cabang Anda.', 404);
          if (current.rows[0].status !== 'DISETUJUI'
            || current.rows[0].waybillStatus !== 'PENDING_APPROVAL') {
            throw invalid('Koreksi hanya dapat disimpan sebelum Surat Jalan disetujui ADH.', 409);
          }
          const row = current.rows[0];
          if (row.deliveryStatus || row.driverId || row.pdiStatus === 'completed') {
            throw invalid('Nomor rangka dan mesin tidak dapat diubah setelah PDI atau pengiriman dimulai.', 409);
          }
          await updateWaybillUnitIdentifiers(
            client, req.user.company_id, row.unitId, waybillDetails,
          );
          const updated = await client.query(
            `UPDATE dealer_motor_spks
             SET details = jsonb_set(COALESCE(details, '{}'::jsonb), '{waybillDetails}', $1::jsonb, true),
                 updated_at = now()
             WHERE id = $2 AND company_id = $3 AND waybill_status = 'PENDING_APPROVAL'
             RETURNING id, spk_number AS "spkNumber", status,
                       delivery_status AS "deliveryStatus",
                       waybill_number AS "waybillNumber",
                       waybill_issued_at AS "waybillIssuedAt",
                       waybill_status AS "waybillStatus",
                       details -> 'waybillDetails' AS "waybillDetails"`,
            [JSON.stringify(waybillDetails), req.params.id, req.user.company_id],
          );
          if (!updated.rowCount) throw invalid('Status Surat Jalan sudah berubah.', 409);
          return updated.rows[0];
        });
        res.json({ spk });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Nomor rangka atau nomor mesin sudah tercatat pada unit lain.' });
        }
        next(error);
      }
    });

  router.patch('/spks/:id/waybill/review', authenticate, requireTenant, requireActiveTenant,
    requireRole('ADH', 'SUPER ADMIN'), requirePermission('waybillApprove'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      const action = req.body?.action;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (!['approve', 'reject'].includes(action)) {
        return res.status(400).json({ message: 'Keputusan Surat Jalan tidak valid.' });
      }
      if (action === 'reject' && (!reason || reason.length > 300)) {
        return res.status(400).json({ message: 'Alasan penolakan Surat Jalan wajib diisi, maksimal 300 karakter.' });
      }
      try {
        const spk = await withTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT id, spk_number AS "spkNumber", status, waybill_number AS "waybillNumber",
                    waybill_status AS "waybillStatus",
                    (SELECT pdi_status FROM dealer_motor_units
                     WHERE id = dealer_motor_spks.unit_id
                       AND company_id = dealer_motor_spks.company_id) AS "pdiStatus",
                    details -> 'waybillDetails' ->> 'pdiChecklistComplete'
                      AS "pdiChecklistComplete"
             FROM dealer_motor_spks
             WHERE id = $1 AND company_id = $2
             FOR UPDATE`,
            [req.params.id, req.user.company_id],
          );
          if (!current.rowCount) throw invalid('SPK tidak ditemukan.', 404);
          if (current.rows[0].status !== 'DISETUJUI'
            || !current.rows[0].waybillNumber
            || current.rows[0].waybillStatus !== 'PENDING_APPROVAL') {
            throw invalid('Surat Jalan tidak sedang menunggu verifikasi ADH.', 409);
          }
          const approved = action === 'approve';
          const deliveryStatus = approved
            && current.rows[0].pdiStatus === 'completed'
            && current.rows[0].pdiChecklistComplete === 'true'
            ? 'ready'
            : null;
          const approvalUserId = approved ? req.user.id : null;
          const rejectionUserId = approved ? null : req.user.id;
          const rejectionReason = approved ? null : reason;
          const updated = await client.query(
            `UPDATE dealer_motor_spks
             SET waybill_status = $1,
                 delivery_status = $5,
                 waybill_approved_by = $2,
                 waybill_approved_at = CASE WHEN $1 = 'APPROVED' THEN now() ELSE NULL END,
                 waybill_rejected_by = $3,
                 waybill_rejected_at = CASE WHEN $1 = 'REJECTED' THEN now() ELSE NULL END,
                 waybill_rejection_reason = $4,
                 updated_at = now()
             WHERE id = $6 AND company_id = $7
               AND waybill_status = 'PENDING_APPROVAL'
             RETURNING id, spk_number AS "spkNumber", status,
                       waybill_number AS "waybillNumber",
                       waybill_status AS "waybillStatus",
                       waybill_rejection_reason AS "waybillRejectionReason",
                       delivery_status AS "deliveryStatus"`,
            [
              approved ? 'APPROVED' : 'REJECTED',
              approvalUserId,
              rejectionUserId,
              rejectionReason,
              deliveryStatus,
              req.params.id,
              req.user.company_id,
            ],
          );
          if (!updated.rowCount) throw invalid('Status Surat Jalan sudah berubah.', 409);
          return updated.rows[0];
        });
        res.json({ spk });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.get('/stock-transfers', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage', 'waybillManage', 'waybillApprove', 'deliveryManage'), async (req, res, next) => {
      try {
        const canViewAllBranches = ['unitManage', 'branchManage', 'waybillApprove'].some((permission) => (
          req.user.permissions.includes(permission)
        ));
        const result = await pool.query(
          `SELECT t.id, t.unit_id AS "unitId", t.waybill_number AS "waybillNumber",
                  t.status, t.rejection_reason AS "rejectionReason",
                  t.created_at AS "createdAt", t.approved_at AS "approvedAt",
                  t.delivered_at AS "deliveredAt", t.received_at AS "receivedAt",
                  t.driver_id AS "driverId", driver.name AS "driverName",
                  source.id AS "fromBranchId", source.name AS "fromBranchName",
                  target.id AS "toBranchId", target.name AS "toBranchName",
                  target.address AS "toBranchAddress",
                  u.brand, u.model, u.specification, u.model_year AS "modelYear",
                  u.color, u.frame_number AS "frameNumber", u.engine_number AS "engineNumber"
           FROM dealer_motor_stock_transfers t
           JOIN business_branches source
             ON source.id = t.from_branch_id AND source.company_id = t.company_id
           JOIN business_branches target
             ON target.id = t.to_branch_id AND target.company_id = t.company_id
           JOIN dealer_motor_units u ON u.id = t.unit_id AND u.company_id = t.company_id
           LEFT JOIN users driver ON driver.id = t.driver_id AND driver.company_id = t.company_id
           WHERE t.company_id = $1
             AND ($2::boolean OR t.from_branch_id = $3 OR t.to_branch_id = $3 OR t.driver_id = $4)
           ORDER BY t.created_at DESC LIMIT 500`,
          [req.user.company_id, canViewAllBranches, req.user.branch_id, req.user.id],
        );
        res.json({ transfers: result.rows });
      } catch (error) {
        next(error);
      }
    });

  router.post('/stock-transfers', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage', 'waybillManage'), async (req, res, next) => {
      if (!req.user.permissions.includes('unitManage') || !req.user.permissions.includes('waybillManage')) {
        return res.status(403).json({ message: 'Akun ini memerlukan hak kelola stok dan terbitkan Surat Jalan.' });
      }
      const unitId = String(req.body?.unitId || '');
      const toBranchId = String(req.body?.toBranchId || '');
      if (!uuidPattern.test(unitId) || !uuidPattern.test(toBranchId)) {
        return res.status(400).json({ message: 'Unit dan POS tujuan wajib dipilih.' });
      }
      try {
        const transfer = await withTransaction(pool, async (client) => {
          const unitResult = await client.query(
            `SELECT u.id, u.branch_id AS "branchId", u.stock_status AS "stockStatus",
                    u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                    source.is_primary AS "sourceIsPrimary", source.active AS "sourceActive"
             FROM dealer_motor_units u
             JOIN business_branches source
               ON source.id = u.branch_id AND source.company_id = u.company_id
             WHERE u.id = $1 AND u.company_id = $2
             FOR UPDATE OF u`,
            [unitId, req.user.company_id],
          );
          if (!unitResult.rowCount) throw invalid('Unit stok tidak ditemukan.', 404);
          const unit = unitResult.rows[0];
          if (!req.user.permissions.includes('branchManage') && unit.branchId !== req.user.branch_id) {
            throw invalid('Unit transfer harus berasal dari cabang akun Anda.', 403);
          }
          if (!unit.sourceActive || unit.stockStatus !== 'available') {
            throw invalid('Hanya unit tersedia di lokasi aktif yang dapat ditransfer.', 409);
          }
          if (!unit.frameNumber || !unit.engineNumber) {
            throw invalid('Lengkapi nomor rangka dan nomor mesin sebelum membuat Surat Jalan transfer.', 409);
          }
          const target = await client.query(
            `SELECT id, name FROM business_branches
             WHERE id = $1 AND company_id = $2 AND active = true`,
            [toBranchId, req.user.company_id],
          );
          if (!target.rowCount) throw invalid('Lokasi tujuan tidak ditemukan atau tidak aktif.', 404);
          if (unit.branchId === toBranchId) throw invalid('Lokasi tujuan harus berbeda dari lokasi stok saat ini.', 400);
          const activeSpk = await client.query(
            `SELECT id FROM dealer_motor_spks
             WHERE company_id = $1 AND unit_id = $2
               AND status IN ('SUBMITTED', 'APPROVAL SVP', 'DISETUJUI', 'DALAM PENGIRIMAN')
             LIMIT 1`,
            [req.user.company_id, unitId],
          );
          if (activeSpk.rowCount) throw invalid('Unit yang terikat SPK tidak dapat dialihkan melalui transfer POS.', 409);
          const updatedUnit = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'in_transfer', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = 'available'
             RETURNING id`,
            [unitId, req.user.company_id],
          );
          if (!updatedUnit.rowCount) throw invalid('Unit stok sudah berubah; muat ulang lalu coba lagi.', 409);
          const waybillNumber = `SJ-TRF-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
          const inserted = await client.query(
            `INSERT INTO dealer_motor_stock_transfers
               (company_id, unit_id, from_branch_id, to_branch_id, waybill_number, created_by)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, status, waybill_number AS "waybillNumber", created_at AS "createdAt"`,
            [req.user.company_id, unitId, unit.branchId, toBranchId, waybillNumber, req.user.id],
          );
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, 'transfer_created', $4, $5)`,
            [
              req.user.company_id,
              unitId,
              req.user.id,
              `Surat Jalan transfer ke ${target.rows[0].name} menunggu approval ADH`,
              JSON.stringify({ transferId: inserted.rows[0].id, toBranchId }),
            ],
          );
          return {
            ...inserted.rows[0],
            unitId,
            fromBranchId: unit.branchId,
            toBranchId,
            toBranchName: target.rows[0].name,
          };
        });
        res.status(201).json({ transfer });
      } catch (error) {
        if (error.code === '23505') {
          return res.status(409).json({ message: 'Unit ini sudah memiliki transfer aktif.' });
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/stock-transfers/:id/review', authenticate, requireTenant, requireActiveTenant,
    requireRole('ADH', 'SUPER ADMIN'), requirePermission('waybillApprove'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'Transfer stok tidak valid.' });
      const action = req.body?.action;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (!['approve', 'reject'].includes(action)) {
        return res.status(400).json({ message: 'Keputusan Surat Jalan transfer tidak valid.' });
      }
      if (action === 'reject' && (!reason || reason.length > 300)) {
        return res.status(400).json({ message: 'Alasan penolakan wajib diisi, maksimal 300 karakter.' });
      }
      try {
        const transfer = await withTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT id, unit_id AS "unitId", status
             FROM dealer_motor_stock_transfers
             WHERE id = $1 AND company_id = $2
             FOR UPDATE`,
            [req.params.id, req.user.company_id],
          );
          if (!current.rowCount || current.rows[0].status !== 'PENDING_APPROVAL') {
            throw invalid('Surat Jalan transfer tidak menunggu approval ADH.', 409);
          }
          const approved = action === 'approve';
          const updated = await client.query(
            `UPDATE dealer_motor_stock_transfers
             SET status = $1,
                 approved_by = CASE WHEN $1 = 'APPROVED' THEN $2 ELSE NULL END,
                 approved_at = CASE WHEN $1 = 'APPROVED' THEN now() ELSE NULL END,
                 rejected_by = CASE WHEN $1 = 'REJECTED' THEN $2 ELSE NULL END,
                 rejected_at = CASE WHEN $1 = 'REJECTED' THEN now() ELSE NULL END,
                 rejection_reason = CASE WHEN $1 = 'REJECTED' THEN $3 ELSE NULL END,
                 updated_at = now()
             WHERE id = $4 AND company_id = $5 AND status = 'PENDING_APPROVAL'
             RETURNING id, unit_id AS "unitId", status, waybill_number AS "waybillNumber"`,
            [approved ? 'APPROVED' : 'REJECTED', req.user.id, reason || null, req.params.id, req.user.company_id],
          );
          if (!updated.rowCount) throw invalid('Status transfer sudah berubah.', 409);
          if (!approved) {
            const released = await client.query(
              `UPDATE dealer_motor_units
               SET stock_status = 'available', status_updated_at = now(), updated_at = now()
               WHERE id = $1 AND company_id = $2 AND stock_status = 'in_transfer'
               RETURNING id`,
              [current.rows[0].unitId, req.user.company_id],
            );
            if (!released.rowCount) throw invalid('Unit transfer tidak dapat dikembalikan ke stok.', 409);
          }
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              req.user.company_id,
              current.rows[0].unitId,
              req.user.id,
              approved ? 'transfer_approved' : 'transfer_rejected',
              approved ? 'Surat Jalan transfer disetujui ADH' : `Transfer ditolak ADH: ${reason}`,
              JSON.stringify({ transferId: req.params.id }),
            ],
          );
          return updated.rows[0];
        });
        res.json({ transfer });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/stock-transfers/:id/receive', authenticate, requireTenant, requireActiveTenant,
    requirePermission('unitManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'Transfer stok tidak valid.' });
      try {
        const transfer = await withTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT t.id, t.unit_id AS "unitId", t.from_branch_id AS "fromBranchId",
                    t.to_branch_id AS "toBranchId", t.status,
                    u.stock_status AS "stockStatus"
             FROM dealer_motor_stock_transfers t
             JOIN dealer_motor_units u ON u.id = t.unit_id AND u.company_id = t.company_id
             WHERE t.id = $1 AND t.company_id = $2
             FOR UPDATE OF t, u`,
            [req.params.id, req.user.company_id],
          );
          if (!current.rowCount || current.rows[0].status !== 'DELIVERED') {
            throw invalid('Transfer belum tiba atau sudah dikonfirmasi.', 409);
          }
          const row = current.rows[0];
          if (row.toBranchId !== req.user.branch_id) {
            throw invalid('Konfirmasi penerimaan hanya dapat dilakukan oleh cabang tujuan.', 403);
          }
          if (row.stockStatus !== 'in_delivery') {
            throw invalid('Status stok unit tidak sesuai dengan penerimaan transfer.', 409);
          }
          const updated = await client.query(
            `UPDATE dealer_motor_stock_transfers
             SET status = 'RECEIVED', received_by = $1, received_at = now(), updated_at = now()
             WHERE id = $2 AND company_id = $3 AND status = 'DELIVERED'
             RETURNING id, unit_id AS "unitId", from_branch_id AS "fromBranchId",
                       to_branch_id AS "toBranchId", status,
                       received_at AS "receivedAt"`,
            [req.user.id, req.params.id, req.user.company_id],
          );
          if (!updated.rowCount) throw invalid('Status transfer sudah berubah.', 409);
          const unit = await client.query(
            `UPDATE dealer_motor_units
             SET branch_id = $1, stock_status = 'available',
                 status_updated_at = now(), updated_at = now()
             WHERE id = $2 AND company_id = $3 AND stock_status = 'in_delivery'
             RETURNING id, branch_id AS "branchId", stock_status AS "stockStatus"`,
            [row.toBranchId, row.unitId, req.user.company_id],
          );
          if (!unit.rowCount) throw invalid('Unit tidak dapat dipindahkan ke stok cabang tujuan.', 409);
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, 'transfer_received',
                     'Penerimaan transfer dikonfirmasi; unit masuk stok cabang tujuan',
                     jsonb_build_object('transferId', $4::text,
                                        'fromBranchId', $5::text, 'toBranchId', $6::text))`,
            [req.user.company_id, row.unitId, req.user.id, req.params.id, row.fromBranchId, row.toBranchId],
          );
          return { ...updated.rows[0], unit: unit.rows[0] };
        });
        res.json({ transfer });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/spks/:id/delivery-schedule', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryScheduleManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      const scheduledAt = typeof req.body?.scheduledAt === 'string'
        ? new Date(req.body.scheduledAt) : null;
      if (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        return res.status(400).json({ message: 'Jadwal pengiriman harus berupa tanggal dan waktu mendatang yang valid.' });
      }
      try {
        const result = await withTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT delivery_scheduled_at AS "previousScheduledAt"
             FROM dealer_motor_spks
             WHERE id = $1 AND company_id = $2 AND status = 'DISETUJUI'
               AND waybill_status = 'APPROVED'
               AND delivery_status = 'ready' AND driver_id IS NULL
               AND waybill_number IS NOT NULL
               AND EXISTS (
                 SELECT 1 FROM dealer_motor_units
                 WHERE id = dealer_motor_spks.unit_id
                   AND company_id = dealer_motor_spks.company_id
                   AND pdi_status = 'completed'
               )
             FOR UPDATE`,
            [req.params.id, req.user.company_id],
          );
          if (!current.rowCount) {
            throw invalid('Jadwal hanya dapat diubah saat pengiriman berstatus pending dan surat jalan tersedia.', 409);
          }
          const updated = await client.query(
            `UPDATE dealer_motor_spks
             SET delivery_scheduled_at = $1, updated_at = now()
             WHERE id = $2 AND company_id = $3
             RETURNING id, spk_number AS "spkNumber",
                       delivery_scheduled_at AS "deliveryScheduledAt"`,
            [scheduledAt, req.params.id, req.user.company_id],
          );
          await client.query(
            `INSERT INTO dealer_motor_delivery_schedule_history
               (company_id, spk_id, changed_by, previous_scheduled_at, scheduled_at)
             VALUES ($1, $2, $3, $4, $5)`,
            [req.user.company_id, req.params.id, req.user.id,
              current.rows[0].previousScheduledAt, scheduledAt],
          );
          return updated.rows[0];
        });
        res.json({ spk: result });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.get('/deliveries', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryManage'), async (req, res, next) => {
      try {
        const canViewAllBranches = req.user.permissions.includes('branchManage')
          || req.user.permissions.includes('unitManage');
        const result = await pool.query(
          `SELECT s.id, s.spk_number AS "spkNumber", s.customer_name AS "customerName",
                  s.customer_phone AS "customerPhone", s.customer_address AS "customerAddress",
                  s.details ->> 'shareLocation' AS "shareLocation",
                  s.delivery_status AS "deliveryStatus", s.driver_id AS "driverId",
                  s.waybill_number AS "waybillNumber",
                  s.waybill_issued_at AS "waybillIssuedAt",
                  s.details -> 'waybillDetails' AS "waybillDetails",
                  s.delivery_scheduled_at AS "deliveryScheduledAt",
                  s.created_at AS "createdAt", u.brand, u.model, u.specification,
                  u.model_year AS "modelYear", u.color,
                  u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                  u.pdi_status AS "pdiStatus",
                  driver.name AS "driverName"
           FROM dealer_motor_spks s
           JOIN dealer_motor_units u ON u.id = s.unit_id AND u.company_id = s.company_id
           LEFT JOIN users driver ON driver.id = s.driver_id AND driver.company_id = s.company_id
           WHERE s.company_id = $1 AND s.waybill_number IS NOT NULL
           AND s.waybill_status = 'APPROVED'
             AND s.delivery_status IN ('ready', 'in_delivery')
             AND u.pdi_status = 'completed'
             AND (s.delivery_status = 'in_delivery'
               OR s.details -> 'waybillDetails' ->> 'pdiChecklistComplete' = 'true')
             AND (s.driver_id IS NULL OR s.driver_id = $2)
             AND ($3::boolean OR s.branch_id = $4)
           ORDER BY s.created_at`,
          [req.user.company_id, req.user.id, canViewAllBranches, req.user.branch_id],
        );
        const transfers = await pool.query(
          `SELECT t.id, t.id AS "transferId", true AS "isStockTransfer",
                  'Transfer ' || t.waybill_number AS "spkNumber",
                  ('Transfer stok ke ' || target.name) AS "customerName",
                  NULL::text AS "customerPhone", COALESCE(target.address, '') AS "customerAddress",
                  NULL::text AS "shareLocation",
                  CASE WHEN t.status = 'APPROVED' THEN 'ready' ELSE 'in_delivery' END AS "deliveryStatus",
                  t.driver_id AS "driverId", t.waybill_number AS "waybillNumber",
                  t.created_at AS "waybillIssuedAt", t.created_at AS "createdAt",
                  source.name AS "fromBranchName", target.name AS "toBranchName",
                  target.address AS "toBranchAddress",
                  u.brand, u.model, u.specification, u.model_year AS "modelYear",
                  u.color, u.frame_number AS "frameNumber", u.engine_number AS "engineNumber",
                  driver.name AS "driverName"
           FROM dealer_motor_stock_transfers t
           JOIN business_branches source
             ON source.id = t.from_branch_id AND source.company_id = t.company_id
           JOIN business_branches target
             ON target.id = t.to_branch_id AND target.company_id = t.company_id
           JOIN dealer_motor_units u ON u.id = t.unit_id AND u.company_id = t.company_id
           LEFT JOIN users driver ON driver.id = t.driver_id AND driver.company_id = t.company_id
           WHERE t.company_id = $1 AND t.status IN ('APPROVED', 'IN_DELIVERY')
             AND (t.driver_id IS NULL OR t.driver_id = $2)
             AND ($3::boolean OR t.from_branch_id = $4)
           ORDER BY t.created_at`,
          [req.user.company_id, req.user.id, canViewAllBranches, req.user.branch_id],
        );
        res.json({ deliveries: result.rows, stockTransfers: transfers.rows });
      } catch (error) {
        next(error);
      }
    });

  router.patch('/spks/:id/claim-delivery', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
      try {
        const canViewAllBranches = req.user.permissions.includes('branchManage')
          || req.user.permissions.includes('unitManage');
        const delivery = await withTransaction(pool, async (client) => {
          const result = await client.query(
            `SELECT s.id, s.unit_id AS "unitId", u.pdi_status AS "pdiStatus",
                    s.details -> 'waybillDetails' ->> 'pdiChecklistComplete'
                      AS "pdiChecklistComplete"
             FROM dealer_motor_spks s
             JOIN dealer_motor_units u ON u.id = s.unit_id AND u.company_id = s.company_id
             WHERE s.id = $1 AND s.company_id = $2 AND s.delivery_status = 'ready'
               AND s.waybill_status = 'APPROVED'
               AND s.waybill_number IS NOT NULL AND s.driver_id IS NULL
               AND ($3::boolean OR s.branch_id = $4)
             FOR UPDATE OF s, u`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!result.rowCount) throw invalid('Pengiriman sudah diambil atau tidak tersedia.', 409);
          if (result.rows[0].pdiStatus !== 'completed') {
            throw invalid('Selesaikan PDI sebelum driver mengambil unit yang sudah memiliki surat jalan.', 409);
          }
          if (result.rows[0].pdiChecklistComplete !== 'true') {
            throw invalid('Lengkapi semua checklist PDI dengan hasil Ya sebelum driver mengambil unit.', 409);
          }
          await client.query(
            'SELECT id FROM users WHERE id = $1 AND company_id = $2 FOR UPDATE',
            [req.user.id, req.user.company_id],
          );
          const activeTask = await client.query(
            `SELECT id FROM dealer_motor_spks
             WHERE company_id = $1 AND driver_id = $2 AND delivery_status = 'in_delivery'
             LIMIT 1`,
            [req.user.company_id, req.user.id],
          );
          if (activeTask.rowCount) throw invalid('Selesaikan tugas pengiriman yang sedang Anda tangani sebelum mengambil tugas baru.', 409);
          await client.query(
            `UPDATE dealer_motor_spks
             SET delivery_status = 'in_delivery', status = 'DALAM PENGIRIMAN',
                 driver_id = $1, updated_at = now()
             WHERE id = $2 AND company_id = $3`,
            [req.user.id, req.params.id, req.user.company_id],
          );
          const updatedUnit = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'in_delivery', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = 'approved_for_delivery'`,
            [result.rows[0].unitId, req.user.company_id],
          );
          if (!updatedUnit.rowCount) throw invalid('Status stok unit tidak sesuai dengan pengiriman.', 409);
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, spk_id, created_by, event_type, note)
             VALUES ($1, $2, $3, $4, 'in_delivery', 'Driver mengambil pengiriman')`,
            [req.user.company_id, result.rows[0].unitId, req.params.id, req.user.id],
          );
          return { id: req.params.id, status: 'DALAM PENGIRIMAN', deliveryStatus: 'in_delivery' };
        });
        res.json({ delivery });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.patch('/stock-transfers/:id/claim', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryManage'), async (req, res, next) => {
      if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'Transfer stok tidak valid.' });
      try {
        const canViewAllBranches = req.user.permissions.includes('branchManage')
          || req.user.permissions.includes('unitManage');
        const transfer = await withTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT t.id, t.unit_id AS "unitId", t.from_branch_id AS "fromBranchId"
             FROM dealer_motor_stock_transfers t
             WHERE t.id = $1 AND t.company_id = $2 AND t.status = 'APPROVED'
               AND t.driver_id IS NULL
               AND ($3::boolean OR t.from_branch_id = $4)
             FOR UPDATE`,
            [req.params.id, req.user.company_id, canViewAllBranches, req.user.branch_id],
          );
          if (!current.rowCount) throw invalid('Transfer sudah diambil atau tidak tersedia di cabang Anda.', 409);
          await client.query(
            'SELECT id FROM users WHERE id = $1 AND company_id = $2 FOR UPDATE',
            [req.user.id, req.user.company_id],
          );
          const activeTask = await client.query(
            `SELECT id FROM dealer_motor_spks
             WHERE company_id = $1 AND driver_id = $2 AND delivery_status = 'in_delivery'
             UNION ALL
             SELECT id FROM dealer_motor_stock_transfers
             WHERE company_id = $1 AND driver_id = $2 AND status = 'IN_DELIVERY'
             LIMIT 1`,
            [req.user.company_id, req.user.id],
          );
          if (activeTask.rowCount) {
            throw invalid('Selesaikan tugas pengiriman yang sedang Anda tangani sebelum mengambil tugas baru.', 409);
          }
          const updated = await client.query(
            `UPDATE dealer_motor_stock_transfers
             SET status = 'IN_DELIVERY', driver_id = $1, updated_at = now()
             WHERE id = $2 AND company_id = $3 AND status = 'APPROVED' AND driver_id IS NULL
             RETURNING id, status, waybill_number AS "waybillNumber"`,
            [req.user.id, req.params.id, req.user.company_id],
          );
          if (!updated.rowCount) throw invalid('Status transfer sudah berubah.', 409);
          const unit = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'in_delivery', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = 'in_transfer'
             RETURNING id`,
            [current.rows[0].unitId, req.user.company_id],
          );
          if (!unit.rowCount) throw invalid('Status stok unit tidak sesuai dengan transfer.', 409);
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, 'transfer_in_delivery', 'Driver mengambil transfer stok', $4)`,
            [
              req.user.company_id,
              current.rows[0].unitId,
              req.user.id,
              JSON.stringify({ transferId: req.params.id }),
            ],
          );
          return updated.rows[0];
        });
        res.json({ transfer });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.post('/spks/:id/delivery-proof', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryManage'), photoUpload, async (req, res, next) => {
      let storedPath = '';
      try {
        if (!uuidPattern.test(req.params.id)) throw invalid('SPK tidak valid.');
        if (!req.file || req.file.size > 2 * 1024 * 1024) {
          throw invalid('Foto serah-terima wajib diunggah dan maksimal 2 MB.');
        }
        const fileType = await fileTypeFromBuffer(req.file.buffer);
        const extensions = new Map([
          ['image/jpeg', 'jpg'],
          ['image/png', 'png'],
          ['image/webp', 'webp'],
        ]);
        const extension = extensions.get(fileType?.mime);
        if (!extension) throw invalid('Gunakan foto JPG, PNG, atau WebP yang valid.');
        const latitude = Number(req.body.latitude);
        const longitude = Number(req.body.longitude);
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
          || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
          throw invalid('Lokasi GPS tidak valid. Izinkan akses lokasi lalu coba lagi.');
        }
        const current = await pool.query(
          `SELECT unit_id AS "unitId" FROM dealer_motor_spks
           WHERE id = $1 AND company_id = $2 AND delivery_status = 'in_delivery'
             AND driver_id = $3`,
          [req.params.id, req.user.company_id, req.user.id],
        );
        if (!current.rowCount) throw invalid('Pengiriman ini tidak sedang ditangani akun Anda.', 403);
        const directory = resolve(privateDeliveryDirectory, req.user.company_id);
        await mkdir(directory, { recursive: true });
        const fileName = `${randomUUID()}.${extension}`;
        storedPath = resolve(directory, fileName);
        await writeFile(storedPath, req.file.buffer, { flag: 'wx', mode: 0o640 });
        await withTransaction(pool, async (client) => {
          const result = await client.query(
            `UPDATE dealer_motor_spks
             SET status = 'SELESAI', delivery_status = 'delivered',
                 delivery_photo_path = $1, delivery_latitude = $2,
                 delivery_longitude = $3, delivered_at = now(), updated_at = now()
             WHERE id = $4 AND company_id = $5 AND delivery_status = 'in_delivery'
               AND driver_id = $6
             RETURNING unit_id AS "unitId"`,
            [fileName, latitude, longitude, req.params.id, req.user.company_id, req.user.id],
          );
          if (!result.rowCount) throw invalid('Status pengiriman sudah berubah.', 409);
          const updatedUnit = await client.query(
            `UPDATE dealer_motor_units
             SET stock_status = 'delivered', status_updated_at = now(), updated_at = now()
             WHERE id = $1 AND company_id = $2 AND stock_status = 'in_delivery'`,
            [result.rows[0].unitId, req.user.company_id],
          );
          if (!updatedUnit.rowCount) throw invalid('Status stok unit tidak sesuai dengan serah-terima.', 409);
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, spk_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, $4, 'delivered', 'Foto serah-terima dan lokasi GPS tersimpan',
                     jsonb_build_object('latitude', $5::numeric, 'longitude', $6::numeric))`,
            [req.user.company_id, result.rows[0].unitId, req.params.id, req.user.id, latitude, longitude],
          );
        });
        res.json({ status: 'SELESAI', deliveryStatus: 'delivered' });
      } catch (error) {
        if (storedPath) {
          try {
            await unlink(storedPath);
          } catch (unlinkError) {
            return next(unlinkError);
          }
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.post('/stock-transfers/:id/delivery-proof', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryManage'), photoUpload, async (req, res, next) => {
      let storedPath = '';
      try {
        if (!uuidPattern.test(req.params.id)) throw invalid('Transfer stok tidak valid.');
        if (!req.file || req.file.size > 2 * 1024 * 1024) {
          throw invalid('Foto bukti pengiriman wajib diunggah dan maksimal 2 MB.');
        }
        const fileType = await fileTypeFromBuffer(req.file.buffer);
        const extension = new Map([
          ['image/jpeg', 'jpg'],
          ['image/png', 'png'],
          ['image/webp', 'webp'],
        ]).get(fileType?.mime);
        if (!extension) throw invalid('Gunakan foto JPG, PNG, atau WebP yang valid.');
        const latitude = Number(req.body.latitude);
        const longitude = Number(req.body.longitude);
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
          || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
          throw invalid('Lokasi GPS tidak valid. Izinkan akses lokasi lalu coba lagi.');
        }
        const current = await pool.query(
          `SELECT unit_id AS "unitId" FROM dealer_motor_stock_transfers
           WHERE id = $1 AND company_id = $2 AND status = 'IN_DELIVERY' AND driver_id = $3`,
          [req.params.id, req.user.company_id, req.user.id],
        );
        if (!current.rowCount) throw invalid('Transfer ini tidak sedang ditangani akun Anda.', 403);
        const directory = resolve(privateDeliveryDirectory, req.user.company_id);
        await mkdir(directory, { recursive: true });
        const fileName = `${randomUUID()}.${extension}`;
        storedPath = resolve(directory, fileName);
        await writeFile(storedPath, req.file.buffer, { flag: 'wx', mode: 0o640 });
        await withTransaction(pool, async (client) => {
          const result = await client.query(
            `UPDATE dealer_motor_stock_transfers
             SET status = 'DELIVERED', delivery_photo_path = $1,
                 delivery_latitude = $2, delivery_longitude = $3,
                 delivered_at = now(), updated_at = now()
             WHERE id = $4 AND company_id = $5 AND status = 'IN_DELIVERY'
               AND driver_id = $6
             RETURNING unit_id AS "unitId"`,
            [fileName, latitude, longitude, req.params.id, req.user.company_id, req.user.id],
          );
          if (!result.rowCount) throw invalid('Status transfer sudah berubah.', 409);
          await client.query(
            `INSERT INTO dealer_motor_unit_events
               (company_id, unit_id, created_by, event_type, note, details)
             VALUES ($1, $2, $3, 'transfer_delivered',
                     'Unit tiba di lokasi tujuan dan menunggu konfirmasi penerimaan',
                     jsonb_build_object('latitude', $4::numeric, 'longitude', $5::numeric,
                                        'transferId', $6::text))`,
            [req.user.company_id, result.rows[0].unitId, req.user.id, latitude, longitude, req.params.id],
          );
        });
        res.json({ status: 'DELIVERED' });
      } catch (error) {
        if (storedPath) {
          try {
            await unlink(storedPath);
          } catch (unlinkError) {
            return next(unlinkError);
          }
        }
        if (error.status) return res.status(error.status).json({ message: error.message });
        next(error);
      }
    });

  router.get('/spks/:id/delivery-photo', authenticate, requireTenant, requireActiveTenant,
    requirePermission('deliveryManage', 'spkViewAll'), async (req, res, next) => {
      try {
        if (!uuidPattern.test(req.params.id)) return res.status(400).json({ message: 'SPK tidak valid.' });
        const canViewAll = req.user.permissions.includes('spkViewAll');
        const result = await pool.query(
          `SELECT delivery_photo_path AS "photoPath" FROM dealer_motor_spks
           WHERE id = $1 AND company_id = $2 AND ($3::boolean OR driver_id = $4)`,
          [req.params.id, req.user.company_id, canViewAll, req.user.id],
        );
        if (!result.rowCount || !result.rows[0].photoPath) {
          return res.status(404).json({ message: 'Foto serah-terima tidak ditemukan.' });
        }
        const filePath = resolve(privateDeliveryDirectory, req.user.company_id, result.rows[0].photoPath);
        res.setHeader('Cache-Control', 'private, no-store');
        res.sendFile(filePath, (error) => {
          if (error) next(error);
        });
      } catch (error) {
        next(error);
      }
    });

  return router;
}
