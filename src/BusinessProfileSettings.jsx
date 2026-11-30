export function BusinessProfileSettings({
  profile,
  loading,
  saving,
  uploading,
  canEdit,
  error,
  notice,
  onProfileChange,
  onLogoUpload,
  onQrisUpload,
  onSpkBannerUpload,
  onSave,
}) {
  const update = (event) => {
    onProfileChange({ ...profile, [event.target.name]: event.target.value });
  };

  return (
    <section className="content theme-settings-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PENGATURAN <span>/</span> PROFIL USAHA</div>
          <h1>Profil Usaha</h1>
          <p>Lengkapi identitas dan informasi kontak usaha {profile.name || 'Anda'}.</p>
        </div>
      </div>
      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="notice error-notice" role="alert">{error}</div>}
      {!canEdit && <div className="notice">Hanya Owner dan Super Admin yang dapat mengubah profil usaha.</div>}
      {loading
        ? <p role="status">Memuat profil usaha…</p>
        : <form className="spk-form" onSubmit={onSave}>
          <section className="theme-settings-card">
            <div className="table-heading">
              <div><h2>Identitas usaha</h2><p>Perubahan nama tidak mengubah alamat subdomain usaha.</p></div>
            </div>
            <div className="form-grid two-columns">
              <label className="field">
                <span>Nama usaha <i>*</i></span>
                <input
                  autoComplete="organization"
                  disabled={!canEdit || saving}
                  maxLength="160"
                  name="name"
                  onChange={update}
                  required
                  value={profile.name}
                />
              </label>
              <label className="field">
                <span>Alamat usaha <i>*</i></span>
                <input
                  autoComplete="street-address"
                  disabled={!canEdit || saving}
                  maxLength="500"
                  name="address"
                  onChange={update}
                  required
                  value={profile.address}
                />
              </label>
              <label className="field">
                <span>Nomor HP usaha <i>*</i></span>
                <input
                  autoComplete="tel"
                  disabled={!canEdit || saving}
                  maxLength="30"
                  name="phone"
                  onChange={update}
                  required
                  type="tel"
                  value={profile.phone}
                />
              </label>
            </div>
          </section>
          <section className="theme-settings-card theme-assets-card">
            <div className="table-heading">
              <div><h2>QRIS usaha</h2><p>QRIS akan ditampilkan di kasir saat metode pembayaran QRIS dipilih. Gunakan PNG, JPG, atau WebP maksimal 2 MB.</p></div>
            </div>
            <div className="theme-assets-grid qris-assets-grid">
              <label className="theme-upload">
                <span className="theme-asset-preview qris-asset-preview">
                  {profile.qrisUrl ? <img alt="Pratinjau QRIS usaha" src={profile.qrisUrl} /> : 'QR'}
                </span>
                <span><strong>Unggah QRIS</strong><small>Pastikan kode QR terbaca dengan jelas.</small></span>
                <input
                  accept="image/png,image/jpeg,image/webp"
                  aria-label="QRIS usaha"
                  disabled={!canEdit || uploading || saving}
                  onChange={onQrisUpload}
                  type="file"
                />
              </label>
            </div>
          </section>
          <section className="theme-settings-card theme-assets-card">
            <div className="table-heading">
              <div><h2>Banner SPK</h2><p>Banner ini tampil di bagian atas dokumen SPK saat dicetak. Gunakan gambar horizontal PNG, JPG, atau WebP maksimal 2 MB.</p></div>
            </div>
            <div className="spk-banner-settings">
              <div className="spk-banner-settings-preview">
                {profile.spkBannerUrl
                  ? <img alt="Pratinjau banner SPK" src={profile.spkBannerUrl} />
                  : <div className="spk-banner-generated">
                    {profile.logoUrl && <img alt="" src={profile.logoUrl} />}
                    <span><strong>{profile.name || 'Nama Usaha'}</strong>
                      {profile.address && <small>{profile.address}</small>}
                      {profile.phone && <small>{profile.phone}</small>}
                    </span>
                  </div>}
              </div>
              <div className="spk-banner-settings-actions">
                <label className="button button-quiet spk-banner-upload">
                  {profile.spkBannerUrl ? 'Ganti banner' : 'Unggah banner'}
                  <input
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Banner SPK"
                    disabled={!canEdit || uploading || saving}
                    onChange={onSpkBannerUpload}
                    type="file"
                  />
                </label>
                {profile.spkBannerUrl && <button
                  className="button button-quiet"
                  disabled={!canEdit || saving || uploading}
                  onClick={() => onProfileChange({ ...profile, spkBannerUrl: '' })}
                  type="button"
                >Gunakan banner otomatis</button>}
              </div>
            </div>
          </section>
          <section className="theme-settings-card theme-assets-card">
            <div className="table-heading">
              <div><h2>Logo usaha</h2><p>Gunakan PNG, JPG, WebP, atau ICO maksimal 2 MB.</p></div>
            </div>
            <div className="theme-assets-grid">
              <label className="theme-upload">
                <span className="theme-asset-preview">
                  {profile.logoUrl ? <img alt="Pratinjau logo usaha" src={profile.logoUrl} /> : 'KU'}
                </span>
                <span><strong>Unggah logo</strong><small>Logo akan ditampilkan di navigasi workspace.</small></span>
                <input
                  accept="image/png,image/jpeg,image/webp,image/x-icon"
                  aria-label="Logo usaha"
                  disabled={!canEdit || uploading || saving}
                  onChange={onLogoUpload}
                  type="file"
                />
              </label>
            </div>
          </section>
          <div className="theme-save-row">
            <span>Nama, alamat, nomor HP, logo, QRIS, dan banner SPK disimpan untuk usaha ini.</span>
            <button className="button button-primary" disabled={!canEdit || saving || uploading} type="submit">
              {saving ? 'Menyimpan…' : 'Simpan profil'} <span>→</span>
            </button>
          </div>
        </form>}
    </section>
  );
}
