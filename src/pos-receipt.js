import { defaultThemeSettings } from './themes.js';

function initialsFor(value) {
  return String(value || '')
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'U';
}

const rupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value) || 0);

function escapeSvgText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  })[character]);
}

function fitReceiptText(value, maxCharacters, width) {
  return String(value ?? '').length > maxCharacters
    ? `textLength="${width}" lengthAdjust="spacingAndGlyphs"`
    : '';
}

function formatReceiptDate(value) {
  if (!value) return '—';
  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? `${value}T12:00:00`
    : value;
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(date);
}

function createLaundryReceiptSvg(transaction, businessName, receiptSettings) {
  const width = 840;
  const padding = 56;
  const items = Array.isArray(transaction.items) ? transaction.items : [];
  const accentColor = ({
    emerald: '#059669',
    crimson: '#dc2626',
    royal: '#2563eb',
  })[receiptSettings.accent] || '#2563eb';
  const logoPath = String(receiptSettings.logoUrl || '').trim();
  const embeddedLogo = /^data:image\/(?:png|jpeg|webp|x-icon);base64,[a-z\d+/]+=*$/i.test(logoPath);
  const logoHref = embeddedLogo
    ? logoPath
    : logoPath.startsWith('/uploads/') && !logoPath.includes('..')
      ? `${window.location.origin}${logoPath}`
      : '';
  const attentionLines = String(receiptSettings.attentionNote || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const rowTop = 530;
  const rowHeight = 66;
  const tableBottom = rowTop + Math.max(items.length, 1) * rowHeight;
  const totalY = tableBottom + 55;
  const paymentTop = totalY + 105;
  const attentionTop = paymentTop + 165;
  const height = attentionTop + attentionLines.length * 38 + 120;
  const receiptTitle = String(receiptSettings.title || 'NOTA LAUNDRY').trim();
  const receiptFooter = String(receiptSettings.footerNote || '').trim();
  const businessNameText = String(businessName || 'Usaha Laundry').trim();
  const storeAddress = String(receiptSettings.storeAddress || '').trim();
  const storePhone = String(receiptSettings.storePhone || '').trim();
  const amountPositions = { quantity: 420, price: 600, subtotal: 784 };
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    `<rect x="0" y="0" width="${width}" height="245" rx="22" fill="${accentColor}"/>`,
    `<text x="${padding}" y="104" fill="#ffffff" font-family="Arial,sans-serif" font-size="38" font-weight="700" ${fitReceiptText(receiptTitle, 24, 410)}>${escapeSvgText(receiptTitle)}</text>`,
    `<text x="${padding}" y="146" fill="#eaf2ff" font-family="Arial,sans-serif" font-size="20">${escapeSvgText(businessNameText)}</text>`,
    '<rect x="496" y="38" width="288" height="92" rx="20" fill="#ffffff"/>',
    logoHref
      ? `<image href="${escapeSvgText(logoHref)}" x="516" y="54" width="60" height="60" preserveAspectRatio="xMidYMid meet"/>`
      : `<text x="546" y="94" fill="${accentColor}" font-family="Arial,sans-serif" font-size="25" font-weight="700" text-anchor="middle">${escapeSvgText(initialsFor(businessNameText))}</text>`,
    `<text x="594" y="91" fill="${accentColor}" font-family="Arial,sans-serif" font-size="18" font-weight="700" ${fitReceiptText(businessNameText, 18, 168)}>${escapeSvgText(businessNameText)}</text>`,
    ...(storeAddress
      ? [`<text x="784" y="178" fill="#ffffff" font-family="Arial,sans-serif" font-size="18" text-anchor="end" ${fitReceiptText(storeAddress, 65, 700)}>${escapeSvgText(storeAddress)}</text>`]
      : []),
    ...(storePhone
      ? [`<text x="784" y="211" fill="#ffffff" font-family="Arial,sans-serif" font-size="18" text-anchor="end">${escapeSvgText(storePhone)}</text>`]
      : []),
    '<rect x="56" y="270" width="728" height="210" rx="14" fill="#f8fafc"/>',
    '<text x="76" y="294" fill="#718096" font-family="Arial,sans-serif" font-size="17" font-weight="700">NAMA PELANGGAN</text>',
    `<text x="76" y="321" fill="#1e293b" font-family="Arial,sans-serif" font-size="22" font-weight="700">${escapeSvgText(transaction.customer || 'Pelanggan umum')}</text>`,
    '<text x="76" y="363" fill="#718096" font-family="Arial,sans-serif" font-size="17" font-weight="700">NOMOR HP</text>',
    `<text x="76" y="390" fill="#1e293b" font-family="Arial,sans-serif" font-size="22">${escapeSvgText(transaction.customerPhone || '—')}</text>`,
    '<text x="76" y="432" fill="#718096" font-family="Arial,sans-serif" font-size="17" font-weight="700">JENIS LAYANAN</text>',
    `<text x="76" y="459" fill="#1e293b" font-family="Arial,sans-serif" font-size="22" ${fitReceiptText(transaction.serviceName || 'Laundry', 28, 340)}>${escapeSvgText(transaction.serviceName || 'Laundry')}</text>`,
    '<text x="450" y="294" fill="#718096" font-family="Arial,sans-serif" font-size="17" font-weight="700">NOMOR NOTA</text>',
    `<text x="450" y="321" fill="#1e293b" font-family="Arial,sans-serif" font-size="22" font-weight="700">${escapeSvgText(transaction.receiptNumber || '—')}</text>`,
    '<text x="450" y="363" fill="#718096" font-family="Arial,sans-serif" font-size="17" font-weight="700">TANGGAL MASUK</text>',
    `<text x="450" y="390" fill="#1e293b" font-family="Arial,sans-serif" font-size="21">${escapeSvgText(formatReceiptDate(transaction.createdAt))}</text>`,
    '<text x="450" y="432" fill="#718096" font-family="Arial,sans-serif" font-size="17" font-weight="700">TANGGAL SELESAI</text>',
    `<text x="450" y="459" fill="#1e293b" font-family="Arial,sans-serif" font-size="21">${escapeSvgText(formatReceiptDate(transaction.dueAt))}</text>`,
    `<rect x="${padding}" y="482" width="${width - padding * 2}" height="48" rx="8" fill="#edf4fc"/>`,
    '<text x="72" y="512" fill="#52657d" font-family="Arial,sans-serif" font-size="16" font-weight="700">NO</text>',
    '<text x="126" y="512" fill="#52657d" font-family="Arial,sans-serif" font-size="16" font-weight="700">DESKRIPSI</text>',
    `<text x="${amountPositions.quantity}" y="512" fill="#52657d" font-family="Arial,sans-serif" font-size="16" font-weight="700" text-anchor="middle">JUMLAH</text>`,
    `<text x="${amountPositions.price}" y="512" fill="#52657d" font-family="Arial,sans-serif" font-size="16" font-weight="700" text-anchor="middle">HARGA SATUAN</text>`,
    `<text x="${amountPositions.subtotal}" y="512" fill="#52657d" font-family="Arial,sans-serif" font-size="16" font-weight="700" text-anchor="end">SUBTOTAL</text>`,
  ];

  items.forEach((item, index) => {
    const y = rowTop + index * rowHeight;
    const itemName = String(item.name || 'Layanan laundry');
    lines.push(
      ...(index % 2 === 1 ? [`<rect x="${padding}" y="${y}" width="${width - padding * 2}" height="${rowHeight}" fill="#f8fafc"/>`] : []),
      `<text x="72" y="${y + 38}" fill="#334155" font-family="Arial,sans-serif" font-size="18">${index + 1}</text>`,
      `<text x="126" y="${y + 38}" fill="#1e293b" font-family="Arial,sans-serif" font-size="18" ${fitReceiptText(itemName, 24, 250)}>${escapeSvgText(itemName)}</text>`,
      `<text x="${amountPositions.quantity}" y="${y + 38}" fill="#334155" font-family="Arial,sans-serif" font-size="18" text-anchor="middle">${escapeSvgText(`${item.quantity} ${item.unit || ''}`.trim())}</text>`,
      `<text x="${amountPositions.price}" y="${y + 38}" fill="#334155" font-family="Arial,sans-serif" font-size="18" text-anchor="middle">${escapeSvgText(rupiah(item.price))}</text>`,
      `<text x="${amountPositions.subtotal}" y="${y + 38}" fill="#1e293b" font-family="Arial,sans-serif" font-size="18" font-weight="700" text-anchor="end">${escapeSvgText(rupiah(Number(item.quantity) * Number(item.price)))}</text>`,
      `<line x1="${padding}" y1="${y + rowHeight}" x2="${width - padding}" y2="${y + rowHeight}" stroke="#e5eaf0" stroke-width="1"/>`,
    );
  });

  lines.push(
    `<rect x="500" y="${totalY - 30}" width="284" height="52" rx="12" fill="#eff6ff"/>`,
    `<text x="520" y="${totalY}" fill="#52657d" font-family="Arial,sans-serif" font-size="19" font-weight="700">TOTAL</text>`,
    `<text x="764" y="${totalY}" fill="${accentColor}" font-family="Arial,sans-serif" font-size="24" font-weight="700" text-anchor="end">${escapeSvgText(rupiah(transaction.total))}</text>`,
    `<line x1="${padding}" y1="${totalY + 36}" x2="${width - padding}" y2="${totalY + 36}" stroke="#d8e1eb" stroke-width="2"/>`,
    `<rect x="${padding}" y="${paymentTop - 25}" width="${width - padding * 2}" height="112" rx="14" fill="#f8fafc"/>`,
    `<text x="${padding}" y="${paymentTop}" fill="#1e293b" font-family="Arial,sans-serif" font-size="21" font-weight="700">INFORMASI PEMBAYARAN</text>`,
    `<text x="${padding + 20}" y="${paymentTop + 38}" fill="#718096" font-family="Arial,sans-serif" font-size="16" font-weight="700">STATUS</text>`,
    `<text x="${padding + 20}" y="${paymentTop + 65}" fill="#1e293b" font-family="Arial,sans-serif" font-size="20">${escapeSvgText(transaction.paymentStatus || 'BELUM LUNAS')}</text>`,
    `<text x="450" y="${paymentTop + 38}" fill="#718096" font-family="Arial,sans-serif" font-size="16" font-weight="700">METODE PEMBAYARAN</text>`,
    `<text x="450" y="${paymentTop + 65}" fill="#1e293b" font-family="Arial,sans-serif" font-size="20">${escapeSvgText(transaction.paymentMethod || '—')}</text>`,
    `<text x="${padding}" y="${attentionTop}" fill="#1e293b" font-family="Arial,sans-serif" font-size="19" font-weight="700">PERHATIAN</text>`,
  );
  attentionLines.forEach((note, index) => {
    const y = attentionTop + 38 + index * 38;
    lines.push(
      `<circle cx="${padding + 5}" cy="${y - 6}" r="4" fill="${accentColor}"/>`,
      `<text x="${padding + 20}" y="${y}" fill="#475569" font-family="Arial,sans-serif" font-size="18" ${fitReceiptText(note, 78, 700)}>${escapeSvgText(note)}</text>`,
    );
  });
  lines.push(
    `<text x="${width / 2}" y="${height - 46}" fill="#475569" font-family="Arial,sans-serif" font-size="20" font-weight="700" text-anchor="middle" ${fitReceiptText(receiptFooter || 'Terima kasih telah mempercayakan laundry Anda.', 55, 740)}>${escapeSvgText(receiptFooter || 'Terima kasih telah mempercayakan laundry Anda.')}</text>`,
    '</svg>',
  );
  return { svg: lines.join(''), width, height };
}

export function createPosReceiptSvg(transaction, businessName, receiptSettings = defaultThemeSettings.receiptSettings) {
  if (transaction.receiptType === 'laundry') {
    return createLaundryReceiptSvg(transaction, businessName, receiptSettings);
  }
  const width = 900;
  const itemTop = 320;
  const itemHeight = 94;
  const noteHeight = transaction.specialNotes ? 70 : 0;
  const height = itemTop + transaction.items.length * itemHeight + noteHeight + 200;
  const logoPath = String(receiptSettings.logoUrl || '').trim();
  const embeddedLogo = /^data:image\/(?:png|jpeg|webp|x-icon);base64,[a-z\d+/]+=*$/i.test(logoPath);
  const logoHref = embeddedLogo
    ? logoPath
    : logoPath.startsWith('/uploads/') && !logoPath.includes('..')
      ? `${window.location.origin}${logoPath}`
      : '';
  const accentColor = ({
    emerald: '#059669',
    crimson: '#dc2626',
    royal: '#2563eb',
  })[receiptSettings.accent] || '#059669';
  const receiptAddress = String(receiptSettings.storeAddress || '').trim();
  const receiptPhone = String(receiptSettings.storePhone || '').trim();
  const receiptFooter = String(receiptSettings.footerNote || '').trim();
  const cashierName = String(transaction.cashierName || '').trim();
  const receiptTitle = receiptSettings.mode === 'thermal'
    ? 'STRUK PEMBAYARAN'
    : receiptSettings.mode === 'mobile' ? 'NOTA DIGITAL' : 'NOTA PEMBAYARAN';
  const date = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(transaction.createdAt));
  const businessNameFit = String(businessName).length > 30
    ? 'textLength="690" lengthAdjust="spacingAndGlyphs"'
    : '';
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" rx="28" fill="#ffffff"/>`,
    '<rect x="28" y="28" width="844" height="210" rx="22" fill="#f8fafc"/>',
    `<rect x="56" y="58" width="72" height="72" rx="18" fill="${accentColor}"/>`,
    logoHref
      ? `<image href="${escapeSvgText(logoHref)}" x="62" y="64" width="60" height="60" preserveAspectRatio="xMidYMid meet"/>`
      : `<text x="92" y="106" fill="#ffffff" font-family="Arial,sans-serif" font-size="30" font-weight="700" text-anchor="middle">${escapeSvgText(initialsFor(businessName))}</text>`,
    `<text x="154" y="84" fill="#26352e" font-family="Arial,sans-serif" font-size="30" font-weight="700" ${businessNameFit}>${escapeSvgText(businessName)}</text>`,
    `<text x="154" y="126" fill="${accentColor}" font-family="Arial,sans-serif" font-size="20" font-weight="700">${receiptTitle}</text>`,
    `<text x="154" y="160" fill="#68736d" font-family="Arial,sans-serif" font-size="17">No. Nota: ${escapeSvgText(transaction.receiptNumber)}</text>`,
    ...(receiptAddress ? [`<text x="154" y="190" fill="#68736d" font-family="Arial,sans-serif" font-size="15">${escapeSvgText(receiptAddress)}</text>`] : []),
    ...(receiptPhone ? [`<text x="154" y="${receiptAddress ? 214 : 190}" fill="#68736d" font-family="Arial,sans-serif" font-size="15">${escapeSvgText(receiptPhone)}</text>`] : []),
    `<text x="56" y="248" fill="#758078" font-family="Arial,sans-serif" font-size="17">PELANGGAN</text>`,
    `<text x="56" y="280" fill="#26352e" font-family="Arial,sans-serif" font-size="23" font-weight="700">${escapeSvgText(transaction.customer || 'Pelanggan umum')}</text>`,
    `<text x="844" y="248" fill="#758078" font-family="Arial,sans-serif" font-size="17" text-anchor="end">${escapeSvgText(date)}</text>`,
    '<line x1="56" y1="302" x2="844" y2="302" stroke="#e8ece9" stroke-width="2"/>',
  ];
  transaction.items.forEach((item, index) => {
    const y = itemTop + index * itemHeight;
    const itemNameFit = String(item.name).length > 36
      ? 'textLength="500" lengthAdjust="spacingAndGlyphs"'
      : '';
    lines.push(
      `<text x="56" y="${y}" fill="#26352e" font-family="Arial,sans-serif" font-size="22" font-weight="700" ${itemNameFit}>${escapeSvgText(item.name)}</text>`,
      `<text x="56" y="${y + 34}" fill="#758078" font-family="Arial,sans-serif" font-size="17">${escapeSvgText(`${item.quantity} ${item.unit} × ${rupiah(item.price)}`)}</text>`,
      `<text x="844" y="${y + 12}" fill="#26352e" font-family="Arial,sans-serif" font-size="22" font-weight="700" text-anchor="end">${escapeSvgText(rupiah(item.quantity * item.price))}</text>`,
      `<line x1="56" y1="${y + 58}" x2="844" y2="${y + 58}" stroke="#f0f2f0" stroke-width="2"/>`,
    );
  });
  let summaryY = itemTop + transaction.items.length * itemHeight + 12;
  if (transaction.tableNumber) {
    lines.push(`<text x="56" y="${summaryY}" fill="#68736d" font-family="Arial,sans-serif" font-size="18">Meja: ${escapeSvgText(transaction.tableNumber)}</text>`);
    summaryY += 36;
  }
  if (transaction.specialNotes) {
    const notes = `Catatan: ${transaction.specialNotes}`;
    const notesFit = notes.length > 58 ? 'textLength="788" lengthAdjust="spacingAndGlyphs"' : '';
    lines.push(`<text x="56" y="${summaryY}" fill="#68736d" font-family="Arial,sans-serif" font-size="18" ${notesFit}>${escapeSvgText(notes)}</text>`);
    summaryY += 48;
  }
  lines.push(
    `<text x="56" y="${summaryY + 20}" fill="#758078" font-family="Arial,sans-serif" font-size="18">TOTAL PEMBAYARAN</text>`,
    `<text x="844" y="${summaryY + 26}" fill="${accentColor}" font-family="Arial,sans-serif" font-size="30" font-weight="700" text-anchor="end">${escapeSvgText(rupiah(transaction.total))}</text>`,
    `<text x="56" y="${summaryY + 68}" fill="#68736d" font-family="Arial,sans-serif" font-size="18">Pembayaran: ${escapeSvgText(`${transaction.paymentStatus} (${transaction.paymentMethod})`)}</text>`,
    ...(cashierName ? [`<text x="56" y="${summaryY + 104}" fill="#68736d" font-family="Arial,sans-serif" font-size="18">${escapeSvgText(`Kasir: ${cashierName}`)}</text>`] : []),
    `<text x="450" y="${height - 50}" fill="#758078" font-family="Arial,sans-serif" font-size="17" text-anchor="middle">${escapeSvgText(receiptFooter || 'Terima kasih atas kepercayaan Anda.')}</text>`,
    '</svg>',
  );
  return { svg: lines.join(''), width, height };
}

async function convertReceiptLogoToPng(blob) {
  const imageUrl = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Browser tidak dapat mengonversi logo nota.'));
          return;
        }
        const imageWidth = image.naturalWidth || image.width || 256;
        const imageHeight = image.naturalHeight || image.height || 256;
        const scale = Math.min(256 / imageWidth, 256 / imageHeight);
        const width = imageWidth * scale;
        const height = imageHeight * scale;
        context.drawImage(image, (256 - width) / 2, (256 - height) / 2, width, height);
        const dataUrl = canvas.toDataURL('image/png');
        if (!dataUrl.startsWith('data:image/png;base64,')) {
          reject(new Error('Logo nota tidak dapat dikonversi ke PNG.'));
          return;
        }
        resolve(dataUrl);
      };
      image.onerror = () => reject(new Error('Logo nota tidak dapat dibaca.'));
      image.src = imageUrl;
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function embedReceiptLogo(receiptSettings) {
  const logoPath = String(receiptSettings.logoUrl || '').trim();
  const isUpload = logoPath.startsWith('/uploads/') && !logoPath.includes('..');
  const isEmbeddedIcon = /^data:image\/(?:x-icon|vnd\.microsoft\.icon);base64,[a-z\d+/]+=*$/i.test(logoPath);
  if (!isUpload && !isEmbeddedIcon) return receiptSettings;
  const response = await fetch(logoPath, isUpload ? { credentials: 'same-origin' } : undefined);
  if (!response.ok) throw new Error(`Logo nota tidak dapat dimuat (HTTP ${response.status}).`);
  const blob = await response.blob();
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon'].includes(blob.type)) {
    throw new Error('Format logo nota tidak didukung untuk berbagi.');
  }
  const logoDataUrl = await convertReceiptLogoToPng(blob);
  return { ...receiptSettings, logoUrl: logoDataUrl };
}

async function buildPosReceiptAssets(transaction, businessName, receiptSettings) {
  const settingsWithEmbeddedLogo = await embedReceiptLogo(receiptSettings);
  const { svg, width, height } = createPosReceiptSvg(transaction, businessName, settingsWithEmbeddedLogo);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const blob = await new Promise((resolve, reject) => {
    const image = new Image();
    const finish = (error, blob) => {
      URL.revokeObjectURL(svgUrl);
      if (error) reject(error);
      else resolve(blob);
    };
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        finish(new Error('Browser tidak dapat membuat gambar nota.'));
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (!blob) {
          finish(new Error('Gambar nota tidak dapat disiapkan.'));
          return;
        }
        finish(null, blob);
      }, 'image/png');
    };
    image.onerror = () => finish(new Error('Nota tidak dapat dirender menjadi gambar.'));
    image.src = svgUrl;
  });
  return {
    blob,
    svgDataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  };
}

export async function createPosReceiptAssets(transaction, businessName, receiptSettings = defaultThemeSettings.receiptSettings) {
  return buildPosReceiptAssets(transaction, businessName, receiptSettings);
}

export async function createPosReceiptPng(transaction, businessName, receiptSettings = defaultThemeSettings.receiptSettings) {
  const { blob } = await createPosReceiptAssets(transaction, businessName, receiptSettings);
  return blob;
}

export function downloadPosReceipt(blob, receiptNumber) {
  const imageUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = imageUrl;
  link.download = `${receiptNumber}.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(imageUrl), 1000);
}
