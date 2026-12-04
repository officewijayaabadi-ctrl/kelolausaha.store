import { useEffect, useState } from 'react';
import { getDefaultReceiptSettings } from './themes.js';
import { createPosReceiptPng, downloadPosReceipt } from './pos-receipt.js';
import './PublicLaundryReceipt.css';

function paymentLabel(status) {
  if (status === 'paid') return 'LUNAS';
  if (status === 'partial') return 'BELUM LUNAS (SEBAGIAN)';
  return 'BELUM LUNAS';
}

export default function PublicLaundryReceipt({ token }) {
  const [receipt, setReceipt] = useState(null);
  const [receiptImage, setReceiptImage] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let imageUrl = '';
    const loadReceipt = async () => {
      try {
        const response = await fetch(`/api/public/receipts/${encodeURIComponent(token)}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          let message = 'Nota tidak ditemukan atau tautan sudah kedaluwarsa.';
          try {
            const body = await response.json();
            message = body.message || message;
          } catch {
            // Keep the public, non-sensitive fallback message.
          }
          throw new Error(message);
        }
        const { receipt: result } = await response.json();
        if (!result || !Array.isArray(result.items)) throw new Error('Data nota tidak lengkap.');
        const transaction = {
          receiptType: 'laundry',
          receiptNumber: result.receiptNumber,
          customer: result.customer,
          customerPhone: result.customerPhone,
          serviceName: result.serviceName || result.items.map(({ name }) => name).join(', '),
          createdAt: result.createdAt,
          dueAt: result.dueAt,
          cashierName: result.cashierName,
          items: result.items.map((item) => ({
            name: item.name,
            unit: item.unit,
            quantity: Number(item.quantity),
            price: Number(item.price),
          })),
          total: Number(result.total),
          paymentStatus: paymentLabel(result.paymentStatus),
          paymentMethod: result.paymentMethod,
        };
        const settings = {
          ...getDefaultReceiptSettings('laundry'),
          ...result.receiptSettings,
        };
        const image = await createPosReceiptPng(transaction, result.businessName, settings);
        if (controller.signal.aborted) return;
        imageUrl = URL.createObjectURL(image);
        setReceipt({ ...result, transaction });
        setReceiptImage({ blob: image, url: imageUrl });
      } catch (loadError) {
        if (!controller.signal.aborted) setError(loadError.message);
      }
    };
    loadReceipt();
    return () => {
      controller.abort();
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [token]);

  const downloadReceipt = () => {
    if (!receipt || !receiptImage || downloading) return;
    setDownloading(true);
    try {
      downloadPosReceipt(receiptImage.blob, receipt.receiptNumber);
    } catch (downloadError) {
      setError(`Nota tidak dapat diunduh: ${downloadError.message}`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="public-receipt-page">
      <section className="public-receipt-card" aria-labelledby="public-receipt-title">
        <p className="public-receipt-brand">KelolaUsaha</p>
        <h1 id="public-receipt-title">Nota digital</h1>
        {error ? (
          <div className="public-receipt-error" role="alert">{error}</div>
        ) : !receiptImage ? (
          <p role="status">Memuat nota…</p>
        ) : (
          <>
            <p className="public-receipt-business">{receipt.businessName}</p>
            <img className="public-receipt-image" src={receiptImage.url} alt={`Nota ${receipt.receiptNumber}`} />
            <button
              className="public-receipt-download"
              disabled={downloading}
              onClick={downloadReceipt}
              type="button"
            >
              {downloading ? 'Menyiapkan unduhan…' : 'Download nota PNG'}
            </button>
            <p className="public-receipt-expiry">
              Tautan berlaku sampai {new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' })
                .format(new Date(Number(receipt.expiresAt) * 1000))}.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
