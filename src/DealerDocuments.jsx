import {
  getWaybillPdiChecklistAnswers,
  WAYBILL_PDI_CHECKLIST_ITEMS,
} from '../shared/waybill-pdi-checklist.js';

const normalizePhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits || digits.length < 10 || digits.length > 15) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
};

const valueOrDash = (value) => value === undefined || value === null || value === '' ? '—' : value;

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

const formatTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(date);
};

const formatRupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value) || 0);

export function getSpkWhatsAppUrl(spk, workspaceName) {
  const phone = normalizePhone(spk.customerPhone);
  if (!phone) return '';
  const message = [
    `Dokumen SPK dari ${workspaceName}.`,
    `Nomor SPK: ${spk.spkNumber || spk.id}`,
    `Tanggal: ${spk.date || '—'}`,
    `Pelanggan: ${spk.customer || '—'}`,
    `Kendaraan: ${spk.motor || '—'}`,
    `Nilai OTR: ${formatRupiah(spk.otrPrice ?? spk.amount)}`,
    `Status: ${spk.status || '—'}`,
  ].join('\n');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getWaybillWhatsAppUrl(delivery, workspaceName) {
  const waybillDetails = delivery.waybillDetails || {};
  const phone = normalizePhone(waybillDetails.recipientPhone ?? delivery.customerPhone);
  if (!phone || !delivery.waybillNumber) return '';
  const message = [
    `Surat Jalan dari ${workspaceName}.`,
    `Nomor Surat Jalan: ${delivery.waybillNumber}`,
    `Nomor SPK: ${delivery.spkNumber || '—'}`,
    `Pelanggan: ${waybillDetails.recipientName ?? delivery.customerName ?? delivery.customer ?? '—'}`,
    `Kendaraan: ${waybillDetails.vehicleName || [delivery.brand, delivery.model, delivery.specification].filter(Boolean).join(' ') || '—'}`,
    `Jadwal pengiriman: ${formatDateTime(delivery.deliveryScheduledAt)}`,
  ].join('\n');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function SpkPrintDocument({
  spk,
  workspaceName,
  businessProfile = {},
  printing = false,
}) {
  const details = spk.details && typeof spk.details === 'object' && !Array.isArray(spk.details)
    ? spk.details : {};
  const businessName = businessProfile.name || workspaceName;
  const rows = [
    ['Nomor SPK', spk.spkNumber || spk.id],
    ['Tanggal', spk.date || details.date],
    ['Status', spk.status],
    ['Nama pelanggan', spk.customer],
    ['NIK', spk.customerNik],
    ['Nomor telepon', spk.customerPhone],
    ['Alamat', spk.customerAddress],
    ['Nama sales', spk.sales],
    ['Kendaraan', spk.motor],
    ['Tahun', spk.year],
    ['Warna', spk.color],
    ['Nomor rangka', spk.frameNumber],
    ['Nomor mesin', spk.engineNumber],
    ['Harga OTR', formatRupiah(spk.otrPrice ?? spk.amount)],
    ['Jenis pembayaran', details.paymentType],
    ['Leasing', details.leasing],
    ['DP', details.downPayment ? formatRupiah(details.downPayment) : ''],
    ['Tenor', details.tenor ? `${details.tenor} bulan` : ''],
    ['Angsuran/bulan', details.installment ? formatRupiah(details.installment) : ''],
  ];

  return <article
    aria-hidden="true"
    className="dealer-print-document spk-print-document"
    data-printing={printing ? 'true' : 'false'}
  >
    <div className="spk-document-banner">
      {businessProfile.spkBannerUrl
        ? <img alt={`Banner ${businessName}`} className="spk-document-banner-image" src={businessProfile.spkBannerUrl} />
        : <div className="spk-document-banner-generated">
          {businessProfile.logoUrl && <img alt="" src={businessProfile.logoUrl} />}
          <div>
            <strong>{businessName}</strong>
            {businessProfile.address && <span>{businessProfile.address}</span>}
            {businessProfile.phone && <span>{businessProfile.phone}</span>}
          </div>
        </div>}
    </div>
    <header className="dealer-document-header">
      <h1>SURAT PEMESANAN KENDARAAN</h1>
      <p>Nomor {spk.spkNumber || spk.id}</p>
    </header>
    <dl className="dealer-document-fields">
      {rows.map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{valueOrDash(value)}</dd>
      </div>)}
    </dl>
    <p className="dealer-document-note">Dokumen ini mencatat pemesanan kendaraan sesuai data yang tersimpan pada workspace.</p>
    <footer className="dealer-document-signatures">
      <div><span>Pelanggan</span><strong>{valueOrDash(spk.customer)}</strong></div>
      <div><span>Sales</span><strong>{valueOrDash(spk.sales)}</strong></div>
      <div><span>Dealer</span><strong>{workspaceName}</strong></div>
    </footer>
  </article>;
}

export function WaybillPrintDocument({
  delivery,
  workspaceName,
  businessProfile = {},
  printing = false,
}) {
  const waybillDetails = delivery.waybillDetails || {};
  const spkDetails = delivery.details && typeof delivery.details === 'object'
    && !Array.isArray(delivery.details) ? delivery.details : {};
  const vehicle = waybillDetails.vehicleName
    || [delivery.brand, delivery.model, delivery.specification].filter(Boolean).join(' ');
  const recipientName = waybillDetails.recipientName ?? delivery.customerName ?? delivery.customer;
  const recipientAddress = waybillDetails.recipientAddress ?? delivery.customerAddress;
  const recipientPhone = waybillDetails.recipientPhone ?? delivery.customerPhone;
  const businessName = businessProfile.name || workspaceName;
  const checklistAnswers = getWaybillPdiChecklistAnswers(
    waybillDetails.pdiChecklist || delivery.pdiChecklist,
  );
  const paymentType = String(
    delivery.paymentType || delivery.purchaseType || waybillDetails.paymentType
      || spkDetails.paymentType || spkDetails.purchaseType || '',
  ).toUpperCase();
  const leasing = delivery.leasing || waybillDetails.leasing || spkDetails.leasing;
  const paymentLabel = ['CASH', 'TUNAI'].includes(paymentType)
    ? 'TUNAI'
    : ['CREDIT', 'KREDIT'].includes(paymentType)
      ? leasing || 'LEASING'
      : leasing || paymentType || '—';
  const motorRows = [
    ['Nama Motor', vehicle],
    ['Nomor Mesin', waybillDetails.engineNumber ?? delivery.engineNumber],
    ['Nomor Rangka', waybillDetails.frameNumber ?? delivery.frameNumber],
    ['Kode Motor', waybillDetails.modelCode ?? delivery.modelCode ?? spkDetails.modelCode],
    ['Warna', waybillDetails.color ?? delivery.color],
    ['Model', delivery.model ?? delivery.specification ?? waybillDetails.vehicleName],
    ['Merek', delivery.brand],
    ['Jenis Motor', delivery.type ?? delivery.specification],
  ];
  const salesRows = [
    ['Tgl Penjualan', formatDate(delivery.saleDate ?? delivery.date ?? delivery.createdAt)],
    ['Kasir', delivery.cashierName ?? spkDetails.cashierName
      ?? delivery.salesName ?? delivery.sales ?? spkDetails.salesName],
    ['Handphone GSM', recipientPhone],
    ['Pembayaran', paymentLabel],
  ];
  const customerIdentityRows = [
    ['No. Polisi', waybillDetails.plateNumber ?? delivery.plateNumber ?? spkDetails.plateNumber],
    ['Alamat', recipientAddress],
    ['Kota/Kab', waybillDetails.recipientRegency ?? waybillDetails.regency],
    ['Provinsi', waybillDetails.recipientProvince ?? waybillDetails.province],
  ];
  const customerAddressRows = [
    ['Nama Konsumen', recipientName],
    ['Alamat, Kelurahan', [
      recipientAddress,
      waybillDetails.recipientVillage ?? waybillDetails.village,
    ].filter(Boolean).join(', ')],
    ['RT / RW', waybillDetails.recipientRtRw ?? waybillDetails.rtRw],
    ['Kec.', waybillDetails.recipientDistrict ?? waybillDetails.district],
    ['Kabupaten', waybillDetails.recipientRegency ?? waybillDetails.regency],
    ['Provinsi', waybillDetails.recipientProvince ?? waybillDetails.province],
  ];
  const metadataRows = [
    ['Tipe/No. Pengiriman', [
      waybillDetails.deliveryType ?? delivery.deliveryType,
      delivery.waybillNumber,
    ].filter(Boolean).join(' / ')],
    ['Kode Sales', delivery.salesCode ?? spkDetails.salesCode],
    ['No. SPK', delivery.spkNumber],
    ['Tgl. SPK', formatDate(spkDetails.date ?? delivery.date ?? delivery.createdAt)],
    ['Waktu SPK', formatTime(delivery.createdAt)],
    ['User', delivery.createdByName ?? delivery.createdBy],
    ['No. Nota', delivery.receiptNumber ?? delivery.invoiceNumber ?? delivery.orderId],
    ['Tipe Copy', waybillDetails.copyType ?? '1'],
    ['Tgl. Serah Terima', formatDate(waybillDetails.deliveryDate ?? delivery.deliveryScheduledAt)],
  ];
  const renderFields = (rows) => rows.map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd>{valueOrDash(value)}</dd></div>
  ));
  const note = waybillDetails.pdiNote || waybillDetails.notes;

  return <article
    aria-hidden="true"
    className="dealer-print-document waybill-print-document"
    data-printing={printing ? 'true' : 'false'}
  >
    <header className="dealer-document-header">
      <div className="waybill-document-brand">
        <div>
          <strong>{businessName}</strong>
          {businessProfile.address && <span>{businessProfile.address}</span>}
          {businessProfile.phone && <span>{businessProfile.phone}</span>}
          {businessProfile.email && <span>{businessProfile.email}</span>}
          {(businessProfile.website || businessProfile.websiteUrl) && (
            <span>{businessProfile.website || businessProfile.websiteUrl}</span>
          )}
        </div>
      </div>
      <div className="waybill-document-title">
        <h1>SURAT JALAN</h1>
      </div>
      <div className="waybill-document-logo">
        {businessProfile.logoUrl
          ? <img alt={`Logo ${delivery.brand || businessName}`} src={businessProfile.logoUrl} />
          : <strong>{delivery.brand || businessName}</strong>}
      </div>
    </header>
    <div className="waybill-document-columns">
      <section className="waybill-document-section">
        <h2>Data Kendaraan</h2>
        <dl className="dealer-document-fields">{renderFields(motorRows)}</dl>
        <h2>Data Penjualan</h2>
        <dl className="dealer-document-fields">{renderFields(salesRows)}</dl>
      </section>
      <section className="waybill-document-section">
        <h2>Detail Konsumen</h2>
        <dl className="dealer-document-fields">{renderFields(customerIdentityRows)}</dl>
        <h2>Detail Konsumen <small>(Nama, Alamat)</small></h2>
        <dl className="dealer-document-fields">{renderFields(customerAddressRows)}</dl>
      </section>
      <section className="waybill-document-section waybill-handover-section">
        <h2>Data Pengiriman</h2>
        <dl className="waybill-document-meta">{renderFields(metadataRows)}</dl>
        <h2>Kelengkapan Unit</h2>
        <table className="waybill-checklist-table">
          <thead><tr><th>Barang</th><th>Unit</th><th>U/Sendiri</th><th>U/Konsumen</th></tr></thead>
          <tbody>{WAYBILL_PDI_CHECKLIST_ITEMS.map((item) => {
            const result = checklistAnswers[item.id];
            return <tr key={item.id}>
              <td>{item.label}{result && <small className="waybill-pdi-result">PDI: {result === 'yes' ? 'Ya' : 'Tidak'}</small>}</td>
              <td>{item.quantity}</td>
              <td><span className="waybill-checkmark" aria-label={`${item.label}: U/Sendiri`} /></td>
              <td><span className="waybill-checkmark" aria-label={`${item.label}: U/Konsumen`} /></td>
            </tr>;
          })}</tbody>
        </table>
      </section>
    </div>
    <div className="waybill-document-note">
      <strong>Catatan Penyerahan</strong>
      <p>{valueOrDash(note)}</p>
      {waybillDetails.pdiChecklistUpdatedAt && <small>
        Diperiksa {formatDateTime(waybillDetails.pdiChecklistUpdatedAt)}
        {waybillDetails.pdiChecklistUpdatedBy ? ` oleh ${waybillDetails.pdiChecklistUpdatedBy}` : ''}
      </small>}
      <span><strong>Handphone GSM:</strong> {valueOrDash(recipientPhone)}</span>
    </div>
    <footer className="dealer-document-signatures">
      {['KEUANGAN', 'Petugas Delivery', 'PENERIMA'].map((label) => (
        <div key={label}>
          <span>{label}</span>
          <i className="waybill-signature-line" />
          <small>( .................................... )</small>
        </div>
      ))}
    </footer>
    <section aria-label="Informasi proses dan promosi" className="waybill-bottom-information">
      <strong>INFORMASI</strong>
      <ol>
        {[
          'Informasi waktu proses STNK selesai',
          'Informasi waktu proses pengurusan',
          'Informasi waktu proses surat-surat',
          'Promosi Motor Honda',
          'Nomor WA',
        ].map((label) => (
          <li key={label}><span>{label}</span><i aria-hidden="true" /></li>
        ))}
      </ol>
    </section>
  </article>;
}
