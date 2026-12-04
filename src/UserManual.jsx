import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const guides = {
  Dashboard: {
    description: 'Ringkasan aktivitas dan kondisi usaha yang dapat Anda akses.',
    steps: ['Tinjau angka dan notifikasi pada kartu ringkasan.', 'Pilih menu di sidebar untuk membuka detail aktivitas.', 'Gunakan lonceng notifikasi untuk melihat pekerjaan yang perlu ditindaklanjuti.'],
    tip: 'Informasi yang tampil mengikuti peran, hak akses, modul aktif, dan cabang akun Anda.',
  },
  'Profil Usaha': {
    description: 'Perbarui identitas dan informasi kontak workspace.',
    steps: ['Periksa nama, alamat, dan nomor kontak usaha.', 'Ubah informasi yang diperlukan dan unggah logo bila tersedia.', 'Simpan perubahan, lalu tinjau logo dan profil di dashboard.'],
    tip: 'Pastikan logo yang diunggah jelas dan sesuai identitas usaha.',
  },
  'Struktur Workspace': {
    description: 'Kelola pengaturan modul yang membentuk workspace usaha.',
    steps: ['Tinjau modul yang aktif pada workspace.', 'Aktifkan atau nonaktifkan modul sesuai kebutuhan dan hak akses.', 'Pastikan perubahan tidak memutus alur kerja yang sedang digunakan.'],
    tip: 'Modul dealer yang diperlukan untuk stok, PDI, dan pengiriman dapat diwajibkan oleh sistem.',
  },
  Cabang: {
    description: 'Lihat dan kelola lokasi usaha serta penempatan anggota tim.',
    steps: ['Tinjau daftar cabang dan statusnya.', 'Tambahkan atau ubah cabang jika fitur tersedia bagi peran Anda.', 'Tetapkan cabang pada anggota tim dari pengelolaan karyawan.'],
    tip: 'Kuota cabang tambahan dapat dibeli dari halaman Cabang apabila kuota paket habis.',
  },
  Absensi: {
    description: 'Catat kehadiran dan tinjau aktivitas absensi tim.',
    steps: ['Pilih tindakan absensi yang tersedia pada halaman.', 'Pastikan cabang dan waktu yang tercatat sudah benar.', 'Pengelola absensi dapat meninjau catatan atau pengajuan sesuai hak akses.'],
    tip: 'Riwayat dan fitur yang tersedia bergantung pada peran serta cabang akun.',
  },
  Kasir: {
    description: 'Catat transaksi penjualan melalui POS.',
    steps: ['Pilih pelanggan bila diperlukan.', 'Tambahkan barang atau layanan dan periksa jumlah serta harganya.', 'Pilih metode pembayaran, lalu simpan transaksi.'],
    tip: 'Periksa ringkasan transaksi sebelum menyelesaikan pembayaran.',
  },
  Pembukuan: {
    description: 'Pantau dan kelola catatan keuangan workspace.',
    steps: ['Pilih periode yang ingin ditinjau.', 'Periksa pemasukan, pengeluaran, dan ringkasan yang ditampilkan.', 'Gunakan fitur tambah atau ubah transaksi hanya jika hak akses Anda mengizinkan.'],
    tip: 'Pastikan catatan keuangan sesuai bukti transaksi.',
  },
  Aktivasi: {
    description: 'Pantau status langganan dan masa aktif workspace.',
    steps: ['Periksa paket, status, dan tanggal masa aktif.', 'Pilih paket atau periode yang sesuai bila ingin memperpanjang.', 'Selesaikan pembayaran melalui metode yang ditampilkan dan tunggu konfirmasi.'],
    tip: 'Aktivasi pembayaran Midtrans mengikuti paket yang dibayar dan aktif setelah konfirmasi.',
  },
  'Pengelolaan Akses': {
    description: 'Atur peran dan hak akses individual pengguna workspace.',
    steps: ['Temukan pengguna pada tabel Pengguna & hak akses.', 'Pilih Atur akses pada pengguna yang dapat Anda kelola.', 'Sesuaikan peran, status akun, dan hak akses; simpan perubahan.'],
    tip: 'Akun Owner dan akun Anda sendiri dilindungi dan tidak dapat diubah dari halaman ini.',
  },
  'Daftar Harga': {
    description: 'Kelola daftar harga produk atau layanan untuk transaksi.',
    steps: ['Cari atau pilih item yang ingin diperiksa.', 'Tambahkan item baru atau ubah informasi harga jika diizinkan.', 'Simpan perubahan dan pastikan item tampil dengan harga yang benar.'],
    tip: 'Harga pada daftar ini dapat digunakan oleh POS.',
  },
  Transaksi: {
    description: 'Tinjau transaksi yang tercatat pada workspace.',
    steps: ['Pilih filter atau periode yang tersedia.', 'Buka transaksi untuk memeriksa rincian dan status.', 'Hubungi pengelola jika ada transaksi yang perlu koreksi.'],
    tip: 'Akses rincian transaksi mengikuti hak akses akun.',
  },
  'Nota Digital': {
    description: 'Lihat nota digital dan bagikan bukti transaksi kepada pelanggan.',
    steps: ['Cari nota berdasarkan daftar transaksi yang tersedia.', 'Buka nota untuk memastikan data dan jumlahnya benar.', 'Gunakan tombol kirim atau bagikan jika tersedia.'],
    tip: 'Pengaturan tampilan nota dikelola terpisah melalui menu Pengaturan Nota.',
  },
  'Menu Digital': {
    description: 'Buat dan bagikan QR Code yang membuka menu digital untuk pelanggan.',
    steps: ['Pilih QR menu umum atau QR untuk setiap meja.', 'Buat QR Code, lalu unduh atau buka tautannya untuk memastikan hasilnya.', 'Bagikan QR kepada pelanggan.'],
    tip: 'Daftar produk dan harga dikelola melalui menu Daftar Harga.',
  },
  'Input Pesanan': {
    description: 'Catat pesanan pelanggan secara langsung dan kirim ke antrean kasir.',
    steps: ['Pilih menu dan atur jumlahnya.', 'Isi nama pemesan, nomor kontak, nomor meja, dan catatan jika diperlukan.', 'Kirim pesanan, lalu pantau prosesnya melalui menu Pesanan.'],
    tip: 'Gunakan menu Input Pesanan untuk pesanan yang dicatat oleh staf; QR pelanggan dikelola terpisah di Menu Digital.',
  },
  Pesanan: {
    description: 'Pantau dan proses pesanan yang masuk.',
    steps: ['Periksa daftar pesanan dan statusnya.', 'Buka pesanan untuk memeriksa item dan catatan pelanggan.', 'Perbarui status setelah pesanan diproses sesuai alur usaha.'],
    tip: 'Perubahan status sebaiknya dilakukan setelah proses terkait benar-benar selesai.',
  },
  Stok: {
    description: 'Pantau stok unit dealer, penerimaan unit, dan pergerakan persediaan.',
    steps: ['Pilih cabang atau filter stok yang tersedia.', 'Periksa status unit sebelum mencatat transaksi atau perpindahan.', 'Catat penerimaan dan identitas unit sesuai dokumen sumber.'],
    tip: 'Unit yang sudah dipesan atau memiliki proses aktif tidak selalu tersedia untuk transaksi baru.',
  },
  'Semua Unit': {
    description: 'Tinjau daftar seluruh unit dealer yang dapat diakses akun Anda.',
    steps: ['Gunakan filter untuk menemukan unit.', 'Periksa cabang, identitas, harga, dan status unit.', 'Buka detail unit sebelum melakukan tindakan lanjutan.'],
    tip: 'Data yang terlihat dibatasi oleh hak akses dan cakupan cabang.',
  },
  'Unit Dealer': {
    description: 'Kelola unit dealer dan status persediaannya.',
    steps: ['Tinjau unit berdasarkan status dan cabang.', 'Buka detail untuk memeriksa nomor rangka dan mesin.', 'Lakukan perubahan hanya melalui tindakan yang tersedia bagi peran Anda.'],
    tip: 'Jaga agar identitas unit sama dengan dokumen kendaraan.',
  },
  'Unit & Motor': {
    description: 'Kelola katalog, penerimaan, dan stok kendaraan.',
    steps: ['Pilih bagian katalog atau stok yang ingin dikelola.', 'Pastikan model, tahun, warna, dan identitas unit benar.', 'Simpan perubahan setelah memeriksa ringkasan data.'],
    tip: 'Gunakan data resmi kendaraan dan jangan menebak spesifikasi unit.',
  },
  Motor: {
    description: 'Lihat data motor dan unit yang tercatat di workspace.',
    steps: ['Cari motor melalui model, tahun, cabang, atau status.', 'Buka detail unit untuk melihat identitas lengkapnya.', 'Lanjutkan ke PDI atau SPK jika tersedia dan sesuai alur.'],
    tip: 'Ketersediaan tindakan mengikuti hak akses akun.',
  },
  PDI: {
    description: 'Lakukan inspeksi pra-pengiriman (PDI) dan catat kondisi unit.',
    steps: ['Mulai dari unit ber-SPK yang diprioritaskan; unit stok lain tetap dapat dipilih.', 'Periksa setiap bagian unit dan isi hasil inspeksi dengan kondisi sebenarnya.', 'Simpan hasil PDI dan serahkan proses surat jalan kepada Admin setelah inspeksi selesai.'],
    tip: 'Driver hanya dapat mengambil unit setelah surat jalan diterbitkan.',
  },
  'Input SPK': {
    description: 'Buat surat pemesanan kendaraan berdasarkan unit stok yang tersedia.',
    steps: ['Pilih unit yang tersedia dan isi tanggal serta data sales.', 'Lengkapi identitas pelanggan dan detail pembayaran.', 'Periksa ringkasan, lalu simpan draft atau submit SPK.'],
    tip: 'Pastikan NIK, nomor kontak, dan data unit sudah benar sebelum submit.',
  },
  SPK: {
    description: 'Tinjau daftar surat pemesanan kendaraan dan status prosesnya.',
    steps: ['Cari SPK berdasarkan nomor, pelanggan, atau status.', 'Buka rincian untuk melihat unit, sales, dan data pengajuan.', 'Ikuti langkah verifikasi, persetujuan, PDI, dan pengiriman sesuai kewenangan.'],
    tip: 'Status SPK berubah mengikuti alur kerja dan tindakan pengguna berwenang.',
  },
  'Semua SPK': {
    description: 'Pantau pengajuan SPK yang berada dalam cakupan akses Anda.',
    steps: ['Gunakan filter atau pencarian untuk menemukan pengajuan.', 'Periksa detail dan status SPK.', 'Tindak lanjuti pengajuan yang menunggu proses sesuai hak akses.'],
    tip: 'SPK yang ditolak tidak masuk perhitungan omzet disetujui.',
  },
  'SPK Saya': {
    description: 'Pantau SPK yang dibuat oleh akun Anda.',
    steps: ['Periksa daftar pengajuan dan statusnya.', 'Buka SPK untuk meninjau rincian pelanggan dan unit.', 'Tindak lanjuti jika ada data yang perlu dilengkapi.'],
    tip: 'Daftar ini hanya mencakup data dalam cakupan akun Anda.',
  },
  Pengajuan: {
    description: 'Pantau pengajuan penjualan dan tindak lanjutnya.',
    steps: ['Pilih pengajuan dari daftar.', 'Periksa status dan catatan yang tersedia.', 'Lengkapi informasi atau hubungi pengelola untuk proses berikutnya.'],
    tip: 'Pastikan dokumen pendukung disiapkan sesuai prosedur workspace.',
  },
  'Verifikasi SPK': {
    description: 'Periksa kelengkapan data sebelum SPK diteruskan.',
    steps: ['Buka pengajuan yang menunggu verifikasi.', 'Cocokkan data pelanggan, unit, dan dokumen pendukung.', 'Setujui atau tolak melalui tindakan yang tersedia, dengan alasan yang jelas bila menolak.'],
    tip: 'Jangan melanjutkan pengajuan dengan informasi penting yang belum terverifikasi.',
  },
  Approval: {
    description: 'Tinjau SPK yang menunggu persetujuan.',
    steps: ['Buka daftar SPK yang menunggu persetujuan.', 'Periksa detail pengajuan dan hasil verifikasi.', 'Setujui atau tolak sesuai kebijakan usaha.'],
    tip: 'Keputusan approval akan memengaruhi stok dan proses selanjutnya.',
  },
  Pengiriman: {
    description: 'Kelola tugas pengiriman unit yang memiliki surat jalan.',
    steps: ['Periksa detail tugas, alamat tujuan, dan surat jalan.', 'Ambil unit hanya setelah surat jalan tersedia.', 'Perbarui status dan catat bukti pengiriman sesuai instruksi.'],
    tip: 'Pastikan unit dan dokumen cocok sebelum berangkat.',
  },
  Dokumen: {
    description: 'Tinjau dokumen yang terkait dengan pengajuan dan penjualan.',
    steps: ['Pilih SPK atau dokumen yang ingin diperiksa.', 'Pastikan dokumen dapat dibaca dan sesuai dengan data pengajuan.', 'Gunakan tindakan unduh atau cetak bila tersedia.'],
    tip: 'Simpan dokumen pelanggan dengan menjaga kerahasiaan data pribadi.',
  },
  Leasing: {
    description: 'Kelola informasi leasing dan penawaran pembiayaan.',
    steps: ['Tinjau daftar penyedia dan promo yang aktif.', 'Periksa syarat, periode, dan informasi penawaran.', 'Perbarui data hanya setelah dikonfirmasi oleh pihak terkait.'],
    tip: 'Pastikan syarat promo masih berlaku sebelum dicantumkan pada SPK.',
  },
  'Leasing & Promo': {
    description: 'Kelola informasi leasing dan promo penjualan kendaraan.',
    steps: ['Pilih leasing atau promo yang akan diperiksa.', 'Pastikan periode, syarat, dan nilai penawaran akurat.', 'Simpan perubahan dan gunakan pada SPK yang sesuai.'],
    tip: 'Konfirmasikan promo kepada penyedia sebelum digunakan.',
  },
  Customer: {
    description: 'Kelola data pelanggan workspace.',
    steps: ['Cari pelanggan berdasarkan nama atau informasi kontak.', 'Buka profil untuk meninjau data yang tersedia.', 'Tambahkan atau perbarui data dengan persetujuan dan informasi yang benar.'],
    tip: 'Batasi akses dan penggunaan data pribadi pelanggan sesuai kebutuhan kerja.',
  },
  Sales: {
    description: 'Tinjau kinerja dan data penjualan tim.',
    steps: ['Pilih periode atau filter yang tersedia.', 'Periksa jumlah SPK, status, cabang, dan omzet.', 'Gunakan detail SPK untuk menindaklanjuti angka yang perlu diperiksa.'],
    tip: 'Nama sales dan ringkasan penjualan berasal dari data yang tercatat di workspace.',
  },
  'Laporan Penjualan': {
    description: 'Analisis ringkasan SPK dan omzet berdasarkan periode.',
    steps: ['Pilih rentang tanggal dan cabang bila tersedia.', 'Tinjau ringkasan, tren harian, dan rekap per cabang atau sales.', 'Periksa rincian SPK bila angka perlu ditelusuri.'],
    tip: 'Omzet dihitung dari SPK yang disetujui atau telah melewati tahap persetujuan.',
  },
  Performance: {
    description: 'Tinjau performa penjualan berdasarkan data SPK.',
    steps: ['Pilih periode yang ingin dianalisis.', 'Bandingkan rekap per cabang dan sales.', 'Gunakan rincian SPK sebagai dasar tindak lanjut.'],
    tip: 'Pastikan setiap SPK memiliki data sales yang tepat agar rekap akurat.',
  },
  Target: {
    description: 'Atur dan pantau target penjualan.',
    steps: ['Pilih bulan dan cakupan target.', 'Tentukan cabang atau sales bila target tidak berlaku untuk seluruh workspace.', 'Isi target unit dan omzet, lalu simpan.'],
    tip: 'Target per sales sebaiknya menggunakan nama sales terdaftar.',
  },
  'User Management': {
    description: 'Kelola direktori karyawan, undangan, dan penempatan tim.',
    steps: ['Tinjau daftar karyawan, peran, status akun, dan cabang.', 'Buat link undangan dengan memilih peran serta cabang.', 'Bagikan link kepada karyawan yang tepat dan pantau status pendaftarannya.'],
    tip: 'Pengelolaan hak akses dapat dilakukan melalui menu Pengelolaan Akses.',
  },
  'Tampilan Dashboard': {
    description: 'Atur tema dan tampilan dashboard workspace.',
    steps: ['Pilih tema atau komponen visual yang ingin disesuaikan.', 'Tinjau perubahan pada pratinjau.', 'Simpan pengaturan setelah memastikan keterbacaan di layar kecil dan besar.'],
    tip: 'Warna teks dan latar harus tetap memiliki kontras yang nyaman dibaca.',
  },
  'Pengaturan Nota': {
    description: 'Atur tampilan nota serta printer yang digunakan di workspace.',
    steps: ['Pilih opsi tampilan nota dan ukuran struk thermal.', 'Untuk printer Bluetooth, pasangkan printer melalui pengaturan perangkat dan driver produsennya.', 'Pilih printer tujuan pada dialog cetak browser saat mencetak nota.'],
    tip: 'Pengaturan printer tersimpan di perangkat ini; Bluetooth Classic/SPP memerlukan driver atau layanan cetak yang dikenali sistem.',
  },
  'Semua Usaha': {
    description: 'Pantau workspace usaha yang dikelola di tingkat platform.',
    steps: ['Cari usaha melalui nama atau status.', 'Buka detail untuk meninjau aktivasi dan informasi workspace.', 'Gunakan tindakan administratif hanya sesuai kewenangan platform.'],
    tip: 'Perubahan platform dapat memengaruhi akses pemilik usaha.',
  },
  'Pusat Bantuan': {
    description: 'Kirim dan pantau permintaan bantuan kepada tim dukungan.',
    steps: ['Buka percakapan atau buat tiket bantuan baru.', 'Jelaskan kendala dan langkah yang sudah dicoba.', 'Pantau balasan pada tiket yang sama.'],
    tip: 'Jangan sertakan kata sandi, OTP, atau informasi pembayaran sensitif dalam pesan.',
  },
};

function getGuide(page) {
  return guides[page] || {
    description: `Panduan penggunaan menu ${page}.`,
    steps: ['Tinjau informasi dan status yang ditampilkan.', 'Gunakan tindakan yang tersedia sesuai tugas dan hak akses Anda.', 'Simpan perubahan lalu periksa notifikasi hasilnya.'],
    tip: 'Jika menu tidak menampilkan tindakan tertentu, periksa hak akses atau hubungi Owner workspace.',
  };
}

export default function UserManual({ activePage, isAuthenticated, menus = [] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPage, setSelectedPage] = useState(activePage);

  useEffect(() => {
    setSelectedPage(activePage);
  }, [activePage]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen]);

  if (!isAuthenticated) return null;

  const pageLabels = menus.map(([label]) => label);
  const visiblePage = pageLabels.includes(selectedPage)
    ? selectedPage
    : pageLabels.includes(activePage) ? activePage : pageLabels[0];
  const guide = getGuide(visiblePage || activePage || 'Dashboard');

  return (
    <>
      <button
        aria-haspopup="dialog"
        className="user-manual-trigger"
        onClick={() => setIsOpen(true)}
        type="button"
      >
        <span aria-hidden="true">▤</span> Buku Panduan
      </button>
      {isOpen && createPortal(<div
        className="user-manual-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setIsOpen(false);
        }}
      >
        <section aria-labelledby="user-manual-title" aria-modal="true" className="user-manual-dialog" role="dialog">
          <header className="user-manual-header">
            <div><div className="eyebrow">PUSAT BANTUAN</div><h2 id="user-manual-title">Buku Panduan</h2><p>Panduan ringkas untuk menu yang dapat Anda akses.</p></div>
            <button aria-label="Tutup buku panduan" className="modal-close" onClick={() => setIsOpen(false)} type="button">×</button>
          </header>
          <div className="user-manual-content">
            <nav aria-label="Daftar panduan menu" className="user-manual-menu">
              {pageLabels.map((page) => <button
                aria-pressed={page === visiblePage}
                className={page === visiblePage ? 'selected' : ''}
                key={page}
                onClick={() => setSelectedPage(page)}
                type="button"
              >{page}</button>)}
            </nav>
            <article className="user-manual-article">
              <span className="user-manual-context">{visiblePage || activePage || 'Dashboard'}</span>
              <h3>{guide.description}</h3>
              <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
              <aside><strong>Catatan</strong><p>{guide.tip}</p></aside>
            </article>
          </div>
        </section>
      </div>, document.body)}
    </>
  );
}
