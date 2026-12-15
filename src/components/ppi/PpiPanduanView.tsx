import React, { useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';

interface GuideSection {
  id: string;
  title: string;
  summary: string;
  points: string[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'input-audit',
    title: '1. Cara Input Audit Supervisi PPI',
    summary: 'Langkah pencatatan audit supervisi lapangan secara real-time oleh IPCN / Auditor.',
    points: [
      'Buka menu Input Audit Supervisi pada floating sidebar kiri.',
      'Pilih Tanggal, Waktu, Shift Dinas (Pagi/Siang/Malam), Unit yang Diaudit, dan Kategori Audit (Hand Hygiene, APD, 5R, Lingkungan, Sarana & Prasarana PPI).',
      'Checklist akan tampil otomatis sesuai kategori. Setiap item wajib dinilai manual — sistem tidak otomatis mengisi "Patuh".',
      'Tambahkan catatan, detail temuan, rekomendasi, foto lapangan, dan Dokumentasi Perbaikan bila tersedia.',
      'Anda dapat menyimpan sebagai Draft jika belum selesai, atau klik Submit Audit Final setelah kedua tanda tangan digital dibubuhkan.',
    ],
  },
  {
    id: 'rumus-kepatuhan',
    title: '2. Rumus Perhitungan Kepatuhan & 4 Status Penilaian',
    summary: 'Transparansi metode perhitungan persentase kepatuhan standar Komite PPI.',
    points: [
      'Patuh (#16A36A): Indikator terpenuhi sepenuhnya sesuai standar PPI.',
      'Tidak Patuh (#F04452): Indikator tidak terpenuhi dan dicatat sebagai temuan ketidakpatuhan.',
      'Perlu Perbaikan (#F5A623): Indikator terpenuhi sebagian dan membutuhkan perbaikan segera.',
      'Tidak Berlaku (#94A3B8): Indikator tidak relevan pada kondisi unit saat audit dan otomatis dikeluarkan dari pembagi.',
      'Rumus Resmi: Persentase Kepatuhan = (Jumlah Item Patuh ÷ Total Item yang Berlaku) × 100%.',
    ],
  },
  {
    id: 'tanda-tangan',
    title: '3. Sistem Tanda Tangan Digital (PNG)',
    summary: 'Pengesahan elektronik Auditor/IPCN dan Penanggung Jawab Unit langsung dari browser atau tablet.',
    points: [
      'Tersedia 2 kolom tanda tangan HTML Canvas: Auditor / IPCN dan Penanggung Jawab Unit.',
      'Lengkapi Nama Lengkap, Jabatan, dan Unit penandatangan, lalu bubuhkan tanda tangan menggunakan mouse, touchscreen, atau stylus.',
      'Klik "Simpan Tanda Tangan" untuk mengonversi gambar ke PNG yang terhubung dengan ID Audit.',
      'Tanda tangan akan tampil kembali pada Modal Detail Audit dan tersemat otomatis saat mengekspor laporan PDF.',
    ],
  },
  {
    id: 'tindak-lanjut',
    title: '4. Alur Evaluasi, Tindak Lanjut & Verifikasi IPCN',
    summary: 'Siklus perbaikan temuan hingga verifikasi penutupan oleh IPCN.',
    points: [
      'Audit dengan item Tidak Patuh atau Perlu Perbaikan otomatis berstatus "Belum Ditindaklanjuti".',
      'Unit atau Auditor memperbarui progres ke "Dalam Proses" / "Menunggu Verifikasi" lengkap dengan PIC, target tanggal, dan unggah foto bukti perbaikan.',
      'Sistem menandai otomatis tindak lanjut yang telah melewati tanggal target penyelesaian.',
      'Admin / IPCN melakukan Verifikasi IPCN untuk menyetujui status menjadi "Selesai" atau mengembalikan perbaikan jika belum sesuai standar.',
    ],
  },
  {
    id: 'rbac-roles',
    title: '5. Hak Akses 4 Role Pengguna (RBAC)',
    summary: 'Pembagian kewenangan sesuai struktur organisasi Komite PPI Mayapada Hospital Kuningan.',
    points: [
      'Super Admin: Akses penuh seluruh modul, manajemen pengguna termasuk Super Admin, master data, pengaturan, Google Sheets, dan Audit Log.',
      'Admin / IPCN: Melakukan audit, memvalidasi & memverifikasi tindak lanjut, mengelola unit/kategori/checklist/pengguna non-Super Admin, dan melihat seluruh laporan.',
      'Auditor: Melakukan input audit supervisi, mengisi checklist & tanda tangan digital, mengedit audit miliknya sendiri, serta memperbarui progres tindak lanjut.',
      'Viewer (Manajemen): Akses baca-saja (read-only) untuk Dashboard, Data Audit, Rekapitulasi, Monitoring, Analisis Temuan, dan Laporan PDF/Excel.',
    ],
  },
  {
    id: 'google-sheets',
    title: '6. Integrasi Google Sheets & Google Apps Script',
    summary: 'Menghubungkan dashboard ke database spreadsheet 9-sheet secara aman.',
    points: [
      'Buka menu Admin & Pengaturan → tab Google Sheets & GAS lalu klik "Unduh Paket Google Apps Script (.zip)".',
      'Buat Google Spreadsheet baru, buka Extensions → Apps Script, dan salin Code.gs, Index.html, Style.html, dan JavaScript.html.',
      'Deploy sebagai Web App (Execute as: Me, Who has access: Anyone) lalu salin URL https://script.google.com/macros/s/.../exec ke kolom konfigurasi.',
      'Klik "Simpan URL", lalu klik "Inisialisasi 9 Sheet" (USERS, UNITS, CATEGORIES, CHECKLIST, AUDIT_HEADER, AUDIT_DETAIL, SIGNATURE, FOLLOW_UP, AUDIT_LOG) dan "Sinkronkan Sekarang".',
    ],
  },
];

export const PpiPanduanView: React.FC = () => {
  const [openId, setOpenId] = useState<string>('input-audit');

  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#159D98] text-white flex items-center justify-center shadow-md shrink-0">
          <BookOpen className="w-5 h-5" />
        </div>
        <div>
          <p className="text-[11px] font-bold text-[#159D98]">DOKUMENTASI OPERASIONAL</p>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
            Panduan Penggunaan Dashboard Audit Supervisi PPI
          </h1>
          <p className="text-xs text-[#78909C] mt-0.5">
            Referensi cepat alur supervisi, formula kepatuhan, tanda tangan digital, dan integrasi Google Sheets.
          </p>
        </div>
      </section>

      <section className="space-y-3">
        {GUIDE_SECTIONS.map((sec) => {
          const isOpen = openId === sec.id;
          return (
            <div key={sec.id} className="glass-card overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? '' : sec.id)}
                className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/40 transition-colors"
              >
                <div>
                  <h2 className="text-sm font-extrabold text-[#064B78] font-display">{sec.title}</h2>
                  <p className="text-xs text-[#78909C] mt-0.5">{sec.summary}</p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#1687B8] shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-5 pt-2 border-t border-[#064B78]/10 bg-white/40">
                  <ul className="space-y-2 text-xs text-[#163B55] leading-relaxed list-disc pl-5">
                    {sec.points.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
};
