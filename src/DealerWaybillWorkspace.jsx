import { useEffect, useMemo, useState } from 'react';
import { getWaybillWhatsAppUrl, WaybillPrintDocument } from './DealerDocuments.jsx';

const dateToday = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

function waybillDraft(spk) {
  const saved = spk.waybillDetails || {};
  const vehicleName = [spk.brand, spk.model, spk.specification].filter(Boolean).join(' ');
  return {
    recipientName: saved.recipientName ?? spk.customer ?? '',
    recipientPhone: saved.recipientPhone ?? spk.customerPhone ?? '',
    recipientAddress: saved.recipientAddress ?? spk.customerAddress ?? '',
    deliveryDate: saved.deliveryDate ?? dateToday(),
    vehicleName: saved.vehicleName ?? (vehicleName || spk.motor || ''),
    modelYear: String(saved.modelYear ?? spk.year ?? ''),
    color: saved.color ?? spk.color ?? '',
    frameNumber: saved.frameNumber ?? spk.frameNumber ?? '',
    engineNumber: saved.engineNumber ?? spk.engineNumber ?? '',
    notes: saved.notes ?? '',
  };
}

export default function DealerWaybillWorkspace({
  businessProfile,
  canManage,
  initialSpkId,
  isAuthenticated,
  onPrint,
  onSave,
  printingWaybill,
  spks,
  workspaceName,
}) {
  const eligibleSpks = useMemo(() => spks.filter((spk) => (
    spk.status === 'DISETUJUI' && spk.unitId
  )), [spks]);
  const [selectedSpkId, setSelectedSpkId] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const selectedSpk = eligibleSpks.find((spk) => spk.id === selectedSpkId)
    || eligibleSpks.find((spk) => spk.id === initialSpkId)
    || eligibleSpks[0];
  const approved = selectedSpk?.waybillStatus === 'APPROVED';
  const pendingApproval = selectedSpk?.waybillStatus === 'PENDING_APPROVAL';
  const deliveryReady = selectedSpk?.deliveryStatus === 'ready';
  const deliveryInProgress = selectedSpk?.deliveryStatus === 'in_delivery';
  const deliveryComplete = selectedSpk?.deliveryStatus === 'delivered';
  const approvedStatusLabel = deliveryInProgress
    ? 'Dalam pengiriman'
    : deliveryComplete ? 'Sudah diserahkan'
      : deliveryReady ? 'PDI selesai · Siap driver'
        : 'Disetujui ADH · Menunggu PDI';
  const shareUrl = selectedSpk?.waybillStatus === 'APPROVED'
    ? getWaybillWhatsAppUrl(selectedSpk, workspaceName)
    : '';

  useEffect(() => {
    if (!selectedSpk) {
      setSelectedSpkId('');
      setDraft(null);
      return;
    }
    setSelectedSpkId(selectedSpk.id);
    setDraft(waybillDraft(selectedSpk));
    setError('');
    setMessage('');
  }, [selectedSpk]);

  const updateDraft = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError('');
    setMessage('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!selectedSpk || !draft) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await onSave(selectedSpk, draft);
      setMessage(pendingApproval
        ? 'Koreksi surat jalan berhasil disimpan untuk ditinjau ADH.'
        : 'Surat jalan berhasil dikirim dan menunggu persetujuan ADH.');
    } catch (saveError) {
      setError(saveError.message || 'Surat jalan tidak dapat disimpan.');
    } finally {
      setSaving(false);
    }
  };

  return <section className="content dealer-waybill-workspace">
    <div className="page-heading">
      <div>
        <div className="eyebrow">MANAJEMEN DEALER <span>/</span> DOKUMEN</div>
        <h1>Surat Jalan</h1>
        <p>Periksa data SPK, ajukan Surat Jalan ke ADH, lalu pastikan PDI selesai sebelum unit tersedia bagi driver.</p>
      </div>
    </div>
    {error && <div className="notice error-notice" role="alert">{error}</div>}
    {message && <div className="notice" role="status">{message}</div>}
    {eligibleSpks.length > 0
      ? <>
        <section className="table-card waybill-selector-card">
          <label className="field">
            <span>Pilih SPK yang disetujui</span>
            <select
              aria-label="Pilih SPK surat jalan"
              onChange={(event) => setSelectedSpkId(event.target.value)}
              value={selectedSpk?.id || ''}
            >
              {eligibleSpks.map((spk) => <option key={spk.id} value={spk.id}>
                {spk.spkNumber || spk.id} · {spk.customer || 'Pelanggan'} · {
                  spk.waybillStatus === 'APPROVED'
                    ? approvedStatusLabel
                    : spk.waybillStatus === 'PENDING_APPROVAL'
                      ? 'Menunggu ADH'
                      : spk.waybillStatus === 'REJECTED' ? 'Perlu koreksi' : 'Belum dibuat'
                }
              </option>)}
            </select>
          </label>
        </section>
        {selectedSpk && draft && <div className="waybill-editor-layout">
          <form className="table-card waybill-editor-card" onSubmit={submit}>
            <div className="table-heading">
              <div>
                <h2>{approved ? 'Rincian surat jalan' : 'Periksa dan lengkapi data'}</h2>
                <p>SPK {selectedSpk.spkNumber || selectedSpk.id} · {selectedSpk.customer || 'Pelanggan'}</p>
              </div>
              <span className={`status-badge ${approved ? 'status-approved' : pendingApproval ? 'status-pending' : ''}`}>
                <span />{approved
                  ? approvedStatusLabel
                  : pendingApproval ? 'Menunggu ADH' : selectedSpk.waybillStatus === 'REJECTED' ? 'Perlu koreksi' : 'Belum diajukan'}
              </span>
            </div>
            {selectedSpk.waybillStatus === 'REJECTED' && <p className="waybill-rejection-note">
              Catatan ADH: {selectedSpk.waybillRejectionReason || 'Periksa kembali data sebelum diajukan ulang.'}
            </p>}
            <div className="waybill-form-grid">
              <label className="field"><span>Nama penerima</span><input disabled={approved || !canManage} maxLength="160" onChange={(event) => updateDraft('recipientName', event.target.value)} required value={draft.recipientName} /></label>
              <label className="field"><span>Nomor telepon penerima</span><input disabled={approved || !canManage} maxLength="30" onChange={(event) => updateDraft('recipientPhone', event.target.value)} type="tel" value={draft.recipientPhone} /></label>
              <label className="field waybill-form-wide"><span>Alamat tujuan</span><textarea disabled={approved || !canManage} maxLength="500" onChange={(event) => updateDraft('recipientAddress', event.target.value)} required rows="3" value={draft.recipientAddress} /></label>
              <label className="field"><span>Tanggal penyerahan</span><input disabled={approved || !canManage} onChange={(event) => updateDraft('deliveryDate', event.target.value)} required type="date" value={draft.deliveryDate} /></label>
              <label className="field"><span>Kendaraan</span><input disabled={approved || !canManage} maxLength="200" onChange={(event) => updateDraft('vehicleName', event.target.value)} required value={draft.vehicleName} /></label>
              <label className="field"><span>Tahun</span><input disabled={approved || !canManage} inputMode="numeric" maxLength="4" onChange={(event) => updateDraft('modelYear', event.target.value)} value={draft.modelYear} /></label>
              <label className="field"><span>Warna</span><input disabled={approved || !canManage} maxLength="80" onChange={(event) => updateDraft('color', event.target.value)} required value={draft.color} /></label>
              <label className="field"><span>Nomor rangka</span><input disabled={approved || !canManage} maxLength="100" onChange={(event) => updateDraft('frameNumber', event.target.value)} required value={draft.frameNumber} /></label>
              <label className="field"><span>Nomor mesin</span><input disabled={approved || !canManage} maxLength="100" onChange={(event) => updateDraft('engineNumber', event.target.value)} required value={draft.engineNumber} /></label>
              <label className="field waybill-form-wide"><span>Catatan penyerahan (opsional)</span><textarea disabled={approved || !canManage} maxLength="500" onChange={(event) => updateDraft('notes', event.target.value)} rows="2" value={draft.notes} /></label>
            </div>
            {!approved && <div className="waybill-editor-actions">
              <p>{pendingApproval
                ? 'Koreksi akan menggantikan rincian yang dilihat ADH pada pemeriksaan.'
                : 'Surat jalan akan menunggu persetujuan ADH sebelum dapat digunakan untuk pengiriman.'}</p>
              <button className="button button-primary" disabled={saving || !canManage} type="submit">
                {saving ? 'Menyimpan…' : pendingApproval ? 'Simpan koreksi' : 'Ajukan surat jalan'}
              </button>
            </div>}
            {approved && <div className="waybill-editor-actions">
              <p>{deliveryReady
                ? 'Surat jalan disetujui dan PDI selesai; unit siap masuk antrean driver. Perubahan data dikunci.'
                : deliveryInProgress || deliveryComplete
                  ? 'Surat jalan disetujui dan unit sudah dalam proses pengiriman. Perubahan data dikunci.'
                  : 'Surat jalan disetujui. PDI wajib selesai sebelum unit masuk antrean driver. Perubahan data dikunci.'}</p>
              <div className="waybill-approved-actions">
                <button className="button button-primary" onClick={() => onPrint(selectedSpk)} type="button">Cetak surat jalan</button>
                {shareUrl && <a className="button button-quiet" href={shareUrl} rel="noreferrer" target="_blank">Bagikan via WhatsApp</a>}
              </div>
            </div>}
          </form>
          {selectedSpk.waybillNumber && <WaybillPrintDocument
            businessProfile={businessProfile}
            delivery={selectedSpk}
            printing={printingWaybill === selectedSpk.id}
            workspaceName={workspaceName}
          />}
        </div>}
      </>
      : <section className="table-card"><p className="empty-state">Belum ada SPK disetujui yang memiliki unit kendaraan untuk dibuatkan surat jalan.</p></section>}
    {!isAuthenticated && <p className="waybill-preview-note">Mode pratinjau; perubahan tidak tersimpan ke server.</p>}
  </section>;
}
