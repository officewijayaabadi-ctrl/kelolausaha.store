import { useCallback, useEffect, useMemo, useState } from 'react';

const connectionLabels = {
  creating: 'Menyiapkan koneksi',
  qr_pending: 'Menunggu scan QR',
  connecting: 'Menghubungkan',
  connected: 'Terhubung',
  disconnected: 'Terputus',
  error: 'Perlu dicoba ulang',
};
const QR_REFRESH_INTERVAL_MS = 20_000;

async function requestJson(url, options) {
  const response = await fetch(url, options);
  if (response.status === 204) return null;
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.message || 'Permintaan WhatsApp gagal.');
  return payload;
}

export default function WhatsAppSettings({ branches, initialBranchId }) {
  const [branchId, setBranchId] = useState(initialBranchId || '');
  const [instances, setInstances] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [qrInstance, setQrInstance] = useState(null);
  const [qrImage, setQrImage] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const branchOptions = useMemo(() => branches || [], [branches]);

  useEffect(() => {
    if (branchOptions.some((branch) => branch.id === branchId)) return;
    setBranchId(initialBranchId && branchOptions.some((branch) => branch.id === initialBranchId)
      ? initialBranchId
      : branchOptions[0]?.id || '');
  }, [branchId, branchOptions, initialBranchId]);

  const loadInstances = useCallback(async () => {
    if (!branchId) {
      setInstances([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await requestJson(`/api/whatsapp/instances?branchId=${encodeURIComponent(branchId)}`);
      if (!Array.isArray(result.instances)) throw new Error('Daftar koneksi WhatsApp tidak valid.');
      setInstances(result.instances);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    loadInstances();
  }, [loadInstances]);

  const refreshStatus = useCallback(async (instance) => {
    const result = await requestJson(
      `/api/whatsapp/instances/${encodeURIComponent(instance.id)}/status?branchId=${encodeURIComponent(branchId)}`,
      { cache: 'no-store' },
    );
    if (!result?.instance) throw new Error('Status koneksi WhatsApp tidak valid.');
    setInstances((current) => current.map((item) => (
      item.id === instance.id ? result.instance : item
    )));
    if (result.instance.status === 'connected' && qrInstance?.id === instance.id) {
      setQrInstance(null);
      setQrImage('');
      setQrLoading(false);
      setNotice('WhatsApp berhasil terhubung.');
    } else if (result.instance.status === 'disconnected' && qrInstance?.id === instance.id) {
      setQrInstance(null);
      setQrImage('');
      setQrLoading(false);
      setNotice('Sesi QR sudah tidak aktif. Tampilkan QR kembali untuk mencoba lagi.');
    }
    return result.instance;
  }, [branchId, qrInstance]);

  useEffect(() => {
    if (!qrInstance || !branchId) return undefined;
    let cancelled = false;
    let timer;
    const pollConnection = async () => {
      try {
        await refreshStatus(qrInstance);
      } catch (statusError) {
        if (!cancelled) setError(statusError.message);
      }
      if (!cancelled) timer = window.setTimeout(pollConnection, 5000);
    };
    timer = window.setTimeout(pollConnection, 5000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [branchId, qrInstance, refreshStatus]);

  const showQr = useCallback(async (instance) => {
    setQrInstance(instance);
    setQrImage('');
    setQrLoading(true);
    setBusy(instance.id);
    setError('');
    setNotice('');
    try {
      const result = await requestJson(
        `/api/whatsapp/instances/${encodeURIComponent(instance.id)}/qr?branchId=${encodeURIComponent(branchId)}`,
        { cache: 'no-store' },
      );
      if (typeof result.qr !== 'string' || !result.qr.startsWith('data:image/')) {
        throw new Error('QR WhatsApp tidak tersedia dari server.');
      }
      setQrInstance(result.instance);
      setQrImage(result.qr);
      setInstances((current) => current.map((item) => (
        item.id === result.instance.id ? result.instance : item
      )));
    } catch (qrError) {
      setError(qrError.message);
      if (qrError.message.includes('sudah terhubung')) await loadInstances();
    } finally {
      setQrLoading(false);
      setBusy('');
    }
  }, [branchId, loadInstances]);

  useEffect(() => {
    if (!qrImage || !qrInstance) return undefined;
    const timer = window.setTimeout(() => showQr(qrInstance), QR_REFRESH_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [qrImage, qrInstance, showQr]);

  const connectNewNumber = async () => {
    setBusy('create');
    setError('');
    setNotice('');
    try {
      const result = await requestJson('/api/whatsapp/instances', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ branchId }),
      });
      if (!result?.instance?.id) throw new Error('Koneksi WhatsApp tidak valid.');
      setInstances((current) => [...current, result.instance]);
      await showQr(result.instance);
    } catch (createError) {
      await loadInstances();
      setError(createError.message);
    } finally {
      setBusy('');
    }
  };

  const removeInstance = async (instance) => {
    if (!window.confirm('Hapus koneksi WhatsApp ini? Sesi di provider akan dihapus.')) return;
    setBusy(instance.id);
    setError('');
    setNotice('');
    try {
      await requestJson(`/api/whatsapp/instances/${encodeURIComponent(instance.id)}`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ branchId }),
      });
      setInstances((current) => current.filter((item) => item.id !== instance.id));
      if (qrInstance?.id === instance.id) {
        setQrInstance(null);
        setQrImage('');
        setQrLoading(false);
      }
      setNotice('Koneksi WhatsApp telah dihapus.');
    } catch (removeError) {
      setError(removeError.message);
    } finally {
      setBusy('');
    }
  };

  const branchName = branchOptions.find((branch) => branch.id === branchId)?.name || 'cabang ini';

  return (
    <section className="content whatsapp-settings-page">
      <header className="whatsapp-settings-hero">
        <div>
          <span className="whatsapp-settings-kicker">PENGATURAN USAHA</span>
          <h1>WhatsApp</h1>
          <p>Hubungkan nomor WhatsApp untuk {branchName} dengan memindai QR dari ponsel.</p>
        </div>
        <span className="whatsapp-provider-pill">Evolution API · QR</span>
      </header>

      {branchOptions.length > 1 && (
        <label className="field whatsapp-branch-select">
          <span>Cabang</span>
          <select aria-label="Pilih cabang WhatsApp" onChange={(event) => {
            setBranchId(event.target.value);
            setQrInstance(null);
            setQrImage('');
            setQrLoading(false);
          }} value={branchId}>
            {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
      )}

      {error && <div className="notice error-notice" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}

      <div className="whatsapp-settings-card">
        <div className="whatsapp-settings-card-heading">
          <div><h2>Nomor terhubung</h2><p>Maksimal dua nomor untuk setiap cabang.</p></div>
          <button
            className="button button-primary"
            disabled={!branchId || loading || busy !== '' || instances.length >= 2}
            onClick={connectNewNumber}
            type="button"
          >
            {busy === 'create' ? 'Menyiapkan…' : '+ Hubungkan nomor'}
          </button>
        </div>

        {loading && <p className="whatsapp-settings-empty">Memuat koneksi…</p>}
        {!loading && instances.length === 0 && (
          <div className="whatsapp-settings-empty">
            <strong>Belum ada nomor WhatsApp</strong>
            <span>Hubungkan nomor pertama untuk menampilkan QR.</span>
          </div>
        )}

        <div className="whatsapp-instance-list">
          {instances.map((instance, index) => (
            <article className="whatsapp-instance-card" key={instance.id}>
              <div className="whatsapp-instance-icon" aria-hidden="true">WA</div>
              <div className="whatsapp-instance-copy">
                <strong>{instance.displayName || instance.phoneNumber || `WhatsApp ${index + 1}`}</strong>
                <span>{instance.phoneNumber || instance.instanceName}</span>
              </div>
              <span className={`whatsapp-instance-status status-${instance.status}`}>
                {connectionLabels[instance.status] || 'Status tidak diketahui'}
              </span>
              <div className="whatsapp-instance-actions">
                {instance.status !== 'connected' && (
                  <button
                    className="button button-secondary"
                    disabled={busy !== ''}
                    onClick={() => showQr(instance)}
                    type="button"
                  >
                    {busy === instance.id ? 'Memuat…' : 'Tampilkan QR'}
                  </button>
                )}
                <button
                  className="button button-quiet"
                  disabled={busy !== ''}
                  onClick={() => removeInstance(instance)}
                  type="button"
                >
                  Hapus
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      <aside className="whatsapp-unofficial-note">
        <strong>Catatan koneksi</strong>
        <p>QR WhatsApp Web melalui Evolution API adalah integrasi tidak resmi. Sesi bisa terputus dan penggunaan otomatis berisiko dibatasi oleh WhatsApp. QR hanya ditampilkan sementara dan tidak disimpan di database.</p>
      </aside>

      {qrInstance && (
        <div className="whatsapp-qr-backdrop" role="presentation" onClick={(event) => {
          if (event.target === event.currentTarget) {
            setQrInstance(null);
            setQrImage('');
            setQrLoading(false);
          }
        }}>
          <section aria-labelledby="whatsapp-qr-title" aria-modal="true" className="whatsapp-qr-dialog" role="dialog">
            <button
              aria-label="Tutup QR"
              className="whatsapp-qr-close"
              onClick={() => { setQrInstance(null); setQrImage(''); setQrLoading(false); }}
              type="button"
            >×</button>
            <span className="whatsapp-settings-kicker">SCAN DARI PONSEL</span>
            <h2 id="whatsapp-qr-title">Hubungkan WhatsApp</h2>
            <p>Buka WhatsApp di ponsel, pilih Perangkat tertaut, lalu pindai QR ini.</p>
            {qrImage
              ? <img alt="QR untuk menghubungkan WhatsApp" src={qrImage} />
              : <span className="whatsapp-qr-waiting" role="status">
                {qrLoading ? 'Memuat QR sementara…' : 'QR belum tersedia. Muat ulang untuk mencoba lagi.'}
              </span>}
            {qrImage && <span className="whatsapp-qr-waiting">Menunggu pemindaian… QR diperbarui otomatis.</span>}
            <button
              className="button button-quiet"
              disabled={busy !== ''}
              onClick={() => showQr(qrInstance)}
              type="button"
            >Muat ulang QR</button>
          </section>
        </div>
      )}
    </section>
  );
}
