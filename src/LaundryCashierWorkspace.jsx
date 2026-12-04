import { useState } from 'react';

const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

function formatQuantity(value) {
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 3 });
}

export default function LaundryCashierWorkspace({
  draft,
  unpaidOrders,
  notice,
  busyOrderId,
  saving,
  paymentAmount,
  paymentMethod,
  onPaymentAmountChange,
  onPaymentMethodChange,
  onSubmitDraft,
  onRecordPayment,
  onStartNew,
}) {
  const [paymentDrafts, setPaymentDrafts] = useState({});
  const [paymentMethods, setPaymentMethods] = useState({});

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
          <span className="laundry-orders-kicker">KASIR LAUNDRY</span>
          <h1>Kasir</h1>
          <p>Terima pembayaran langsung. Setelah pembayaran dicatat, cucian masuk antrean proses.</p>
        </div>
        <button className="button button-secondary" onClick={onStartNew} type="button">Input transaksi baru</button>
      </header>

      {notice && <div className="notice" role="status">{notice}</div>}

      {draft && (
        <article className="laundry-order-card">
          <div className="laundry-order-card-heading">
            <div>
              <span className="laundry-order-number">TRANSAKSI BARU</span>
              <h2>{draft.customerName}</h2>
              <p>{draft.customerPhone} · Estimasi selesai {draft.dueAt}</p>
            </div>
            <strong>{currency.format(draft.total)}</strong>
          </div>

          <div className="laundry-order-items">
            {(draft.clothingItems || []).map((item) => (
              <div className="laundry-order-item" key={`${item.name}-${item.quantity}`}>
                <span><strong>{item.name}</strong></span>
                <strong>{formatQuantity(item.quantity)} pcs</strong>
              </div>
            ))}
            <div className="laundry-order-item">
              <span><strong>Berat timbangan</strong></span>
              <strong>{formatQuantity(draft.weight)} kg</strong>
            </div>
            {draft.items.map((item, index) => (
              <div className="laundry-order-item" key={`${item.id}-${index}`}>
                <span><strong>{item.name}</strong><small>{formatQuantity(item.quantity)} {item.unit}</small></span>
                <strong>{currency.format(item.price * item.quantity)}</strong>
              </div>
            ))}
          </div>

          <form className="laundry-payment-form" onSubmit={onSubmitDraft}>
            <label className="field">
              <span>{paymentMethod === 'Tunai' ? 'Uang diterima' : 'Jumlah dibayar'}</span>
              <input
                aria-label="Jumlah dibayar langsung"
                max={paymentMethod === 'Tunai' ? undefined : draft.total}
                min="1"
                onChange={(event) => onPaymentAmountChange(event.target.value)}
                required
                type="number"
                value={paymentAmount}
              />
            </label>
            <label className="field">
              <span>Metode pembayaran</span>
              <select
                aria-label="Metode pembayaran langsung"
                onChange={(event) => onPaymentMethodChange(event.target.value)}
                value={paymentMethod}
              >
                {['Tunai', 'Transfer', 'QRIS', 'Kartu'].map((method) => <option key={method}>{method}</option>)}
              </select>
            </label>
            {paymentMethod === 'Tunai' && Number(paymentAmount) > draft.total && (
              <p className="laundry-cash-change-preview">
                Dibayar {currency.format(Number(paymentAmount))} · Kembalian {currency.format(Number(paymentAmount) - draft.total)}
              </p>
            )}
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? 'Menyimpan pembayaran…' : 'Bayar & masuk antrean proses'} <span>→</span>
            </button>
          </form>
        </article>
      )}

      {unpaidOrders.map((order) => {
        const totalPaid = (order.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        const remaining = Math.max(0, Number(order.total) - totalPaid);
        const method = paymentMethods[order.id] || 'Tunai';
        const tenderedAmount = Number(paymentDrafts[order.id] || 0);
        const cashChange = method === 'Tunai' ? Math.max(0, tenderedAmount - remaining) : 0;
        return (
          <article className="laundry-order-card" key={order.id}>
            <div className="laundry-order-card-heading">
              <div>
                <span className="laundry-order-number">{order.orderNumber}</span>
                <h2>{order.customerName}</h2>
                <p>{order.customerPhone || 'Nomor WhatsApp belum dicatat'}</p>
              </div>
              <strong>Sisa {currency.format(remaining)}</strong>
            </div>
            <form className="laundry-payment-form" onSubmit={(event) => submitPayment(event, order, remaining)}>
              <label className="field">
                <span>{method === 'Tunai' ? 'Uang diterima' : 'Jumlah dibayar'}</span>
                <input
                  aria-label={`Jumlah pembayaran kasir ${order.orderNumber}`}
                  max={method === 'Tunai' ? undefined : remaining}
                  min="1"
                  onChange={(event) => setPaymentDrafts((current) => ({ ...current, [order.id]: event.target.value }))}
                  placeholder={String(remaining)}
                  required
                  type="number"
                  value={paymentDrafts[order.id] || ''}
                />
              </label>
              <label className="field">
                <span>Metode pembayaran</span>
                <select
                  aria-label={`Metode pembayaran kasir ${order.orderNumber}`}
                  onChange={(event) => setPaymentMethods((current) => ({ ...current, [order.id]: event.target.value }))}
                  value={method}
                >
                  {['Tunai', 'Transfer', 'QRIS', 'Kartu'].map((method) => <option key={method}>{method}</option>)}
                </select>
              </label>
              {cashChange > 0 && <p className="laundry-cash-change-preview">
                Dibayar {currency.format(tenderedAmount)} · Kembalian {currency.format(cashChange)}
              </p>}
              <button className="button button-primary" disabled={busyOrderId === order.id} type="submit">
                {busyOrderId === order.id ? 'Menyimpan…' : 'Simpan pembayaran'}
              </button>
            </form>
          </article>
        );
      })}

      {!draft && !unpaidOrders.length && (
        <section className="laundry-orders-empty">
          <span>✦</span>
          <h2>Belum ada pembayaran langsung</h2>
          <p>Input detail cucian melalui Transaksi Baru, lalu lanjutkan ke kasir untuk menerima pembayaran.</p>
          <button className="button button-primary" onClick={onStartNew} type="button">Input transaksi baru <span>→</span></button>
        </section>
      )}
    </section>
  );
}
