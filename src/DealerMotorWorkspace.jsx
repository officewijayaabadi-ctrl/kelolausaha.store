import { Fragment, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { getWaybillWhatsAppUrl, WaybillPrintDocument } from './DealerDocuments.jsx';
import {
  getWaybillPdiChecklistAnswers,
  isWaybillPdiChecklistComplete,
  WAYBILL_PDI_CHECKLIST_ITEMS,
} from '../shared/waybill-pdi-checklist.js';

const localDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const today = () => localDate(new Date());
const ageInDays = (entryDate) => {
  const date = new Date(`${entryDate}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? ''
    : String(Math.max(0, Math.floor((new Date().setHours(0, 0, 0, 0) - date.getTime()) / 86400000)));
};
const dateFromAge = (days) => {
  const age = Number(days);
  if (!Number.isInteger(age) || age < 0 || age > 36500) return '';
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - age);
  return localDate(date);
};
const stockSectionTargets = {
  'Stok Dealer dan masing-masing POS': 'dealer-stock-location-recap',
  'Daftar unit': 'dealer-stock-units',
  'Penerimaan menunggu inspeksi': 'dealer-stock-intakes',
  'Transfer stok antar Dealer / POS': 'dealer-stock-transfers',
  'Riwayat stok masuk/keluar': 'dealer-stock-movements',
};
const normalizeHeader = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '');
const splitCsv = (text) => {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length
    ? ';'
    : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  if (quoted) throw new Error('CSV tidak valid: ada teks bertanda kutip yang belum ditutup.');
  return rows;
};
const parseStockCsv = (text) => {
  const rows = splitCsv(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw new Error('File CSV tidak memiliki baris stok.');
  const headers = rows[0].map(normalizeHeader);
  const findColumn = (...aliases) => headers.findIndex((header) => aliases.includes(header));
  const columns = {
    engineNumber: findColumn('nomesin', 'enginenumber', 'engine'),
    frameNumber: findColumn('norangka', 'framenumber', 'frame'),
    modelYear: findColumn('tahun', 'tn', 'modelyear', 'year'),
    stockAgeDays: findColumn('day', 'usiastok', 'stockagedays'),
    stockEntryDate: findColumn('tanggalmasuk', 'stockentrydate', 'entrydate'),
    modelCode: findColumn('kodemotor', 'modelcode'),
    model: findColumn('namamotor', 'model', 'namamodel'),
    colorCode: findColumn('kodewarna', 'colorcode'),
    color: findColumn('namawarna', 'warna', 'color'),
    supplierName: findColumn('supplier', 'suppliermaindealer'),
    stockNote: findColumn('keterangan', 'note', 'stocknote'),
    otrPrice: findColumn('hargaotr', 'otrprice', 'price'),
  };
  if (columns.engineNumber < 0 || columns.frameNumber < 0 || columns.modelYear < 0
    || columns.model < 0 || columns.color < 0
    || (columns.stockAgeDays < 0 && columns.stockEntryDate < 0)) {
    throw new Error('Kolom wajib tidak ditemukan. Gunakan template CSV: No Mesin, No Rangka, Tahun, DAY, Kode Motor, Nama Motor, Kode Warna, Nama Warna, Supplier, Keterangan, Harga OTR.');
  }
  if (rows.length - 1 > 200) throw new Error('Impor dibatasi maksimal 200 unit per file.');
  const frameNumbers = new Set();
  const engineNumbers = new Set();
  return rows.slice(1).map((cells, index) => {
    const value = (column) => column < 0 ? '' : String(cells[column] || '').trim();
    const engineNumber = value(columns.engineNumber).toUpperCase();
    const frameNumber = value(columns.frameNumber).toUpperCase();
    const model = value(columns.model);
    const rawAge = value(columns.stockAgeDays);
    const rawDate = value(columns.stockEntryDate);
    const ageDays = rawAge === '' ? '' : Number(rawAge);
    const modelYear = Number(value(columns.modelYear));
    const rawPrice = value(columns.otrPrice);
    const priceDigits = rawPrice.replace(/[^\d]/g, '');
    const parsedPrice = rawPrice ? (priceDigits ? Number(priceDigits) : Number.NaN) : 0;
    const otrPrice = parsedPrice > 0 ? parsedPrice : null;
    const errors = [];
    if (!engineNumber || !frameNumber) errors.push('Nomor mesin dan rangka wajib diisi.');
    if (engineNumber && engineNumbers.has(engineNumber)) errors.push('Nomor mesin duplikat di file.');
    if (frameNumber && frameNumbers.has(frameNumber)) errors.push('Nomor rangka duplikat di file.');
    if (engineNumber) engineNumbers.add(engineNumber);
    if (frameNumber) frameNumbers.add(frameNumber);
    if (!model || model.length > 120) errors.push('Nama motor tidak valid.');
    if (!Number.isInteger(modelYear) || modelYear < 1980 || modelYear > 2100) errors.push('Tahun motor tidak valid.');
    if (rawAge !== '' && (!Number.isInteger(ageDays) || ageDays < 0 || ageDays > 36500)) {
      errors.push('DAY harus berupa bilangan bulat 0 sampai 36.500.');
    }
    if (rawAge === '' && (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      || localDate(new Date(`${rawDate}T00:00:00`)) !== rawDate)) {
      errors.push('DAY atau tanggal masuk wajib diisi dengan tanggal yang valid.');
    }
    if (!value(columns.color)) errors.push('Nama warna wajib diisi.');
    if (value(columns.modelCode).length > 80 || value(columns.colorCode).length > 80
      || value(columns.supplierName).length > 160 || value(columns.stockNote).length > 500) {
      errors.push('Kode, supplier, atau keterangan melebihi batas karakter.');
    }
    if (rawPrice && (!Number.isSafeInteger(parsedPrice) || parsedPrice < 0)) errors.push('Harga OTR pada file tidak valid.');
    return {
      rowNumber: index + 2,
      engineNumber,
      frameNumber,
      modelYear,
      stockAgeDays: Number.isInteger(ageDays) ? ageDays : null,
      stockEntryDate: rawAge !== '' ? dateFromAge(ageDays) : rawDate,
      sourceModel: model,
      modelCode: value(columns.modelCode),
      color: value(columns.color),
      colorCode: value(columns.colorCode),
      supplierName: value(columns.supplierName),
      stockNote: value(columns.stockNote),
      otrPrice,
      errors,
    };
  });
};
const catalogMatchKey = (value) => normalizeHeader(value).replace(/^honda/, '');
const catalogProductForModel = (model, products) => {
  const modelKey = catalogMatchKey(model);
  const exactMatches = products.filter((product) => catalogMatchKey(product.name) === modelKey);
  if (exactMatches.length === 1) return exactMatches[0];
  if (modelKey === 'suprax125cw') {
    return products.find((product) => catalogMatchKey(product.name) === 'suprax125fi') || null;
  }

  const prefixMatches = products
    .map((product) => ({ product, key: catalogMatchKey(product.name) }))
    .filter(({ key }) => key && modelKey.startsWith(key))
    .sort((left, right) => right.key.length - left.key.length);
  const longestMatch = prefixMatches[0];
  if (!longestMatch) return null;
  const equallySpecificMatches = prefixMatches.filter(({ key }) => key.length === longestMatch.key.length);
  return equallySpecificMatches.length === 1 ? longestMatch.product : null;
};
const stockCsvTemplate = 'No Mesin,No Rangka,Tahun,DAY,Kode Motor,Nama Motor,Kode Warna,Nama Warna,Supplier,Keterangan,Harga OTR';
const emptyUnit = () => ({
  branchId: '',
  vehicleCategory: 'motor',
  receivingInvoice: '',
  supplierName: '',
  quantity: '1',
  brand: '',
  model: '',
  modelCode: '',
  specification: '',
  modelYear: String(new Date().getFullYear()),
  color: '',
  colorCode: '',
  stockNote: '',
  frameNumber: '',
  engineNumber: '',
  otrPrice: '',
  stockOrigin: 'incoming',
  stockEntryDate: today(),
  stockAgeDays: '0',
});

const numberInput = (value) => String(value || '').replace(/\D/g, '');
const formatNumberInput = (value) => value
  ? new Intl.NumberFormat('id-ID').format(Number(value) || 0)
  : '';

const rupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value) || 0);

const dateTime = (value) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
};

const safeMapUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
};

const movementLabels = {
  opening: 'Masuk · Stok awal',
  incoming: 'Masuk · Motor masuk',
  received: 'Masuk · Menunggu inspeksi',
  inspection_completed: 'Inspeksi · Identitas unit dicatat',
  reserved_for_spk: 'Reservasi · SPK disubmit',
  reservation_released: 'Masuk kembali · SPK ditolak',
  approved_for_delivery: 'Proses keluar · SPK disetujui',
  in_delivery: 'Proses keluar · Driver mengambil',
  delivered: 'Keluar · Terkirim/terjual',
};

const stockStatusLabels = {
  available: 'Tersedia',
  reserved: 'SPK diproses',
  in_transfer: 'Menunggu / dalam transfer',
  approved_for_delivery: 'Menunggu driver',
  in_delivery: 'Dalam proses kirim',
  delivered: 'Terkirim',
};

export function getDealerMotorStockSummary(units, intakes) {
  const count = (predicate) => units.filter(predicate).length;
  const intakeQuantity = (predicate) => intakes
    .filter((intake) => intake.stockOrigin === predicate)
    .reduce((total, intake) => total + Number(intake.quantityRemaining || 0), 0);
  const pendingIntakeQuantity = intakes
    .reduce((total, intake) => total + Number(intake.quantityRemaining || 0), 0);
  const cards = [
    ['Stok awal', count((unit) => unit.stockOrigin === 'opening') + intakeQuantity('opening')],
    ['Motor masuk', count((unit) => unit.stockOrigin === 'incoming') + intakeQuantity('incoming')],
    ['Menunggu inspeksi', count((unit) => unit.stockStatus === 'in_inspection'
      || !unit.frameNumber || !unit.engineNumber) + pendingIntakeQuantity],
    ['SPK diproses', count((unit) => unit.stockStatus === 'reserved')],
    ['Menunggu driver', count((unit) => unit.stockStatus === 'approved_for_delivery')],
    ['Dalam proses kirim', count((unit) => unit.stockStatus === 'in_delivery')],
    ['Motor keluar', count((unit) => unit.stockStatus === 'delivered')],
    ['Stok akhir', count((unit) => unit.stockStatus === 'available')],
  ];
  return cards;
}

function getDealerMotorStockLocation(record, branches = []) {
  const primaryBranch = branches.find((branch) => branch.isPrimary);
  const branch = branches.find((item) => item.id === record.branchId);
  if (branch && !branch.isPrimary) return branch;

  const recordBranchName = String(record.branchName || '').trim();
  if (record.branchId && record.branchId !== primaryBranch?.id && recordBranchName) {
    return {
      id: record.branchId,
      name: recordBranchName,
      isPrimary: false,
      isVirtual: false,
    };
  }

  const note = String(record.stockNote || '').trim();
  const noteKey = normalizeHeader(note);
  if (noteKey) {
    const namedPos = branches.find((item) => !item.isPrimary
      && normalizeHeader(item.name) === noteKey);
    if (namedPos) return namedPos;
  }

  const isDealerNote = !noteKey || ['dealer', 'dealerutama', 'utama'].includes(noteKey)
    || (primaryBranch && noteKey === normalizeHeader(primaryBranch.name));
  if (isDealerNote) {
    return primaryBranch || {
      id: 'unassigned-stock',
      name: 'Belum dialokasikan',
      isPrimary: false,
      isVirtual: true,
    };
  }

  return {
    id: `stock-note-${noteKey}`,
    name: note,
    isPrimary: false,
    isVirtual: true,
  };
}

function getStockUnitDetails(record, location) {
  const note = String(record.stockNote || '').trim();
  const noteKey = normalizeHeader(note);
  const isLocationNote = noteKey === normalizeHeader(location.name)
    || ['dealer', 'dealerutama', 'utama'].includes(noteKey);
  return [record.modelCode, isLocationNote ? '' : note].filter(Boolean).join(' · ') || '—';
}

export function getDealerMotorStockGroups(branches = [], units = [], intakes = []) {
  const createGroup = (location) => ({
    id: location.id,
    name: location.name,
    isPrimary: location.isPrimary,
    isVirtual: Boolean(location.isVirtual),
    units: [],
    intakes: [],
  });
  const groups = new Map(branches.map((branch) => [branch.id, createGroup(branch)]));
  const addRecord = (record, collection) => {
    const location = getDealerMotorStockLocation(record, branches);
    if (!groups.has(location.id)) groups.set(location.id, createGroup(location));
    groups.get(location.id)[collection].push(record);
  };

  units.forEach((unit) => addRecord(unit, 'units'));
  intakes.forEach((intake) => addRecord(intake, 'intakes'));

  return [...groups.values()]
    .map(({ units: locationUnits, intakes: locationIntakes, ...group }) => ({
      ...group,
      stockSummary: getDealerMotorStockSummary(locationUnits, locationIntakes),
    }));
}

function StockSummary({ units, intakes }) {
  const cards = getDealerMotorStockSummary(units, intakes);
  return <div className="activation-summary-grid finance-summary-grid">
    {cards.map(([label, total]) => <article className="stat-card" key={label}>
      <div className="stat-top"><span>{label}</span></div>
      <strong>{total}</strong>
    </article>)}
  </div>;
}

export function DealerMotorWorkspace({
  units,
  branches,
  canManage,
  isDealerPosWorkspace = false,
  canInspectPdi = false,
  pdiOnly = false,
  spks = [],
  intakes = [],
  movements = [],
  notice,
  onCreate,
  onCreateBulk,
  onCompleteInspection,
  onCompleteUnitInspection,
  onUpdatePdi,
  activeBranchId,
  canCreateTransfers = false,
  canApproveTransfers = false,
  onTransferReceived,
  stockSection = '',
}) {
  const [draft, setDraft] = useState(emptyUnit);
  const priceInputRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [stockFormOpen, setStockFormOpen] = useState(false);
  const [stockImportOpen, setStockImportOpen] = useState(false);
  const [importRows, setImportRows] = useState([]);
  const [importBranchId, setImportBranchId] = useState('');
  const [importMappings, setImportMappings] = useState({});
  const [importError, setImportError] = useState('');
  const [importSaving, setImportSaving] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [catalogError, setCatalogError] = useState('');
  const [inspectionUnitId, setInspectionUnitId] = useState('');
  const [inspectionDraft, setInspectionDraft] = useState({ frameNumber: '', engineNumber: '' });
  const [inspectionError, setInspectionError] = useState('');
  const [inspectionSaving, setInspectionSaving] = useState(false);
  const [identityUnitId, setIdentityUnitId] = useState('');
  const [identityDraft, setIdentityDraft] = useState({ frameNumber: '', engineNumber: '' });
  const [identityError, setIdentityError] = useState('');
  const [identitySaving, setIdentitySaving] = useState(false);
  const [pdiNotes, setPdiNotes] = useState({});
  const [pdiIdentifiers, setPdiIdentifiers] = useState({});
  const [pdiChecklistDrafts, setPdiChecklistDrafts] = useState({});
  const [pdiExpandedUnitId, setPdiExpandedUnitId] = useState('');
  const [pdiError, setPdiError] = useState('');
  const [pdiSavingId, setPdiSavingId] = useState('');
  const [stockSearch, setStockSearch] = useState('');
  const [stockLocationFilter, setStockLocationFilter] = useState('all');
  const [stockStatusFilter, setStockStatusFilter] = useState('all');

  useEffect(() => {
    if (branches.length === 1) {
      setDraft((current) => current.branchId
        ? current
        : { ...current, branchId: branches[0].id });
      setImportBranchId((current) => current || branches[0].id);
    }
  }, [branches]);

  useEffect(() => {
    if (!canManage || (stockSection && stockSection !== 'Daftar unit')
      || (!stockFormOpen && !stockImportOpen)) return undefined;
    let cancelled = false;
    fetch('/api/dealer-motor/catalog')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Katalog Honda tidak dapat dimuat.');
        if (!Array.isArray(result.products)) throw new Error('Data katalog Honda tidak valid.');
        if (!cancelled) {
          setCatalogProducts(result.products);
          setCatalogError(result.stale ? 'Katalog sedang offline; menampilkan data tersimpan.' : '');
        }
      })
      .catch((error) => {
        if (!cancelled) setCatalogError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [canManage, stockFormOpen, stockImportOpen]);

  useEffect(() => {
    if (!catalogProducts.length || !importRows.length) return;
    setImportMappings((current) => {
      const next = { ...current };
      [...new Set(importRows.map((row) => row.sourceModel))].forEach((model) => {
        const key = catalogMatchKey(model);
        if (next[key]) return;
        const product = catalogProductForModel(model, catalogProducts);
        if (product) next[key] = product.slug;
      });
      return next;
    });
  }, [catalogProducts, importRows]);

  const update = (event) => {
    const { name, value } = event.target;
    setDraft((current) => {
      if (name === 'stockEntryDate') {
        return { ...current, stockEntryDate: value, stockAgeDays: ageInDays(value) };
      }
      if (name === 'stockAgeDays') {
        const stockAgeDays = numberInput(value);
        return { ...current, stockAgeDays, stockEntryDate: dateFromAge(stockAgeDays) };
      }
      return { ...current, [name]: name === 'otrPrice' ? numberInput(value) : value };
    });
  };
  const updatePrice = (event) => {
    const raw = event.target.value;
    const digitCountBeforeCursor = numberInput(raw.slice(0, event.target.selectionStart || 0)).length;
    const value = numberInput(raw);
    setDraft((current) => ({ ...current, otrPrice: value }));
    requestAnimationFrame(() => {
      const input = priceInputRef.current;
      if (!input) return;
      const formatted = formatNumberInput(value);
      let cursor = 0;
      let digits = 0;
      while (cursor < formatted.length && digits < digitCountBeforeCursor) {
        if (/\d/.test(formatted[cursor])) digits += 1;
        cursor += 1;
      }
      input.setSelectionRange(cursor, cursor);
    });
  };
  const selectModel = (value) => {
    const product = catalogProducts.find((item) => item.name === value);
    if (!product) {
      setDraft((current) => ({
        ...current,
        model: value,
        modelCode: isDealerPosWorkspace
          && !catalogProducts.some((item) => item.name === current.model)
          ? current.modelCode
          : '',
        specification: '',
        color: '',
        colorCode: '',
        otrPrice: '',
        brand: current.brand || 'Honda',
      }));
      return;
    }
    setDraft((current) => ({
      ...current,
      brand: 'Honda',
      model: product.name,
      modelCode: '',
      specification: product.category || 'Honda',
      modelYear: String(product.modelYear),
      color: product.colors?.[0] || '',
      colorCode: '',
      otrPrice: product.price ? String(product.price) : '',
      vehicleCategory: 'motor',
    }));
    if (product.slug) {
      fetch(`/api/dealer-motor/catalog/${encodeURIComponent(product.slug)}`)
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.message || 'Spesifikasi Honda tidak dapat dimuat.');
          if (typeof result.product?.specification !== 'string') {
            throw new Error('Spesifikasi Honda dari server tidak valid.');
          }
          setDraft((current) => current.model === product.name
            ? { ...current, specification: result.product.specification }
            : current);
        })
        .catch((error) => setCatalogError(error.message));
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const stockDraft = isDealerPosWorkspace
        ? {
          ...draft,
          branchId: branches.length === 1 ? branches[0].id : draft.branchId,
          vehicleCategory: 'motor',
          brand: draft.brand || 'Honda',
          specification: draft.specification || draft.model.trim(),
          stockOrigin: 'incoming',
          quantity: '1',
        }
        : draft;
      if (!/^\d+$/.test(stockDraft.stockAgeDays) || Number(stockDraft.stockAgeDays) > 36500
        || !stockDraft.stockEntryDate) {
        throw new Error('Usia stok harus antara 0 sampai 36.500 hari.');
      }
      const hasFrameNumber = Boolean(stockDraft.frameNumber.trim());
      const hasEngineNumber = Boolean(stockDraft.engineNumber.trim());
      if (isDealerPosWorkspace && (!hasFrameNumber || !hasEngineNumber)) {
        throw new Error('Nomor rangka dan nomor mesin wajib diisi sesuai format stok.');
      }
      if (hasFrameNumber !== hasEngineNumber) {
        throw new Error('Isi nomor rangka dan nomor mesin bersama-sama.');
      }
      if (hasFrameNumber && Number(stockDraft.quantity) !== 1) {
        throw new Error('Jumlah harus 1 jika nomor rangka dan mesin diisi langsung.');
      }
      const { stockAgeDays, ...stockFields } = stockDraft;
      await onCreate({
        ...stockFields,
        modelYear: Number(stockDraft.modelYear),
        otrPrice: stockDraft.otrPrice ? Number(stockDraft.otrPrice) : null,
        quantity: Number(stockDraft.quantity),
        identifiersPending: !hasFrameNumber,
      });
      setDraft({ ...emptyUnit(), branchId: branches.length === 1 ? branches[0].id : '' });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  };
  const loadStockCsv = async (event) => {
    const file = event.target.files?.[0];
    setImportError('');
    setImportRows([]);
    setImportMappings({});
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2 * 1024 * 1024) {
      setImportError('Pilih file .csv dengan ukuran maksimal 2 MB.');
      event.target.value = '';
      return;
    }
    try {
      const rows = parseStockCsv(await file.text());
      const mappings = {};
      [...new Set(rows.map((row) => row.sourceModel))].forEach((model) => {
        const key = catalogMatchKey(model);
        const product = catalogProductForModel(model, catalogProducts);
        if (product) mappings[key] = product.slug;
      });
      setImportRows(rows);
      setImportMappings(mappings);
    } catch (error) {
      setImportError(error.message);
    }
  };
  const importModelNames = [...new Map(importRows.map((row) => [
    catalogMatchKey(row.sourceModel),
    row.sourceModel,
  ])).values()];
  const importRowsWithProducts = importRows.map((row) => {
    const key = catalogMatchKey(row.sourceModel);
    const product = catalogProducts.find((item) => item.slug === importMappings[key]);
    const price = row.otrPrice || Number(product?.price || 0);
    const rowErrors = [...row.errors];
    return {
      ...row,
      errors: rowErrors,
      unit: {
        branchId: importBranchId,
        vehicleCategory: 'motor',
        receivingInvoice: '',
        supplierName: row.supplierName,
        quantity: 1,
        brand: 'Honda',
        model: row.sourceModel,
        modelCode: row.modelCode,
        specification: product?.category || row.sourceModel,
        modelYear: row.modelYear,
        color: row.color,
        colorCode: row.colorCode,
        stockNote: row.stockNote,
        frameNumber: row.frameNumber,
        engineNumber: row.engineNumber,
        otrPrice: price || null,
        stockOrigin: 'incoming',
        stockEntryDate: row.stockEntryDate,
        identifiersPending: false,
      },
    };
  });
  const importInvalidCount = importRowsWithProducts
    .filter((row) => row.errors.length > 0 || !importBranchId).length;
  const submitStockImport = async () => {
    setImportError('');
    if (!importBranchId) {
      setImportError('Pilih cabang tujuan impor.');
      return;
    }
    if (!importRowsWithProducts.length || importInvalidCount) {
      setImportError('Perbaiki semua baris yang ditandai sebelum mengimpor stok.');
      return;
    }
    setImportSaving(true);
    try {
      await onCreateBulk(importRowsWithProducts.map((row) => row.unit));
      setImportRows([]);
      setImportMappings({});
      setStockImportOpen(false);
    } catch (error) {
      setImportError(error.message);
    } finally {
      setImportSaving(false);
    }
  };
  const downloadStockTemplate = () => {
    const url = URL.createObjectURL(new Blob([stockCsvTemplate], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template-impor-stok-motor.csv';
    link.click();
    URL.revokeObjectURL(url);
  };
  const completeInspection = async (event, intake) => {
    event.preventDefault();
    setInspectionSaving(true);
    setInspectionError('');
    try {
      const updatedIntake = await onCompleteInspection(intake.id, inspectionDraft);
      if (updatedIntake.quantityRemaining < 1) setInspectionUnitId('');
      setInspectionDraft({ frameNumber: '', engineNumber: '' });
    } catch (error) {
      setInspectionError(error.message);
    } finally {
      setInspectionSaving(false);
    }
  };
  const completeUnitInspection = async (event, unit) => {
    event.preventDefault();
    setIdentitySaving(true);
    setIdentityError('');
    try {
      await onCompleteUnitInspection(unit.id, identityDraft);
      setIdentityUnitId('');
      setIdentityDraft({ frameNumber: '', engineNumber: '' });
    } catch (error) {
      setIdentityError(error.message);
    } finally {
      setIdentitySaving(false);
    }
  };
  const selectedCatalogProduct = catalogProducts.find((product) => product.name === draft.model);
  const eligiblePdiStatuses = ['available', 'reserved', 'approved_for_delivery'];
  const pdiUnits = units.filter((unit) => eligiblePdiStatuses.includes(unit.stockStatus));
  const prioritizedUnits = pdiOnly
    ? [...pdiUnits].sort((left, right) => {
      const leftSpk = left.spkNumber || spks.find((spk) => spk.unitId === left.id)?.spkNumber;
      const rightSpk = right.spkNumber || spks.find((spk) => spk.unitId === right.id)?.spkNumber;
      return Number(Boolean(rightSpk && right.pdiStatus !== 'completed'))
        - Number(Boolean(leftSpk && left.pdiStatus !== 'completed'));
    })
    : units;
  const inventoryRows = prioritizedUnits.map((unit) => ({
    unit,
    location: getDealerMotorStockLocation(unit, branches),
  }));
  const stockLocationOptions = [...new Map(inventoryRows.map(({ location }) => [
    location.id,
    location,
  ])).values()];
  const stockStatusOptions = Object.entries(stockStatusLabels)
    .filter(([status]) => inventoryRows.some(({ unit }) => unit.stockStatus === status));
  const normalizedStockSearch = normalizeHeader(stockSearch);
  const filteredInventoryRows = pdiOnly
    ? inventoryRows
    : inventoryRows.filter(({ unit, location }) => {
      const locationMatches = stockLocationFilter === 'all'
        || location.id === stockLocationFilter;
      const statusMatches = stockStatusFilter === 'all'
        || unit.stockStatus === stockStatusFilter;
      const searchMatches = !normalizedStockSearch || normalizeHeader([
        location.name,
        unit.brand,
        unit.model,
        unit.specification,
        unit.modelCode,
        unit.color,
        unit.colorCode,
        unit.frameNumber,
        unit.engineNumber,
        unit.stockNote,
      ].filter(Boolean).join(' ')).includes(normalizedStockSearch);
      return locationMatches && statusMatches && searchMatches;
    });
  const stockLocationGroups = getDealerMotorStockGroups(branches, units, intakes);
  const stockSummaryHeaders = getDealerMotorStockSummary([], []);
  const unitColumnCount = (pdiOnly ? 10 : 12) + (canInspectPdi ? 1 : 0)
    + (canManage && !pdiOnly ? 1 : 0);
  const showLocationSummary = !pdiOnly
    && (!stockSection || stockSection === 'Stok Dealer dan masing-masing POS');
  const showUnitPage = pdiOnly || !stockSection || stockSection === 'Daftar unit';
  const showIntakePage = pdiOnly || !stockSection || stockSection === 'Penerimaan menunggu inspeksi';
  const showTransferPage = !pdiOnly
    && (!stockSection || stockSection === 'Transfer stok antar Dealer / POS');
  const showMovementPage = !pdiOnly
    && (!stockSection || stockSection === 'Riwayat stok masuk/keluar');

  const updatePdiStatus = async (event, unit, action) => {
    event?.preventDefault();
    setPdiError('');
    setPdiSavingId(unit.id);
    try {
      if (action === 'complete') {
        await onUpdatePdi(unit.id, action, pdiNotes[unit.id] || '', {
          frameNumber: pdiIdentifiers[unit.id]?.frameNumber ?? unit.frameNumber ?? '',
          engineNumber: pdiIdentifiers[unit.id]?.engineNumber ?? unit.engineNumber ?? '',
        }, pdiChecklistDrafts[unit.id] || getWaybillPdiChecklistAnswers(unit.pdiChecklist));
      } else if (action === 'save_checklist') {
        await onUpdatePdi(
          unit.id,
          action,
          pdiNotes[unit.id] || '',
          undefined,
          pdiChecklistDrafts[unit.id] || getWaybillPdiChecklistAnswers(unit.pdiChecklist),
        );
      } else {
        await onUpdatePdi(unit.id, action, pdiNotes[unit.id] || '');
      }
      if (action === 'complete' || action === 'save_checklist') {
        setPdiNotes((current) => ({ ...current, [unit.id]: '' }));
      }
      if (action === 'complete') {
        setPdiIdentifiers((current) => {
          const next = { ...current };
          delete next[unit.id];
          return next;
        });
      }
    } catch (error) {
      setPdiError(error.message);
    } finally {
      setPdiSavingId('');
    }
  };

  const stockSectionTitle = stockSectionTargets[stockSection] ? stockSection : 'Stok unit motor';
  return <section className={`content${!pdiOnly ? ' dealer-stock-workspace' : ''}`}>
    <div className="page-heading">
      <div><div className="eyebrow">{pdiOnly ? 'PERSIAPAN KENDARAAN' : 'INVENTARIS'} <span>/</span> {pdiOnly ? 'PDI' : 'PENGELOLAAN STOK'}</div><h1>{pdiOnly ? 'Inspeksi unit (PDI)' : stockSectionTitle}</h1>
        <p>{pdiOnly
          ? 'Unit yang sudah masuk SPK diprioritaskan; Anda tetap dapat memilih unit stok lain untuk diperiksa.'
          : 'Catat penerimaan dalam jumlah unit. Unit dapat dipesan melalui SPK sebelum inspeksi identitas; nomor rangka dan mesin harus dilengkapi sebelum PDI dan pengiriman.'}</p></div>
      {!pdiOnly && showUnitPage && canManage && <div className="form-actions">
        <button
          aria-controls="dealer-stock-entry-form"
          aria-expanded={stockFormOpen}
          className="button button-primary"
          onClick={() => setStockFormOpen((open) => !open)}
          type="button"
        >
          {stockFormOpen ? 'Tutup formulir stok' : '＋ Input stok tambahan'}
        </button>
        <button
          aria-controls="dealer-stock-import-form"
          aria-expanded={stockImportOpen}
          className="button button-quiet"
          onClick={() => setStockImportOpen((open) => !open)}
          type="button"
        >
          {stockImportOpen ? 'Tutup impor CSV' : 'Impor stok CSV'}
        </button>
      </div>}
    </div>
    {showLocationSummary && <section className="table-card full-table dealer-stock-location-recap" id="dealer-stock-location-recap">
      <div className="table-heading"><div><h2>Stok Dealer dan masing-masing POS</h2>
        <p>Rekap stok semua lokasi yang dapat diakses akun ini, termasuk POS dengan detail stok cabang.</p></div></div>
      <div className="table-scroll"><table><thead><tr>
        <th>LOKASI</th>{stockSummaryHeaders.map(([label]) => <th key={label}>{label.toUpperCase()}</th>)}
      </tr></thead><tbody>
        {stockLocationGroups.map((group) => <tr key={group.id}>
          <td><strong>{group.name}</strong>{group.isVirtual && <small>POS dari keterangan stok</small>}</td>
          {group.stockSummary.map(([label, total]) => <td key={label}>{total}</td>)}
        </tr>)}
        {!stockLocationGroups.length && <tr><td colSpan={stockSummaryHeaders.length + 1}>Belum ada stok Dealer atau POS.</td></tr>}
      </tbody></table></div>
    </section>}
    {showLocationSummary && <StockSummary intakes={intakes} units={units} />}
    {notice && <div className="notice" role="status">{notice}</div>}
    {showUnitPage && formError && <div className="notice error-notice" role="alert">{formError}</div>}
    {showUnitPage && importError && <div className="notice error-notice" role="alert">{importError}</div>}
    {pdiOnly && <div className="activation-summary-grid finance-summary-grid">
        <article className="stat-card"><div className="stat-top"><span>Prioritas SPK</span></div>
          <strong>{pdiUnits.filter((unit) => (unit.spkNumber
            || spks.some((spk) => spk.unitId === unit.id)) && unit.pdiStatus !== 'completed').length}</strong></article>
        <article className="stat-card"><div className="stat-top"><span>PDI berjalan</span></div>
          <strong>{pdiUnits.filter((unit) => unit.pdiStatus === 'in_progress').length}</strong></article>
        <article className="stat-card"><div className="stat-top"><span>Unit stok lainnya</span></div>
          <strong>{pdiUnits.filter((unit) => !(unit.spkNumber
            || spks.some((spk) => spk.unitId === unit.id))).length}</strong></article>
      </div>}
    {!pdiOnly && showUnitPage && canManage && stockImportOpen && <section className="table-card full-table" id="dealer-stock-import-form">
      <div className="table-heading"><div><h2>Impor stok per unit dari CSV</h2>
        <p>Gunakan file CSV hasil ekspor Excel. Setiap baris harus berisi nomor mesin dan rangka; kode/model/warna, DAY, supplier dan keterangan mengikuti format daftar stok. Pemetaan model ke katalog opsional; nama dari CSV tetap disimpan. Harga OTR opsional dan boleh dikosongkan.</p></div></div>
      <div className="form-grid four-columns">
        <label className="field"><span>Cabang tujuan <i>*</i></span>
          <select onChange={(event) => setImportBranchId(event.target.value)} required value={importBranchId}>
            <option value="">Pilih cabang</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
        <label className="field"><span>File stok (.csv) <i>*</i></span>
          <input accept=".csv,text/csv" onChange={loadStockCsv} type="file" />
        </label>
        <div className="form-actions"><button className="button button-quiet" onClick={downloadStockTemplate} type="button">Unduh template CSV</button></div>
      </div>
      {catalogError && <p className="notice" role="status">{catalogError}</p>}
      {importRows.length > 0 && <>
        <p className={importInvalidCount ? 'notice error-notice' : 'notice'} role="status">
          {importRows.length} baris dibaca; {importInvalidCount} baris perlu diperbaiki. {importInvalidCount === 0 && 'Siap diimpor secara atomik.'}
        </p>
        <div className="form-grid four-columns">
          {importModelNames.filter((name) => {
            const key = catalogMatchKey(name);
            return !catalogProducts.some((product) => product.slug === importMappings[key]);
          }).map((name) => {
            const key = catalogMatchKey(name);
            return <label className="field" key={key}><span>Model katalog (opsional) · {name}</span>
              <select onChange={(event) => setImportMappings((current) => ({ ...current, [key]: event.target.value }))} value={importMappings[key] || ''}>
                <option value="">Gunakan nama model dari CSV</option>
                {catalogProducts.map((product) => <option key={product.slug} value={product.slug}>{product.name} · {rupiah(product.price)}</option>)}
              </select>
            </label>;
          })}
        </div>
        <div className="table-scroll"><table><thead><tr>
          <th>BARIS</th><th>NAMA / KODE MOTOR</th><th>TAHUN / DAY</th><th>WARNA / KODE</th>
          <th>NO. RANGKA</th><th>NO. MESIN</th><th>HARGA OTR</th><th>VALIDASI</th>
        </tr></thead><tbody>
          {importRowsWithProducts.slice(0, 12).map((row) => <tr key={row.rowNumber}>
            <td>{row.rowNumber}</td><td>{row.sourceModel}<small>{row.modelCode || '—'}</small></td>
            <td>{row.modelYear} / {row.stockAgeDays ?? row.stockEntryDate}</td>
            <td>{row.color}<small>{row.colorCode || '—'}</small></td>
            <td>{row.frameNumber || '—'}</td><td>{row.engineNumber || '—'}</td>
            <td className="amount">{row.unit.otrPrice == null ? '—' : rupiah(row.unit.otrPrice)}</td>
            <td>{row.errors.length ? row.errors.join(' ') : 'Siap'}</td>
          </tr>)}
        </tbody></table></div>
        {importRows.length > 12 && <p>Menampilkan 12 dari {importRows.length} baris; seluruh baris divalidasi sebelum disimpan.</p>}
        <div className="form-actions"><button
          className="button button-primary"
          disabled={importSaving || importInvalidCount > 0 || !importBranchId}
          onClick={submitStockImport}
          type="button"
        >{importSaving ? 'Mengimpor…' : `Impor ${importRows.length} unit`}</button></div>
      </>}
    </section>}
    {!pdiOnly && showUnitPage && canManage && stockFormOpen && <form className="spk-form" id="dealer-stock-entry-form" onSubmit={submit}>
      <div className="form-section">
        <div className="section-title"><span className="section-number">01</span><div><h2>{isDealerPosWorkspace ? 'Input stok motor' : 'Tambah unit motor'}</h2><p>{isDealerPosWorkspace ? 'Isi data motor mengikuti kolom template CSV. Satu formulir mencatat satu unit.' : 'Pilih model Honda atau ketik nama secara manual, lalu catat jumlah penerimaan.'}</p></div></div>
        {catalogError && <p className="notice" role="status">{catalogError}</p>}
        <div className="form-grid four-columns">
          {isDealerPosWorkspace ? <>
            {branches.length > 1 && <label className="field"><span>Dealer / POS tujuan <i>*</i></span><select name="branchId" onChange={update} required value={draft.branchId}><option value="">Pilih dealer / POS</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}
            <label className="field"><span>No Mesin <i>*</i></span><input autoComplete="off" maxLength="80" name="engineNumber" onChange={update} required value={draft.engineNumber} /></label>
            <label className="field"><span>No Rangka <i>*</i></span><input autoComplete="off" maxLength="80" name="frameNumber" onChange={update} required value={draft.frameNumber} /></label>
            <label className="field"><span>Tahun <i>*</i></span><input max="2100" min="1980" name="modelYear" onChange={update} required type="number" value={draft.modelYear} /></label>
            <label className="field"><span>DAY <i>*</i></span><input max="36500" min="0" name="stockAgeDays" onChange={update} required type="number" value={draft.stockAgeDays} /></label>
            <label className="field"><span>Kode Motor</span><input maxLength="80" name="modelCode" onChange={update} value={draft.modelCode} /></label>
            <label className="field"><span>Nama Motor <i>*</i></span><input autoComplete="off" list="dealer-honda-models" maxLength="120" name="model" onChange={(event) => selectModel(event.target.value)} placeholder="Pilih katalog atau ketik manual" required value={draft.model} /><datalist id="dealer-honda-models">{catalogProducts.map((product) => <option key={product.id} value={product.name} />)}</datalist></label>
            <label className="field"><span>Kode Warna</span><input maxLength="80" name="colorCode" onChange={update} value={draft.colorCode} /></label>
            <label className="field"><span>Nama Warna <i>*</i></span>
              {selectedCatalogProduct?.colors?.length
                ? <select name="color" onChange={update} required value={draft.color}>{selectedCatalogProduct.colors.map((color) => <option key={color} value={color}>{color}</option>)}</select>
                : <input maxLength="80" name="color" onChange={update} required value={draft.color} />}
            </label>
            <label className="field"><span>Supplier</span><input maxLength="160" name="supplierName" onChange={update} value={draft.supplierName} /></label>
            <label className="field"><span>Keterangan</span><input maxLength="500" name="stockNote" onChange={update} value={draft.stockNote} /></label>
            <label className="field"><span>Harga OTR (opsional)</span><div className="input-prefix"><span>Rp</span><input inputMode="numeric" name="otrPrice" onChange={updatePrice} ref={priceInputRef} type="text" value={formatNumberInput(draft.otrPrice)} /></div></label>
          </> : <>
            <label className="field"><span>Cabang <i>*</i></span><select name="branchId" onChange={update} required value={draft.branchId}><option value="">Pilih cabang</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
            <label className="field"><span>Jenis kendaraan <i>*</i></span><select name="vehicleCategory" onChange={update} value={draft.vehicleCategory}><option value="motor">Sepeda motor</option><option value="mobil">Mobil</option></select></label>
            <label className="field"><span>No. faktur penerimaan</span><input maxLength="100" name="receivingInvoice" onChange={update} value={draft.receivingInvoice} /></label>
            <label className="field"><span>Supplier / main dealer</span><input maxLength="160" name="supplierName" onChange={update} value={draft.supplierName} /></label>
            <label className="field"><span>Jenis pencatatan <i>*</i></span><select name="stockOrigin" onChange={update} value={draft.stockOrigin}><option value="opening">Stok awal</option><option value="incoming">Kendaraan masuk</option></select></label>
            <label className="field"><span>Usia stok (hari) <i>*</i></span><input max="36500" min="0" name="stockAgeDays" onChange={update} required type="number" value={draft.stockAgeDays} /></label>
            <label className="field"><span>Tanggal masuk <i>*</i></span><input name="stockEntryDate" onChange={update} required type="date" value={draft.stockEntryDate} /></label>
            <label className="field"><span>Nama unit motor <i>*</i></span><input autoComplete="off" list="dealer-honda-models" maxLength="120" name="model" onChange={(event) => selectModel(event.target.value)} placeholder="Pilih katalog atau ketik manual" required value={draft.model} /><datalist id="dealer-honda-models">{catalogProducts.map((product) => <option key={product.id} value={product.name} />)}</datalist></label>
            <label className="field"><span>Kode motor</span><input maxLength="80" name="modelCode" onChange={update} value={draft.modelCode} /></label>
            <label className="field"><span>Merek <i>*</i></span><input maxLength="80" name="brand" onChange={update} required value={draft.brand} /></label>
            <label className="field"><span>Tipe / spesifikasi <i>*</i></span><input maxLength="120" name="specification" onChange={update} required value={draft.specification} /></label>
            <label className="field"><span>Tahun <i>*</i></span><input max="2100" min="1980" name="modelYear" onChange={update} required type="number" value={draft.modelYear} /></label>
            <label className="field"><span>Warna <i>*</i></span>
              {selectedCatalogProduct?.colors?.length
                ? <select name="color" onChange={update} required value={draft.color}>{selectedCatalogProduct.colors.map((color) => <option key={color} value={color}>{color}</option>)}</select>
                : <input maxLength="80" name="color" onChange={update} required value={draft.color} />}
            </label>
            <label className="field"><span>Kode warna</span><input maxLength="80" name="colorCode" onChange={update} value={draft.colorCode} /></label>
            <label className="field"><span>Harga OTR (opsional)</span><div className="input-prefix"><span>Rp</span><input inputMode="numeric" name="otrPrice" onChange={updatePrice} ref={priceInputRef} type="text" value={formatNumberInput(draft.otrPrice)} /></div></label>
            <label className="field"><span>Jumlah unit masuk <i>*</i></span><input max="1000" min="1" name="quantity" onChange={update} required type="number" value={draft.quantity || '1'} /></label>
            <label className="field"><span>Nomor rangka</span><input autoComplete="off" maxLength="80" name="frameNumber" onChange={update} value={draft.frameNumber} /></label>
            <label className="field"><span>Nomor mesin</span><input autoComplete="off" maxLength="80" name="engineNumber" onChange={update} value={draft.engineNumber} /></label>
            <label className="field"><span>Keterangan stok</span><input maxLength="500" name="stockNote" onChange={update} value={draft.stockNote} /></label>
          </>}
        </div>
        <div className="form-actions"><button className="button button-primary" disabled={saving} type="submit">{saving ? 'Menyimpan…' : 'Simpan penerimaan stok'} <span>＋</span></button></div>
      </div>
    </form>}
    {showUnitPage && <section className={`table-card full-table ${pdiOnly ? 'dealer-pdi-inventory' : 'dealer-unit-inventory'}`} id={pdiOnly ? undefined : 'dealer-stock-units'}>
      <div className="table-heading stock-table-heading"><div><h2>{pdiOnly ? 'Antrean inspeksi PDI' : 'Daftar unit'}</h2><p>{pdiOnly
        ? `${pdiUnits.length} unit stok tersedia untuk inspeksi; unit ber-SPK yang belum PDI berada di prioritas teratas.`
        : `${filteredInventoryRows.length} dari ${units.length} unit ditampilkan; unit yang menunggu identitas dapat dipesan melalui SPK dan dilengkapi setelahnya.`}</p></div>
        {!pdiOnly && <div aria-label="Filter daftar unit" className="table-tools stock-filters" role="group">
          <input
            aria-label="Cari unit stok"
            onChange={(event) => setStockSearch(event.target.value)}
            placeholder="Cari model, rangka, mesin, lokasi"
            type="search"
            value={stockSearch}
          />
          <select
            aria-label="Filter lokasi stok"
            onChange={(event) => setStockLocationFilter(event.target.value)}
            value={stockLocationFilter}
          >
            <option value="all">Semua lokasi</option>
            {stockLocationOptions.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
          <select
            aria-label="Filter status stok"
            onChange={(event) => setStockStatusFilter(event.target.value)}
            value={stockStatusFilter}
          >
            <option value="all">Semua status</option>
            {stockStatusOptions.map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
          {(stockSearch || stockLocationFilter !== 'all' || stockStatusFilter !== 'all') && <button
            className="button button-quiet stock-filter-reset"
            onClick={() => {
              setStockSearch('');
              setStockLocationFilter('all');
              setStockStatusFilter('all');
            }}
            type="button"
          >Reset filter</button>}
        </div>}
      </div>
      {pdiError && <p className="notice error-notice" role="alert">{pdiError}</p>}
      <div className="table-scroll"><table><thead><tr><th>TANGGAL MASUK / DAY</th><th>LOKASI</th><th>JENIS</th><th>KENDARAAN / KODE</th><th>TAHUN / WARNA</th><th>NO. RANGKA</th><th>NO. MESIN</th><th>FAKTUR</th><th>SUPPLIER</th><th>HARGA OTR</th>{!pdiOnly && <><th>STATUS</th><th>MUTASI TERAKHIR</th></>}{canInspectPdi && <th>PDI / PRIORITAS</th>}{canManage && !pdiOnly && <th>AKSI</th>}</tr></thead><tbody>
        {filteredInventoryRows.map(({ unit, location }) => {
          const hasApprovedWaybill = unit.waybillStatus === 'APPROVED' && Boolean(unit.waybillNumber);
          const checklistAnswers = pdiChecklistDrafts[unit.id]
            || getWaybillPdiChecklistAnswers(unit.pdiChecklist);
          const checklistComplete = isWaybillPdiChecklistComplete(checklistAnswers);
          const canInspectChecklist = hasApprovedWaybill
            && ['in_progress', 'completed'].includes(unit.pdiStatus);
          return <Fragment key={unit.id}><tr>
          <td>{unit.stockEntryDate}<small>DAY {ageInDays(unit.stockEntryDate)}</small></td><td>{location.name || unit.branchName || '—'}</td>
          <td>{unit.vehicleCategory === 'mobil' ? 'Mobil' : 'Sepeda motor'}</td>
          <td>{unit.brand} {unit.model} {unit.specification}<small>{getStockUnitDetails(unit, location)}</small></td>
          <td>{unit.modelYear} / {unit.color}<small>{unit.colorCode || '—'}</small></td><td>{unit.frameNumber || 'Menunggu inspeksi'}</td><td>{unit.engineNumber || 'Menunggu inspeksi'}</td>
          <td>{unit.receivingInvoice || '—'}</td><td>{unit.supplierName || '—'}</td>
          <td className="amount">{unit.otrPrice == null ? '—' : rupiah(unit.otrPrice)}</td>
          {!pdiOnly && <><td>{stockStatusLabels[unit.stockStatus] || 'Terkirim'}</td>
          <td>{dateTime(unit.statusUpdatedAt)}</td></>}
          {canInspectPdi && <td className="pdi-status-cell">
            {(unit.spkNumber || spks.find((spk) => spk.unitId === unit.id)?.spkNumber)
              && unit.pdiStatus !== 'completed'
              && <span className="pdi-priority">Prioritas SPK {unit.spkNumber || spks.find((spk) => spk.unitId === unit.id)?.spkNumber}</span>}
            <strong>{unit.pdiStatus === 'completed' ? 'PDI selesai'
              : unit.pdiStatus === 'in_progress' ? 'PDI berjalan' : 'Menunggu PDI'}</strong>
            {hasApprovedWaybill && <small className={checklistComplete && unit.pdiStatus === 'completed'
              ? 'pdi-checklist-ready' : 'pdi-checklist-pending'}>
              {checklistComplete && unit.pdiStatus === 'completed'
                ? 'Checklist lengkap; unit siap diambil driver.'
                : 'Semua item wajib Ya. Jika ada Tidak, unit tetap ditahan sampai diperbaiki dan diperiksa ulang.'}
            </small>}
            {!unit.frameNumber || !unit.engineNumber
              ? <><small>Lengkapi nomor rangka dan mesin sebelum PDI.</small>
                {canInspectPdi && <button className="button button-quiet" onClick={() => {
                  setIdentityUnitId(unit.id);
                  setIdentityError('');
                }} type="button">Lengkapi identitas</button>}
              </>
              : unit.pdiStatus !== 'completed'
                && (unit.spkNumber || spks.find((spk) => spk.unitId === unit.id)?.spkNumber)
                && unit.waybillStatus !== 'APPROVED'
              ? <small>PDI menunggu SPK disetujui dan Surat Jalan disetujui ADH.</small>
              : (unit.pdiStatus || 'pending') === 'pending' && <button
                className="button button-quiet"
                disabled={pdiSavingId === unit.id}
                onClick={() => {
                  setPdiExpandedUnitId(unit.id);
                  updatePdiStatus(null, unit, 'start');
                }}
                type="button"
              >{pdiSavingId === unit.id ? 'Menyimpan…' : 'Mulai inspeksi'}</button>}
            {canInspectChecklist && <button
              aria-controls={`pdi-detail-${unit.id}`}
              aria-expanded={pdiExpandedUnitId === unit.id}
              className="button button-secondary pdi-open-button"
              onClick={() => setPdiExpandedUnitId((current) => (
                current === unit.id ? '' : unit.id
              ))}
              type="button"
            >{pdiExpandedUnitId === unit.id
              ? 'Tutup checklist'
              : unit.pdiStatus === 'completed' ? 'Lihat checklist' : 'Isi checklist'}</button>}
          </td>}
          {canManage && !pdiOnly && <td>
            {!unit.frameNumber || !unit.engineNumber
              ? <button className="button button-quiet" onClick={() => {
                setIdentityUnitId(unit.id);
                setIdentityError('');
              }} type="button">Lengkapi identitas</button>
              : '—'}
          </td>}
        </tr>
        {pdiExpandedUnitId === unit.id && canInspectChecklist && <tr className="pdi-detail-row">
          <td colSpan={unitColumnCount}>
            <section aria-label={`Pemeriksaan PDI ${unit.model || ''}`} className="pdi-detail-panel" id={`pdi-detail-${unit.id}`}>
              <div className="pdi-detail-heading">
                <div>
                  <h3>Checklist PDI dan verifikasi unit</h3>
                  <p>{unit.brand} {unit.model} {unit.specification} · No. Surat Jalan {unit.waybillNumber}</p>
                </div>
                <button
                  aria-label="Tutup checklist PDI"
                  className="button button-quiet"
                  onClick={() => setPdiExpandedUnitId('')}
                  type="button"
                >Tutup</button>
              </div>
              <form className="pdi-action pdi-detail-form" onSubmit={(event) => updatePdiStatus(event, unit, 'complete')}>
                {unit.pdiStatus === 'in_progress' && <>
                  <label className="field"><span>Verifikasi nomor rangka <i>*</i></span>
                    <input
                      autoComplete="off"
                      maxLength="80"
                      onChange={(event) => setPdiIdentifiers((current) => ({
                        ...current,
                        [unit.id]: { ...current[unit.id], frameNumber: event.target.value },
                      }))}
                      required
                      value={pdiIdentifiers[unit.id]?.frameNumber ?? unit.frameNumber ?? ''}
                    />
                  </label>
                  <label className="field"><span>Verifikasi nomor mesin <i>*</i></span>
                    <input
                      autoComplete="off"
                      maxLength="80"
                      onChange={(event) => setPdiIdentifiers((current) => ({
                        ...current,
                        [unit.id]: { ...current[unit.id], engineNumber: event.target.value },
                      }))}
                      required
                      value={pdiIdentifiers[unit.id]?.engineNumber ?? unit.engineNumber ?? ''}
                    />
                  </label>
                </>}
                <fieldset className="pdi-checklist pdi-detail-checklist">
                  <legend>Kelengkapan Surat Jalan</legend>
                  <div className="pdi-checklist-grid">
                    {WAYBILL_PDI_CHECKLIST_ITEMS.map((item) => (
                      <label className="pdi-checklist-row" key={item.id}>
                        <span>{item.label} <small>({item.quantity})</small></span>
                        <select
                          aria-label={`${item.label} PDI ${unit.model}`}
                          onChange={(event) => setPdiChecklistDrafts((current) => ({
                            ...current,
                            [unit.id]: {
                              ...(current[unit.id] || getWaybillPdiChecklistAnswers(unit.pdiChecklist)),
                              [item.id]: event.target.value,
                            },
                          }))}
                          required
                          value={checklistAnswers[item.id]}
                        >
                          <option value="">Pilih</option>
                          <option value="yes">Ya</option>
                          <option value="no">Tidak</option>
                        </select>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="field pdi-note-field"><span>Keterangan PDI</span>
                  <textarea
                    aria-label={`Catatan PDI ${unit.model}`}
                    maxLength="500"
                    onChange={(event) => setPdiNotes((current) => ({ ...current, [unit.id]: event.target.value }))}
                    placeholder="Catatan pemeriksaan atau perbaikan"
                    value={pdiNotes[unit.id] || ''}
                  />
                </label>
                <div className="pdi-detail-actions">
                  <button
                    className="button button-quiet"
                    disabled={pdiSavingId === unit.id}
                    onClick={() => updatePdiStatus(null, unit, 'save_checklist')}
                    type="button"
                  >{pdiSavingId === unit.id ? 'Menyimpan…' : 'Simpan checklist'}</button>
                  {unit.pdiStatus === 'in_progress' && <button
                    className="button button-primary"
                    disabled={pdiSavingId === unit.id || !checklistComplete}
                    type="submit"
                  >{pdiSavingId === unit.id ? 'Menyimpan…' : 'Selesaikan PDI'}</button>}
                </div>
              </form>
            </section>
          </td>
        </tr>}
        {identityUnitId === unit.id && (!unit.frameNumber || !unit.engineNumber) && <tr>
          <td colSpan={unitColumnCount}><form className="form-grid four-columns" onSubmit={(event) => completeUnitInspection(event, unit)}>
            <label className="field"><span>Nomor rangka <i>*</i></span><input autoComplete="off" maxLength="80" onChange={(event) => setIdentityDraft((current) => ({ ...current, frameNumber: event.target.value }))} required value={identityDraft.frameNumber} /></label>
            <label className="field"><span>Nomor mesin <i>*</i></span><input autoComplete="off" maxLength="80" onChange={(event) => setIdentityDraft((current) => ({ ...current, engineNumber: event.target.value }))} required value={identityDraft.engineNumber} /></label>
            <div className="form-actions"><button className="button button-primary" disabled={identitySaving} type="submit">{identitySaving ? 'Menyimpan…' : 'Simpan identitas unit'}</button><button className="button button-quiet" onClick={() => setIdentityUnitId('')} type="button">Batal</button></div>
            {identityError && <p className="notice error-notice" role="alert">{identityError}</p>}
          </form></td>
        </tr>}
          </Fragment>;
        })}
        {!filteredInventoryRows.length && <tr><td colSpan={unitColumnCount}>{prioritizedUnits.length
          ? 'Tidak ada unit yang sesuai dengan filter.'
          : pdiOnly
            ? 'Belum ada unit stok yang dapat diperiksa.'
            : 'Belum ada unit terverifikasi. Periksa menu Penerimaan menunggu inspeksi untuk stok yang menunggu identitas.'}</td></tr>}
      </tbody><tfoot><tr className="stock-table-total"><td colSpan={unitColumnCount}>
        <strong>Total: {filteredInventoryRows.length} unit</strong>
        {filteredInventoryRows.length !== prioritizedUnits.length && <small>Dari {prioritizedUnits.length} unit dalam daftar.</small>}
      </td></tr></tfoot></table></div>
    </section>}
    {showIntakePage && (canManage || canInspectPdi) && <section className="table-card full-table" id={pdiOnly ? undefined : 'dealer-stock-intakes'}>
      <div className="table-heading"><div><h2>{pdiOnly ? 'Stok menunggu inspeksi identitas' : 'Penerimaan menunggu inspeksi'}</h2><p>Lengkapi nomor rangka dan mesin per unit. Stok yang belum teridentifikasi juga dapat dipesan melalui SPK.</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>TANGGAL</th><th>CABANG</th><th>KENDARAAN</th><th>TAHUN / WARNA</th><th>JUMLAH MASUK</th><th>TERSISA</th><th>FAKTUR</th><th>SUPPLIER</th><th>HARGA OTR</th><th>AKSI</th></tr></thead><tbody>
        {intakes.filter((intake) => intake.quantityRemaining > 0).map((intake) => <Fragment key={intake.id}>
          <tr>
            <td>{intake.stockEntryDate}<small>DAY {ageInDays(intake.stockEntryDate)}</small></td><td>{getDealerMotorStockLocation(intake, branches).name || intake.branchName || '—'}</td>
            <td>{intake.brand} {intake.model} {intake.specification}<small>{getStockUnitDetails(intake, getDealerMotorStockLocation(intake, branches))}</small></td><td>{intake.modelYear} / {intake.color}<small>{intake.colorCode || '—'}</small></td>
            <td>{intake.quantityReceived}</td><td>{intake.quantityRemaining}</td>
            <td>{intake.receivingInvoice || '—'}</td><td>{intake.supplierName || '—'}</td>
            <td className="amount">{intake.otrPrice == null ? '—' : rupiah(intake.otrPrice)}</td>
            <td><button className="button button-quiet" onClick={() => { setInspectionUnitId(intake.id); setInspectionError(''); }} type="button">Inspeksi unit</button></td>
          </tr>
          {inspectionUnitId === intake.id && <tr><td colSpan="10"><form className="form-grid four-columns" onSubmit={(event) => completeInspection(event, intake)}>
            <label className="field"><span>Nomor rangka <i>*</i></span><input autoComplete="off" maxLength="80" onChange={(event) => setInspectionDraft((current) => ({ ...current, frameNumber: event.target.value }))} required value={inspectionDraft.frameNumber} /></label>
            <label className="field"><span>Nomor mesin <i>*</i></span><input autoComplete="off" maxLength="80" onChange={(event) => setInspectionDraft((current) => ({ ...current, engineNumber: event.target.value }))} required value={inspectionDraft.engineNumber} /></label>
            <div className="form-actions"><button className="button button-primary" disabled={inspectionSaving} type="submit">{inspectionSaving ? 'Menyimpan…' : 'Selesaikan inspeksi 1 unit'}</button><button className="button button-quiet" onClick={() => setInspectionUnitId('')} type="button">Batal</button></div>
            {inspectionError && <p className="notice error-notice" role="alert">{inspectionError}</p>}
          </form></td></tr>}
        </Fragment>)}
        {!intakes.some((intake) => intake.quantityRemaining > 0) && <tr><td colSpan="10">Tidak ada penerimaan yang menunggu inspeksi.</td></tr>}
      </tbody></table></div>
    </section>}
    {showIntakePage && !pdiOnly && !canManage && !canInspectPdi && <section className="table-card full-table" id="dealer-stock-intakes">
      <div className="table-heading"><div><h2>Penerimaan menunggu inspeksi</h2>
        <p>Akun ini belum memiliki akses untuk memeriksa atau melengkapi identitas unit yang diterima.</p></div></div>
    </section>}
    {showTransferPage && <DealerMotorStockTransfers
      activeBranchId={activeBranchId}
      branches={branches}
      canApprove={canApproveTransfers}
      canCreate={canCreateTransfers}
      canReceive={canManage}
      onTransferReceived={onTransferReceived}
      units={units}
    />}
    {showMovementPage && <section className="table-card full-table" id="dealer-stock-movements">
      <div className="table-heading"><div><h2>Riwayat stok masuk/keluar</h2><p>{movements.length} mutasi terakhir</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>TANGGAL</th><th>ARUS STOK</th><th>CABANG</th><th>MOTOR</th><th>JUMLAH</th><th>NO. RANGKA</th><th>SPK</th><th>PETUGAS</th><th>KETERANGAN</th></tr></thead><tbody>
        {movements.map((movement) => <tr key={movement.id}>
          <td>{dateTime(movement.createdAt)}</td>
          <td>{movementLabels[movement.eventType] || movement.eventType}</td>
          <td>{movement.branchName || '—'}</td>
          <td>{movement.brand} {movement.model} {movement.specification}</td>
          <td>{movement.quantity || 1}</td>
          <td>{movement.frameNumber || '—'}</td>
          <td>{movement.spkNumber || '—'}</td>
          <td>{movement.createdByName || '—'}</td>
          <td>{movement.note}</td>
        </tr>)}
        {!movements.length && <tr><td colSpan="9">Belum ada mutasi stok.</td></tr>}
      </tbody></table></div>
    </section>}
  </section>;
}

export function DealerMotorStockTransfers({
  activeBranchId,
  branches = [],
  canApprove = false,
  canCreate = false,
  canReceive = false,
  onTransferReceived,
  units = [],
}) {
  const [transfers, setTransfers] = useState([]);
  const [unitId, setUnitId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadTransfers = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/dealer-motor/stock-transfers');
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Daftar transfer stok tidak dapat dimuat.');
      if (!Array.isArray(result.transfers)) throw new Error('Data transfer stok dari server tidak valid.');
      setTransfers(result.transfers);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canApprove || canCreate || canReceive) void loadTransfers();
  }, [canApprove, canCreate, canReceive]);

  const submitTransfer = async (event) => {
    event.preventDefault();
    if (!unitId || !toBranchId) {
      setError('Pilih unit dan lokasi tujuan transfer.');
      return;
    }
    setBusyId('new');
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/dealer-motor/stock-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitId, toBranchId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Surat Jalan transfer tidak dapat dibuat.');
      if (!result.transfer?.id) throw new Error('Data Surat Jalan transfer dari server tidak valid.');
      setMessage(`Surat Jalan ${result.transfer.waybillNumber} dibuat dan menunggu approval ADH.`);
      setUnitId('');
      setToBranchId('');
      await loadTransfers();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusyId('');
    }
  };

  const reviewTransfer = async (transfer, action) => {
    const reason = action === 'reject'
      ? window.prompt(`Alasan menolak Surat Jalan ${transfer.waybillNumber}?`)?.trim() || ''
      : '';
    if (action === 'reject' && !reason) return;
    setBusyId(transfer.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/dealer-motor/stock-transfers/${transfer.id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Approval transfer stok tidak dapat disimpan.');
      setMessage(action === 'approve'
        ? `Surat Jalan ${transfer.waybillNumber} disetujui ADH.`
        : `Surat Jalan ${transfer.waybillNumber} ditolak.`);
      await loadTransfers();
    } catch (reviewError) {
      setError(reviewError.message);
    } finally {
      setBusyId('');
    }
  };

  const receiveTransfer = async (transfer) => {
    if (!window.confirm(`Konfirmasi unit pada ${transfer.waybillNumber} sudah diterima di ${transfer.toBranchName}?`)) return;
    setBusyId(transfer.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/dealer-motor/stock-transfers/${transfer.id}/receive`, { method: 'PATCH' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Penerimaan transfer tidak dapat dikonfirmasi.');
      if (!result.transfer?.unit?.id) throw new Error('Data penerimaan transfer dari server tidak valid.');
      onTransferReceived?.(result.transfer);
      setMessage(`Unit ${result.transfer.waybillNumber} masuk ke stok ${transfer.toBranchName}.`);
      await loadTransfers();
    } catch (receiveError) {
      setError(receiveError.message);
    } finally {
      setBusyId('');
    }
  };

  const availableUnits = units.filter((unit) => unit.stockStatus === 'available'
    && unit.frameNumber && unit.engineNumber);
  const targets = branches.filter((branch) => branch.id !== units.find((unit) => unit.id === unitId)?.branchId);
  const visibleTransfers = transfers.filter((transfer) => (
    (canApprove && transfer.status === 'PENDING_APPROVAL')
    || (canReceive && transfer.status === 'DELIVERED'
      && transfer.toBranchId === activeBranchId)
    || (canCreate && ['PENDING_APPROVAL', 'APPROVED', 'IN_DELIVERY', 'DELIVERED', 'RECEIVED', 'REJECTED'].includes(transfer.status))
  ));

  if (!canApprove && !canCreate && !canReceive) return <section className="table-card full-table" id="dealer-stock-transfers">
    <div className="table-heading"><div><h2>Transfer stok antar Dealer / POS</h2>
      <p>Akun ini belum memiliki akses untuk membuat, menyetujui, atau menerima transfer stok.</p></div></div>
  </section>;
  return <section className="table-card full-table" id="dealer-stock-transfers">
    <div className="table-heading"><div><h2>Transfer stok antar Dealer / POS</h2><p>Surat Jalan transfer harus disetujui ADH; stok berpindah setelah lokasi tujuan mengonfirmasi penerimaan.</p></div>
      <button className="button button-quiet" disabled={loading} onClick={() => void loadTransfers()} type="button">Muat ulang</button>
    </div>
    {message && <p className="notice" role="status">{message}</p>}
    {error && <p className="notice error-notice" role="alert">{error}</p>}
    {canCreate && <form className="form-grid four-columns" onSubmit={submitTransfer}>
      <label className="field"><span>Unit stok tersedia <i>*</i></span>
        <select onChange={(event) => setUnitId(event.target.value)} required value={unitId}>
          <option value="">Pilih unit</option>
          {availableUnits.map((unit) => <option key={unit.id} value={unit.id}>
            {[unit.branchName, unit.model, unit.specification, unit.color, unit.frameNumber].filter(Boolean).join(' · ')}
          </option>)}
        </select>
      </label>
      <label className="field"><span>Lokasi tujuan <i>*</i></span>
        <select onChange={(event) => setToBranchId(event.target.value)} required value={toBranchId}>
          <option value="">Pilih Dealer / POS</option>
          {targets.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
      </label>
      <div className="form-actions"><button className="button button-primary" disabled={busyId === 'new' || !availableUnits.length || !targets.length} type="submit">
        {busyId === 'new' ? 'Membuat…' : 'Buat Surat Jalan transfer'}
      </button></div>
      {!availableUnits.length && <small>Tidak ada unit tersedia dengan nomor rangka dan mesin lengkap.</small>}
    </form>}
    <div className="table-scroll"><table><thead><tr>
      <th>SURAT JALAN</th><th>UNIT</th><th>ASAL</th><th>TUJUAN</th><th>STATUS</th><th>DRIVER</th><th>AKSI</th>
    </tr></thead><tbody>
      {visibleTransfers.map((transfer) => <tr key={transfer.id}>
        <td>{transfer.waybillNumber}<small>{dateTime(transfer.createdAt)}</small></td>
        <td>{transfer.brand} {transfer.model} {transfer.specification}<small>{transfer.frameNumber} · {transfer.engineNumber}</small></td>
        <td>{transfer.fromBranchName}</td><td>{transfer.toBranchName}</td>
        <td>{transfer.status === 'PENDING_APPROVAL' ? 'Menunggu approval ADH'
          : transfer.status === 'APPROVED' ? 'Disetujui · menunggu driver'
            : transfer.status === 'IN_DELIVERY' ? 'Dalam pengiriman'
              : transfer.status === 'DELIVERED' ? 'Menunggu konfirmasi penerimaan'
                : transfer.status === 'RECEIVED' ? 'Diterima'
                  : transfer.status === 'REJECTED' ? `Ditolak${transfer.rejectionReason ? `: ${transfer.rejectionReason}` : ''}`
                    : transfer.status}</td>
        <td>{transfer.driverName || '—'}</td>
        <td className="spk-actions">
          {canApprove && transfer.status === 'PENDING_APPROVAL' && <>
            <button className="button button-primary" disabled={busyId === transfer.id} onClick={() => void reviewTransfer(transfer, 'approve')} type="button">Setujui</button>
            <button className="button button-quiet" disabled={busyId === transfer.id} onClick={() => void reviewTransfer(transfer, 'reject')} type="button">Tolak</button>
          </>}
          {canReceive && transfer.status === 'DELIVERED'
            && transfer.toBranchId === activeBranchId
            && <button className="button button-primary" disabled={busyId === transfer.id} onClick={() => void receiveTransfer(transfer)} type="button">Konfirmasi diterima</button>}
          {!['PENDING_APPROVAL', 'DELIVERED'].includes(transfer.status) && <span>—</span>}
        </td>
      </tr>)}
      {!loading && visibleTransfers.length === 0 && <tr><td colSpan="7">Tidak ada transfer stok untuk ditampilkan.</td></tr>}
    </tbody></table></div>
  </section>;
}

export function DriverDeliveryWorkspace({ isAuthenticated, notice, view = 'delivery', workspaceName }) {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [proofFiles, setProofFiles] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [printingWaybillId, setPrintingWaybillId] = useState('');

  useEffect(() => {
    const clearPrintingWaybill = () => setPrintingWaybillId('');
    window.addEventListener('afterprint', clearPrintingWaybill);
    return () => window.removeEventListener('afterprint', clearPrintingWaybill);
  }, []);

  const load = async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/dealer-motor/deliveries');
      if (!response.ok) throw new Error(await response.json().then((result) => result.message || 'Daftar pengiriman tidak dapat dimuat.'));
      const result = await response.json();
      if (!Array.isArray(result.deliveries)) throw new Error('Data pengiriman dari server tidak valid.');
      if (result.stockTransfers !== undefined && !Array.isArray(result.stockTransfers)) {
        throw new Error('Data transfer stok untuk pengiriman dari server tidak valid.');
      }
      setDeliveries([...result.deliveries, ...(result.stockTransfers || [])]);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isAuthenticated]);

  const claim = async (delivery) => {
    setBusyId(delivery.id);
    setError('');
    setMessage('');
    try {
      const path = delivery.isStockTransfer
        ? `/api/dealer-motor/stock-transfers/${delivery.id}/claim`
        : `/api/dealer-motor/spks/${delivery.id}/claim-delivery`;
      const response = await fetch(path, { method: 'PATCH' });
      if (!response.ok) throw new Error(await response.json().then((result) => result.message || 'Pengiriman tidak dapat diambil.'));
      setMessage(`${delivery.spkNumber} berhasil diambil untuk dikirim.`);
      await load();
    } catch (claimError) {
      setError(claimError.message);
    } finally {
      setBusyId('');
    }
  };

  const printWaybill = (delivery) => {
    flushSync(() => setPrintingWaybillId(delivery.id));
    window.print();
  };

  const submitProof = async (event, delivery) => {
    event.preventDefault();
    const photo = proofFiles[delivery.id];
    if (!photo) {
      setError('Pilih foto bukti serah-terima terlebih dahulu.');
      return;
    }
    if (!navigator.geolocation) {
      setError('Perangkat ini tidak menyediakan lokasi GPS.');
      return;
    }
    setBusyId(delivery.id);
    setError('');
    setMessage('');
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const body = new FormData();
        body.append('photo', photo);
        body.append('latitude', String(coords.latitude));
        body.append('longitude', String(coords.longitude));
        const path = delivery.isStockTransfer
          ? `/api/dealer-motor/stock-transfers/${delivery.id}/delivery-proof`
          : `/api/dealer-motor/spks/${delivery.id}/delivery-proof`;
        const response = await fetch(path, {
          method: 'POST',
          body,
        });
        if (!response.ok) throw new Error(await response.json().then((result) => result.message || 'Bukti serah-terima tidak dapat disimpan.'));
        setMessage(delivery.isStockTransfer
          ? `${delivery.waybillNumber} tiba di ${delivery.toBranchName}. Menunggu konfirmasi penerimaan lokasi tujuan.`
          : `${delivery.spkNumber} terkirim. Foto dan lokasi GPS tersimpan.`);
        setProofFiles((current) => ({ ...current, [delivery.id]: null }));
        await load();
      } catch (proofError) {
        setError(proofError.message);
      } finally {
        setBusyId('');
      }
    }, (locationError) => {
      setBusyId('');
      setError(`Lokasi tidak dapat diambil: ${locationError.message}`);
    }, { enableHighAccuracy: true, timeout: 15000 });
  };

  const mapView = view === 'map';

  return <section className="content">
    <div className="page-heading"><div><div className="eyebrow">PENJUALAN <span>/</span> {mapView ? 'MAP KONSUMEN' : 'PENGIRIMAN'}</div><h1>{mapView ? 'Map Konsumen' : 'Pengiriman kendaraan'}</h1><p>{mapView ? 'Buka tautan lokasi konsumen yang dicantumkan pada input SPK.' : 'Pilih sendiri tugas dari Surat Jalan yang sudah diterbitkan, lalu unggah foto serah-terima dan lokasi GPS pembeli.'}</p></div></div>
    {notice && <div className="notice" role="status">{notice}</div>}
    {message && <div className="notice" role="status">{message}</div>}
    {error && <div className="notice error-notice" role="alert">{error}</div>}
    {!isAuthenticated && <div className="notice">Masuk dengan akun DRIVER untuk mengambil tugas pengiriman.</div>}
    {loading && <p role="status">Memuat daftar pengiriman…</p>}
    {mapView ? <div className="delivery-list">
      {deliveries.filter((delivery) => !delivery.isStockTransfer).map((delivery) => {
        const mapUrl = safeMapUrl(delivery.shareLocation);
        return <article className="table-card delivery-card" key={delivery.id}>
          <div className="section-heading"><div><h2>{delivery.customerName}</h2><p>{delivery.spkNumber} · {delivery.brand} {delivery.model} {delivery.specification} · {delivery.color}</p></div>
            <strong>{delivery.deliveryStatus === 'ready' ? 'Menunggu driver' : 'Dalam pengiriman'}</strong></div>
          <p>{delivery.customerPhone} · {delivery.customerAddress}</p>
          {mapUrl
            ? <a className="button button-primary" href={mapUrl} rel="noreferrer" target="_blank">Buka lokasi konsumen di Google Maps <span>↗</span></a>
            : <p className="document-share-unavailable">Lokasi konsumen belum dicantumkan pada input SPK.</p>}
        </article>;
      })}
      {!loading && deliveries.filter((delivery) => !delivery.isStockTransfer).length === 0 && <section className="table-card receipt-empty"><h2>Tidak ada lokasi konsumen</h2><p>SPK pengiriman yang memiliki surat jalan akan muncul di sini.</p></section>}
    </div> : <div className="delivery-list">
      {deliveries.map((delivery) => <article className="table-card delivery-card" key={delivery.id}>
        <div className="section-heading"><div><h2>{delivery.isStockTransfer ? delivery.waybillNumber : `${delivery.spkNumber} · ${delivery.waybillDetails?.recipientName ?? delivery.customerName}`}</h2><p>{delivery.waybillDetails?.vehicleName ?? `${delivery.brand} ${delivery.model} ${delivery.specification}`} · {delivery.waybillDetails?.color ?? delivery.color}</p></div>
          <strong>{delivery.deliveryStatus === 'ready' ? 'Tersedia untuk diambil' : 'Tugas Anda'}</strong></div>
        <p>{delivery.isStockTransfer
          ? `${delivery.fromBranchName} → ${delivery.toBranchName}${delivery.toBranchAddress ? ` · ${delivery.toBranchAddress}` : ''}`
          : `${delivery.waybillDetails?.recipientPhone ?? delivery.customerPhone} · ${delivery.waybillDetails?.recipientAddress ?? delivery.customerAddress}`}</p>
        <p><strong>Surat Jalan:</strong> {delivery.waybillNumber || '—'}{!delivery.isStockTransfer && <> · <strong>SPK:</strong> {delivery.spkNumber}</>}</p>
        {delivery.deliveryScheduledAt && <p><strong>Jadwal pengiriman:</strong> {dateTime(delivery.deliveryScheduledAt)}</p>}
        <div className="delivery-document-actions">
          <button className="button button-quiet" onClick={() => printWaybill(delivery)} type="button">Cetak surat jalan</button>
          {!delivery.isStockTransfer && getWaybillWhatsAppUrl(delivery, workspaceName)
            ? <a className="button button-primary" href={getWaybillWhatsAppUrl(delivery, workspaceName)} rel="noreferrer" target="_blank">Bagikan surat jalan via WhatsApp</a>
            : !delivery.isStockTransfer && <span className="document-share-unavailable">WhatsApp pelanggan belum tersedia</span>}
        </div>
        <WaybillPrintDocument
          delivery={delivery}
          printing={printingWaybillId === delivery.id}
          workspaceName={workspaceName}
        />
        {delivery.deliveryStatus === 'ready'
          ? <button className="button button-primary" disabled={busyId === delivery.id} onClick={() => claim(delivery)} type="button">Ambil tugas sendiri <span>→</span></button>
          : <form onSubmit={(event) => submitProof(event, delivery)}>
            <label className="field"><span>{delivery.isStockTransfer ? 'Foto unit tiba di lokasi tujuan' : 'Foto serah-terima pembeli'} <i>*</i></span><input accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => setProofFiles((current) => ({ ...current, [delivery.id]: event.target.files?.[0] || null }))} required type="file" /></label>
            <button className="button button-primary" disabled={busyId === delivery.id} type="submit">{busyId === delivery.id ? 'Menyimpan…' : delivery.isStockTransfer ? 'Kirim bukti tiba & lokasi GPS' : 'Kirim bukti & lokasi GPS'}</button>
          </form>}
      </article>)}
      {!loading && deliveries.length === 0 && <section className="table-card receipt-empty"><h2>Tidak ada pengiriman</h2><p>SPK yang sudah disetujui akan muncul di sini dan dapat diambil oleh driver.</p></section>}
    </div>}
  </section>;
}
