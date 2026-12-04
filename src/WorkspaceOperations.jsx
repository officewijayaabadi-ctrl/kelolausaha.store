import { useEffect, useMemo, useRef, useState } from 'react';
import { branchAddons } from '../shared/plans.js';
import { dealerSalesRoles } from '../shared/dealer-sales-roles.js';
import { getDealerMotorStockGroups, getDealerMotorStockSummary } from './DealerMotorWorkspace.jsx';

const operationsUrl = '/api/workspace/operations';
const weekdays = [
  [1, 'Sen'], [2, 'Sel'], [3, 'Rab'], [4, 'Kam'], [5, 'Jum'], [6, 'Sab'], [7, 'Min'],
];
const inviteRoles = (businessType) => [
  'HRD',
  'SPV',
  'KEPALA TOKO',
  'ADMIN',
  ...(['dealer_motor', 'dealer_vehicle'].includes(businessType) ? dealerSalesRoles : ['SALES']),
  'KASIR',
];

async function requestJson(url, options) {
  const response = await fetch(url, options);
  let result = {};
  try {
    result = await response.json();
  } catch {
    if (response.ok) throw new Error('Server mengirim data yang tidak dapat dibaca.');
  }
  if (!response.ok) throw new Error(result.message || 'Permintaan tidak dapat diproses.');
  return result;
}

function getLocation() {
  if (!navigator.geolocation) return Promise.reject(new Error('Perangkat ini tidak menyediakan GPS.'));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => reject(new Error(error.code === error.PERMISSION_DENIED
        ? 'Izin lokasi ditolak. Izinkan akses lokasi untuk mencatat absensi.'
        : 'Lokasi GPS tidak dapat dibaca. Coba lagi di area dengan sinyal yang lebih baik.')),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  });
}

async function addPhotoWatermark(file, { latitude, longitude }) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Foto tidak dapat diproses pada perangkat ini.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const bandHeight = Math.max(82, Math.round(canvas.width * 0.075));
  context.fillStyle = 'rgba(20, 32, 29, 0.82)';
  context.fillRect(0, canvas.height - bandHeight, canvas.width, bandHeight);
  context.fillStyle = '#ffffff';
  context.font = `600 ${Math.max(14, Math.round(canvas.width * 0.022))}px sans-serif`;
  context.textBaseline = 'top';
  const stamp = new Date().toLocaleString('id-ID');
  const locationLine = `Google Maps · ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  context.fillText(`KelolaUsaha.store · ${stamp}`, 18, canvas.height - bandHeight + 12);
  context.fillText(locationLine, 18, canvas.height - bandHeight + Math.max(38, bandHeight * 0.52));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Foto bertanda lokasi gagal disiapkan.'));
        return;
      }
      resolve(new File([blob], `absensi-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.86);
  });
}

function money(value) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function statusLabel(status) {
  return ({
    present: 'Hadir',
    absent: 'Alfa',
    excused: 'Izin disetujui',
    day_off: 'Hari libur',
    upcoming: 'Belum berlangsung',
    not_due: 'Belum waktunya',
    pending: 'Menunggu',
    approved: 'Disetujui',
    rejected: 'Ditolak',
  })[status] || status;
}

function csvCell(value) {
  const text = String(value ?? '');
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

const attendanceHeaders = [
  'Tanggal', 'Nama karyawan', 'Peran', 'Cabang', 'Status',
  'Jam masuk', 'Jam pulang', 'Lokasi masuk',
];

function formatAttendanceTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function buildAttendanceRows(report, reportDate) {
  return [
    attendanceHeaders,
    ...report.map((item) => [
      reportDate,
      item.userName || '',
      item.role || '',
      item.branchName || '',
      statusLabel(item.status),
      formatAttendanceTime(item.checkInAt),
      formatAttendanceTime(item.checkOutAt),
      item.checkInMapsUrl || '',
    ]),
  ];
}

export function buildAttendanceCsv(report, reportDate) {
  return `\uFEFF${buildAttendanceRows(report, reportDate)
    .map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

function attendanceFilename(reportDate, branchName, extension) {
  const filePart = String(branchName || 'semua-cabang')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `laporan-kehadiran-${reportDate}-${filePart || 'cabang'}.${extension}`;
}

function downloadAttendanceFile(blob, reportDate, branchName, extension) {
  const blobUrl = URL.createObjectURL(blob);
  const downloadLink = document.createElement('a');
  downloadLink.href = blobUrl;
  downloadLink.download = attendanceFilename(reportDate, branchName, extension);
  try {
    document.body.append(downloadLink);
    downloadLink.click();
  } finally {
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 0);
  }
}

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function spreadsheetCell(value, reference, isHeader = false) {
  const text = String(value ?? '');
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `<c r="${reference}" t="inlineStr"${isHeader ? ' s="1"' : ''}><is><t xml:space="preserve">${xmlEscape(safeText)}</t></is></c>`;
}

function spreadsheetColumnName(index) {
  let number = index + 1;
  let name = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

export async function buildAttendanceXlsx(report, reportDate) {
  const { strToU8, zipSync } = await import('fflate');
  const rows = buildAttendanceRows(report, reportDate);
  const lastRow = Math.max(1, rows.length);
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => (
      spreadsheetCell(value, `${spreadsheetColumnName(columnIndex)}${rowIndex + 1}`, rowIndex === 0)
    )).join('');
    const height = rowIndex === 0 ? 28 : 22;
    return `<row r="${rowIndex + 1}" ht="${height}" customHeight="1">${cells}</row>`;
  }).join('');
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:H${lastRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  <cols><col min="1" max="1" width="14" customWidth="1"/><col min="2" max="2" width="28" customWidth="1"/><col min="3" max="3" width="20" customWidth="1"/><col min="4" max="4" width="26" customWidth="1"/><col min="5" max="5" width="22" customWidth="1"/><col min="6" max="7" width="14" customWidth="1"/><col min="8" max="8" width="48" customWidth="1"/></cols>
  <sheetData>${sheetRows}</sheetData>
  <autoFilter ref="A1:H${lastRow}"/>
  <pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
  <pageSetup orientation="landscape" paperSize="9"/>
</worksheet>`;
  const files = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Kehadiran" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    'xl/styles.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'),
    'xl/worksheets/sheet1.xml': strToU8(worksheet),
  };
  return zipSync(files, { level: 6 });
}

export async function buildAttendancePdf(report, reportDate, branchName) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const columns = [
    { title: 'Nama karyawan', width: 42, value: (item) => item.userName || '-' },
    { title: 'Peran', width: 24, value: (item) => item.role || '-' },
    { title: 'Cabang', width: 39, value: (item) => item.branchName || '-' },
    { title: 'Status', width: 31, value: (item) => statusLabel(item.status) },
    { title: 'Jam masuk', width: 20, value: (item) => formatAttendanceTime(item.checkInAt) || '-' },
    { title: 'Jam pulang', width: 20, value: (item) => formatAttendanceTime(item.checkOutAt) || '-' },
    {
      title: 'Lokasi masuk',
      width: pageWidth - (margin * 2) - 196,
      value: (item) => (item.checkInMapsUrl || '-').replace(/([/?&=])/g, '$1 '),
    },
  ];
  const reportCounts = report.reduce((counts, item) => {
    counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, {});
  const reportRows = report.map((item) => columns.map(({ value }) => value(item)));
  let y = margin;
  let rowIndex = 0;

  const drawTableHeader = () => {
    let x = margin;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setFillColor(37, 99, 235);
    pdf.setTextColor(255, 255, 255);
    columns.forEach(({ title, width }) => {
      pdf.rect(x, y, width, 9, 'F');
      pdf.text(title, x + 2, y + 6);
      x += width;
    });
    y += 9;
  };

  const startPage = (firstPage = false) => {
    y = margin;
    if (firstPage) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(17);
      pdf.setTextColor(30, 41, 59);
      pdf.text('Laporan Kehadiran', margin, y + 6);
      y += 12;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`Tanggal: ${reportDate}   Cabang: ${branchName}`, margin, y + 3);
      y += 7;
      pdf.text(
        `Total ${report.length}   Hadir ${reportCounts.present || 0}   Alfa ${reportCounts.absent || 0}   Izin ${reportCounts.excused || 0}`,
        margin,
        y + 3,
      );
      y += 6;
    }
    drawTableHeader();
  };

  startPage(true);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(30, 41, 59);
  reportRows.forEach((row) => {
    const wrapped = row.map((value, index) => pdf.splitTextToSize(String(value), columns[index].width - 4));
    const lineCount = Math.max(1, ...wrapped.map((lines) => lines.length));
    const height = Math.max(9, lineCount * 3.8 + 4);
    if (y + height > pageHeight - 13) {
      pdf.addPage();
      startPage();
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(30, 41, 59);
    }
    let x = margin;
    columns.forEach(({ width }, index) => {
      if (rowIndex % 2 === 1) {
        pdf.setFillColor(243, 247, 252);
        pdf.rect(x, y, width, height, 'F');
      }
      pdf.setDrawColor(219, 226, 236);
      pdf.rect(x, y, width, height);
      pdf.text(wrapped[index], x + 2, y + 4);
      x += width;
    });
    y += height;
    rowIndex += 1;
  });

  const totalPages = pdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    pdf.setPage(page);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Halaman ${page} dari ${totalPages}`, pageWidth - margin, pageHeight - 6, { align: 'right' });
  }
  return new Uint8Array(pdf.output('arraybuffer'));
}

async function downloadAttendanceReport(report, reportDate, branchName, format) {
  if (format === 'csv') {
    downloadAttendanceFile(
      new Blob([buildAttendanceCsv(report, reportDate)], { type: 'text/csv;charset=utf-8' }),
      reportDate,
      branchName,
      'csv',
    );
    return;
  }
  if (format === 'xlsx') {
    const bytes = await buildAttendanceXlsx(report, reportDate);
    downloadAttendanceFile(
      new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      reportDate,
      branchName,
      'xlsx',
    );
    return;
  }
  if (format === 'pdf') {
    const bytes = await buildAttendancePdf(report, reportDate, branchName);
    downloadAttendanceFile(new Blob([bytes], { type: 'application/pdf' }), reportDate, branchName, 'pdf');
    return;
  }
  throw new Error('Format ekspor absensi tidak dikenali.');
}

function PhotoField({ label, onChange, required = true }) {
  return <label className="field attendance-photo-field">
    <span>{label} {required && <b>*</b>}</span>
    <input accept="image/*" onChange={(event) => onChange(event.target.files?.[0] || null)} required={required} type="file" />
    <small>Ambil foto langsung atau pilih dari galeri. Foto diberi watermark waktu dan koordinat Google Maps sebelum disimpan.</small>
  </label>;
}

function LiveCameraField({ label, onCapture, busy }) {
  const videoRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    if (!stream) return undefined;
    const video = videoRef.current;
    if (video) video.srcObject = stream;
    return () => {
      stream.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [stream]);

  const startCamera = async () => {
    setCameraError('');
    setCameraReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Kamera tidak tersedia. Buka halaman melalui HTTPS dan izinkan akses kamera.');
      return;
    }
    try {
      setStream(await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user' },
      }));
    } catch (error) {
      const message = error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
        ? 'Izin kamera ditolak. Izinkan akses kamera untuk mengambil foto absensi.'
        : error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError'
          ? 'Kamera tidak ditemukan pada perangkat ini.'
          : error.name === 'NotReadableError' || error.name === 'TrackStartError'
            ? 'Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.'
            : 'Kamera tidak dapat dibuka. Pastikan izin kamera aktif dan halaman menggunakan HTTPS.';
      setCameraError(message);
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('Kamera belum siap. Tunggu sebentar lalu ambil foto kembali.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Foto tidak dapat diproses pada perangkat ini.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Foto gagal diambil. Silakan coba kembali.');
        return;
      }
      setStream(null);
      setCameraError('');
      onCapture(new File([blob], `absensi-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  };

  return <div className="field attendance-photo-field">
    <span>{label} <b>*</b></span>
    {stream && <div className="attendance-camera-preview">
      <video autoPlay muted onCanPlay={() => setCameraReady(true)} playsInline ref={videoRef} />
    </div>}
    <button
      className="button button-primary"
      disabled={busy || (Boolean(stream) && !cameraReady)}
      onClick={stream ? capturePhoto : startCamera}
      type="button"
    >
      {busy ? 'Mengirim absensi…' : stream ? 'Ambil foto & absen' : 'Mulai absensi'}
    </button>
    {cameraError && <small className="attendance-camera-error" role="alert">{cameraError}</small>}
    <small>Foto diambil langsung dari kamera, diberi watermark waktu dan lokasi, lalu langsung dikirim.</small>
  </div>;
}

export function BranchManagement({
  role,
  isAuthenticated,
  businessType,
  isDealerPosWorkspace = false,
  stockUnits = [],
  stockIntakes = [],
  stockSummaryEnabled = false,
  stockSummaryLoading = false,
  stockSummaryError = '',
}) {
  const [data, setData] = useState(null);
  const [report, setReport] = useState([]);
  const [branchName, setBranchName] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [inviteRole, setInviteRole] = useState('ADMIN');
  const [inviteLink, setInviteLink] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [months, setMonths] = useState('1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const owner = role === 'OWNER';
  const canManage = ['OWNER', 'SUPER ADMIN'].includes(role);
  const selectedAddon = branchAddons.find((item) => item.months === Number(months));
  const total = (selectedAddon?.pricePerBranch || 0) * (Number(quantity) || 0);
  const branches = data?.branches || [];
  const placeName = isDealerPosWorkspace ? 'POS' : 'cabang';
  const pageTitle = isDealerPosWorkspace ? 'Pembuatan POS' : 'Cabang usaha';
  const activePlaceLabel = isDealerPosWorkspace ? 'POS aktif' : 'Cabang aktif';
  const placeQuotaLabel = isDealerPosWorkspace
    ? `Batas saat ini: ${data?.branchLimit || 0} POS`
    : `Batas saat ini: ${data?.branchLimit || 0}`;
  const stockGroups = getDealerMotorStockGroups(branches, stockUnits, stockIntakes);
  const stockSummaryHeaders = getDealerMotorStockSummary([], []);

  const load = async () => {
    try {
      const result = await requestJson(`${operationsUrl}/branches`);
      setData(result);
      setError('');
      if (role === 'OWNER') {
        const branchReport = await requestJson(`${operationsUrl}/branches/report`);
        setReport(branchReport.branches || []);
      }
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  useEffect(() => {
    if (isAuthenticated) load();
  }, [role, isAuthenticated]);

  const createBranch = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const result = await requestJson(`${operationsUrl}/branches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: branchName, address: branchAddress }),
      });
      setBranchName('');
      setBranchAddress('');
      setMessage(isDealerPosWorkspace
        ? `${result.branch.name} berhasil dibuat sebagai POS.`
        : `Cabang ${result.branch.name} berhasil dibuat.`);
      await load();
    } catch (createError) {
      setError(createError.message);
    } finally {
      setBusy(false);
    }
  };

  const createInvite = async (branchId) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await requestJson(`${operationsUrl}/branches/${branchId}/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: inviteRole }),
      });
      setInviteLink(result.inviteUrl);
      setMessage(`Link undangan ${placeName} berhasil dibuat dan berlaku selama 7 hari.`);
    } catch (inviteError) {
      setError(inviteError.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleBranch = async (branch) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await requestJson(`${operationsUrl}/branches/${branch.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: branch.name,
          address: branch.address || '',
          active: !branch.active,
        }),
      });
      setMessage(`${isDealerPosWorkspace ? 'POS' : 'Cabang'} ${branch.name} berhasil ${branch.active ? 'dinonaktifkan' : 'diaktifkan'}.`);
      await load();
    } catch (toggleError) {
      setError(toggleError.message);
    } finally {
      setBusy(false);
    }
  };

  const purchaseBranchSlots = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await requestJson('/api/billing/branch-addon/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: Number(quantity), months: Number(months) }),
      });
      if (!result.redirectUrl) throw new Error('Midtrans tidak mengembalikan tautan pembayaran.');
      window.location.assign(result.redirectUrl);
    } catch (paymentError) {
      setError(paymentError.message);
      setBusy(false);
    }
  };

  if (!isAuthenticated) return <section className="content"><div className="page-heading"><div><div className="eyebrow">WORKSPACE <span>/</span> ORGANISASI</div><h1>{pageTitle}</h1></div></div><div className="notice">Pratinjau saja. Masuk sebagai Owner atau Super Admin workspace untuk mengelola {placeName} dan pembayaran.</div></section>;

  return <section className="content workspace-branches">
    <div className="page-heading"><div><div className="eyebrow">WORKSPACE <span>/</span> ORGANISASI</div><h1>{pageTitle}</h1><p>{isDealerPosWorkspace ? 'Buat POS untuk memisahkan lokasi transaksi dan mengelola timnya.' : 'Kelola cabang dalam satu workspace. Laporan setiap cabang tetap terpisah dan Owner dapat melihat rekap gabungan.'}</p></div></div>
    {message && <div className="notice" role="status">{message}</div>}
    {error && <div className="notice error-notice" role="alert">{error}</div>}
    {data && <div className="branch-summary-grid">
      <article className="stat-card stat-shadow"><div className="stat-top"><span>{activePlaceLabel}</span><span className="stat-icon blue">⌂</span></div><strong>{data.activeBranches || 0}</strong><div className="stat-foot"><span>{placeQuotaLabel}</span></div></article>
      <article className="stat-card stat-shadow"><div className="stat-top"><span>Sisa kuota</span><span className="stat-icon green">＋</span></div><strong>{Math.max(0, (data.branchLimit || 0) - (data.activeBranches || 0))}</strong><div className="stat-foot"><span>Termasuk tambahan aktif</span></div></article>
    </div>}

    {canManage && <section className="table-card branch-create-card">
      <div className="table-heading"><div><h2>{isDealerPosWorkspace ? 'Pembuatan POS' : 'Tambah cabang'}</h2><p>{data?.activeBranches >= data?.branchLimit ? 'Kuota saat ini sudah maksimal.' : isDealerPosWorkspace ? 'Buat POS sebagai lokasi transaksi dan bagikan link undangan khusus untuk timnya.' : 'Buat cabang dan bagikan link undangan khusus untuk timnya.'}</p></div></div>
      <form className="branch-create-form" onSubmit={createBranch}>
        <label className="field"><span>Nama {placeName}</span><input onChange={(event) => setBranchName(event.target.value)} placeholder={isDealerPosWorkspace ? 'Contoh: POS Dealer' : 'Contoh: Cabang Bandung'} required value={branchName} /></label>
        <label className="field"><span>Alamat {isDealerPosWorkspace ? 'POS (opsional)' : '(opsional)'}</span><input onChange={(event) => setBranchAddress(event.target.value)} placeholder={isDealerPosWorkspace ? 'Alamat POS' : 'Alamat cabang'} value={branchAddress} /></label>
        <button className="button button-primary" disabled={busy || (data && data.activeBranches >= data.branchLimit)} type="submit">Buat {placeName}</button>
      </form>
      {data && data.activeBranches >= data.branchLimit && <p className="branch-quota-note">Kuota {placeName} tercapai. Owner dapat membeli tambahan {placeName} atau menghubungi vendor untuk pengaturan khusus.</p>}
    </section>}

    {branches.length > 0 && <section className="table-card">
      <div className="table-heading"><div><h2>{isDealerPosWorkspace ? 'Daftar POS' : 'Daftar cabang'}</h2><p>{isDealerPosWorkspace ? 'Lokasi POS dalam workspace ini' : 'Cabang dalam workspace ini'}</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>{isDealerPosWorkspace ? 'NAMA POS' : 'NAMA CABANG'}</th><th>KODE</th><th>ALAMAT</th><th>STATUS</th>{canManage && <><th>{isDealerPosWorkspace ? 'LINK TIM POS' : 'LINK TIM CABANG'}</th><th>AKSI</th></>}</tr></thead><tbody>
        {branches.map((branch) => <tr key={branch.id}><td><strong>{branch.name}</strong>{branch.isPrimary && <small>{isDealerPosWorkspace ? 'Dealer utama' : 'Cabang utama'}</small>}</td><td>{branch.code}</td><td>{branch.address || '—'}</td><td>{branch.active ? 'Aktif' : 'Nonaktif'}</td>{canManage && <><td><div className="branch-invite-actions"><select aria-label={`Peran undangan ${branch.name}`} onChange={(event) => setInviteRole(event.target.value)} value={inviteRole}>{(owner ? ['SUPER ADMIN', ...inviteRoles(businessType)] : inviteRoles(businessType)).map((item) => <option key={item}>{item}</option>)}</select><button className="text-button" disabled={busy || !branch.active} onClick={() => createInvite(branch.id)} type="button">Buat link</button></div></td><td>{!branch.isPrimary && <button className="text-button" disabled={busy} onClick={() => toggleBranch(branch)} type="button">{branch.active ? 'Nonaktifkan' : 'Aktifkan'}</button>}</td></>}</tr>)}
      </tbody></table></div>
      {inviteLink && <label className="invite-link-field"><span>Link pendaftaran anggota {placeName}</span><input readOnly value={inviteLink} onFocus={(event) => event.target.select()} /></label>}
    </section>}

    {isDealerPosWorkspace && stockSummaryEnabled && data && <section className="table-card full-table">
      <div className="table-heading"><div><h2>Rekap stok terpisah per Dealer dan POS</h2><p>Lokasi utama ditampilkan sebagai Dealer; keterangan stok digunakan sebagai nama POS jika POS belum terdaftar.</p></div></div>
      {stockSummaryLoading
        ? <p className="empty-state" role="status">Memuat rekap stok POS…</p>
        : stockSummaryError
          ? <div className="notice error-notice" role="alert">{stockSummaryError}</div>
          : <div className="table-scroll"><table><thead><tr>
            <th>LOKASI</th>{stockSummaryHeaders.map(([label]) => <th key={label}>{label.toUpperCase()}</th>)}
          </tr></thead><tbody>
            {stockGroups.map((group) => <tr key={group.id}>
              <td><strong>{group.name}</strong><small>{group.isPrimary ? 'Dealer utama' : group.isVirtual ? 'POS dari keterangan stok' : 'POS'}</small></td>
              {group.stockSummary.map(([label, total]) => <td key={label}>{total}</td>)}
            </tr>)}
            {!stockGroups.length && <tr><td colSpan={stockSummaryHeaders.length + 1}>Belum ada lokasi Dealer atau POS.</td></tr>}
          </tbody></table></div>}
    </section>}

    {owner && <section className="table-card">
      <div className="table-heading"><div><h2>{isDealerPosWorkspace ? 'Rekap terpisah per POS' : 'Rekap terpisah per cabang'}</h2><p>Ringkasan transaksi bulan berjalan</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>{isDealerPosWorkspace ? 'POS' : 'CABANG'}</th><th>JUMLAH PESANAN</th><th>PENJUALAN</th></tr></thead><tbody>{report.map((branch) => <tr key={branch.branchId}><td>{branch.branchName}</td><td>{branch.orderCount}</td><td className="amount">{money(branch.salesTotal)}</td></tr>)}</tbody></table></div>
    </section>}

    {owner && data && data.activeBranches >= data.branchLimit && <section className="table-card branch-addon-card">
      <div className="table-heading"><div><h2>Tambah kuota {placeName}</h2><p>Pilih jumlah {placeName} tambahan dan masa aktifnya. Pembayaran diproses langsung melalui Midtrans.</p></div></div>
      <div className="branch-addon-form">
        <label className="field"><span>Jumlah {placeName} tambahan</span><input min="1" max="100" onChange={(event) => setQuantity(event.target.value)} type="number" value={quantity} /></label>
        <label className="field"><span>Masa aktif per {placeName}</span><select onChange={(event) => setMonths(event.target.value)} value={months}>{branchAddons.map((addon) => <option key={addon.months} value={addon.months}>{addon.label} — {money(addon.pricePerBranch)} / {placeName}</option>)}</select></label>
        <div className="branch-addon-total"><span>Total pembayaran</span><strong>{money(total)}</strong><small>{quantity || 0} cabang × {money(selectedAddon?.pricePerBranch)}</small></div>
        <button className="button button-primary" disabled={busy || !Number(quantity) || Number(quantity) > 100} onClick={purchaseBranchSlots} type="button">{busy ? 'Membuka Midtrans…' : 'Bayar dengan Midtrans'}</button>
      </div>
      <p className="branch-quota-note">Kuota tambahan aktif otomatis setelah Midtrans mengonfirmasi pembayaran. Jika perlu kuota khusus di luar pembelian ini, hubungi vendor aplikasi.</p>
    </section>}
  </section>;
}

export function AttendanceWorkspace({ role, permissions, isAuthenticated }) {
  const [today, setToday] = useState(null);
  const [branches, setBranches] = useState([]);
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [branchId, setBranchId] = useState('');
  const [report, setReport] = useState([]);
  const [requests, setRequests] = useState([]);
  const [settings, setSettings] = useState({
    timezone: 'Asia/Jakarta', workStart: '08:00', workEnd: '17:00',
    workDays: [1, 2, 3, 4, 5, 6], graceMinutes: 15,
  });
  const [requestDraft, setRequestDraft] = useState({
    requestType: 'permission', startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10), reason: '',
  });
  const [requestPhoto, setRequestPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [exportingFormat, setExportingFormat] = useState('');
  const canViewReport = Array.isArray(permissions)
    ? permissions.includes('attendanceView')
    : ['OWNER', 'SUPER ADMIN', 'HRD', 'SVP', 'SPV', 'KEPALA TOKO', 'ADMIN'].includes(role);
  const canManageSchedule = Array.isArray(permissions)
    ? permissions.includes('attendanceManage')
    : ['OWNER', 'HRD'].includes(role);
  const canReview = Array.isArray(permissions)
    ? permissions.includes('attendanceManage')
    : ['OWNER', 'SUPER ADMIN', 'HRD'].includes(role);
  const canSeeAllBranches = ['OWNER', 'SUPER ADMIN', 'HRD'].includes(role);
  const isClockedIn = Boolean(today?.attendance?.checkInAt);
  const isClockedOut = Boolean(today?.attendance?.checkOutAt);

  const loadToday = async () => {
    try {
      const result = await requestJson(`${operationsUrl}/attendance/today`);
      setToday(result);
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  const loadBranches = async () => {
    try {
      const result = await requestJson(`${operationsUrl}/branches`);
      setBranches(result.branches || []);
      if (!branchId && !canSeeAllBranches && result.branches?.length) setBranchId(result.branches[0].id);
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  const loadReport = async () => {
    try {
      const params = new URLSearchParams({ date: reportDate });
      if (branchId) params.set('branchId', branchId);
      const requestData = await requestJson(`${operationsUrl}/attendance/requests${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`);
      if (canViewReport) {
        const reportData = await requestJson(`${operationsUrl}/attendance/report?${params}`);
        setReport(reportData.records || []);
      }
      setRequests(requestData.requests || []);
      setError('');
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    loadToday();
    loadBranches();
    requestJson(`${operationsUrl}/attendance/settings`)
      .then((result) => setSettings(result.settings))
      .catch((loadError) => setError(loadError.message));
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) loadReport();
  }, [canViewReport, isAuthenticated, reportDate, branchId]);

  const submitAttendance = async (endpoint, photo) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const location = await getLocation();
      const watermarkedPhoto = await addPhotoWatermark(photo, location);
      const formData = new FormData();
      formData.append('photo', watermarkedPhoto);
      formData.append('latitude', String(location.latitude));
      formData.append('longitude', String(location.longitude));
      await requestJson(`${operationsUrl}/attendance/${endpoint}`, { method: 'POST', body: formData });
      setMessage(endpoint === 'check-in' ? 'Absensi masuk berhasil tersimpan.' : 'Absensi pulang berhasil tersimpan.');
      await loadToday();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  };

  const submitRequest = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!requestPhoto) {
      setError('Foto bukti wajib diunggah untuk pengajuan.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const location = await getLocation();
      const watermarkedPhoto = await addPhotoWatermark(requestPhoto, location);
      const formData = new FormData();
      formData.append('photo', watermarkedPhoto);
      formData.append('latitude', String(location.latitude));
      formData.append('longitude', String(location.longitude));
      Object.entries(requestDraft).forEach(([key, value]) => formData.append(key, value));
      await requestJson(`${operationsUrl}/attendance/requests`, { method: 'POST', body: formData });
      setRequestPhoto(null);
      setRequestDraft((current) => ({ ...current, reason: '' }));
      form.reset();
      setMessage('Pengajuan berhasil dikirim dan menunggu persetujuan.');
      await loadReport();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await requestJson(`${operationsUrl}/attendance/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      setSettings(result.settings);
      setMessage('Pengaturan jam kerja berhasil disimpan.');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  };

  const reviewRequest = async (request, status) => {
    setBusy(true);
    setError('');
    try {
      await requestJson(`${operationsUrl}/attendance/requests/${request.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      setMessage(`Pengajuan ${status === 'approved' ? 'disetujui' : 'ditolak'}.`);
      await loadReport();
    } catch (reviewError) {
      setError(reviewError.message);
    } finally {
      setBusy(false);
    }
  };

  const reportCounts = useMemo(() => report.reduce((counts, item) => {
    counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, {}), [report]);
  const pendingRequestCount = requests.filter((request) => request.status === 'pending').length;
  const attendanceDate = today?.attendance?.workDate
    ? new Date(`${today.attendance.workDate}T00:00:00`)
    : new Date();
  const attendanceDateLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(attendanceDate);
  const selectedBranchName = branches.find((branch) => branch.id === branchId)?.name || 'Semua cabang';

  const exportReport = async (format) => {
    setExportingFormat(format);
    setError('');
    setMessage('');
    try {
      await downloadAttendanceReport(report, reportDate, selectedBranchName, format);
      setMessage(`Laporan kehadiran berhasil diekspor sebagai ${format.toUpperCase()}.`);
    } catch (exportError) {
      setError(exportError.message || 'Laporan kehadiran tidak dapat diekspor.');
    } finally {
      setExportingFormat('');
    }
  };

  if (!isAuthenticated) return <section className="content"><div className="page-heading"><div><div className="eyebrow">KARYAWAN <span>/</span> KEHADIRAN</div><h1>Absensi & perizinan</h1></div></div><div className="notice">Pratinjau saja. Masuk ke workspace untuk mencatat absensi dan melihat laporan yang tersimpan.</div></section>;

  return <section className="content attendance-workspace">
    <header className="attendance-hero">
      <div className="attendance-hero-copy">
        <div className="attendance-hero-kicker"><span>◷</span> PUSAT KEHADIRAN</div>
        <h1>Absensi & perizinan</h1>
        <p>Kelola kehadiran, jadwal kerja, dan pengajuan karyawan dalam satu tempat.</p>
      </div>
      <div className="attendance-hero-date">
        <span>HARI INI</span>
        <strong>{attendanceDateLabel}</strong>
        <small>{settings.workStart} – {settings.workEnd} · {settings.timezone}</small>
      </div>
    </header>
    {message && <div className="notice" role="status">{message}</div>}
    {error && <div className="notice error-notice" role="alert">{error}</div>}

    <section aria-label="Ringkasan absensi hari ini" className="attendance-overview">
      <article className="attendance-overview-card attendance-progress-card">
        <span className="attendance-overview-icon">✓</span>
        <div className="attendance-overview-copy">
          <span>Progres hari ini</span>
          <strong>{isClockedOut ? 'Hari kerja selesai' : isClockedIn ? 'Sedang bekerja' : 'Belum dimulai'}</strong>
          <div
            aria-label={`Progres absensi ${isClockedOut ? 2 : isClockedIn ? 1 : 0} dari 2`}
            aria-valuemax="2"
            aria-valuemin="0"
            aria-valuenow={isClockedOut ? 2 : isClockedIn ? 1 : 0}
            className="attendance-progress-track"
            role="progressbar"
          ><span style={{ width: `${isClockedOut ? 100 : isClockedIn ? 50 : 0}%` }} /></div>
        </div>
        <b>{isClockedOut ? '2/2' : isClockedIn ? '1/2' : '0/2'}</b>
      </article>
      <article className="attendance-overview-card">
        <span className="attendance-overview-icon attendance-icon-blue">↗</span>
        <div className="attendance-overview-copy">
          <span>Waktu masuk</span>
          <strong>{formatAttendanceTime(today?.attendance?.checkInAt) || 'Belum tercatat'}</strong>
          <small>{isClockedIn ? 'Lokasi dan foto berhasil disimpan' : 'Ambil foto untuk memulai hari kerja'}</small>
        </div>
      </article>
      <article className="attendance-overview-card">
        <span className="attendance-overview-icon attendance-icon-amber">!</span>
        <div className="attendance-overview-copy">
          <span>Pengajuan menunggu</span>
          <strong>{pendingRequestCount} pengajuan</strong>
          <small>{canReview ? 'Perlu ditinjau oleh Anda' : 'Status pengajuan izin dan cuti'}</small>
        </div>
      </article>
    </section>

    <section className="attendance-clock-grid">
      <section className="table-card attendance-action-card">
        <div className="table-heading"><div><h2>Absensi masuk</h2><p>{today?.attendance?.workDate || 'Hari ini'} · {settings.workStart}–{settings.workEnd}</p></div><span className={`attendance-status ${isClockedIn ? 'is-done' : ''}`}>{isClockedIn ? 'Tercatat' : 'Belum absen'}</span></div>
        {isClockedIn ? <div className="attendance-record-preview"><strong>Sudah absen masuk · {new Date(today.attendance.checkInAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</strong><a href={today.attendance.checkInMapsUrl} rel="noreferrer" target="_blank">Lihat lokasi di Google Maps ↗</a></div> : <LiveCameraField busy={busy} label="Foto selfie masuk" onCapture={(photo) => submitAttendance('check-in', photo)} />}
      </section>
      <section className="table-card attendance-action-card">
        <div className="table-heading"><div><h2>Absensi pulang</h2><p>{isClockedIn ? 'Ambil foto dan tandai lokasi saat pulang.' : 'Selesaikan absensi masuk terlebih dahulu.'}</p></div><span className={`attendance-status ${isClockedOut ? 'is-done' : ''}`}>{isClockedOut ? 'Sudah absen pulang' : 'Belum absen'}</span></div>
        {isClockedOut ? <div className="attendance-record-preview"><strong>Sudah absen pulang · {new Date(today.attendance.checkOutAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</strong><a href={today.attendance.checkOutMapsUrl} rel="noreferrer" target="_blank">Lihat lokasi di Google Maps ↗</a></div> : isClockedIn ? <LiveCameraField busy={busy} label="Foto selfie pulang" onCapture={(photo) => submitAttendance('check-out', photo)} /> : <p className="attendance-record-preview">Absen masuk dulu sebelum mengambil foto absensi pulang.</p>}
      </section>
    </section>

    <form className="table-card attendance-request-card" onSubmit={submitRequest}>
      <div className="table-heading"><div><h2>Izin, cuti, sakit, atau perjalanan dinas</h2><p>Semua pengajuan wajib menyertakan foto bukti dan lokasi saat pengajuan.</p></div></div>
      <div className="attendance-request-fields">
        <label className="field"><span>Jenis pengajuan</span><select onChange={(event) => setRequestDraft({ ...requestDraft, requestType: event.target.value })} value={requestDraft.requestType}><option value="permission">Izin</option><option value="leave">Cuti</option><option value="sick">Sakit</option><option value="business_trip">Perjalanan dinas</option></select></label>
        <label className="field"><span>Tanggal mulai</span><input onChange={(event) => setRequestDraft({ ...requestDraft, startDate: event.target.value })} required type="date" value={requestDraft.startDate} /></label>
        <label className="field"><span>Tanggal selesai</span><input min={requestDraft.startDate} onChange={(event) => setRequestDraft({ ...requestDraft, endDate: event.target.value })} required type="date" value={requestDraft.endDate} /></label>
        <label className="field"><span>Alasan</span><input maxLength="1000" onChange={(event) => setRequestDraft({ ...requestDraft, reason: event.target.value })} required value={requestDraft.reason} /></label>
      </div>
      <div className="attendance-request-submit"><PhotoField label="Foto bukti pengajuan" onChange={setRequestPhoto} /><button className="button button-primary" disabled={busy} type="submit">{busy ? 'Mengirim…' : 'Kirim pengajuan'}</button></div>
    </form>

    {canManageSchedule && <form className="table-card attendance-settings-card" onSubmit={saveSettings}>
      <div className="table-heading"><div><h2>Pengaturan jam kerja</h2><p>Atur jadwal workspace. Karyawan yang tidak mencatat absensi pada hari kerja otomatis tercatat Alfa setelah toleransi.</p></div></div>
      <div className="attendance-request-fields">
        <label className="field"><span>Zona waktu</span><select onChange={(event) => setSettings({ ...settings, timezone: event.target.value })} value={settings.timezone}><option value="Asia/Jakarta">WIB — Asia/Jakarta</option><option value="Asia/Makassar">WITA — Asia/Makassar</option><option value="Asia/Jayapura">WIT — Asia/Jayapura</option></select></label>
        <label className="field"><span>Jam mulai</span><input onChange={(event) => setSettings({ ...settings, workStart: event.target.value })} required type="time" value={settings.workStart} /></label>
        <label className="field"><span>Jam selesai</span><input onChange={(event) => setSettings({ ...settings, workEnd: event.target.value })} required type="time" value={settings.workEnd} /></label>
        <label className="field"><span>Toleransi keterlambatan (menit)</span><input max="240" min="0" onChange={(event) => setSettings({ ...settings, graceMinutes: Number(event.target.value) })} required type="number" value={settings.graceMinutes} /></label>
      </div>
      <div className="weekday-picker">{weekdays.map(([day, label]) => <label key={day}><input checked={settings.workDays.includes(day)} onChange={() => setSettings((current) => ({ ...current, workDays: current.workDays.includes(day) ? current.workDays.filter((item) => item !== day) : [...current.workDays, day] }))} type="checkbox" />{label}</label>)}</div>
      <button className="button button-primary" disabled={busy} type="submit">Simpan jam kerja</button>
    </form>}

    {canViewReport && <section className="table-card attendance-report-card">
      <div className="table-heading"><div><h2>Laporan kehadiran</h2><p>Data alfa dihitung dari jadwal dan toleransi jam kerja yang ditetapkan.</p></div><div className="attendance-report-filters">
        <label className="field"><span>Tanggal</span><input onChange={(event) => setReportDate(event.target.value)} type="date" value={reportDate} /></label>
        <label className="field"><span>Cabang</span><select onChange={(event) => setBranchId(event.target.value)} value={branchId}>{canSeeAllBranches && <option value="">Semua cabang</option>}{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <div className="attendance-export-actions" aria-label="Ekspor laporan kehadiran">
          {['PDF', 'XLSX', 'CSV'].map((format) => <button
            className="button button-quiet"
            disabled={Boolean(exportingFormat)}
            key={format}
            onClick={() => void exportReport(format.toLowerCase())}
            type="button"
          >{exportingFormat === format.toLowerCase() ? 'Menyiapkan…' : `Ekspor ${format}`}</button>)}
        </div>
      </div></div>
      <div aria-label="Ringkasan laporan" className="attendance-counts">
        <div><span>Total karyawan</span><strong>{report.length}</strong></div>
        {[
          ['present', 'Hadir'],
          ['absent', 'Alfa'],
          ['excused', 'Izin disetujui'],
        ].map(([key, label]) => <div className={`attendance-count-${key}`} key={key}>
          <span>{label}</span><strong>{reportCounts[key] || 0}</strong>
        </div>)}
      </div>
      <div className="table-scroll"><table><thead><tr><th>NAMA</th><th>CABANG</th><th>STATUS</th><th>MASUK</th><th>BUKTI & LOKASI</th></tr></thead><tbody>
        {report.map((item) => <tr key={item.userId}><td><strong>{item.userName}</strong><small>{item.role}</small></td><td>{item.branchName}</td><td><span className={`attendance-status status-${item.status}`}>{statusLabel(item.status)}</span></td><td>{item.checkInAt ? new Date(item.checkInAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '—'}</td><td>{item.checkInPhotoUrl ? <div className="attendance-proof"><a href={item.checkInPhotoUrl} rel="noreferrer" target="_blank"><img alt={`Bukti absensi ${item.userName}`} src={item.checkInPhotoUrl} /></a><a href={item.checkInMapsUrl} rel="noreferrer" target="_blank">Google Maps ↗</a></div> : '—'}</td></tr>)}
      </tbody></table></div>
      {report.length === 0 && <p className="empty-state">Tidak ada anggota tim pada cabang/tanggal ini.</p>}
    </section>}

    <section className="table-card attendance-requests-table">
      <div className="table-heading"><div><h2>Pengajuan</h2><p>Persetujuan Owner, Super Admin, atau HRD.</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>PEMOHON</th><th>JENIS</th><th>PERIODE</th><th>ALASAN</th><th>BUKTI</th><th>STATUS</th>{canReview && <th>TINDAKAN</th>}</tr></thead><tbody>
        {requests.map((item) => <tr key={item.id}><td>{item.userName || 'Anda'}<small>{item.branchName}</small></td><td>{item.requestType.replace('_', ' ')}</td><td>{item.startDate} – {item.endDate}</td><td>{item.reason}</td><td><a href={item.evidencePhotoUrl} rel="noreferrer" target="_blank">Lihat foto ↗</a></td><td>{statusLabel(item.status)}</td>{canReview && <td>{item.status === 'pending' && <div className="attendance-review-actions"><button className="text-button" disabled={busy} onClick={() => reviewRequest(item, 'approved')} type="button">Setujui</button><button className="text-button danger-text" disabled={busy} onClick={() => reviewRequest(item, 'rejected')} type="button">Tolak</button></div>}</td>}</tr>)}
      </tbody></table></div>
      {requests.length === 0 && <p className="empty-state">Belum ada pengajuan.</p>}
    </section>
  </section>;
}
