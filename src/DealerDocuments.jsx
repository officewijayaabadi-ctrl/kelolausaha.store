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
  const rows = [
    ['Nomor Surat Jalan', delivery.waybillNumber],
    ['Nomor SPK', delivery.spkNumber],
    ['Tanggal terbit', formatDateTime(delivery.waybillIssuedAt)],
    ['Tanggal penyerahan', waybillDetails.deliveryDate],
    ['Jadwal pengiriman', formatDateTime(delivery.deliveryScheduledAt)],
    ['Penerima', recipientName],
    ['Nomor telepon', recipientPhone],
    ['Alamat tujuan', recipientAddress],
    ['Kendaraan', vehicle],
    ['Tahun / warna', [waybillDetails.modelYear ?? delivery.modelYear, waybillDetails.color ?? delivery.color].filter(Boolean).join(' / ')],
    ['Nomor rangka', waybillDetails.frameNumber ?? delivery.frameNumber],
    ['Nomor mesin', waybillDetails.engineNumber ?? delivery.engineNumber],
  ];
  if (waybillDetails.notes) rows.push(['Catatan', waybillDetails.notes]);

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
      <h1>SURAT JALAN</h1>
      <p>Nomor {delivery.waybillNumber}</p>
    </header>
    <dl className="dealer-document-fields">
      {rows.map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{valueOrDash(value)}</dd>
      </div>)}
    </dl>
    <p className="dealer-document-note">Dokumen operasional dealer ini merujuk pada SPK dan memuat rincian penyerahan kendaraan.</p>
    <footer className="dealer-document-signatures">
      <div><span>Pengirim</span><strong>{businessName}</strong></div>
      <div><span>Driver</span><strong>{valueOrDash(delivery.driverName)}</strong></div>
      <div><span>Penerima</span><strong>{valueOrDash(recipientName)}</strong></div>
    </footer>
  </article>;
}
