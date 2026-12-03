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
  const vehicle = waybillDetails.vehicleName
    || [delivery.brand, delivery.model, delivery.specification].filter(Boolean).join(' ');
  const recipientName = waybillDetails.recipientName ?? delivery.customerName ?? delivery.customer;
  const recipientAddress = waybillDetails.recipientAddress ?? delivery.customerAddress;
  const recipientPhone = waybillDetails.recipientPhone ?? delivery.customerPhone;
  const businessName = businessProfile.name || workspaceName;
  const checklistAnswers = getWaybillPdiChecklistAnswers(
    waybillDetails.pdiChecklist || delivery.pdiChecklist,
  );
  const sections = [
    {
      title: 'Informasi surat jalan',
      rows: [
        { label: 'Nomor Surat Jalan', value: delivery.waybillNumber },
        { label: 'Nomor SPK', value: delivery.spkNumber },
        { label: 'Tanggal terbit', value: formatDateTime(delivery.waybillIssuedAt) },
        { label: 'Tanggal penyerahan', value: waybillDetails.deliveryDate },
        { label: 'Jadwal pengiriman', value: formatDateTime(delivery.deliveryScheduledAt) },
      ],
    },
    {
      title: 'Detail motor',
      rows: [
        { label: 'Kendaraan', value: vehicle, wide: true },
        {
          label: 'Tahun / warna',
          value: [waybillDetails.modelYear ?? delivery.modelYear, waybillDetails.color ?? delivery.color]
            .filter(Boolean).join(' / '),
        },
        { label: 'Nomor rangka', value: waybillDetails.frameNumber ?? delivery.frameNumber },
        { label: 'Nomor mesin', value: waybillDetails.engineNumber ?? delivery.engineNumber },
      ],
    },
    {
      title: 'Detail konsumen',
      rows: [
        { label: 'Penerima', value: recipientName },
        { label: 'Nomor telepon', value: recipientPhone },
        { label: 'Alamat tujuan', value: recipientAddress, wide: true },
      ],
    },
  ];
  if (waybillDetails.notes) {
    sections.push({
      title: 'Catatan',
      rows: [{ label: 'Catatan penyerahan', value: waybillDetails.notes, wide: true }],
    });
  }

  return <article
    aria-hidden="true"
    className="dealer-print-document waybill-print-document"
    data-printing={printing ? 'true' : 'false'}
  >
    <header className="dealer-document-header">
      <div className="waybill-document-brand">
        {businessProfile.logoUrl && <img alt={`Logo ${businessName}`} src={businessProfile.logoUrl} />}
        <div>
          <strong>{businessName}</strong>
          {businessProfile.address && <span>{businessProfile.address}</span>}
          {businessProfile.phone && <span>{businessProfile.phone}</span>}
        </div>
      </div>
      <div className="waybill-document-title">
        <span>DOKUMEN PENYERAHAN KENDARAAN</span>
        <h1>SURAT JALAN</h1>
        <p>Nomor {delivery.waybillNumber}</p>
      </div>
    </header>
    <div className="waybill-document-sections">
      {sections.map((section) => <section className="waybill-document-section" key={section.title}>
        <h2>{section.title}</h2>
        <dl className="dealer-document-fields">
          {section.rows.map(({ label, value, wide }) => <div
            className={wide ? 'waybill-document-field-wide' : undefined}
            key={label}
          >
            <dt>{label}</dt><dd>{valueOrDash(value)}</dd>
          </div>)}
        </dl>
      </section>)}
    </div>
    <section className="waybill-document-section waybill-checklist-section">
      <h2>Kelengkapan kendaraan (PDI)</h2>
      <table className="waybill-checklist-table">
        <thead><tr><th>Barang</th><th>Jumlah</th><th>Ya</th><th>Tidak</th></tr></thead>
        <tbody>{WAYBILL_PDI_CHECKLIST_ITEMS.map((item) => {
          const result = checklistAnswers[item.id];
          return <tr key={item.id}>
            <td>{item.label}</td>
            <td>{item.quantity}</td>
            <td><span className="waybill-checkmark" aria-label={result === 'yes' ? 'Ya' : undefined}>
              {result === 'yes' ? '✓' : ''}
            </span></td>
            <td><span className="waybill-checkmark" aria-label={result === 'no' ? 'Tidak' : undefined}>
              {result === 'no' ? '✓' : ''}
            </span></td>
          </tr>;
        })}</tbody>
      </table>
    </section>
    <div className="waybill-pdi-note">
      <strong>Keterangan PDI / penyerahan</strong>
      <p>{valueOrDash(waybillDetails.pdiNote || waybillDetails.notes)}</p>
      {waybillDetails.pdiChecklistUpdatedAt && <small>
        Diperiksa {formatDateTime(waybillDetails.pdiChecklistUpdatedAt)}
        {waybillDetails.pdiChecklistUpdatedBy ? ` oleh ${waybillDetails.pdiChecklistUpdatedBy}` : ''}
      </small>}
    </div>
    <p className="dealer-document-note">
      Unit diserahkan kepada driver setelah seluruh kelengkapan dinyatakan Ya dan PDI selesai.
    </p>
    <footer className="dealer-document-signatures">
      <div><span>Pengirim</span><i className="waybill-signature-line" /><strong>{businessName}</strong></div>
      <div><span>Pemeriksa PDI</span><i className="waybill-signature-line" /><strong>
        {valueOrDash(waybillDetails.pdiCompletedBy || waybillDetails.pdiChecklistUpdatedBy)}
      </strong></div>
      <div><span>Driver</span><i className="waybill-signature-line" /><strong>{valueOrDash(delivery.driverName)}</strong></div>
      <div><span>Penerima</span><i className="waybill-signature-line" /><strong>{valueOrDash(recipientName)}</strong></div>
    </footer>
  </article>;
}
