import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { industryWorkflows } from '../shared/industry-workflows.js';

const laundryStatuses = industryWorkflows.laundry.statuses;
const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

function normalizeWhatsAppNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function formatLongDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(date);
}

function getStatusWhatsAppMessage(order, workspaceName) {
  const customer = order.customerName || 'Pelanggan';
  const business = `*${workspaceName}*`;
  const dueAt = order.details?.dueAt
    ? formatLongDate(`${order.details.dueAt}T00:00:00`)
    : '-';
  const orderDetails = [
    '📋 *Detail Pesanan:*',
    '',
    `- No. Order: ${order.orderNumber}`,
    `- Estimasi selesai: ${dueAt}`,
  ].join('\n');
  const signature = `\n\n${business}\n*Bersih, Wangi, dan Terpercaya!* ✨`;
  const messages = {
    received: [
      `Halo Kak *${customer}* 👋`,
      '',
      `Terima kasih telah menggunakan layanan ${business}. 😊`,
      '',
      'Cucian Kakak sudah kami terima dan saat ini berstatus:',
      '',
      '⏳ *MENUNGGU PROSES*',
      '',
      orderDetails,
      '',
      'Cucian Kakak akan segera kami proses dengan sepenuh hati.',
      '',
      'Terima kasih telah mempercayakan cucian Kakak kepada kami. 🧺',
    ].join('\n'),
    washing: [
      `Halo Kak *${customer}* 👋`,
      '',
      `Kami informasikan bahwa cucian Kakak di ${business} saat ini sedang dalam tahap:`,
      '',
      '🫧 *PROSES CUCI*',
      '',
      orderDetails,
      '',
      'Cucian Kakak sedang kami bersihkan agar kembali segar dan bersih. 😊',
      '',
      'Mohon ditunggu ya, Kak. Kami akan terus memberikan informasi perkembangan pesanan Kakak.',
    ].join('\n'),
    drying: [
      `Halo Kak *${customer}* 👋`,
      '',
      `Ada perkembangan terbaru untuk cucian Kakak di ${business}! 🎉`,
      '',
      'Saat ini cucian sedang dalam tahap:',
      '',
      '🌬️ *PROSES PENGERINGAN*',
      '',
      orderDetails,
      '',
      'Setelah proses pengeringan selesai, cucian akan dilanjutkan ke tahap berikutnya.',
      '',
      'Terima kasih sudah bersabar menunggu ya, Kak. 😊',
    ].join('\n'),
    ironing: [
      `Halo Kak *${customer}* 👋`,
      '',
      `Kabar baik! Cucian Kakak di ${business} sudah memasuki tahap:`,
      '',
      '👔 *PROSES SETRIKA*',
      '',
      orderDetails,
      '',
      'Saat ini cucian sedang kami rapikan agar bersih, rapi, dan siap dikemas.',
      '',
      'Sedikit lagi selesai, Kak! Mohon ditunggu ya. 😊',
    ].join('\n'),
    ready: [
      `Halo Kak *${customer}* 👋`,
      '',
      'Kabar gembira! 🎉',
      '',
      `Cucian Kakak di ${business} sudah selesai dan sekarang berstatus:`,
      '',
      '✅ *SIAP DIAMBIL*',
      '',
      orderDetails.replace('Estimasi selesai', 'Tanggal selesai'),
      '',
      `Silakan datang ke outlet ${business} untuk mengambil cucian Kakak.`,
      '',
      'Jangan lupa membawa nomor order saat pengambilan ya, Kak.',
      '',
      'Terima kasih telah mempercayakan cucian Kakak kepada kami. 😊',
    ].join('\n'),
    picked_up: [
      `Halo Kak *${customer}* 👋`,
      '',
      'Terima kasih! ❤️',
      '',
      `Pesanan laundry Kakak di ${business} telah berhasil diambil.`,
      '',
      '✅ *PESANAN SUDAH DIAMBIL*',
      '',
      '📋 *Detail Pesanan:*',
      '',
      `- No. Order: ${order.orderNumber}`,
      `- Tanggal pengambilan: ${formatLongDate(order.updatedAt)}`,
      '- Status: Selesai',
      '',
      `Terima kasih telah memilih ${business} sebagai partner kebersihan pakaian keluarga Kakak.`,
      '',
      'Kami tunggu kedatangan Kakak kembali di pesanan berikutnya. 😊',
      '',
      'Salam hangat,',
    ].join('\n'),
  };
  const message = messages[order.status];
  return message ? `${message}${signature}` : '';
}

function getLaundryReceiptMessage(order, workspaceName) {
  return [
    'NOTA PEMBAYARAN LAUNDRY',
    `No. Order: ${order.orderNumber}`,
    `Pelanggan: ${order.customerName}`,
    ...(order.details?.weight ? [`Berat timbangan: ${formatQuantity(order.details.weight)} kg`] : []),
    ...(order.details?.clothingItems?.length
      ? ['Pakaian:', ...order.details.clothingItems.map((item) => `- ${item.name}: ${item.quantity} pcs`)]
      : []),
    'Layanan:',
    ...(order.items || []).map((item) => `- ${item.name}: ${item.quantity} ${item.unit} x ${currency.format(item.unitPrice)} = ${currency.format(item.total)}`),
    `Total: ${currency.format(order.total)}`,
    'Status pembayaran: LUNAS',
    `Terima kasih telah menggunakan layanan ${workspaceName}.`,
  ].join('\n');
}

function whatsAppUrl(order, workspaceName, includeReceipt = false) {
  const phone = normalizeWhatsAppNumber(order.customerPhone);
  if (phone.length < 10 || phone.length > 15) return '';
  const message = includeReceipt
    ? getLaundryReceiptMessage(order, workspaceName)
    : getStatusWhatsAppMessage(order, workspaceName);
  return message ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : '';
}

function formatQuantity(quantity) {
  return Number(quantity).toLocaleString('id-ID', { maximumFractionDigits: 3 });
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function LaundryOrdersWorkspace({
  orders,
  workspaceName,
  notice,
  busyOrderId,
  onAdvanceStatus,
  onRecordPayment,
  onOpenCashier,
  onShareWhatsApp,
  receiptSettings = {},
  receiptAccent = { color: '#059669', background: '#ecfdf5' },
}) {
  const [paymentDrafts, setPaymentDrafts] = useState({});
  const [paymentMethods, setPaymentMethods] = useState({});
  const [printingOrderId, setPrintingOrderId] = useState('');

  useEffect(() => {
    const clearPrintingOrder = () => setPrintingOrderId('');
    window.addEventListener('afterprint', clearPrintingOrder);
    return () => window.removeEventListener('afterprint', clearPrintingOrder);
  }, []);

  const printIntakeTicket = (orderId) => {
    flushSync(() => setPrintingOrderId(orderId));
    window.print();
  };

  const submitPayment = (event, order, remaining) => {
    event.preventDefault();
    const tenderedAmount = Number(paymentDrafts[order.id] || 0);
    const method = paymentMethods[order.id] || 'Tunai';
    if (!Number.isSafeInteger(tenderedAmount) || tenderedAmount <= 0
      || (method !== 'Tunai' && tenderedAmount > remaining)) return;
    const amount = Math.min(tenderedAmount, remaining);
    const changeDue = method === 'Tunai' ? tenderedAmount - amount : 0;
    onRecordPayment(order, amount, method, changeDue);
  };

  return (
    <section className="content laundry-orders-page">
      <header className="laundry-orders-hero">
        <div>
          <span className="laundry-orders-kicker">OPERASIONAL LAUNDRY</span>
          <h1>Status cucian</h1>
          <p>Kelola perjalanan cucian dari diterima hingga selesai, dan siapkan pembaruan untuk pelanggan.</p>
        </div>
        <div className="laundry-orders-summary">
          <span>Pesanan aktif</span>
          <strong>{orders.filter((order) => !['picked_up', 'cancelled'].includes(order.status)).length}</strong>
        </div>
      </header>

      {notice && <div className="notice" role="status">{notice}</div>}

      <div className="laundry-orders-list">
        {orders.map((order) => {
          const currentIndex = laundryStatuses.findIndex(([status]) => status === order.status);
          const nextStatus = laundryStatuses[currentIndex + 1];
          const totalPaid = (order.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
          const remaining = Math.max(0, Number(order.total) - totalPaid);
          const isPaid = order.paymentStatus === 'paid' || remaining === 0;
          const paymentMethod = paymentMethods[order.id] || 'Tunai';
          const tenderedAmount = Number(paymentDrafts[order.id] || 0);
          const cashChange = paymentMethod === 'Tunai'
            ? Math.max(0, tenderedAmount - remaining) : 0;
          const paymentWaitsForCompletion = order.paymentTiming === 'after_completion'
            && !['ready', 'picked_up'].includes(order.status);
          const paymentInCashier = order.paymentTiming !== 'after_completion';
          const statusLabel = laundryStatuses[currentIndex]?.[1] || order.status;
          const isPickedUp = order.status === 'picked_up';
          const pickupNeedsPayment = nextStatus?.[0] === 'picked_up' && !isPaid;
          const messageUrl = whatsAppUrl(order, workspaceName);
          const receiptUrl = isPaid ? whatsAppUrl(order, workspaceName, true) : '';
          const statusMessage = getStatusWhatsAppMessage(order, workspaceName);
          const receiptMessage = isPaid ? getLaundryReceiptMessage(order, workspaceName) : '';
          const dueAt = order.details?.dueAt
            ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${order.details.dueAt}T00:00:00`))
            : 'Belum ditentukan';

          return (
            <article className="laundry-order-card" key={order.id}>
              <div className="laundry-order-card-heading">
                <div>
                  <span className="laundry-order-number">{order.orderNumber}</span>
                  <h2>{order.customerName}</h2>
                  <p>{order.customerPhone || 'Nomor WhatsApp belum dicatat'} <span>·</span> Estimasi {dueAt}</p>
                </div>
                <span className={`laundry-status-badge status-${order.status}`}>{statusLabel}</span>
              </div>

              <ol aria-label={`Tahapan cucian ${order.orderNumber}`} className="laundry-progress">
                {laundryStatuses.map(([status, label], index) => (
                  <li className={index <= currentIndex ? 'complete' : ''} key={status}>
                    <span>{index < currentIndex ? '✓' : index + 1}</span>
                    <small>{label}</small>
                  </li>
                ))}
              </ol>

              <div className="laundry-order-items">
                {Number(order.details?.weight) > 0 && (
                  <div className="laundry-order-item">
                    <span><strong>Berat timbangan</strong></span>
                    <strong>{formatQuantity(order.details.weight)} kg</strong>
                  </div>
                )}
                {(order.details?.clothingItems || []).map((item, index) => (
                  <div className="laundry-order-item" key={`${item.name}-${index}`}>
                    <span><strong>{item.name}</strong><small>Jumlah pakaian</small></span>
                    <strong>{formatQuantity(item.quantity)} pcs</strong>
                  </div>
                ))}
                {(order.items || []).map((item, index) => (
                  <div className="laundry-order-item" key={`${item.productId || item.name}-${index}`}>
                    <span><strong>{item.name}</strong><small>{formatQuantity(item.quantity)} {item.unit} × {currency.format(item.unitPrice)}</small></span>
                    <strong>{currency.format(item.total)}</strong>
                  </div>
                ))}
              </div>

              <div className="laundry-order-total">
                <span>Total cucian <strong>{currency.format(order.total)}</strong></span>
                <span className={`laundry-payment-state ${isPaid ? 'paid' : ''}`}>{isPaid ? 'Lunas' : `Sisa ${currency.format(remaining)}`}</span>
              </div>

              {!isPaid && order.status !== 'cancelled' && (paymentWaitsForCompletion ? (
                <p className="pos-empty">Pembayaran dapat dicatat setelah cucian berstatus siap diambil.</p>
              ) : paymentInCashier ? (
                <div className="laundry-cashier-payment-note">
                  <p>Pembayaran langsung untuk pesanan ini dicatat melalui Kasir.</p>
                  <button className="button button-secondary" onClick={onOpenCashier} type="button">Buka kasir untuk bayar</button>
                </div>
              ) : (
                <form className="laundry-payment-form" onSubmit={(event) => submitPayment(event, order, remaining)}>
                  <label className="field">
                    <span>{paymentMethod === 'Tunai' ? 'Uang diterima' : 'Catat pembayaran'}</span>
                    <input
                      aria-label={`Jumlah pembayaran ${order.orderNumber}`}
                      max={paymentMethod === 'Tunai' ? undefined : remaining}
                      min="1"
                      onChange={(event) => setPaymentDrafts((current) => ({ ...current, [order.id]: event.target.value }))}
                      placeholder={String(remaining)}
                      required
                      type="number"
                      value={paymentDrafts[order.id] || ''}
                    />
                  </label>
                  <label className="field">
                    <span>Metode</span>
                    <select
                      aria-label={`Metode pembayaran ${order.orderNumber}`}
                      onChange={(event) => setPaymentMethods((current) => ({ ...current, [order.id]: event.target.value }))}
                      value={paymentMethod}
                    >
                      {['Tunai', 'Transfer', 'QRIS', 'Kartu'].map((method) => <option key={method}>{method}</option>)}
                    </select>
                  </label>
                  {cashChange > 0 && <p className="laundry-cash-change-preview">
                    Dibayar {currency.format(tenderedAmount)} · Kembalian {currency.format(cashChange)}
                  </p>}
                  <button className="button button-secondary" disabled={busyOrderId === order.id} type="submit">
                    {busyOrderId === order.id ? 'Menyimpan…' : 'Simpan pembayaran'}
                  </button>
                </form>
              ))}

              <footer className="laundry-order-actions">
                <button
                  className="button button-secondary"
                  onClick={() => printIntakeTicket(order.id)}
                  type="button"
                >{isPickedUp ? 'Cetak nota pengambilan' : 'Cetak nota proses'} {order.orderNumber}</button>
                {nextStatus && order.status !== 'cancelled' && (
                  <button
                    className="button button-primary"
                    disabled={busyOrderId === order.id || pickupNeedsPayment}
                    onClick={() => onAdvanceStatus(order, nextStatus[0])}
                    type="button"
                  >
                    {busyOrderId === order.id ? 'Memperbarui…' : `Lanjutkan: ${nextStatus[1]}`} <span>→</span>
                  </button>
                )}
                {messageUrl && (onShareWhatsApp
                  ? <button className="button button-quiet" onClick={() => onShareWhatsApp(order, statusMessage)} type="button">Buka WhatsApp · Update status</button>
                  : <a className="button button-quiet" href={messageUrl} rel="noreferrer" target="_blank">Buka WhatsApp · Update status</a>)}
                {receiptUrl && (onShareWhatsApp
                  ? <button className="button button-secondary" onClick={() => onShareWhatsApp(order, receiptMessage)} type="button">Buka WhatsApp · Nota lunas</button>
                  : <a className="button button-secondary" href={receiptUrl} rel="noreferrer" target="_blank">Buka WhatsApp · Nota lunas</a>)}
              </footer>
              {pickupNeedsPayment && <p className="laundry-pickup-payment-note">
                Pembayaran harus lunas sebelum cucian diserahkan. Catat pembayaran terlebih dahulu.
              </p>}
              <small className="laundry-manual-wa-note">Pesan WhatsApp disiapkan beserta nota digital. Staf tetap perlu melampirkan nota bila diminta, lalu menekan Kirim.</small>
              {printingOrderId === order.id && <article
                aria-hidden="true"
                className="laundry-intake-ticket"
                data-printing="true"
                data-receipt-mode={receiptSettings.mode || 'digital'}
                style={{
                  '--receipt-accent': receiptAccent.color,
                  '--receipt-accent-background': receiptAccent.background,
                }}
              >
                <header>
                  <div className="laundry-intake-ticket-brand">
                    {receiptSettings.logoUrl && <img alt="" src={receiptSettings.logoUrl} />}
                    <div>
                      <strong>{workspaceName}</strong>
                      {receiptSettings.storeAddress && <small>{receiptSettings.storeAddress}</small>}
                      {receiptSettings.storePhone && <small>{receiptSettings.storePhone}</small>}
                    </div>
                  </div>
                  <div className="laundry-intake-ticket-heading">
                    <span>{isPickedUp ? 'BUKTI PENGAMBILAN CUCIAN' : 'TANDA TERIMA CUCIAN'}</span>
                    <h1>{order.orderNumber}</h1>
                  </div>
                </header>
                <dl>
                  <div><dt>Nama pelanggan</dt><dd>{order.customerName}</dd></div>
                  <div><dt>Nomor telepon</dt><dd>{order.customerPhone || '—'}</dd></div>
                  <div><dt>Tanggal masuk</dt><dd>{formatDateTime(order.createdAt)}</dd></div>
                  <div><dt>Estimasi selesai</dt><dd>{dueAt}</dd></div>
                  <div><dt>Status cucian</dt><dd>{statusLabel}</dd></div>
                </dl>
                <h2>Rincian cucian</h2>
                <div className="laundry-intake-ticket-items">
                  {(order.details?.clothingItems || []).map((item, index) => (
                    <div key={`${item.name}-${index}`}>
                      <span>{item.name}</span><strong>{formatQuantity(item.quantity)} pcs</strong>
                    </div>
                  ))}
                  {Number(order.details?.weight) > 0 && (
                    <div><span>Berat timbangan</span><strong>{formatQuantity(order.details.weight)} kg</strong></div>
                  )}
                  {(order.items || []).map((item, index) => (
                    <div key={`${item.productId || item.name}-${index}`}>
                      <span>{item.name}<small>{formatQuantity(item.quantity)} {item.unit}</small></span>
                      <strong>{currency.format(item.total)}</strong>
                    </div>
                  ))}
                </div>
                <div className="laundry-intake-ticket-total">
                  <span>Total transaksi</span><strong>{currency.format(order.total)}</strong>
                </div>
                {receiptSettings.footerNote && <p className="laundry-intake-ticket-footer">{receiptSettings.footerNote}</p>}
                <p className="laundry-intake-ticket-instruction">
                  {isPickedUp
                    ? 'Terima kasih. Simpan nota ini sebagai bukti pengambilan cucian.'
                    : 'Tempelkan nota ini pada cucian agar tidak tertukar.'}
                </p>
              </article>}
            </article>
          );
        })}
        {!orders.length && (
          <section className="laundry-orders-empty">
            <span>✦</span>
            <h2>Belum ada cucian masuk</h2>
            <p>Pesanan dari kasir akan muncul di sini untuk diproses dan dipantau sampai selesai.</p>
          </section>
        )}
      </div>
    </section>
  );
}
