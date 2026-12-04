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

export function createPosReceiptSvg(transaction, businessName, receiptSettings = defaultThemeSettings.receiptSettings) {
  const width = 900;
  const itemTop = 320;
  const itemHeight = 94;
  const noteHeight = transaction.specialNotes ? 70 : 0;
  const height = itemTop + transaction.items.length * itemHeight + noteHeight + 260;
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

async function embedReceiptLogo(receiptSettings) {
  const logoPath = String(receiptSettings.logoUrl || '').trim();
  if (!logoPath.startsWith('/uploads/') || logoPath.includes('..')) return receiptSettings;
  const response = await fetch(logoPath, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Logo nota tidak dapat dimuat (HTTP ${response.status}).`);
  const blob = await response.blob();
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/x-icon'].includes(blob.type)) {
    throw new Error('Format logo nota tidak didukung untuk berbagi.');
  }
  const logoDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Logo nota tidak dapat disiapkan.'));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(new Error('Logo nota tidak dapat dibaca.'));
    reader.readAsDataURL(blob);
  });
  return { ...receiptSettings, logoUrl: logoDataUrl };
}

export async function createPosReceiptPng(transaction, businessName, receiptSettings = defaultThemeSettings.receiptSettings) {
  const settingsWithEmbeddedLogo = await embedReceiptLogo(receiptSettings);
  const { svg, width, height } = createPosReceiptSvg(transaction, businessName, settingsWithEmbeddedLogo);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  return new Promise((resolve, reject) => {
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
}

export function downloadPosReceipt(blob, receiptNumber) {
  const imageUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = imageUrl;
  link.download = `${receiptNumber}.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(imageUrl), 1000);
}
